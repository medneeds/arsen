/**
 * CID e hipoteses diagnosticas para CABECALHO de documento (prescricao medica),
 * no mesmo formato do impresso do round: linha "CID" (so o codigo) e linha
 * "Hipoteses diagnosticas" com os itens separados por " • ".
 *
 * Fonte unica (a mesma do round, AIH, regulacao e hemocomponente):
 *  1. a evolucao MAIS RECENTE que tenha hipoteses (soap.__diagnostic_hypotheses,
 *     ou a lista soap.diagnosticHypotheses) e, separadamente, a mais recente com CID;
 *  2. reserva: internacoes.hipotese_diagnostica (sincronizada na evolucao de rotina).
 *
 * Puro, testavel via tsx.
 */
import { extrairDaEvolucao } from "./evolucaoFontes.ts";
import { normalizeDiagnosisText, parseDiagnosesText } from "./diagnosesText.ts";

export interface DiagnosticoCabecalho {
  cid: string;
  hipoteses: string[];
  /** Antecedentes / comorbidades: campo "antecedentes" da evolucao mais recente que o tenha. */
  antecedentes: string[];
}

export const DIAGNOSTICO_VAZIO: DiagnosticoCabecalho = { cid: "", hipoteses: [], antecedentes: [] };

/** `soaps`: evolucoes da internacao, da MAIS RECENTE para a mais antiga. */
export function diagnosticoParaCabecalho(
  soaps: Record<string, unknown>[],
  hipoteseInternacao: string | null | undefined,
): DiagnosticoCabecalho {
  const ev = extrairDaEvolucao(soaps);
  const hipoteses = ev.hipoteses.length
    ? ev.hipoteses
    : parseDiagnosesText(normalizeDiagnosisText(hipoteseInternacao));
  return { cid: ev.cidPrincipal, hipoteses, antecedentes: ev.comorbidades };
}

/** Antecedentes em uma linha ("HAS • DM2"). Vazio quando nao ha. */
export function linhaAntecedentes(d: DiagnosticoCabecalho | null | undefined): string {
  return (d?.antecedentes ?? []).filter(Boolean).join(" • ");
}

/** Hipoteses em uma linha, como no round ("a • b • c"). Vazio quando nao ha. */
export function linhaHipoteses(d: DiagnosticoCabecalho | null | undefined): string {
  return (d?.hipoteses ?? []).filter(Boolean).join(" • ");
}

/**
 * Linhas do cabecalho padronizado (prescricao diaria e anexo extra): CID divide a
 * linha com os antecedentes (o codigo e curto e deixava a linha vazia) e as
 * hipoteses ficam em linha propria. Linha sem nenhum valor nao sai.
 */
export function linhasCabecalhoDiagnostico(
  cid: string | null | undefined,
  antecedentes: string | null | undefined,
  hipoteses: string | null | undefined,
): {
  extraRows: Array<Array<{ label: string; value: string | null | undefined; span?: number }>>;
  extras: Array<[string, string | undefined]>;
} {
  return {
    extraRows: [[
      { label: "CID", value: cid, span: 1 },
      { label: "Antecedentes", value: antecedentes, span: 5 },
    ]],
    extras: [["Hipóteses diagnósticas", hipoteses || undefined]],
  };
}
