/**
 * Snapshot do Laudo AIH (regulacao) para a 2a via pelo historico — C1a/ARS-05.
 * Puro, testavel via tsx.
 *
 * Antes: o dialogo gravava so 7 campos e o snapshot nem chegava ao banco
 * (buildSolicitacaoRow descartava o documentPayload). O dialogo dizia que a AIH
 * podia ser "reemitida depois pela aba de solicitacoes" — nao podia.
 * Agora: versao 2 guarda o formulario INTEIRO, como foi enviado; a reimpressao
 * reabre o laudo com esses valores, sem recarregar do banco (a 2a via e o
 * documento emitido, nao o cadastro de hoje).
 */

export const AIH_SNAPSHOT_VERSAO = 2;

/** Campos de texto do formulario (nomes iguais ao estado do AihFormDialog). */
export const AIH_CAMPOS_TEXTO = [
  "doctorName", "doctorCRM", "doctorCPF", "doctorDocType",
  "aihPatientName", "patientRecord", "patientCNS", "patientDOB", "patientSex", "patientMotherName",
  "patientPhone", "patientAddress", "patientCity", "patientUF", "patientCEP",
  "signsSymptoms", "conditions", "examResults", "diagnosisInitial", "cidPrimary", "cidSecondary", "cidAssociated",
  "procedureDescription", "procedureCode", "clinica", "caraterInternacao",
  "cnpjSeguradora", "cnpjEmpresa", "vinculoPrevidencia",
  // acrescentado em 12/2026 (CNS e CPF do paciente na mesma linha do laudo).
  // Fica FORA da checagem de "completo": snapshot v2 anterior nao o tem e
  // nem por isso esta incompleto — o CPF so sai em branco.
  "patientCPF",
] as const;

const CAMPOS_OPCIONAIS = new Set<string>(["patientCPF"]);

export const AIH_CAMPOS_BOOLEANOS = [
  "showExternalCauses", "acidenteTransito", "acidenteTrabalhoTipico", "acidenteTrabalhoTrajeto",
] as const;

export type AihCampoTexto = (typeof AIH_CAMPOS_TEXTO)[number];
export type AihCampoBooleano = (typeof AIH_CAMPOS_BOOLEANOS)[number];
export type AihFormulario = Record<AihCampoTexto, string> & Record<AihCampoBooleano, boolean>;

export interface AihSnapshotMeta {
  tipoLabel: string;
  procLabel: string;
  requesterName: string;
  regulacaoType?: string | null;
  emitidoEm: string;
}

export function montarSnapshotAih(form: AihFormulario, meta: AihSnapshotMeta) {
  const data: Record<string, unknown> = { ...meta };
  for (const k of AIH_CAMPOS_TEXTO) data[k] = typeof form[k] === "string" ? form[k] : "";
  for (const k of AIH_CAMPOS_BOOLEANOS) data[k] = form[k] === true;
  return { kind: "aih" as const, version: AIH_SNAPSHOT_VERSAO, data };
}

/**
 * Le um snapshot (v1 ou v2) de volta para o formulario. Campo ausente vira ""
 * (ou false) — a 2a via mostra o que foi gravado, nunca inventa. Valores de
 * enum fora do esperado caem no padrao do formulario.
 */
export function lerSnapshotAih(data: unknown): { form: AihFormulario; meta: Partial<AihSnapshotMeta>; completo: boolean } {
  const d = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const form = {} as AihFormulario;
  for (const k of AIH_CAMPOS_TEXTO) form[k] = typeof d[k] === "string" ? (d[k] as string) : "";
  for (const k of AIH_CAMPOS_BOOLEANOS) form[k] = d[k] === true;
  if (form.caraterInternacao !== "eletiva" && form.caraterInternacao !== "urgencia") form.caraterInternacao = "urgencia";
  if (form.doctorDocType !== "CPF" && form.doctorDocType !== "CNS") form.doctorDocType = "CPF";
  const meta: Partial<AihSnapshotMeta> = {
    tipoLabel: typeof d.tipoLabel === "string" ? d.tipoLabel : undefined,
    procLabel: typeof d.procLabel === "string" ? d.procLabel : undefined,
    requesterName: typeof d.requesterName === "string" ? d.requesterName : undefined,
    regulacaoType: typeof d.regulacaoType === "string" ? d.regulacaoType : undefined,
    emitidoEm: typeof d.emitidoEm === "string" ? d.emitidoEm : undefined,
  };
  // v1 so tinha 7 campos: a 2a via sai incompleta e a tela avisa.
  const completo = AIH_CAMPOS_TEXTO.every((k) => CAMPOS_OPCIONAIS.has(k) || k in d);
  return { form, meta, completo };
}
