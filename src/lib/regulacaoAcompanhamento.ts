/**
 * Acompanhamento da regulacao (C1c/ARS-05) — linha do tempo em
 * regulacoes.acompanhamento (jsonb) e o status que a acompanha. Puro.
 *
 * regulacoes.status tem CHECK (pendente | aprovada | concluida | cancelada).
 * O painel do NIR gravava "em_analise" e "negada", que o banco recusa — os
 * botoes "Em análise" e "Negar" falhavam. As etapas finas vivem na linha do
 * tempo; o status recebe so valores validos.
 *
 * Ordem: Solicitado (medico) -> Recebido pelo NIR -> Inserido na CRLM/SISREG
 * (codigo obrigatorio) -> Vaga autorizada (unidade de destino obrigatoria) ->
 * Transferido. Ate antes de Transferido: Negada pela Central ou Cancelada,
 * ambas com motivo obrigatorio.
 */

export const ETAPAS_REGULACAO = [
  "Solicitado",
  "Recebido pelo NIR",
  "Inserido na CRLM/SISREG",
  "Vaga autorizada",
  "Transferido",
] as const;
export const ENCERRAMENTOS = ["Negada pela Central", "Cancelada"] as const;

export type EtapaRegulacao = (typeof ETAPAS_REGULACAO)[number];
export type EventoRegulacao = EtapaRegulacao | (typeof ENCERRAMENTOS)[number];
export type StatusRegulacao = "pendente" | "aprovada" | "concluida" | "cancelada";

export interface ItemAcompanhamento {
  evento: string;
  data_hora: string;
  por?: string | null;
  detalhe?: string | null;
}

const STATUS_DO_EVENTO: Record<EventoRegulacao, StatusRegulacao> = {
  "Solicitado": "pendente",
  "Recebido pelo NIR": "pendente",
  "Inserido na CRLM/SISREG": "pendente",
  "Vaga autorizada": "aprovada",
  "Transferido": "concluida",
  "Negada pela Central": "cancelada",
  "Cancelada": "cancelada",
};

/** Le o jsonb com tolerancia: entradas sem evento/data sao descartadas. */
export function lerAcompanhamento(v: unknown): ItemAcompanhamento[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .filter((x) => typeof x.evento === "string" && typeof x.data_hora === "string")
    .map((x) => ({ evento: x.evento as string, data_hora: x.data_hora as string, por: (x.por as string) ?? null, detalhe: (x.detalhe as string) ?? null }));
}

export function encerrada(acomp: ItemAcompanhamento[]): boolean {
  return acomp.some((a) => a.evento === "Transferido" || (ENCERRAMENTOS as readonly string[]).includes(a.evento));
}

/**
 * Regulacoes anteriores ao acompanhamento nao tem linha do tempo: o status
 * gravado define o ponto de partida (aprovada = vaga autorizada; concluida e
 * cancelada = encerradas), para nunca oferecer uma etapa que regrida o status.
 */
const ETAPA_DO_STATUS: Record<string, string> = {
  aprovada: "Vaga autorizada",
  concluida: "Transferido",
  cancelada: "Cancelada",
};

/** Ultima etapa alcancada (sem registro = pelo status gravado, ou "Solicitado"). */
export function etapaAtual(acomp: ItemAcompanhamento[], statusBanco?: string | null): string {
  const fim = [...acomp].reverse().find((a) => (ENCERRAMENTOS as readonly string[]).includes(a.evento));
  if (fim) return fim.evento;
  let idx = 0;
  for (const a of acomp) {
    const i = (ETAPAS_REGULACAO as readonly string[]).indexOf(a.evento);
    if (i > idx) idx = i;
  }
  const doStatus = statusBanco ? ETAPA_DO_STATUS[statusBanco] : undefined;
  if (doStatus) {
    const j = (ETAPAS_REGULACAO as readonly string[]).indexOf(doStatus);
    if (j < 0) return doStatus; // cancelada sem evento
    if (j > idx) idx = j;
  }
  return ETAPAS_REGULACAO[idx];
}

export function encerradaNoStatus(acomp: ItemAcompanhamento[], statusBanco?: string | null): boolean {
  return encerrada(acomp) || statusBanco === "concluida" || statusBanco === "cancelada";
}

/** Acoes que o NIR pode registrar agora: a proxima etapa e os encerramentos. */
export function proximasAcoes(acomp: ItemAcompanhamento[], statusBanco?: string | null): EventoRegulacao[] {
  if (encerradaNoStatus(acomp, statusBanco)) return [];
  const i = (ETAPAS_REGULACAO as readonly string[]).indexOf(etapaAtual(acomp, statusBanco));
  const prox = ETAPAS_REGULACAO[i + 1];
  return [...(prox ? [prox] : []), ...ENCERRAMENTOS];
}

export interface DadosEvento {
  codigoSisreg?: string;
  unidadeDestino?: string;
  motivo?: string;
  por: string | null;
  agora: Date;
}

export interface ResultadoEvento {
  erros: string[];
  update?: { status: StatusRegulacao; acompanhamento: ItemAcompanhamento[]; codigo_sisreg?: string; unidade_destino?: string };
}

export function aplicarEvento(
  atual: { acompanhamento: unknown; status?: string | null; codigo_sisreg?: string | null; unidade_destino?: string | null },
  evento: EventoRegulacao,
  d: DadosEvento,
): ResultadoEvento {
  const acomp = lerAcompanhamento(atual.acompanhamento);
  const erros: string[] = [];
  if (!proximasAcoes(acomp, atual.status).includes(evento)) erros.push(`"${evento}" não é a próxima etapa (atual: ${etapaAtual(acomp, atual.status)})`);
  const cod = (d.codigoSisreg ?? atual.codigo_sisreg ?? "").trim();
  const dest = (d.unidadeDestino ?? atual.unidade_destino ?? "").trim();
  const motivo = (d.motivo ?? "").trim();
  if (evento === "Inserido na CRLM/SISREG" && !cod) erros.push("informe o código SISREG/CRLM");
  if (evento === "Vaga autorizada" && !dest) erros.push("informe a unidade de destino");
  if ((ENCERRAMENTOS as readonly string[]).includes(evento) && motivo.length < 3) erros.push("informe o motivo");
  if (erros.length) return { erros };
  const detalhe = evento === "Inserido na CRLM/SISREG" ? `Código ${cod}`
    : evento === "Vaga autorizada" ? dest
    : (ENCERRAMENTOS as readonly string[]).includes(evento) ? motivo
    : (motivo || null);
  const novo: ItemAcompanhamento = { evento, data_hora: d.agora.toISOString(), por: d.por, detalhe };
  const update: NonNullable<ResultadoEvento["update"]> = { status: STATUS_DO_EVENTO[evento], acompanhamento: [...acomp, novo] };
  if (evento === "Inserido na CRLM/SISREG") update.codigo_sisreg = cod;
  if (evento === "Vaga autorizada") update.unidade_destino = dest;
  return { erros: [], update };
}

/**
 * Datas e motivo para o painel do NIR (antes "degradados", sempre null):
 * aprovada = Vaga autorizada; concluida = Transferido; motivo = do encerramento.
 */
export function marcosDoAcompanhamento(v: unknown, statusBanco?: string | null): { approvedAt: string | null; completedAt: string | null; reason: string | null; etapa: string } {
  const a = lerAcompanhamento(v);
  const ach = (e: string) => a.find((x) => x.evento === e) ?? null;
  const fim = [...a].reverse().find((x) => (ENCERRAMENTOS as readonly string[]).includes(x.evento)) ?? null;
  return {
    approvedAt: ach("Vaga autorizada")?.data_hora ?? null,
    completedAt: ach("Transferido")?.data_hora ?? null,
    reason: fim?.detalhe ?? null,
    etapa: etapaAtual(a, statusBanco),
  };
}

/**
 * Status de exibicao no painel do NIR. Os KPIs contam "em_analise" e "negada",
 * que o banco nao aceita; aqui eles sao derivados da linha do tempo, sem gravar:
 * pendente ja recebida pelo NIR = em_analise; cancelada por negativa = negada.
 */
export function statusPainel(statusBanco: string, v: unknown): string {
  const etapa = etapaAtual(lerAcompanhamento(v), statusBanco);
  if (statusBanco === "pendente" && etapa !== "Solicitado") return "em_analise";
  if (statusBanco === "cancelada" && etapa === "Negada pela Central") return "negada";
  return statusBanco;
}
