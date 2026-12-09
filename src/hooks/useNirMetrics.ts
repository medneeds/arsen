import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getSectorCoverage, resolveSectorCode, type SectorGroup, isHighComplexity } from "@/config/sectorCoverage";
import { marcosDoAcompanhamento, statusPainel } from "@/lib/regulacaoAcompanhamento";

// Sectors classification heuristics — matches existing project structure
/**
 * Escopo de cada setor, por CÓDIGO EXATO.
 *
 * BUG QUE ISTO CORRIGE: a classificação era por palavra contida no texto, e a
 * lista de emergência tinha "red" e "yellow" — que são justamente os códigos
 * de UTI 1 e UTI 2 no banco. Consequência: filtrar por "UTI/UCI" NÃO devolvia
 * nenhuma das quatro UTIs. UTI 1 e UTI 2 apareciam em Emergência; UCI 1
 * (`blue`) e UCI 2 (`outside`) caíam em Enfermaria, porque não continham
 * "uti"/"uci" no código.
 *
 * Mapa explícito em vez de heurística: código de setor não é texto descritivo,
 * e adivinhar a natureza dele por substring foi o que produziu o erro.
 */
/**
 * Escopo de um setor no NIR — DERIVADO de SECTOR_COVERAGE.
 *
 * Antes havia aqui um mapa proprio, a sexta lista paralela de setores do
 * sistema. Foi ela que classificou o Bloco Cirurgico como enfermaria (por um
 * codigo inexistente) e a UCC como terapia intensiva. Agora o agrupamento vem
 * de uma fonte so: src/config/sectorCoverage.ts.
 *
 * Os grupos espelham os blocos de docs/disposicao-setores-leitos-arsen.pdf.
 */
const GROUP_TO_SCOPE: Record<SectorGroup, Exclude<SectorScope, "all">> = {
  alta_complexidade: "alta_complexidade",
  enfermaria: "enfermaria",
  urgencia_horizontal: "urgencia_horizontal",
  centro_cirurgico: "centro_cirurgico",
  // Setores fora do escopo de internacao nao recebem leito novo, mas podem
  // ter registro historico; caem no recorte de urgencia para nao sumirem.
  fora_escopo: "urgencia_horizontal",
};

export type NirPeriod = "today" | "7d" | "30d";
// MIGRAÇÃO: o Escopo passou a ser dinâmico pelo `tipo` real do setor (banco):
// "all" | <setor.tipo> (ex.: "clinico" | "cirurgico" | "triagem"). Os valores
// antigos (alta_complexidade/enfermaria/...) ainda são retornados por
// classifySector para a lógica interna de cobertura/alertas.
export type SectorScope = string;

export interface NirFilters {
  period: NirPeriod;
  sectorScope: SectorScope;
  priority: "all" | "verde" | "amarela" | "vermelha";
}

const periodToHours = (p: NirPeriod) => (p === "today" ? 24 : p === "7d" ? 24 * 7 : 24 * 30);

const classifySector = (sector: string | null | undefined): Exclude<SectorScope, "all"> => {
  const group = getSectorCoverage((sector ?? "").toLowerCase())?.group;
  // Setor desconhecido cai em enfermaria — exceção, não regra: os dezenove
  // setores declarados estão em SECTOR_COVERAGE.
  return group ? GROUP_TO_SCOPE[group] : "enfermaria";
};

export function useNirMetrics(hospitalUnitId: string | undefined, filters: NirFilters) {
  const sinceISO = useMemo(() => {
    const d = new Date();
    d.setHours(d.getHours() - periodToHours(filters.period));
    return d.toISOString();
  }, [filters.period]);

  // MIGRAÇÃO: bed_census → leitos. `leitos` tem id, numero, status, tipo, setor_id,
  // motivo_bloqueio, atualizado_em — NÃO tem sector(código), bed_number, name,
  // patient_name, block_started_at, hospital_unit_id. Reconstruímos o shape que o
  // dashboard consome via join setores(tipo/nome) + internação ATIVA (paciente).
  // Escopo por hospital via setores→alas.hospital_id. `block_started_at` DEGRADADO
  // (sem coluna → null; longBlocked fica vazio). Status usa 'livre' (o antigo 'vago'
  // é INVÁLIDO). Ver MIGRACAO_DEGRADACOES.md.
  const bedCensusQuery = useQuery({
    queryKey: ["nir-bed-census", hospitalUnitId],
    queryFn: async () => {
      if (!hospitalUnitId) return [];
      const { data, error } = await (supabase
        .from("leitos")
        .select(`
          id, numero, status, tipo, motivo_bloqueio, atualizado_em,
          setor:setores!inner(tipo, nome, ala:alas!inner(hospital_id)),
          internacoes(id, data_alta, paciente:pacientes(nome_completo, nome_social))
        `) as any)
        .eq("setor.ala.hospital_id", hospitalUnitId);
      if (error) throw error;
      const rows = ((data || []) as any[]).map((l: any) => {
        const ativa = (l.internacoes || []).find((i: any) => !i.data_alta);
        const nome = ativa?.paciente
          ? (ativa.paciente.nome_social || ativa.paciente.nome_completo || "")
          : "";
        // MIGRAÇÃO/robustez: a ocupação é derivada da INTERNAÇÃO ATIVA (fonte da
        // verdade). Se há internação ativa, o leito é 'ocupado' mesmo que o
        // leitos.status esteja dessincronizado; caso contrário usa o status real
        // (livre/higienizacao/bloqueado/reservado).
        const effectiveStatus = ativa ? "ocupado" : (l.status || "livre");
        return {
          id: l.id,
          bed_number: l.numero,
          // GRUPO/FILTRO agora pelo NOME REAL do setor (alas→setores do banco).
          // `sector_tipo` guarda o código taxonômico apenas para a classificação
          // de escopo/cobertura (classifySector, semáforo de alta complexidade).
          sector: l.setor?.nome ?? "",
          sector_tipo: l.setor?.tipo ?? "",
          status: effectiveStatus,
          block_reason: l.motivo_bloqueio ?? null,
          block_started_at: null, // MIGRAÇÃO: sem coluna → longBlocked degradado
          updated_at: l.atualizado_em,
          name: nome,
          patient_name: nome,
        };
      });
      rows.sort((a, b) =>
        a.sector === b.sector
          ? String(a.bed_number).localeCompare(String(b.bed_number))
          : String(a.sector).localeCompare(String(b.sector)),
      );
      return rows;
    },
    enabled: !!hospitalUnitId,
    refetchInterval: 60_000,
  });

  // MIGRAÇÃO: regulation_requests → regulacoes. `regulacoes` tem internacao_id,
  // tipo_solicitacao, status, prioridade, cid_primario, codigo_sisreg, unidade_destino,
  // data_hora, solicitado_por. DEGRADADOS (sem coluna): approved_at, completed_at,
  // reason, clinical_summary, patient_age, patient_name/origin_sector (reconstruídos via
  // join internacao→paciente/leito→setor). Sem hospital_unit_id → filtro por hospital
  // REMOVIDO (escopo por RLS), consistente com os demais hooks migrados.
  const REGULACAO_SELECT = `
    id, status, prioridade, data_hora, criado_em, tipo_solicitacao, unidade_destino,
    cid_primario, codigo_sisreg, acompanhamento, pacote_doc_code, especialidade_destino, atualizado_em,
    internacao:internacoes(
      paciente:pacientes(nome_completo, nome_social),
      leito:leitos(setor:setores(tipo, nome))
    )
  `;
  const mapRegulacao = (r: any) => {
    const nome = r.internacao?.paciente
      ? (r.internacao.paciente.nome_social || r.internacao.paciente.nome_completo || "")
      : "";
    const marcos = marcosDoAcompanhamento(r.acompanhamento, r.status);
    return {
      id: r.id,
      // status de exibicao (em_analise/negada derivados da linha do tempo); db_status e o gravado
      status: statusPainel(r.status, r.acompanhamento),
      db_status: r.status,
      acompanhamento: r.acompanhamento ?? [],
      etapa: marcos.etapa,
      codigo_sisreg: r.codigo_sisreg ?? null,
      pacote_doc_code: r.pacote_doc_code ?? null,
      atualizado_em: r.atualizado_em ?? null,
      priority: r.prioridade ?? null,
      created_at: r.data_hora ?? r.criado_em,
      request_type: r.tipo_solicitacao,
      origin_sector: resolveSectorCode(r.internacao?.leito?.setor?.nome) ?? null,
      destination_sector: r.unidade_destino ?? null,
      especialidade_destino: r.especialidade_destino ?? null,
      patient_name: nome,
      cid_primary: r.cid_primario ?? null,
      // datas e motivo vem da linha do tempo (regulacoes.acompanhamento)
      approved_at: marcos.approvedAt,
      completed_at: marcos.completedAt,
      reason: marcos.reason,
      // DEGRADADOS (sem coluna no schema novo):
      clinical_summary: null,
      patient_age: null,
    };
  };

  const requestsQuery = useQuery({
    queryKey: ["nir-regulation-requests", hospitalUnitId, filters.period],
    queryFn: async () => {
      if (!hospitalUnitId) return [];
      const { data, error } = await (supabase
        .from("regulacoes")
        .select(REGULACAO_SELECT) as any)
        .gte("data_hora", sinceISO)
        .order("data_hora", { ascending: false });
      if (error) throw error;
      return ((data || []) as any[]).map(mapRegulacao);
    },
    enabled: !!hospitalUnitId,
    refetchInterval: 60_000,
  });

  const allRequestsQuery = useQuery({
    queryKey: ["nir-regulation-requests-all", hospitalUnitId],
    queryFn: async () => {
      if (!hospitalUnitId) return [];
      const { data, error } = await (supabase
        .from("regulacoes")
        .select(REGULACAO_SELECT) as any)
        .order("data_hora", { ascending: false })
        .limit(500);
      if (error) throw error;
      return ((data || []) as any[]).map(mapRegulacao);
    },
    enabled: !!hospitalUnitId,
    refetchInterval: 120_000,
  });

  const beds = bedCensusQuery.data ?? [];
  const requests = requestsQuery.data ?? [];
  const allRequests = allRequestsQuery.data ?? [];

  // Apply scope filter to beds — excluir leitos EXTRA vagos (arquivados pelo gestor)
  // Leitos EXTRA são temporários; quando removidos no mapa ficam como registros
  // vazios com bedNumber começando em 'EXTRA'. Não devem contar no total de leitos.
  const filteredBeds = useMemo(() => {
    const noExtra = beds.filter((b: any) => {
      const bedNum = (b.bed_number || b.bedNumber || "").toString().toUpperCase();
      const isArchivedExtra = bedNum.startsWith("EXTRA") && !b.name?.trim();
      return !isArchivedExtra;
    });
    if (filters.sectorScope === "all") return noExtra;
    // MIGRAÇÃO: o Escopo agora filtra pelo `tipo` REAL do setor (do banco:
    // clinico/cirurgico/triagem), não pela taxonomia hardcoded de cobertura.
    return noExtra.filter((b: any) => (b.sector_tipo ?? "") === filters.sectorScope);
  }, [beds, filters.sectorScope]);

  // Apply priority filter to requests
  const filteredRequests = useMemo(() => {
    if (filters.priority === "all") return requests;
    return requests.filter((r: any) => (r.priority || "").toLowerCase().includes(filters.priority));
  }, [requests, filters.priority]);

  const metrics = useMemo(() => {
    const total = filteredBeds.length;
    const occupied = filteredBeds.filter((b: any) => b.status === "ocupado").length;
    // MIGRAÇÃO: leitos.status usa 'livre' (o antigo 'vago' é INVÁLIDO no schema novo).
    const vacant = filteredBeds.filter((b: any) => b.status === "livre").length;
    const blocked = filteredBeds.filter((b: any) => ["bloqueado", "interditado", "manutencao"].includes(b.status)).length;
    const cleaning = filteredBeds.filter((b: any) => b.status === "higienizacao").length;
    const reserved = filteredBeds.filter((b: any) => b.status === "reservado").length;
    const dischargeReady = filteredBeds.filter((b: any) => b.status === "alta_medica_dada").length;
    const occupancyRate = total > 0 ? Math.round((occupied / total) * 100) : 0;

    // Vacant by type
    const vacantByType = beds.reduce(
      (acc, b: any) => {
        if (b.status !== "livre") return acc;
        const type = classifySector(resolveSectorCode(b.sector));
        acc[type] = (acc[type] || 0) + 1;
        return acc;
      },
      { uti: 0, enfermaria: 0, emergencia: 0 } as Record<string, number>,
    );

    // Occupancy by sector
    // Capacidade por setor: usar SECTOR_BED_CONFIG como fonte da verdade
    // para evitar que leitos EXTRA inflacionem o total
    const sectorCapacityMap: Record<string, number> = {};
    const occupancyBySector = Object.entries(
      filteredBeds.reduce((acc, b: any) => {
        const bed = (b.bed_number || b.bedNumber || '').toString().toUpperCase();
        const isExtra = bed.startsWith('EXTRA') && !b.name?.trim();
        if (isExtra) return acc; // excluir EXTRAs vagos do cálculo
        // Chaveado pelo NOME REAL do setor (b.sector = setores.nome).
        if (!acc[b.sector]) acc[b.sector] = { total: 0, occupied: 0, tipo: b.sector_tipo ?? "" };
        acc[b.sector].total += 1;
        if (b.status === "ocupado") acc[b.sector].occupied += 1;
        return acc;
      }, {} as Record<string, { total: number; occupied: number; tipo: string }>),
    )
      .map(([sector, v]) => ({
        sector,
        // Código taxonômico do setor — para a classificação de cobertura a
        // jusante (alta complexidade, sala vermelha); `sector` já é o nome real.
        sectorTipo: resolveSectorCode(sector) ?? "",
        total: v.total,
        occupied: v.occupied,
        rate: v.total > 0 ? Math.round((v.occupied / v.total) * 100) : 0,
      }))
      .sort((a, b) => b.rate - a.rate);

    // Long-blocked beds
    const now = Date.now();
    const longBlocked = beds
      .filter((b: any) => ["bloqueado", "interditado", "manutencao"].includes(b.status) && b.block_started_at)
      .map((b: any) => {
        const blockedHours = (now - new Date(b.block_started_at).getTime()) / 3_600_000;
        return { ...b, blockedHours };
      })
      .sort((a, b) => b.blockedHours - a.blockedHours);

    const blockedAvgHours = longBlocked.length > 0 ? Math.round(longBlocked.reduce((s, b) => s + b.blockedHours, 0) / longBlocked.length) : 0;

    // Long-cleaning beds (>4h)
    const longCleaning = beds.filter((b: any) => {
      if (b.status !== "higienizacao" || !b.updated_at) return false;
      return (now - new Date(b.updated_at).getTime()) / 3_600_000 > 4;
    });

    // Requests metrics
    const pending = filteredRequests.filter((r: any) => r.status === "pendente").length;
    const inAnalysis = filteredRequests.filter((r: any) => r.status === "em_analise").length;
    const approved = filteredRequests.filter((r: any) => r.status === "aprovada").length;
    const completed = filteredRequests.filter((r: any) => r.status === "concluida").length;
    const denied = filteredRequests.filter((r: any) => r.status === "negada").length;
    const cancelled = filteredRequests.filter((r: any) => r.status === "cancelada").length;
    const totalRequests = filteredRequests.length;
    const approvalRate = totalRequests > 0 ? Math.round(((approved + completed) / totalRequests) * 100) : 0;

    // Avg waiting time (created → approved)
    const respondedWithTime = filteredRequests.filter((r: any) => r.approved_at);
    const avgResponseMin = respondedWithTime.length
      ? Math.round(
          respondedWithTime.reduce((s, r: any) => s + (new Date(r.approved_at).getTime() - new Date(r.created_at).getTime()) / 60_000, 0) /
            respondedWithTime.length,
        )
      : 0;

    // Pacientes represados
    const stuck24h = filteredRequests.filter((r: any) => {
      if (r.status !== "pendente" && r.status !== "em_analise") return false;
      return (now - new Date(r.created_at).getTime()) / 3_600_000 > 24;
    });
    const stuck48hUti = filteredRequests.filter((r: any) => {
      if (r.status !== "pendente" && r.status !== "em_analise") return false;
      const isUti = isHighComplexity(r.destination_sector);
      return isUti && (now - new Date(r.created_at).getTime()) / 3_600_000 > 48;
    });

    // SISREG sem resposta há +12h
    const sisregStuck = filteredRequests.filter((r: any) => {
      if (r.request_type !== "externa_sisreg") return false;
      if (r.status !== "pendente" && r.status !== "em_analise") return false;
      return (now - new Date(r.created_at).getTime()) / 3_600_000 > 12;
    });

    return {
      // Bed counts
      total, occupied, vacant, blocked, cleaning, reserved, dischargeReady,
      occupancyRate, vacantByType, occupancyBySector,
      // Block insights
      longBlocked, blockedAvgHours, longBlocked7d: longBlocked.filter((b) => b.blockedHours > 24 * 7),
      longCleaning,
      // Requests
      pending, inAnalysis, approved, completed, denied, cancelled, totalRequests,
      approvalRate, avgResponseMin,
      stuck24h, stuck48hUti, sisregStuck,
    };
  }, [beds, filteredBeds, filteredRequests]);

  // Historical series from allRequests (last 30 days, by day)
  const historical = useMemo(() => {
    const days = 30;
    const buckets: { date: string; created: number; completed: number; avgMinutes: number }[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const next = new Date(d);
      next.setDate(next.getDate() + 1);
      const key = d.toISOString().slice(5, 10); // MM-DD

      const dayReqs = allRequests.filter((r: any) => {
        const t = new Date(r.created_at).getTime();
        return t >= d.getTime() && t < next.getTime();
      });
      const completedDay = dayReqs.filter((r: any) => r.completed_at);
      const avgMin = completedDay.length
        ? Math.round(
            completedDay.reduce((s, r: any) => s + (new Date(r.completed_at).getTime() - new Date(r.created_at).getTime()) / 60_000, 0) /
              completedDay.length,
          )
        : 0;
      buckets.push({ date: key, created: dayReqs.length, completed: completedDay.length, avgMinutes: avgMin });
    }
    return buckets;
  }, [allRequests]);

  // Heatmap: avg occupancy rate by hour of day & weekday (using request creation as proxy for activity)
  const heatmap = useMemo(() => {
    const grid: Record<string, number> = {}; // key = `${weekday}-${hour}`
    allRequests.forEach((r: any) => {
      const d = new Date(r.created_at);
      const key = `${d.getDay()}-${d.getHours()}`;
      grid[key] = (grid[key] || 0) + 1;
    });
    return grid;
  }, [allRequests]);

  // Sankey-like flow data
  const flow = useMemo(() => {
    const map: Record<string, number> = {};
    allRequests.forEach((r: any) => {
      const o = (r.origin_sector || "—").toLowerCase();
      const d = (r.destination_sector || "—").toLowerCase();
      const key = `${o}→${d}`;
      map[key] = (map[key] || 0) + 1;
    });
    return Object.entries(map)
      .map(([k, v]) => {
        const [origin, destination] = k.split("→");
        return { origin, destination, count: v };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 15);
  }, [allRequests]);

  return {
    isLoading: bedCensusQuery.isLoading || requestsQuery.isLoading,
    refetch: () => {
      bedCensusQuery.refetch();
      requestsQuery.refetch();
      allRequestsQuery.refetch();
    },
    beds,
    requests: filteredRequests,
    allRequests,
    metrics,
    historical,
    heatmap,
    flow,
  };
}

export type NirMetrics = ReturnType<typeof useNirMetrics>["metrics"];
