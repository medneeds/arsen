/**
 * Antecedentes da Passagem de Plantao lidos das evolucoes (24/12/2026). Puro:
 * a busca entra como funcao, para testar com dados sinteticos.
 *
 * Tres furos fechados aqui:
 *  1. Reabrir a folha ou trocar os pacientes: o estado pertence a uma CHAVE
 *     (lista de internacoes). Chave diferente da atual = "carregando", ja no
 *     primeiro desenho, antes de qualquer efeito rodar. Antes o "pronto"
 *     anterior valia por um instante e o Imprimir ficava liberado.
 *  2. Consulta que falha ou rejeita: vira "erro" (antes, a rejeicao deixava a
 *     folha em "carregando" para sempre).
 *  3. Limite de linhas: busca por internacao, PAGINADA. A regra le a rotina
 *     antes das complementares; um corte fixo (ex.: 40 mais recentes) deixava
 *     a rotina antiga de fora quando havia muitas vespertinas/noturnas/
 *     intercorrencias recentes, e a folha mostrava a complementar ou a HDA sem
 *     avisar. Agora pagina ate achar uma rotina com antecedentes ou esgotar a
 *     internacao; passar do teto de paginas vira "erro" declarado, nunca corte
 *     silencioso. Paginacao por CURSOR (data_hora, id), nao por offset: uma
 *     evolucao suspensa/apagada entre duas paginas deslocava o offset e podia
 *     pular justamente a rotina. Limite declarado: evolucao CRIADA depois da
 *     primeira pagina nao entra nesta leitura (equivale a ler um instante antes).
 *  4. Reabrir a folha com os mesmos pacientes: cada abertura e uma SESSAO; a
 *     chave inclui a sessao, entao o resultado da abertura anterior nunca vale
 *     na seguinte e a consulta sempre roda de novo.
 */
import { ehComplementar, extrairDaEvolucao, type Soap } from "./evolucaoFontes.ts";

export type StatusAntecedentes = "carregando" | "pronto" | "erro";

export interface EstadoAntecedentes {
  chave: string;
  status: StatusAntecedentes;
  mapa: Record<string, string[]>;
}

/** Linha como vem da consulta (so as chaves do soap necessarias). */
export interface LinhaEvolucao {
  id?: unknown;
  data_hora?: unknown;
  antecedentes?: unknown;
  tipo?: unknown;
  tipo_legado?: unknown;
  suspensa_em?: unknown;
}

export const TAMANHO_PAGINA = 40;
/** Teto de seguranca: 50 paginas = 2.000 evolucoes numa internacao. */
export const MAX_PAGINAS = 50;

export const chaveDosIds = (ids: string[]): string => [...ids].sort().join(",");

/** Chave da abertura atual: pacientes + numero da sessao. Sem pacientes: "". */
export const chaveDaSessao = (ids: string[], sessao: number): string =>
  ids.length ? `${chaveDosIds(ids)}#${sessao}` : "";

/** Estado visivel agora: se pertence a outra chave, ainda nao vale. */
export function estadoVisivel(estado: EstadoAntecedentes | null, chaveAtual: string): EstadoAntecedentes {
  if (chaveAtual === "") return { chave: "", status: "pronto", mapa: {} };
  if (!estado || estado.chave !== chaveAtual) return { chave: chaveAtual, status: "carregando", mapa: {} };
  return estado;
}

/** A folha so imprime com a consulta concluida (pronto ou erro declarado). */
export function podeImprimir(estado: EstadoAntecedentes, totalPacientes: number): boolean {
  return totalPacientes > 0 && estado.status !== "carregando";
}

const paraSoap = (r: LinhaEvolucao): Soap => ({
  antecedentes: r.antecedentes,
  __evolution_type: r.tipo,
  type: r.tipo_legado,
  __suspended_at: r.suspensa_em,
});

export function comorbidadesDasLinhas(linhas: LinhaEvolucao[]): string[] {
  return extrairDaEvolucao(linhas.map(paraSoap)).comorbidades;
}

/** Linha que ja decide a coluna: rotina/admissao, nao suspensa, com antecedentes. */
function decide(r: LinhaEvolucao): boolean {
  const s = paraSoap(r);
  if (s.__suspended_at || ehComplementar(s)) return false;
  return comorbidadesDasLinhas([r]).length > 0;
}

/** Posicao apos a ultima linha lida (ordem: data_hora desc, id desc). */
export interface Cursor { data_hora: string; id: string }

/** Proxima pagina: as `limite` linhas mais recentes ANTES do cursor (null = do topo). */
export type BuscaPorInternacao = (internacaoId: string, cursor: Cursor | null, limite: number) => Promise<{ data: LinhaEvolucao[] | null; error: unknown }>;

type ResultadoInternacao = { ok: true; linhas: LinhaEvolucao[] } | { ok: false };

/** Pagina ate a primeira rotina com antecedentes, o fim da internacao ou o teto. */
export async function linhasDaInternacao(id: string, buscar: BuscaPorInternacao): Promise<ResultadoInternacao> {
  const linhas: LinhaEvolucao[] = [];
  let cursor: Cursor | null = null;
  for (let p = 0; p < MAX_PAGINAS; p++) {
    const r = await buscar(id, cursor, TAMANHO_PAGINA);
    if (r.error || !Array.isArray(r.data)) return { ok: false };
    linhas.push(...r.data);
    if (r.data.some(decide)) return { ok: true, linhas };
    if (r.data.length < TAMANHO_PAGINA) return { ok: true, linhas };
    const ult = r.data[r.data.length - 1];
    if (typeof ult.data_hora !== "string" || typeof ult.id !== "string") return { ok: false }; // sem cursor confiavel
    cursor = { data_hora: ult.data_hora, id: ult.id };
  }
  return { ok: false }; // teto atingido: nao da para garantir a fonte certa
}

/**
 * Busca todas as internacoes em paralelo. Qualquer falha (erro devolvido ou
 * promessa rejeitada) torna o resultado "erro": a folha usa o campo antigo e
 * avisa, em vez de misturar fontes sem dizer.
 */
export async function carregarAntecedentes(ids: string[], buscar: BuscaPorInternacao, chave: string = chaveDosIds(ids)): Promise<EstadoAntecedentes> {
  if (ids.length === 0) return { chave, status: "pronto", mapa: {} };
  try {
    const resultados = await Promise.all(ids.map(async (id) => ({ id, r: await linhasDaInternacao(id, buscar) })));
    const mapa: Record<string, string[]> = {};
    for (const { id, r } of resultados) {
      if (!r.ok) return { chave, status: "erro", mapa: {} };
      const c = comorbidadesDasLinhas(r.linhas);
      if (c.length) mapa[id] = c;
    }
    return { chave, status: "pronto", mapa };
  } catch {
    return { chave, status: "erro", mapa: {} };
  }
}
