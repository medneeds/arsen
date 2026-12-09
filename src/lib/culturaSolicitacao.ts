/**
 * Solicitacao de cultura microbiologica e categorias da aba "Solicitados".
 * Puro (sem Supabase), testavel via tsx.
 *
 * ARS-01: a cultura grava em solicitacoes_exame com categoria "cultura", mas e
 * aberta dentro da aba Laboratorio, que buscava so categoria "laboratorio" — a
 * solicitacao existia (o Cockpit mostrava) e nunca aparecia no historico.
 * O mapa abaixo e a fonte UNICA de quais categorias cada aba lista.
 */

/** Categorias persistidas que cada aba da Requisicao lista. Aba ausente = a propria. */
export const CATEGORIAS_DA_ABA: Readonly<Record<string, readonly string[]>> = Object.freeze({
  laboratorio: ["laboratorio", "cultura"],
  terapeutico: ["terapeutico", "hemocomponente", "sat"],
  regulacao: ["regulacao", "transferencia", "vaga", "externo"],
});

export function categoriasDaAba(aba: string): string[] {
  return [...(CATEGORIAS_DA_ABA[aba] ?? [aba])];
}

/** Dados do impresso de cultura (shape de CultureRequestData, sem depender do componente). */
export interface CulturaSnapshotData {
  items: Array<string | { name: string; samples?: number | string }>;
  created_at: string;
  [k: string]: unknown;
}

export interface CulturaInput {
  internacaoId: string;
  data: CulturaSnapshotData;
  solicitadoPor: string | null;
  /** paciente < 18 anos: nome da mae vai nas observacoes */
  menorDeIdade: boolean;
}

export const CULTURA_SNAPSHOT_VERSAO = 1;

const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function culturaObservacoes(d: CulturaSnapshotData, menorDeIdade: boolean): string | null {
  const linhas = [
    s(d.requested_by_name) ? `Médico: ${s(d.requested_by_name)}` : null,
    s(d.antibiotic_use) ? `Uso ATB: ${s(d.antibiotic_use)}` : null,
    typeof d.hospitalized_last_30d === "boolean" ? `Internado 30d: ${d.hospitalized_last_30d ? "Sim" : "Não"}` : null,
    typeof d.used_antibiotic_last_24h === "boolean"
      ? `ATB 24h: ${d.used_antibiotic_last_24h ? "Sim" : "Não"}${s(d.antibiotic_name) ? " — " + s(d.antibiotic_name) : ""}`
      : null,
    menorDeIdade && s(d.mother_name) ? `Mãe: ${s(d.mother_name)}` : null,
  ].filter(Boolean);
  return linhas.length ? linhas.join("\n") : null;
}

/**
 * Linha de solicitacoes_exame da cultura. O snapshot do impresso
 * ({ kind: "cultura", data }) viaja em itens[0].document_payload — o banco novo
 * nao tem coluna document_payload; e o mesmo recurso do hemocomponente e do SAT,
 * lido de volta por extractDocumentPayload para reimprimir a guia de cultura.
 */
export function buildCulturaRow(i: CulturaInput) {
  const snapshot = {
    kind: "cultura" as const,
    v: CULTURA_SNAPSHOT_VERSAO,
    data: { ...i.data, patient_id: i.internacaoId },
  };
  const itens = i.data.items.map((it, idx) => {
    const base = typeof it === "string" ? { name: it } : { ...it };
    return idx === 0 ? { ...base, document_payload: snapshot } : base;
  });
  return {
    categoria: "cultura",
    internacao_id: i.internacaoId,
    prioridade: "rotina",
    indicacao_clinica: s(i.data.clinical_indication) || null,
    itens,
    observacoes: culturaObservacoes(i.data, i.menorDeIdade),
    solicitado_por: i.solicitadoPor,
    status: "pendente",
  };
}
