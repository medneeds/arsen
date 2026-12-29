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
 * ainda não mexeu nele. Vale nos dois sentidos: enteral exclusiva liga a água
 * pela sonda; oral exclusiva tira a água da sonda (23/12/2026). Pura, sem React, para ser testada isoladamente.
 */

import { dosesNaJanela, parseFrequencia } from "./aprazamentoHmdm.ts";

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
  const oralExclusiva = ctx.oral && !ctx.enteral;
  if (oralExclusiva && e.ofertaAtiva && ehViaSonda(e.oferta.route)) {
    // Dieta oral exclusiva (23/12/2026): sem sonda prescrita, a hidratacao
    // programada nao pode seguir marcada pela SNE/GTT. Antes so a enteral era
    // alinhada e, ao trocar para oral, a agua pela sonda ficava. Volta ao
    // padrao oral: agua livre marcada, programada desligada e, se o medico
    // religar, ja aberta em VO (volume e frequencia preservados).
    return {
      ofertaAtiva: false,
      aguaLivreOral: true,
      oferta: { ...e.oferta, route: "vo_livre" as O["route"] },
    };
  }
  if (!ctx.oral && e.aguaLivreOral) {
    // Sem dieta oral a "Água livre" não gera linha: não pode aparecer marcada.
    return { ...e, aguaLivreOral: false };
  }
  return e;
}

/**
 * Frequencias da agua: a MESMA lista no assistente e no card da prescricao
 * (29/12/2026). Antes o card tinha texto livre e o aprazamento dependia de
 * interpretar o que fosse digitado.
 */
export const AGUA_FREQUENCIAS = [
  "Livre demanda",
  "Após cada dieta",
  "Antes de cada medicação",
  "Após cada medicação",
  "1/1h",
  "2/2h",
  "3/3h",
  "4/4h",
  "6/6h",
  "8/8h",
] as const;

/** Opcoes do seletor: a lista padrao e, se o item ja tinha um texto proprio, ele tambem (nao some). */
export function opcoesFrequenciaAgua(atual?: string | null): string[] {
  const lista: string[] = [...AGUA_FREQUENCIAS];
  const a = (atual ?? "").trim();
  return a && !lista.includes(a) ? [a, ...lista] : lista;
}

function volumeMl(v?: string | null): number | null {
  const s = (v ?? "").trim().replace(/\s*mL\s*$/i, "").replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Total em 24h = volume por oferta x ofertas no dia, com a MESMA leitura de
 * frequencia do aprazamento (parseFrequencia). null quando nao ha como prever:
 * livre demanda, apos dieta/medicacao, S/N, volume vazio.
 */
export function totalAgua24h(volume?: string | null, frequencia?: string | null): number | null {
  const vol = volumeMl(volume);
  if (vol === null) return null;
  const f = parseFrequencia(frequencia ?? "");
  if (!((f.tipo === "intervalo" || f.tipo === "vezes_dia") && !f.sn)) return null;
  const doses = dosesNaJanela(f);
  return doses > 0 ? Math.round(vol * doses * 10) / 10 : null;
}

const RE_TOTAL_ORIENTACAO = /Total estimado\s*[\d.,]+\s*mL\/24h|Volume conforme demanda/;

export interface AguaCampos { nutWaterVolPerAdmin?: string; nutWaterFreq?: string; nutVolDay?: string; guidance?: string }

/**
 * Depois que o medico muda volume ou frequencia da agua no card da prescricao:
 *  - Meta/24h acompanha (volume x ofertas) quando a frequencia e periodica;
 *    sem frequencia periodica a meta continua a do medico;
 *  - o trecho de total da orientacao do assistente e refeito (o resto do
 *    texto, escrito pelo assistente, fica). As Recomendacoes do medico nao
 *    sao tocadas.
 */
export function sincronizarAguaEditada<T extends AguaCampos>(item: T): T {
  const total = totalAgua24h(item.nutWaterVolPerAdmin, item.nutWaterFreq);
  const next = { ...item };
  if (total !== null) next.nutVolDay = String(total);
  if (item.guidance && RE_TOTAL_ORIENTACAO.test(item.guidance)) {
    next.guidance = item.guidance.replace(RE_TOTAL_ORIENTACAO, total !== null ? `Total estimado ${total}mL/24h` : "Volume conforme demanda");
  }
  return next;
}
