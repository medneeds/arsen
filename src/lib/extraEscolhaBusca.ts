/**
 * Busca direto no seletor da prescricao extra (ExtraPrescriptionChooserDialog).
 * Puro, testavel via tsx.
 *
 * O seletor NAO prescreve: ele so decide qual fluxo da extra abrir. Escolhido um
 * resultado, o seletor repassa a categoria do fluxo e o item para o
 * ExtraPrescriptionDialog, que o adiciona pelo mesmo caminho da busca dele
 * (addFromAutocomplete). As salvaguardas (Guia ATM, formulario de Alta
 * Vigilancia) continuam disparando no "Confirmar" da extra.
 *
 * A busca reaproveita o fuzzySearch usado pelo MedicationAutocomplete da extra,
 * sobre o mesmo catalogo (UNIFIED_CATALOG) — nao ha segunda lista.
 */
import { fuzzySearch } from "./fuzzySearch.ts";
import type { PrescriptionCategory } from "../data/medicationsDatabase.ts";

export type FluxoExtra = PrescriptionCategory | "all";

const CATEGORIAS_CONHECIDAS: ReadonlySet<string> = new Set<PrescriptionCategory>([
  "nutrition", "hydration", "replacement", "medication", "antimicrobial",
  "high_alert", "inhalation", "hemotherapy", "care", "nonstandard",
]);

export interface ItemBuscavel {
  id: string;
  name: string;
  presentation?: string;
  aliases?: string[];
  category?: string | null;
  highAlert?: boolean | null;
}

/**
 * Resultados da busca do seletor. Termo vazio (ou so espacos) nao lista nada:
 * o fuzzySearch devolveria o comeco do catalogo, o que aqui seria ruido.
 * Acento e maiusculas sao ignorados pelo fuzzySearch (normalizeSearch).
 */
export function buscarNoSeletorExtra<T extends ItemBuscavel>(termo: string, catalogo: T[], limite = 8): T[] {
  if (!termo || !termo.trim()) return [];
  return fuzzySearch(termo, catalogo, () => 0, limite);
}

/**
 * Fluxo da extra para um item escolhido na busca do seletor — o mesmo que o
 * card correspondente abriria.
 *
 * Ordem, do mais restritivo para o menos:
 *  1. antimicrobiano -> 'antimicrobial' (Guia ATM ao confirmar);
 *  2. MAV (categoria high_alert OU flag highAlert do catalogo) -> 'high_alert'
 *     (formulario de Alta Vigilancia ao confirmar). A flag conta porque ha MAV
 *     catalogado em outra categoria; pelo card "Alta Vigilancia" o formulario
 *     abriria, entao pela busca tambem abre;
 *  3. categoria conhecida -> ela mesma;
 *  4. sem categoria ou categoria desconhecida -> 'all' (busca completa).
 *
 * Antimicrobiano que tambem e MAV fica em 'antimicrobial', a mesma prioridade
 * do roteamento depois de confirmar a extra (Guia ATM antes do formulario MAV).
 */
export function fluxoDoItemEscolhido(item: Pick<ItemBuscavel, "category" | "highAlert"> | null | undefined): FluxoExtra {
  if (!item) return "all";
  const cat = (item.category || "").trim();
  if (cat === "antimicrobial") return "antimicrobial";
  if (cat === "high_alert" || item.highAlert === true) return "high_alert";
  if (CATEGORIAS_CONHECIDAS.has(cat)) return cat as PrescriptionCategory;
  return "all";
}
