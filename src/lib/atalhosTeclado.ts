/**
 * Atalhos globais de teclado x campos de texto. Puro, testavel via tsx.
 *
 * ARS-03: o atalho da sidebar (Ctrl/Cmd+B) ouvia o window inteiro. No editor
 * rico da evolucao/admissao o Ctrl+B aplica o negrito, mas o evento sobe ate o
 * window e a sidebar abria/fechava junto; em input/textarea ela abria no lugar.
 * Regra: atalho global nao dispara com o foco em campo editavel nem quando
 * outro componente ja tratou a tecla (defaultPrevented).
 */
export interface AlvoTeclado {
  tagName?: string;
  isContentEditable?: boolean;
  closest?: (seletor: string) => unknown;
}

const TAGS_EDITAVEIS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function ehCampoEditavel(alvo: AlvoTeclado | null | undefined): boolean {
  if (!alvo) return false;
  if (alvo.tagName && TAGS_EDITAVEIS.has(alvo.tagName.toUpperCase())) return true;
  if (alvo.isContentEditable) return true;
  // contenteditable aninhado (ex.: span dentro do editor) e role=textbox
  if (typeof alvo.closest === "function") {
    try { return !!alvo.closest('[contenteditable=""],[contenteditable="true"],[role="textbox"]'); } catch { return false; }
  }
  return false;
}

export function deveIgnorarAtalhoGlobal(e: { target: unknown; defaultPrevented?: boolean }): boolean {
  return !!e.defaultPrevented || ehCampoEditavel(e.target as AlvoTeclado | null);
}
