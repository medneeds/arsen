import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useHospital } from "@/contexts/HospitalContext";
import type { FontesRegulacao } from "@/lib/regulacaoExterna";
import { extrairDaEvolucao, type Soap } from "@/lib/evolucaoFontes";

/**
 * Fontes do pre-preenchimento da regulacao externa (C1b/ARS-05) — SO LEITURA,
 * das mesmas tabelas das outras telas: pacientes, internacoes (+leito/setor),
 * ultimas evolucoes (cada campo da mais recente que o tenha: antecedentes,
 * hipoteses, CID, dispositivos, exames, culturas, ATB), ultimo SSVV, prescricao ativa (mesma
 * regra do card) e resultados_cultura.
 */
const cidCodigo = (v: unknown) => {
  const s = typeof v === "string" ? v.trim() : "";
  const m = /^([A-Z]\d{2}(?:\.\d{1,2})?)/i.exec(s);
  return m ? m[1].toUpperCase() : s;
};

export function useRegulacaoFontes(internacaoId: string | null, ativo: boolean) {
  const { user } = useAuth();
  const { currentHospital } = useHospital();
  return useQuery({
    queryKey: ["regulacao-fontes", internacaoId],
    enabled: !!internacaoId && ativo,
    staleTime: 0,
    queryFn: async (): Promise<Omit<FontesRegulacao, "agora">> => {
      const id = internacaoId as string;
      const { data: int, error } = await supabase.from("internacoes")
        .select("paciente_id, leito_id, data_entrada, queixa_principal, hipotese_diagnostica, historia_clinica, precaucao_isolamento, numero_atendimento")
        .eq("id", id).maybeSingle();
      if (error) throw error;
      const i = (int ?? {}) as Record<string, string | null>;
      const [pac, leito, evo, ssvv, presc, cult, prof] = await Promise.all([
        i.paciente_id ? supabase.from("pacientes").select("nome_completo, nome_social, data_nascimento, sexo, cns, cpf, nome_mae, telefone, endereco, comorbidades, prontuario").eq("id", i.paciente_id).maybeSingle() : Promise.resolve({ data: null }),
        i.leito_id ? supabase.from("leitos").select("numero, setor:setores(nome)").eq("id", i.leito_id).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from("evolucoes").select("soap").eq("internacao_id", id).order("data_hora", { ascending: false }).limit(12),
        supabase.from("sinais_vitais").select("pressao_sistolica, pressao_diastolica, freq_cardiaca, freq_respiratoria, temperatura, spo2, o2_suplementar, nivel_consciencia").eq("internacao_id", id).order("data_hora", { ascending: false }).limit(1),
        supabase.from("prescricoes").select("itens").eq("internacao_id", id).neq("status", "draft").order("criado_em", { ascending: false }).limit(1),
        supabase.from("resultados_cultura").select("data_coleta, tipo_cultura, microorganismo, perfil_sensibilidade, status").eq("internacao_id", id).order("data_coleta", { ascending: false }),
        user?.id ? supabase.from("profissionais").select("nome, numero_conselho, cpf").eq("user_id", user.id).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      const p = (pac.data ?? {}) as Record<string, string | null>;
      const l = (leito.data ?? {}) as { numero?: string; setor?: { nome?: string } | null };
      const soaps = ((evo.data ?? []) as { soap?: Soap | null }[]).map((r) => r.soap).filter((x): x is Soap => !!x && typeof x === "object");
      const soap = soaps[0] ?? {};
      const evolucao = extrairDaEvolucao(soaps);
      const v = ((ssvv.data ?? [])[0] ?? null) as Record<string, number | boolean | string | null> | null;
      const itens = (((presc.data ?? [])[0] as { itens?: unknown } | undefined)?.itens ?? []) as Record<string, unknown>[];
      const pr = (prof.data ?? {}) as Record<string, string | null>;
      const num = (x: unknown) => (x == null || x === "" ? null : Number(x));
      return {
        hospitalNome: currentHospital?.name || "Hospital Municipal Djalma Marques – Socorrão I",
        cnesHospital: null,
        medico: { nome: pr.nome ?? "", crm: pr.numero_conselho ?? "", cpf: pr.cpf ?? null, cns: null },
        paciente: {
          nome: p.nome_social || p.nome_completo || "", nascimento: p.data_nascimento ?? null, sexo: p.sexo ?? null,
          cns: p.cns ?? null, cpf: p.cpf ?? null, nomeMae: p.nome_mae ?? null, telefone: p.telefone ?? null,
          endereco: p.endereco ?? null, comorbidades: p.comorbidades ?? null, prontuario: p.prontuario ?? null,
        },
        internacao: {
          dataEntrada: i.data_entrada ?? null, motivo: i.queixa_principal ?? null, hipotese: i.hipotese_diagnostica ?? null,
          historia: i.historia_clinica ?? null, setor: [l.setor?.nome, l.numero ? `Leito ${l.numero}` : ""].filter(Boolean).join(" · ") || null,
          precaucao: i.precaucao_isolamento ?? null, numeroAtendimento: i.numero_atendimento ?? null,
        },
        cidPrincipal: cidCodigo(soap.__cid_primary), cidSecundario: cidCodigo(soap.__cid_secondary),
        dispositivos: Array.isArray(soap.devices) ? (soap.devices as { id: string; label: string; insertedAt?: string; removedAt?: string }[]) : [],
        ssvv: v ? { pas: num(v.pressao_sistolica), pad: num(v.pressao_diastolica), fc: num(v.freq_cardiaca), fr: num(v.freq_respiratoria), temp: num(v.temperatura), spo2: num(v.spo2), o2: typeof v.o2_suplementar === "boolean" ? v.o2_suplementar : null, consciencia: (v.nivel_consciencia as string) ?? null } : null,
        prescricao: (Array.isArray(itens) ? itens : []).map((x) => ({
          nome: String(x.name ?? ""), categoria: String(x.category ?? ""), atbInicio: (x.atbStartDate as string) ?? null,
          atbDias: (x.atbPlannedDays as string) ?? null, status: (x.status as string) ?? undefined,
        })).filter((x) => x.nome),
        evolucao,
        culturas: ((cult.data ?? []) as Record<string, string | null>[]).map((c) => ({ data: c.data_coleta, material: c.tipo_cultura, microrganismo: c.microorganismo, perfil: c.perfil_sensibilidade, status: c.status })),
      };
    },
  });
}
