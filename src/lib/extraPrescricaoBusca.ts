/**
 * Prescricao extra com busca unificada (ARS-02). Puro, testavel via tsx.
 *
 * Antes: o tipo escolhido no seletor (ExtraPrescriptionChooserDialog) FILTRAVA o
 * catalogo do dialogo inteiro — escolhida "Medicacao Geral", nao havia como
 * buscar hidratacao, nutricao, inalacao ou cuidados sem fechar e recomecar.
 * Agora: um campo so busca em todos os tipos; o tipo escolhido so define qual
 * grupo vem primeiro. O detalhamento de cada item continua nas fontes unicas de
 * cada tipo (buildPrepSegments, buildNutritionParts, buildHydrationLine,
 * assembleInhalationInstruction) — nada daqui monta texto clinico.
 */

export interface ItemComCategoria { category: string }

export interface GrupoBusca<T> { categoria: string; itens: T[] }

/**
 * Agrupa os resultados da busca por categoria, preservando a ordem de
 * relevancia dentro de cada grupo. Ordem dos grupos: a categoria priorizada
 * primeiro, depois a ordem do primeiro resultado de cada grupo (relevancia).
 */
export function agruparPorCategoria<T extends ItemComCategoria>(resultados: T[], prioridade?: string | null): GrupoBusca<T>[] {
  const grupos = new Map<string, T[]>();
  for (const r of resultados) {
    const k = r.category || "medication";
    if (!grupos.has(k)) grupos.set(k, []);
    (grupos.get(k) as T[]).push(r);
  }
  const lista = [...grupos.entries()].map(([categoria, itens]) => ({ categoria, itens }));
  if (prioridade && prioridade !== "all") {
    const i = lista.findIndex((g) => g.categoria === prioridade);
    if (i > 0) lista.unshift(...lista.splice(i, 1));
  }
  return lista;
}

/**
 * Rotulo "Tipo" do impresso da extra: o tipo dos itens quando todos sao do
 * mesmo tipo; undefined quando ha tipos diferentes (o impresso mostra "Itens
 * avulsos do plantao"). Antes o rotulo vinha do seletor e podia dizer
 * "Medicacao Geral" num anexo com hidratacao.
 */
export function rotuloTipoExtra<I extends ItemComCategoria>(itens: I[], rotuloDe: (cat: string) => string | undefined): string | undefined {
  const cats = new Set(itens.map((i) => i.category || "medication"));
  if (cats.size !== 1) return undefined;
  return rotuloDe([...cats][0]);
}

/** Fluxos especializados que abrem depois de adicionar a extra, pelo tipo dos ITENS adicionados. */
export function fluxosAposAdicionar(itens: ItemComCategoria[]): { guiaAntimicrobiano: boolean; formularioAltaVigilancia: boolean } {
  return {
    guiaAntimicrobiano: itens.some((i) => i.category === "antimicrobial"),
    formularioAltaVigilancia: itens.some((i) => i.category === "high_alert"),
  };
}
