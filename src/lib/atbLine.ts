// ════════════════════════════════════════════════════════════════════════
// GUIA ATB — linha de acompanhamento (fonte única)
// ════════════════════════════════════════════════════════════════════════
// Extraída de PrescricaoPage em 21/07/2026 (auditoria do gestor): o impresso
// principal mostrava "Sítio: X · D3/7 — hoje (início ..., previsão ...)" mas
// o impresso da Prescrição Extra NÃO mostrava NADA do guia ATB. Fonte única
// usada por ambos.
//
// 14/12/2026: contas (dia de terapia, término) passam a vir de atbCurso.ts,
// em data civil de Fortaleza. E a data de referência deixa de ser sempre
// "hoje": no impresso, o D é o do dia em que o item foi validado — reimprimir
// amanhã a prescrição de hoje não pode trocar D3 por D4 no papel.

import { dataBR, dataCivil, dataTermino, diaDeTerapia, duracaoDias } from "./atbCurso.ts";

export interface AtbLineFields {
  atbStartDate?: string;   // YYYY-MM-DD
  atbPlannedDays?: string; // ex: "7"
  atbInfectionSite?: string;
  validatedAt?: string;
  validated?: boolean;
}

export interface AtbLineOpts {
  /** Data de referência do D. Padrão: hoje (Fortaleza). */
  ref?: Date | string;
  /** Impresso: usa a data de validação do item como referência, quando houver. */
  usarValidacao?: boolean;
}

function referencia(item: AtbLineFields, opts?: AtbLineOpts): string {
  if (opts?.ref !== undefined) {
    return opts.ref instanceof Date ? dataCivil(opts.ref) : opts.ref.slice(0, 10);
  }
  if (opts?.usarValidacao && item.validated && item.validatedAt) {
    const v = new Date(item.validatedAt);
    if (!Number.isNaN(v.getTime())) return dataCivil(v);
  }
  return dataCivil(new Date());
}

/** "D3/7 — 21/07/2026 (início 19/07/2026, previsão 25/07/2026)" ou null. */
export function buildAtbDayLine(item: AtbLineFields, opts?: AtbLineOpts): string | null {
  if (!item.atbStartDate) return null;
  const ref = referencia(item, opts);
  const dia = diaDeTerapia(item.atbStartDate, ref);
  if (dia === null) return null;
  const n = duracaoDias(item.atbPlannedDays);
  const fim = dataTermino(item.atbStartDate, n);
  const inicio = dataBR(item.atbStartDate);
  if (dia < 1) {
    return `Início previsto ${inicio}${n ? ` (${n} dias, previsão ${dataBR(fim)})` : ''}`;
  }
  // Ultimo dia (25/12/2026): sai marcado no impresso para a enfermagem saber.
  const ultimo = n && dia === n ? ' · ÚLTIMO DIA' : '';
  return `D${dia}${n ? `/${n}` : ''} — ${dataBR(ref)} (início ${inicio}, previsão ${fim ? dataBR(fim) : '—'})${ultimo}`;
}

/** Partes da linha ATB (sítio + dia de terapia) — vazio quando nada preenchido. */
export function buildAtbLineParts(item: AtbLineFields, opts?: AtbLineOpts): string[] {
  return [
    item.atbInfectionSite ? `Sítio: ${item.atbInfectionSite}` : null,
    buildAtbDayLine(item, opts),
  ].filter((p): p is string => !!p);
}
