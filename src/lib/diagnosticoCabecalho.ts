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
}

export const DIAGNOSTICO_VAZIO: DiagnosticoCabecalho = { cid: "", hipoteses: [] };

/** `soaps`: evolucoes da internacao, da MAIS RECENTE para a mais antiga. */
export function diagnosticoParaCabecalho(
  soaps: Record<string, unknown>[],
  hipoteseInternacao: string | null | undefined,
): DiagnosticoCabecalho {
  const ev = extrairDaEvolucao(soaps);
  const hipoteses = ev.hipoteses.length
    ? ev.hipoteses
    : parseDiagnosesText(normalizeDiagnosisText(hipoteseInternacao));
  return { cid: ev.cidPrincipal, hipoteses };
}

/** Hipoteses em uma linha, como no round ("a • b • c"). Vazio quando nao ha. */
export function linhaHipoteses(d: DiagnosticoCabecalho | null | undefined): string {
  return (d?.hipoteses ?? []).filter(Boolean).join(" • ");
}
