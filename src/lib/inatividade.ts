/**
 * Logout por inatividade compartilhado entre abas (21/12/2026).
 *
 * Cada aba tem o proprio cronometro, mas a sessao (localStorage) e uma so.
 * Antes, uma aba parada encerrava a sessao de todas, inclusive da aba onde o
 * medico estava digitando a evolucao. A regra aqui: so encerra se NENHUMA aba
 * teve atividade dentro da janela.
 */

/** Ultima atividade conhecida: a desta aba ou a gravada por qualquer aba. */
export function ultimaAtividade(local: number, compartilhada: string | null | undefined): number {
  const outra = Number(compartilhada);
  return Number.isFinite(outra) && outra > local ? outra : local;
}

/**
 * Quanto falta para encerrar, em ms. Zero ou menos = encerrar agora.
 * Data futura (relogio de outra aba adiantado) conta como atividade agora.
 */
export function restanteParaEncerrar(ultima: number, agora: number, limiteMs: number): number {
  const decorrido = Math.max(0, agora - ultima);
  return limiteMs - decorrido;
}
