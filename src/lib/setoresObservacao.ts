/**
 * Linha "Setores: ..." das observacoes da requisicao de hemocomponente
 * (24/12/2026). O dialogo gravava as CHAVES dos setores ("yellow", "blue") e a
 * guia/Ver Detalhes exibia "Setores: yellow". Puro, testavel.
 *
 * - linhaSetores (GRAVACAO, casos novos): grava o rotulo da caixa que o medico
 *   marcou na propria solicitacao (o mapa vem das opcoes exibidas no dialogo).
 * - marcarSetoresNaoResolvidos (EXIBICAO de registros antigos): NAO traduz. O
 *   mapeamento cor -> setor pode ter mudado desde a gravacao e os registros
 *   antigos nao guardam o rotulo da epoca (conferido no banco de teste: 0 de
 *   147 tem rotulo no snapshot). Sem evidencia confiavel, mostra a chave
 *   original intacta e avisa que ela nao foi resolvida. Nada e gravado.
 */
export const AVISO_NAO_RESOLVIDO = "(código de setor gravado; nome não resolvido)";

/** Rotulo exibido na opcao marcada; sem opcao correspondente, a chave fica como esta. */
export function linhaSetores(chaves: string[] | null | undefined, rotuloDaOpcao: Record<string, string>): string | null {
  const nomes = (chaves ?? []).map((k) => (k ?? "").trim()).filter(Boolean).map((k) => rotuloDaOpcao[k]?.trim() || k);
  return nomes.length ? `Setores: ${nomes.join(", ")}` : null;
}

/** Chave tecnica (minusculas, digitos e _), nunca um nome legivel como "UTI 2". */
export const pareceChave = (s: string): boolean => /^[a-z][a-z0-9_]*$/.test(s.trim());

export function marcarSetoresNaoResolvidos(obs: string | null | undefined): string | null | undefined {
  if (!obs) return obs;
  return obs.replace(/^(Setores:[ \t]*)(.+)$/gm, (linha, _pre: string, lista: string) => {
    if (lista.includes(AVISO_NAO_RESOLVIDO)) return linha; // idempotente
    const partes = lista.split(",").map((p) => p.trim()).filter(Boolean);
    return partes.some(pareceChave) ? `${linha.trimEnd()} ${AVISO_NAO_RESOLVIDO}` : linha;
  });
}
