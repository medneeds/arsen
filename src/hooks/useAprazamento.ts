import { useEffect, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { ValidityWindow } from "@/lib/prescriptionValidity";
import type { NovaPrescricaoEnf, PrescricaoEnfermagemRow } from "@/lib/prescricaoEnfermagem";

/**
 * Aprazamento e checagem da internacao numa vigencia (12h -> 12h).
 * Prescricao: MESMA regra do card de prescricao ativa (ultima nao-rascunho).
 * Tabelas com RLS (etapa 4b): enfermeiro apraza/cancela; tecnico e enfermeiro
 * checam; dupla checagem MAV por outro profissional; o ganho no BH e gerado
 * pelo banco ao checar dose realizada com volume. Nasce com tempo real.
 */
export interface PrescricaoAtiva { id: string; status: string; itens: unknown; criado_em: string; atualizado_em: string | null }

export interface AprazamentoRow {
  id: string; internacao_id: string; prescricao_id: string | null; prescricao_enfermagem_id?: string | null; item_id: string; item_nome: string; item_resumo: string | null;
  janela_inicio: string; horario: string; modo: string; motivo: string | null; mav: boolean;
  volume_ml: number | null; bh_categoria: string | null; aprazado_por_nome: string | null; aprazado_em: string;
  cancelado_em: string | null; cancelado_por_nome: string | null; motivo_cancelamento: string | null;
}

export interface AdministracaoRow {
  id: string; internacao_id: string; aprazamento_id: string | null; prescricao_id: string | null; prescricao_enfermagem_id?: string | null; item_id: string; item_nome: string;
  status: "realizado" | "nao_realizado"; realizado_em: string; motivo: string | null; volume_ml: number | null;
  bh_categoria: string | null; mav: boolean; registrado_por: string; registrado_por_nome: string | null;
  dupla_checagem_por_nome: string | null; dupla_checagem_em: string | null;
  anulado_em: string | null; motivo_anulacao: string | null; criado_em: string;
}

export interface NovoHorario {
  /** origem: prescricao medica OU de enfermagem (exatamente uma) */
  prescricaoId: string | null; prescricaoEnfermagemId?: string | null; itemId: string; itemNome: string; itemResumo: string; horario: Date;
  modo: "padrao" | "alternativo" | "livre" | "agora" | "prescricao"; motivo: string; mav: boolean;
  volumeMl: number | null; bhCategoria: string | null;
}

export interface NovaChecagem {
  internacaoId: string;
  aprazamentoId: string | null; prescricaoId: string | null; prescricaoEnfermagemId?: string | null; itemId: string; itemNome: string;
  status: "realizado" | "nao_realizado"; realizadoEm: Date; motivo?: string; volumeMl: number | null;
  bhCategoria: string | null; mav: boolean;
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));
const HOUR_MS = 3_600_000;

export function useAprazamento(internacaoId: string | null, janela: ValidityWindow) {
  const qc = useQueryClient();
  const startIso = janela.start.toISOString();
  const keyP = useMemo(() => ["apz-prescricao", internacaoId], [internacaoId]);
  const keyA = useMemo(() => ["apz-horarios", internacaoId, startIso], [internacaoId, startIso]);
  const keyD = useMemo(() => ["apz-checagens", internacaoId, startIso], [internacaoId, startIso]);
  const keyE = useMemo(() => ["presc-enfermagem", internacaoId], [internacaoId]);

  const prescQ = useQuery({
    queryKey: keyP,
    enabled: !!internacaoId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("prescricoes")
        .select("id, status, itens, criado_em, atualizado_em")
        .eq("internacao_id", internacaoId as string)
        .neq("status", "draft")
        .order("criado_em", { ascending: false })
        .limit(1);
      if (error) throw error;
      return ((data ?? [])[0] ?? null) as PrescricaoAtiva | null;
    },
  });

  const apzQ = useQuery({
    queryKey: keyA,
    enabled: !!internacaoId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("aprazamentos")
        .select("*")
        .eq("internacao_id", internacaoId as string)
        .eq("janela_inicio", startIso)
        .order("horario", { ascending: true });
      if (error) throw error;
      return (data ?? []) as AprazamentoRow[];
    },
  });

  const admQ = useQuery({
    queryKey: keyD,
    enabled: !!internacaoId,
    queryFn: async () => {
      // dose das 11h checada as 12h30 cai fora da vigencia: margem de 3h
      const { data, error } = await supabase
        .from("administracoes")
        .select("*")
        .eq("internacao_id", internacaoId as string)
        .gte("realizado_em", startIso)
        .lt("realizado_em", new Date(janela.end.getTime() + 3 * HOUR_MS).toISOString())
        .order("realizado_em", { ascending: true });
      if (error) throw error;
      return (data ?? []) as AdministracaoRow[];
    },
  });

  const penfQ = useQuery({
    queryKey: keyE,
    enabled: !!internacaoId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("prescricoes_enfermagem")
        .select("*")
        .eq("internacao_id", internacaoId as string)
        .order("criado_em", { ascending: true });
      // banco sem a migration da etapa 4e: a tela segue sem a prescricao de enfermagem
      if (error) { if (error.code === "42P01" || /prescricoes_enfermagem/.test(error.message ?? "")) return null; throw error; }
      return (data ?? []) as PrescricaoEnfermagemRow[];
    },
  });

  useEffect(() => {
    if (!internacaoId) return;
    const ch = supabase
      .channel(`apz-${internacaoId}-${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "aprazamentos", filter: `internacao_id=eq.${internacaoId}` },
        () => { qc.invalidateQueries({ queryKey: ["apz-horarios", internacaoId] }); })
      .on("postgres_changes", { event: "*", schema: "public", table: "administracoes", filter: `internacao_id=eq.${internacaoId}` },
        () => { qc.invalidateQueries({ queryKey: ["apz-checagens", internacaoId] }); qc.invalidateQueries({ queryKey: ["bh-lancamentos", internacaoId] }); })
      .on("postgres_changes", { event: "*", schema: "public", table: "prescricoes", filter: `internacao_id=eq.${internacaoId}` },
        () => { qc.invalidateQueries({ queryKey: ["apz-prescricao", internacaoId] }); })
      .subscribe();
    // canal separado: se a tabela da etapa 4e faltar, o erro nao derruba o canal principal
    const chEnf = supabase
      .channel(`apz-enf-${internacaoId}-${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "prescricoes_enfermagem", filter: `internacao_id=eq.${internacaoId}` },
        () => { qc.invalidateQueries({ queryKey: ["presc-enfermagem", internacaoId] }); })
      .subscribe();
    return () => { supabase.removeChannel(ch); supabase.removeChannel(chEnf); };
  }, [internacaoId, qc]);

  const invalidar = () => {
    qc.invalidateQueries({ queryKey: ["apz-horarios", internacaoId] });
    qc.invalidateQueries({ queryKey: ["apz-checagens", internacaoId] });
    qc.invalidateQueries({ queryKey: ["bh-lancamentos", internacaoId] });
  };

  const aprazar = useMutation({
    mutationFn: async (hs: NovoHorario[]) => {
      if (!hs.length) return 0;
      const { data, error } = await supabase.from("aprazamentos").insert(hs.map((h) => ({
        internacao_id: internacaoId as string,
        prescricao_id: h.prescricaoEnfermagemId ? null : h.prescricaoId,
        ...(h.prescricaoEnfermagemId ? { prescricao_enfermagem_id: h.prescricaoEnfermagemId } : {}),
        item_id: h.itemId,
        item_nome: h.itemNome,
        item_resumo: h.itemResumo || null,
        janela_inicio: startIso,
        horario: h.horario.toISOString(),
        modo: h.modo,
        motivo: h.motivo || null,
        mav: h.mav,
        volume_ml: h.volumeMl,
        bh_categoria: h.bhCategoria,
      }))).select("id");
      if (error) throw error;
      if (!data || data.length !== hs.length) throw new Error("Sem permissão para aprazar (somente enfermeiro)");
      return data.length;
    },
    onSuccess: (n) => { invalidar(); if (n) toast.success(`${n} horário(s) aprazado(s)`); },
    onError: (e) => toast.error("Aprazamento não registrado", { description: errMsg(e) }),
  });

  const cancelar = useMutation({
    mutationFn: async ({ ids, motivo }: { ids: string[]; motivo: string }) => {
      const { data, error } = await supabase
        .from("aprazamentos")
        .update({ cancelado_em: new Date().toISOString(), motivo_cancelamento: motivo.trim() })
        .in("id", ids)
        .select("id");
      if (error) throw error;
      if (!data || data.length !== ids.length) throw new Error("Sem permissão para cancelar (somente enfermeiro)");
      return data.length;
    },
    onSuccess: (n) => { invalidar(); toast.success(`${n} horário(s) cancelado(s)`); },
    onError: (e) => toast.error("Cancelamento não registrado", { description: errMsg(e) }),
  });

  const prescreverEnf = useMutation({
    mutationFn: async ({ p, profissionalId }: { p: NovaPrescricaoEnf; profissionalId: string }) => {
      const { data, error } = await supabase.from("prescricoes_enfermagem").insert({
        internacao_id: internacaoId as string,
        diagnostico: p.diagnostico.trim() || null,
        cuidado: p.cuidado.trim(),
        frequencia: p.frequencia,
        observacao: p.observacao.trim() || null,
        prescrito_por: profissionalId,
      }).select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Sem permissão para prescrever (somente enfermeiro)");
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: keyE }); qc.invalidateQueries({ queryKey: ["plantao-setor"] }); toast.success("Cuidado prescrito", { description: "Entra em “A aprazar” se tiver horário" }); },
    onError: (e) => toast.error("Prescrição de enfermagem não registrada", { description: errMsg(e) }),
  });

  const suspenderEnf = useMutation({
    mutationFn: async ({ id, motivo }: { id: string; motivo: string }) => {
      const { data, error } = await supabase.from("prescricoes_enfermagem")
        .update({ suspenso_em: new Date().toISOString(), motivo_suspensao: motivo.trim() })
        .eq("id", id).select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Sem permissão para suspender (somente enfermeiro)");
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: keyE }); qc.invalidateQueries({ queryKey: ["plantao-setor"] }); toast.success("Cuidado suspenso", { description: "Risque os horários futuros no aviso do aprazamento" }); },
    onError: (e) => toast.error("Suspensão não registrada", { description: errMsg(e) }),
  });

  return {
    prescricao: prescQ.data ?? null,
    /** null = banco sem a tabela (migration 4e nao aplicada) */
    prescricaoEnfermagem: penfQ.data === undefined ? [] : penfQ.data,
    prescreverEnf, suspenderEnf,
    horarios: apzQ.data ?? [],
    checagens: admQ.data ?? [],
    carregando: prescQ.isLoading || apzQ.isLoading || admQ.isLoading,
    erro: prescQ.error || apzQ.error || admQ.error,
    aprazar, cancelar,
  };
}

/**
 * Checagem, anulacao e dupla checagem — usadas pela tela de aprazamento e pelo
 * "Meu plantao" (varios pacientes). Invalida as telas de todos os pacientes.
 */
export function useChecagemAcoes() {
  const qc = useQueryClient();
  const invalidar = () => {
    qc.invalidateQueries({ queryKey: ["apz-checagens"] });
    qc.invalidateQueries({ queryKey: ["bh-lancamentos"] });
    qc.invalidateQueries({ queryKey: ["plantao-setor"] });
  };

  const checar = useMutation({
    mutationFn: async (c: NovaChecagem) => {
      const { data, error } = await supabase.from("administracoes").insert({
        internacao_id: c.internacaoId,
        aprazamento_id: c.aprazamentoId,
        prescricao_id: c.prescricaoEnfermagemId ? null : c.prescricaoId,
        ...(c.prescricaoEnfermagemId ? { prescricao_enfermagem_id: c.prescricaoEnfermagemId } : {}),
        item_id: c.itemId,
        item_nome: c.itemNome,
        status: c.status,
        realizado_em: c.realizadoEm.toISOString(),
        motivo: c.motivo?.trim() || null,
        volume_ml: c.status === "realizado" ? c.volumeMl : null,
        bh_categoria: c.status === "realizado" && c.volumeMl ? c.bhCategoria : null,
        mav: c.mav,
      }).select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Sem permissão para checar (técnico ou enfermeiro)");
    },
    onSuccess: (_d, c) => {
      invalidar();
      toast.success(c.status === "realizado" ? "Dose checada" : "Registrado como não realizado",
        { description: c.status === "realizado" && c.volumeMl && c.bhCategoria ? `${c.volumeMl} mL lançados no balanço hídrico` : undefined });
    },
    onError: (e) => toast.error("Checagem não registrada", { description: errMsg(e) }),
  });

  const anularChecagem = useMutation({
    mutationFn: async ({ id, motivo }: { id: string; motivo: string }) => {
      const { data, error } = await supabase
        .from("administracoes")
        .update({ anulado_em: new Date().toISOString(), motivo_anulacao: motivo.trim() })
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Sem permissão para anular esta checagem");
    },
    onSuccess: () => { invalidar(); toast.success("Checagem anulada", { description: "O ganho no balanço hídrico também foi anulado" }); },
    onError: (e) => toast.error("Não foi possível anular", { description: errMsg(e) }),
  });

  const duplaChecagem = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase
        .from("administracoes")
        .update({ dupla_checagem_em: new Date().toISOString() })
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Sem permissão para a dupla checagem");
    },
    onSuccess: () => { invalidar(); toast.success("Dupla checagem registrada"); },
    onError: (e) => toast.error("Dupla checagem não registrada", { description: errMsg(e) }),
  });

  return { checar, anularChecagem, duplaChecagem };
}

/** Id do profissional logado (para saber quem nao pode fazer a propria dupla checagem). */
export function useMeuProfissionalId() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["meu-profissional", user?.id],
    enabled: !!user?.id,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("profissionais").select("id").eq("user_id", user!.id).maybeSingle();
      return (data as { id?: string } | null)?.id ?? null;
    },
  }).data ?? null;
}
