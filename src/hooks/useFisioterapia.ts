import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

/**
 * Dados da fisioterapia (C4/ARS-08). Le as fontes que ja existem — ultima
 * evolucao medica (dispositivos), ultimo SSVV, prescricao ativa — e as tabelas
 * da fisioterapia. Gatilho de tempo real em SSVV e prescricao; as tabelas da
 * fisio sao invalidadas pela propria gravacao e reconsultadas a cada 60 s.
 */
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));

export interface FontesFisio {
  devices: unknown;
  ssvv: { data_hora: string; freq_cardiaca: number | null; pressao_sistolica: number | null; pressao_diastolica: number | null; freq_respiratoria: number | null; spo2: number | null; fio2: number | null } | null;
  itens: unknown;
}

export interface EvolucaoFisioRow {
  id: string; internacao_id: string; data_hora: string; turno: string;
  avaliacao: Record<string, unknown> | null; ventilacao: Record<string, unknown> | null; condutas: Record<string, unknown> | null;
  procedimentos_sigtap: string[]; texto_gerado: string | null; registrado_por_nome: string | null; doc_code: string | null;
  anulado_em: string | null; motivo_anulacao: string | null; criado_em: string;
}

export interface BundlePavRow {
  id: string; internacao_id: string; data: string; turno: string; itens: Record<string, "S" | "N" | null>;
  conforme: number; total: number; registrado_por_nome: string | null; atualizado_em: string;
}

export function useFisioPaciente(internacaoId: string | null) {
  const qc = useQueryClient();
  const id = internacaoId ?? "";

  const fontes = useQuery({
    queryKey: ["fisio-fontes", id],
    enabled: !!internacaoId,
    queryFn: async (): Promise<FontesFisio> => {
      const [evo, sv, presc] = await Promise.all([
        supabase.from("evolucoes").select("soap").eq("internacao_id", id).order("criado_em", { ascending: false }).limit(1),
        supabase.from("sinais_vitais").select("data_hora, freq_cardiaca, pressao_sistolica, pressao_diastolica, freq_respiratoria, spo2, fio2")
          .eq("internacao_id", id).order("data_hora", { ascending: false }).limit(1),
        supabase.from("prescricoes").select("itens").eq("internacao_id", id).neq("status", "draft").order("criado_em", { ascending: false }).limit(1),
      ]);
      if (evo.error) throw evo.error;
      if (sv.error) throw sv.error;
      if (presc.error) throw presc.error;
      const soap = ((evo.data ?? [])[0] as { soap?: Record<string, unknown> } | undefined)?.soap ?? {};
      return {
        devices: soap.devices ?? [],
        ssvv: ((sv.data ?? [])[0] ?? null) as FontesFisio["ssvv"],
        itens: ((presc.data ?? [])[0] as { itens?: unknown } | undefined)?.itens ?? [],
      };
    },
  });

  const evolucoes = useQuery({
    queryKey: ["fisio-evolucoes", id],
    enabled: !!internacaoId,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("evolucoes_fisioterapia").select("*")
        .eq("internacao_id", id).order("data_hora", { ascending: false }).limit(60);
      if (error) throw error;
      return (data ?? []) as unknown as EvolucaoFisioRow[];
    },
  });

  const bundles = useQuery({
    queryKey: ["fisio-bundles", id],
    enabled: !!internacaoId,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("bundle_pav_registros").select("*")
        .eq("internacao_id", id).order("data", { ascending: false }).limit(90);
      if (error) throw error;
      return (data ?? []) as unknown as BundlePavRow[];
    },
  });

  useEffect(() => {
    if (!internacaoId) return;
    const ch = supabase
      .channel(`fisio-${internacaoId}-${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "sinais_vitais", filter: `internacao_id=eq.${internacaoId}` },
        () => { qc.invalidateQueries({ queryKey: ["fisio-fontes", internacaoId] }); })
      .on("postgres_changes", { event: "*", schema: "public", table: "prescricoes", filter: `internacao_id=eq.${internacaoId}` },
        () => { qc.invalidateQueries({ queryKey: ["fisio-fontes", internacaoId] }); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [internacaoId, qc]);

  return { fontes, evolucoes, bundles };
}

export interface NovaEvolucaoFisio {
  internacao_id: string; data_hora: string; turno: string;
  avaliacao: Json; ventilacao: Json; condutas: Json; procedimentos_sigtap: string[]; texto_gerado: string; doc_code: string;
}

export interface SalvarBundle {
  internacao_id: string; data: string; turno: string; itens: Json; conforme: number; total: number;
}

const exigeLinha = (data: unknown[] | null, msg: string) => { if (!data || data.length === 0) throw new Error(msg); };

export function useFisioAcoes(internacaoId: string | null) {
  const qc = useQueryClient();
  const invalidar = () => {
    qc.invalidateQueries({ queryKey: ["fisio-evolucoes", internacaoId ?? ""] });
    qc.invalidateQueries({ queryKey: ["fisio-bundles", internacaoId ?? ""] });
    qc.invalidateQueries({ queryKey: ["fisio-mapa"] });
  };

  const registrarEvolucao = useMutation({
    mutationFn: async (e: NovaEvolucaoFisio) => {
      const { data, error } = await supabase.from("evolucoes_fisioterapia").insert(e as never).select("*");
      if (error) throw error;
      exigeLinha(data, "Sem permissão para registrar (só fisioterapeuta)");
      return data![0] as unknown as EvolucaoFisioRow;
    },
    onSuccess: () => { invalidar(); toast.success("Evolução de fisioterapia assinada"); },
    onError: (e) => toast.error("Evolução não registrada", { description: errMsg(e) }),
  });

  const anularEvolucao = useMutation({
    mutationFn: async ({ id, motivo }: { id: string; motivo: string }) => {
      const { data, error } = await supabase.from("evolucoes_fisioterapia")
        .update({ anulado_em: new Date().toISOString(), motivo_anulacao: motivo.trim() } as never).eq("id", id).select("id");
      if (error) throw error;
      exigeLinha(data, "Sem permissão para anular");
    },
    onSuccess: () => { invalidar(); toast.success("Evolução anulada"); },
    onError: (e) => toast.error("Não foi possível anular", { description: errMsg(e) }),
  });

  /** Um registro por dia e turno: grava ou atualiza o do turno (unique internacao_id, data, turno). */
  const salvarBundle = useMutation({
    mutationFn: async (b: SalvarBundle) => {
      const { data, error } = await supabase.from("bundle_pav_registros")
        .upsert(b as never, { onConflict: "internacao_id,data,turno" }).select("id");
      if (error) throw error;
      exigeLinha(data, "Sem permissão para registrar o bundle (fisioterapeuta ou enfermeiro)");
    },
    onSuccess: () => { invalidar(); toast.success("Bundle PAV do turno salvo"); },
    onError: (e) => toast.error("Bundle PAV não salvo", { description: errMsg(e) }),
  });

  return { registrarEvolucao, anularEvolucao, salvarBundle };
}

/** Mapa do turno (setor): fontes por leito em poucas consultas. */
export interface MapaFisioLinha { internacao_id: string; devices: unknown; evolucoesHoje: { data_hora: string; turno: string; modo: string | null; suporte: string | null }[]; bundle: BundlePavRow | null }

export function useFisioMapa(ids: string[], dia: string, turno: string) {
  const chave = [...ids].sort().join(",");
  return useQuery({
    queryKey: ["fisio-mapa", chave, dia, turno],
    enabled: ids.length > 0,
    refetchInterval: 60_000,
    queryFn: async (): Promise<Record<string, MapaFisioLinha>> => {
      const desde = new Date(Date.now() - 36 * 3_600_000).toISOString();
      const [evo, fis, pav] = await Promise.all([
        supabase.from("evolucoes").select("internacao_id, criado_em, soap").in("internacao_id", ids).order("criado_em", { ascending: false }).limit(ids.length * 6),
        supabase.from("evolucoes_fisioterapia").select("internacao_id, data_hora, turno, ventilacao, anulado_em").in("internacao_id", ids).gte("data_hora", desde),
        supabase.from("bundle_pav_registros").select("*").in("internacao_id", ids).eq("data", dia).eq("turno", turno),
      ]);
      if (evo.error) throw evo.error;
      if (fis.error) throw fis.error;
      if (pav.error) throw pav.error;
      const out: Record<string, MapaFisioLinha> = {};
      for (const i of ids) out[i] = { internacao_id: i, devices: [], evolucoesHoje: [], bundle: null };
      const vistos = new Set<string>();
      for (const e of (evo.data ?? []) as { internacao_id: string; soap: Record<string, unknown> | null }[]) {
        if (vistos.has(e.internacao_id)) continue;
        vistos.add(e.internacao_id);
        out[e.internacao_id].devices = e.soap?.devices ?? [];
      }
      for (const f of (fis.data ?? []) as { internacao_id: string; data_hora: string; turno: string; ventilacao: Record<string, unknown> | null; anulado_em: string | null }[]) {
        if (f.anulado_em || !out[f.internacao_id]) continue;
        out[f.internacao_id].evolucoesHoje.push({ turno: f.turno, modo: (f.ventilacao?.modo as string) ?? null, suporte: (f.ventilacao?.suporte as string) ?? null, data_hora: f.data_hora });
      }
      for (const b of (pav.data ?? []) as unknown as BundlePavRow[]) if (out[b.internacao_id]) out[b.internacao_id].bundle = b;
      return out;
    },
  });
}
