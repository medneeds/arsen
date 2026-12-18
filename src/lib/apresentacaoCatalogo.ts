/**
 * Rotulo da apresentacao do catalogo (18/12/2026).
 *
 * Dois defeitos chegavam ao item, a tela e ao impresso:
 *   1. "Outro"/"Outra": 47 apresentacoes do banco tem forma "Outro" (e via
 *      "Outra"), e o rotulo saia "667MG — Outro"; a via padrao do item
 *      nascia "Outra".
 *   2. Via no texto: quando um farmaco tinha duas apresentacoes de mesma
 *      forma e concentracao, o rotulo ganhava "(EV)" — mesmo quando as duas
 *      tinham a MESMA via (linha duplicada, ex.: Ondansetrona). O seletor ja
 *      mostra a via num selo proprio, entao o sufixo so repetia a via.
 *
 * Funcoes puras: o catalogo usa as duas primeiras ao montar a entrada; os
 * formatadores de exibicao (tela e impresso) usam limparApresentacao para
 * itens JA salvos com esses textos.
 */

const FORMA_SEM_SENTIDO = /^(outr[oa]s?|n\/?a|-|—)$/i;

export function rotuloApresentacao(forma?: string | null, concentracao?: string | null): string {
  const f = (forma || '').trim();
  const c = (concentracao || '').trim();
  const fOk = f && !FORMA_SEM_SENTIDO.test(f) ? f : '';
  const cOk = c && !FORMA_SEM_SENTIDO.test(c) ? c : '';
  if (fOk && cOk) return `${cOk} — ${fOk}`;
  return fOk || cOk || 'Apresentação padrão';
}

/** Via do catalogo utilizavel como padrao do item; "Outra" vira vazio (o medico escolhe). */
export function viaDoCatalogo(via?: string | null): string {
  const v = (via || '').trim();
  return v && !FORMA_SEM_SENTIDO.test(v) ? v : '';
}

const VIAS_SUFIXO = '(?:EV|IV|IM|SC|VO|SL|VR|INAL|Retal|T[óo]pica|Inalat[óo]ria|Subcut[âa]nea|Intravenosa|Endovenosa|Intramuscular|Oral|Sublingual|Oft[áa]lmica|Outra)';
const RE_SUFIXO_VIA = new RegExp(`\\s*\\(${VIAS_SUFIXO}\\)\\s*$`, 'i');
const RE_OUTRO = /\s*[—–-]\s*outr[oa]\s*$/i;

/** Remove "— Outro" e o sufixo "(EV)" de apresentacoes ja gravadas. */
export function limparApresentacao(apresentacao?: string | null): string {
  if (!apresentacao) return '';
  let s = String(apresentacao);
  for (let i = 0; i < 2; i++) s = s.replace(RE_SUFIXO_VIA, '').replace(RE_OUTRO, '');
  s = s.trim();
  return /^outr[oa]$/i.test(s) ? '' : s;
}
