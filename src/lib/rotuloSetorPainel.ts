/**
 * Rotulo do setor para os documentos do Painel Clinico (Passagem de Plantao e
 * Round do setor). O filtro de setor guarda a CHAVE de cor do setor ("red",
 * "yellow", "blue", "outside", "ucc"); antes ela era passada crua como titulo
 * e a folha saia "Passagem de plantao — blue" (24/12/2026). Puro, testavel.
 */
const ROTULO_POR_CHAVE: Record<string, string> = {
  red: "UTI 1", yellow: "UTI 2", blue: "UCI 1", outside: "UCI 2", ucc: "UCC",
};

export function rotuloSetorDoFiltro(filtro: string | null | undefined): string {
  const f = (filtro ?? "").trim();
  if (!f || f === "all") return "Todos os setores";
  return ROTULO_POR_CHAVE[f] ?? f;
}
