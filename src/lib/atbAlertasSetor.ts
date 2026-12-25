/**
 * Alertas de fim de esquema ATB agregados por paciente do setor (sino do
 * cabecalho), 25/12/2026. Funcoes puras: a consulta fica no hook
 * useAtbAlertasSetor; aqui so a escolha da prescricao em vigor, a regra (a
 * mesma do card da prescricao e do cockpit, via alertasEsquemaAtb) e a
 * contagem do selo.
 */
import { alertasEsquemaAtb, diaClinico, type AlertaEsquemaAtb } from "./atbCurso.ts";

export interface PrescricaoResumo {
  id: string;
  internacao_id: string;
  criado_em: string;
}

/**
 * Prescricao em vigor de cada internacao: a mais recente por criado_em (a
 * mesma escolha do useActivePrescription, que ordena criado_em desc, limit 1,
 * fora rascunho). Linhas sem id/internacao/data valida sao ignoradas.
 */
export function prescricaoMaisRecentePorInternacao(linhas: PrescricaoResumo[] | null | undefined): Map<string, string> {
  const melhor = new Map<string, { id: string; t: number }>();
  for (const l of linhas ?? []) {
    if (!l || !l.id || !l.internacao_id) continue;
    const t = Date.parse(l.criado_em);
    if (!Number.isFinite(t)) continue;
    const atual = melhor.get(l.internacao_id);
    if (!atual || t > atual.t) melhor.set(l.internacao_id, { id: l.id, t });
  }
  return new Map([...melhor].map(([k, v]) => [k, v.id]));
}

export interface PacienteDoSetor {
  internacaoId: string;
  nome: string;
  leito: string;
  setorCodigo: string;
}

export interface AlertaPaciente extends PacienteDoSetor {
  alertas: AlertaEsquemaAtb[];
  critico: boolean;
}

/** Pacientes com ao menos um alerta, criticos primeiro, depois por leito (ordem natural). */
export function alertasAtbPorPaciente(
  pacientes: PacienteDoSetor[],
  itensPorInternacao: Map<string, unknown>,
  ref: Date = new Date(),
): AlertaPaciente[] {
  const out: AlertaPaciente[] = [];
  for (const p of pacientes) {
    const alertas = alertasEsquemaAtb(itensPorInternacao.get(p.internacaoId), ref);
    if (!alertas.length) continue;
    out.push({ ...p, alertas, critico: alertas.some((a) => a.nivel === "critico") });
  }
  return out.sort((a, b) => Number(b.critico) - Number(a.critico) || a.leito.localeCompare(b.leito, "pt-BR", { numeric: true }));
}

/**
 * Chave de "visto" de um alerta de atencao: muda quando muda a situacao ou o
 * dia clinico, para o aviso voltar no dia seguinte. Alertas criticos nao usam
 * chave: so saem quando o medico decide (estende ou encerra).
 */
export function chaveVisto(internacaoId: string, a: AlertaEsquemaAtb, ref: Date = new Date()): string {
  return `${internacaoId}|${a.nome}|${a.esquema.situacao}|${diaClinico(ref)}`;
}

/** Numero do selo: todos os criticos + os de atencao ainda nao vistos. */
export function contagemSelo(lista: AlertaPaciente[], vistos: ReadonlySet<string>, ref: Date = new Date()): { criticos: number; novos: number; total: number } {
  let criticos = 0;
  let novos = 0;
  for (const p of lista) {
    for (const a of p.alertas) {
      if (a.nivel === "critico") criticos++;
      else if (!vistos.has(chaveVisto(p.internacaoId, a, ref))) novos++;
    }
  }
  return { criticos, novos, total: criticos + novos };
}
