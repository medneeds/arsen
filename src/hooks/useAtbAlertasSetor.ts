import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useHospital } from "@/contexts/HospitalContext";
import { bedBelongsToSector, resolveSectorCode } from "@/config/sectorCoverage";
import {
  alertasAtbPorPaciente,
  prescricaoMaisRecentePorInternacao,
  type PacienteDoSetor,
  type PrescricaoResumo,
} from "@/lib/atbAlertasSetor";

interface LinhaLeito {
  numero: string | number | null;
  setor: { nome?: string | null; tipo?: string | null } | null;
  internacoes: Array<{ id?: string; data_alta?: string | null; paciente?: { nome_completo?: string | null; nome_social?: string | null } | null }> | null;
}

interface DadosSetor {
  pacientes: PacienteDoSetor[];
  itensPorInternacao: Map<string, unknown>;
}

/**
 * Le os antimicrobianos da prescricao em vigor de cada internacao ativa do
 * setor (sino do cabecalho). Tres consultas leves, nesta ordem:
 *  1. leitos do hospital com a internacao ativa (data_alta nula), filtrados
 *     pelo setor no cliente com bedBelongsToSector (mesma regra do usePatients);
 *  2. id/internacao/criado_em das prescricoes fora de rascunho dessas
 *     internacoes, sem os itens (escolhe a mais recente de cada uma);
 *  3. itens so das prescricoes escolhidas.
 * Cache compartilhado entre telas (mesma chave), refeito a cada 5 min, ao
 * voltar o foco e a cada mudanca em prescricoes (realtime).
 */
async function carregar(hospitalId: string, setor: string): Promise<DadosSetor> {
  const vazio: DadosSetor = { pacientes: [], itensPorInternacao: new Map() };
  // Embed aninhado com filtro em ala: os tipos gerados nao acompanham; o
  // formato lido fica descrito em LinhaLeito.
  const consultaLeitos = supabase
    .from("leitos")
    .select(`
      numero,
      setor:setores!inner ( nome, tipo, ala:alas!inner ( hospital_id ) ),
      internacoes ( id, data_alta, paciente:pacientes ( nome_completo, nome_social ) )
    `)
    .is("internacoes.data_alta", null)
    .eq("setor.ala.hospital_id", hospitalId);
  const { data: leitos, error: e1 } = (await consultaLeitos) as unknown as { data: LinhaLeito[] | null; error: Error | null };
  if (e1) throw e1;

  const pacientes: PacienteDoSetor[] = [];
  for (const l of leitos ?? []) {
    if (!bedBelongsToSector(l.setor, setor)) continue;
    for (const i of l.internacoes ?? []) {
      if (!i?.id || i.data_alta) continue;
      pacientes.push({
        internacaoId: i.id,
        nome: i.paciente?.nome_social || i.paciente?.nome_completo || "",
        leito: String(l.numero ?? ""),
        setorCodigo: resolveSectorCode(l.setor?.nome) || setor,
      });
    }
  }
  if (!pacientes.length) return vazio;

  const ids = pacientes.map((p) => p.internacaoId);
  const { data: resumo, error: e2 } = await supabase
    .from("prescricoes")
    .select("id, internacao_id, criado_em")
    .in("internacao_id", ids)
    .neq("status", "draft")
    .order("criado_em", { ascending: false })
    .limit(5000);
  if (e2) throw e2;
  const escolhidas = prescricaoMaisRecentePorInternacao((resumo ?? []) as PrescricaoResumo[]);
  if (!escolhidas.size) return { pacientes, itensPorInternacao: new Map() };

  const { data: comItens, error: e3 } = await supabase
    .from("prescricoes")
    .select("id, internacao_id, itens")
    .in("id", [...escolhidas.values()]);
  if (e3) throw e3;
  const itensPorInternacao = new Map<string, unknown>();
  for (const r of (comItens ?? []) as Array<{ internacao_id: string; itens: unknown }>) itensPorInternacao.set(r.internacao_id, r.itens);
  return { pacientes, itensPorInternacao };
}

export function useAtbAlertasSetor(setor: string | null | undefined, ativo: boolean) {
  const { currentHospital } = useHospital();
  const hospitalId = currentHospital?.id ?? null;
  const habilitado = ativo && !!hospitalId && !!setor;
  const chave = useMemo(() => ["atb-alertas-setor", hospitalId, setor], [hospitalId, setor]);
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: chave,
    queryFn: () => carregar(hospitalId as string, setor as string),
    enabled: habilitado,
    staleTime: 2 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
  });

  // Mudou uma prescricao (validacao, extensao, encerramento): refaz a leitura.
  useEffect(() => {
    if (!habilitado) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel(`atb-alertas-setor-${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "prescricoes" }, () => {
        if (t) clearTimeout(t);
        t = setTimeout(() => qc.invalidateQueries({ queryKey: chave }), 1500);
      })
      .subscribe();
    return () => { if (t) clearTimeout(t); supabase.removeChannel(channel); };
  }, [habilitado, qc, chave]);

  // A situacao muda na virada do dia clinico (05h) sem mudar o banco.
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setAgora(new Date()), 5 * 60_000);
    return () => clearInterval(id);
  }, []);

  const lista = useMemo(
    () => (q.data ? alertasAtbPorPaciente(q.data.pacientes, q.data.itensPorInternacao, agora) : []),
    [q.data, agora],
  );
  return { lista, agora, carregando: q.isLoading && habilitado, erro: q.isError, atualizadoEm: q.dataUpdatedAt };
}
