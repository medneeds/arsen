import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { dietasDaPrescricao, type DietaVigente, type Glicemia, type LancamentoBH } from "@/lib/nutricao";

/**
 * Dados da nutricao de um paciente (C3/ARS-07). Le as fontes que ja existem
 * (internacao, prescricao ativa, balanco hidrico, sinais vitais) e as tabelas
 * da nutricao. Nasce com gatilho de tempo real nas fontes que mudam durante o
 * dia (BH, prescricao, sinais vitais); as tabelas da nutricao sao invalidadas
 * pela propria gravacao e reconsultadas a cada 60 s.
 */
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));

export interface InternacaoNutri {
  peso_kg: number | null; peso_origem: string | null; peso_aferido_em: string | null; altura_cm: number | null;
  data_entrada: string | null; hipotese_diagnostica: string | null;
  paciente: { nome_completo: string | null; nome_social: string | null; data_nascimento: string | null; sexo: string | null } | null;
}

export interface AvaliacaoRow {
  id: string; internacao_id: string; data_hora: string; tipo: string;
  nrs2002: Record<string, unknown> | null; nrs_escore: number | null; nivel_assistencia: string | null; proxima_reavaliacao: string | null;
  antropometria: Record<string, unknown> | null; exame_fisico: Record<string, unknown> | null; peso_usado_kg: number | null;
  meta_kcal_kg: number | null; meta_ptn_g_kg: number | null; get_kcal: number | null; meta_kcal: number | null; meta_ptn_g: number | null;
  via: string | null; dieta_prescrita: string | null; diagnostico_nutricional: string | null; conduta: string | null;
  registrado_por_nome: string | null; doc_code: string | null; anulado_em: string | null; motivo_anulacao: string | null; criado_em: string;
}

export interface MonitoramentoDbRow {
  id: string; internacao_id: string; data: string; dieta: Record<string, unknown> | null; tgi: Record<string, unknown> | null;
  glicemias: Record<string, unknown> | null; pausas: unknown; volume_infundido_ml: number | null; kcal_ofertada: number | null;
  ptn_ofertada_g: number | null; meta_kcal: number | null; meta_ptn_g: number | null; adequacao_pct: number | null;
  adequacao_ptn_pct: number | null; conduta: string | null; status: string; registrado_por_nome: string | null;
  confirmado_em: string | null; atualizado_em: string;
}

export function useNutricaoPaciente(internacaoId: string | null, janela: { inicio: Date; fim: Date }) {
  const qc = useQueryClient();
  const id = internacaoId ?? "";

  const internacao = useQuery({
    queryKey: ["nutri-internacao", id],
    enabled: !!internacaoId,
    queryFn: async () => {
      const { data, error } = await supabase.from("internacoes")
        .select("peso_kg, peso_origem, peso_aferido_em, altura_cm, data_entrada, hipotese_diagnostica, paciente:pacientes(nome_completo, nome_social, data_nascimento, sexo)")
        .eq("id", id).maybeSingle();
      if (error) throw error;
      return data as unknown as InternacaoNutri | null;
    },
  });

  const dietas = useQuery({
    queryKey: ["nutri-prescricao", id],
    enabled: !!internacaoId,
    queryFn: async (): Promise<{ dietas: DietaVigente[]; prescritaEm: string | null }> => {
      const { data, error } = await supabase.from("prescricoes").select("itens, criado_em, atualizado_em")
        .eq("internacao_id", id).neq("status", "draft").order("criado_em", { ascending: false }).limit(1);
      if (error) throw error;
      const p = data?.[0] as { itens: unknown; criado_em: string; atualizado_em: string | null } | undefined;
      return { dietas: dietasDaPrescricao(p?.itens), prescritaEm: p ? (p.atualizado_em ?? p.criado_em) : null };
    },
  });

  const avaliacoes = useQuery({
    queryKey: ["nutri-avaliacoes", id],
    enabled: !!internacaoId,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("avaliacoes_nutricionais").select("*")
        .eq("internacao_id", id).order("data_hora", { ascending: false }).limit(50);
      if (error) throw error;
      return (data ?? []) as unknown as AvaliacaoRow[];
    },
  });

  const monitoramentos = useQuery({
    queryKey: ["nutri-monitoramentos", id],
    enabled: !!internacaoId,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("monitoramentos_nutricionais").select("*")
        .eq("internacao_id", id).order("data", { ascending: false }).limit(60);
      if (error) throw error;
      return (data ?? []) as unknown as MonitoramentoDbRow[];
    },
  });

  const ini = janela.inicio.toISOString();
  const fim = janela.fim.toISOString();
  const fontesDia = useQuery({
    queryKey: ["nutri-fontes-dia", id, ini],
    enabled: !!internacaoId,
    queryFn: async (): Promise<{ lancamentos: LancamentoBH[]; glicemias: Glicemia[] }> => {
      const [l, s] = await Promise.all([
        supabase.from("balanco_hidrico_lancamentos").select("data_hora, categoria, volume_ml, anulado_em")
          .eq("internacao_id", id).gte("data_hora", ini).lt("data_hora", fim),
        supabase.from("sinais_vitais").select("data_hora, glicemia_capilar")
          .eq("internacao_id", id).gte("data_hora", ini).lt("data_hora", fim).not("glicemia_capilar", "is", null),
      ]);
      if (l.error) throw l.error;
      if (s.error) throw s.error;
      return {
        lancamentos: (l.data ?? []) as LancamentoBH[],
        glicemias: ((s.data ?? []) as { data_hora: string; glicemia_capilar: number | null }[])
          .map((x) => ({ data_hora: x.data_hora, valor: Number(x.glicemia_capilar) })),
      };
    },
  });

  useEffect(() => {
    if (!internacaoId) return;
    const ch = supabase
      .channel(`nutri-${internacaoId}-${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "balanco_hidrico_lancamentos", filter: `internacao_id=eq.${internacaoId}` },
        () => { qc.invalidateQueries({ queryKey: ["nutri-fontes-dia", internacaoId] }); })
      .on("postgres_changes", { event: "*", schema: "public", table: "sinais_vitais", filter: `internacao_id=eq.${internacaoId}` },
        () => { qc.invalidateQueries({ queryKey: ["nutri-fontes-dia", internacaoId] }); })
      .on("postgres_changes", { event: "*", schema: "public", table: "prescricoes", filter: `internacao_id=eq.${internacaoId}` },
        () => { qc.invalidateQueries({ queryKey: ["nutri-prescricao", internacaoId] }); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [internacaoId, qc]);

  return { internacao, dietas, avaliacoes, monitoramentos, fontesDia };
}

export interface NovaAvaliacao {
  internacao_id: string; data_hora: string; tipo: "avaliacao" | "reavaliacao";
  nrs2002: Json; nrs_escore: number | null; nivel_assistencia: string | null; proxima_reavaliacao: string | null;
  antropometria: Json; exame_fisico: Json; peso_usado_kg: number | null;
  meta_kcal_kg: number | null; meta_ptn_g_kg: number | null; get_kcal: number | null; meta_kcal: number | null; meta_ptn_g: number | null;
  via: string | null; dieta_prescrita: string | null; diagnostico_nutricional: string; conduta: string; doc_code: string;
}

export interface SalvarMonitoramento {
  id: string | null; internacao_id: string; data: string; status: "rascunho" | "confirmado";
  dieta: Json; tgi: Json; glicemias: Json; pausas: Json; volume_infundido_ml: number;
  kcal_ofertada: number; ptn_ofertada_g: number; meta_kcal: number | null; meta_ptn_g: number | null;
  adequacao_pct: number | null; adequacao_ptn_pct: number | null; conduta: string | null;
}

const exigeLinha = (data: unknown[] | null, msg: string) => { if (!data || data.length === 0) throw new Error(msg); };

export function useNutricaoAcoes(internacaoId: string | null) {
  const qc = useQueryClient();
  const invalidar = () => {
    qc.invalidateQueries({ queryKey: ["nutri-avaliacoes", internacaoId ?? ""] });
    qc.invalidateQueries({ queryKey: ["nutri-monitoramentos", internacaoId ?? ""] });
    qc.invalidateQueries({ queryKey: ["nutri-lista"] });
  };

  const registrarAvaliacao = useMutation({
    mutationFn: async (a: NovaAvaliacao) => {
      const { data, error } = await supabase.from("avaliacoes_nutricionais").insert(a as never).select("*");
      if (error) throw error;
      exigeLinha(data, "Sem permissão para registrar (só nutricionista)");
      return data![0] as unknown as AvaliacaoRow;
    },
    onSuccess: (_r, a) => { invalidar(); toast.success(a.tipo === "reavaliacao" ? "Reavaliação registrada" : "Avaliação registrada"); },
    onError: (e) => toast.error("Avaliação não registrada", { description: errMsg(e) }),
  });

  const anularAvaliacao = useMutation({
    mutationFn: async ({ id, motivo }: { id: string; motivo: string }) => {
      const { data, error } = await supabase.from("avaliacoes_nutricionais")
        .update({ anulado_em: new Date().toISOString(), motivo_anulacao: motivo.trim() } as never).eq("id", id).select("id");
      if (error) throw error;
      exigeLinha(data, "Sem permissão para anular");
    },
    onSuccess: () => { invalidar(); toast.success("Avaliação anulada"); },
    onError: (e) => toast.error("Não foi possível anular", { description: errMsg(e) }),
  });

  const salvarMonitoramento = useMutation({
    mutationFn: async (m: SalvarMonitoramento) => {
      const { id, ...campos } = m;
      const q = id
        ? supabase.from("monitoramentos_nutricionais").update(campos as never).eq("id", id).select("id")
        : supabase.from("monitoramentos_nutricionais").insert(campos as never).select("id");
      const { data, error } = await q;
      if (error) throw error;
      exigeLinha(data, "Sem permissão para registrar (só nutricionista)");
    },
    onSuccess: (_r, m) => { invalidar(); toast.success(m.status === "confirmado" ? "Dia confirmado e assinado" : "Rascunho salvo"); },
    onError: (e) => toast.error("Monitoramento não salvo", { description: errMsg(e) }),
  });

  return { registrarAvaliacao, anularAvaliacao, salvarMonitoramento };
}
