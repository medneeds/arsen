/**
 * Água no Assistente de Terapia Nutricional (18/12/2026).
 *
 * O passo "Água" não sabia o que tinha sido decidido no passo de modalidade:
 * com enteral exclusiva ele seguia oferecendo "Água livre" (conceito oral, que
 * nem gerava linha nenhuma sem a modalidade oral) e a hidratação programada
 * abria em "VO livre demanda", 100 mL de 4/4h. Reabrindo sobre uma prescrição
 * existente, o estado antigo (oral) voltava junto.
 *
 * Esta função alinha a água à modalidade ao ENTRAR no passo, enquanto o médico
 * ainda não mexeu nele. Pura, sem React, para ser testada isoladamente.
 */

export const AGUA_PADRAO_VOLUME = "250";
export const AGUA_PADRAO_FRACAO = "6/6h"; // 250 mL x 4 = 1000 mL/24h

const VIAS_SONDA = ["sng", "sne", "sog", "soe", "gtt", "jtt"] as const;
export function ehViaSonda(route: string): boolean {
  return (VIAS_SONDA as readonly string[]).includes(route);
}

export interface OfertaAgua { route: string; volumePerOffering: string; fraction: string }

export interface AguaEstado<O extends OfertaAgua = OfertaAgua> {
  ofertaAtiva: boolean;      // hidratação programada
  aguaLivreOral: boolean;    // "Água livre" (só existe com dieta oral)
  oferta: O;
}

export interface AguaContexto {
  oral: boolean;
  enteral: boolean;
  viaEnteral: string;        // chave do passo Detalhes: sng, sne, sog, soe, gtt, jtt
}

export function alinharAguaAModalidade<O extends OfertaAgua>(e: AguaEstado<O>, ctx: AguaContexto): AguaEstado<O> {
  const enteralExclusiva = ctx.enteral && !ctx.oral;
  if (enteralExclusiva) {
    const via = (ehViaSonda(ctx.viaEnteral) ? ctx.viaEnteral : "sne") as O["route"];
    // Já vinha pela sonda (plano reaberto): preserva volume e frequência,
    // só acompanha a via escolhida agora. Vinha oral ou desligada: padrão.
    const jaSonda = e.ofertaAtiva && ehViaSonda(e.oferta.route);
    return {
      ofertaAtiva: true,
      aguaLivreOral: false,
      oferta: jaSonda
        ? { ...e.oferta, route: via }
        : { ...e.oferta, route: via, volumePerOffering: AGUA_PADRAO_VOLUME, fraction: AGUA_PADRAO_FRACAO },
    };
  }
  if (!ctx.oral && e.aguaLivreOral) {
    // Sem dieta oral a "Água livre" não gera linha: não pode aparecer marcada.
    return { ...e, aguaLivreOral: false };
  }
  return e;
}
