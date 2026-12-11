/**
 * Pareceres: fila por especialidade e resposta no sistema.
 *
 * Um pedido de parecer (solicitacoes_exame, categoria 'parecer') pode citar mais
 * de uma especialidade em `itens` ([{name}]). Cada especialidade responde a sua
 * parte; as respostas ficam em resultado_dados.pareceres[chave], e o pedido so
 * vira 'concluido' quando todas as especialidades citadas responderam (antes
 * disso fica 'em_andamento'). resultado_texto recebe o consolidado legivel, que
 * a tela de requisicoes e a 2a via ja exibem.
 *
 * A resposta no papel continua valendo: a guia impressa traz a resposta do
 * sistema quando existe e o quadro pautado em branco para o que falta.
 *
 * Pura (sem supabase): testada em src/tests/parecer-resposta.test.ts.
 */
import { canonizarEspecialidade, normalizarTexto } from "./especialidades.ts";

export interface RespostaParecer {
  especialidade: string;
  texto: string;
  por_id: string | null;
  por_nome: string;
  por_conselho: string | null;
  /** ISO */
  em: string;
}

export interface EspecialidadePedida {
  /** texto como foi pedido */
  original: string;
  /** nome canonico, ou null se a grafia nao for reconhecida */
  canonica: string | null;
  /** chave estavel da resposta: canonica, ou o texto normalizado */
  chave: string;
}

export interface PedidoParecer {
  id: string;
  itens: unknown;
  status: string;
  prioridade?: string | null;
  criado_em: string;
  resultado_dados?: unknown;
}

export const DIAS_FILA_PADRAO = 7;

function nomeDoItem(it: unknown): string {
  if (typeof it === "string") return it;
  if (it && typeof it === "object" && typeof (it as { name?: unknown }).name === "string") {
    return (it as { name: string }).name;
  }
  return "";
}

export function chaveEspecialidade(texto: string): string {
  return canonizarEspecialidade(texto) ?? normalizarTexto(texto);
}

/** Especialidades citadas no pedido, sem repeticao (pela chave). */
export function especialidadesDoPedido(itens: unknown): EspecialidadePedida[] {
  if (!Array.isArray(itens)) return [];
  const vistas = new Set<string>();
  const out: EspecialidadePedida[] = [];
  for (const it of itens) {
    const original = nomeDoItem(it).trim();
    if (!original) continue;
    const chave = chaveEspecialidade(original);
    if (!chave || vistas.has(chave)) continue;
    vistas.add(chave);
    out.push({ original, canonica: canonizarEspecialidade(original), chave });
  }
  return out;
}

function ehResposta(v: unknown): v is RespostaParecer {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return typeof r.texto === "string" && r.texto.trim() !== "" && typeof r.em === "string";
}

/** Respostas ja gravadas, por chave de especialidade. */
export function respostasDoPedido(resultadoDados: unknown): Record<string, RespostaParecer> {
  const pareceres =
    resultadoDados && typeof resultadoDados === "object"
      ? (resultadoDados as { pareceres?: unknown }).pareceres
      : null;
  if (!pareceres || typeof pareceres !== "object") return {};
  const out: Record<string, RespostaParecer> = {};
  for (const [k, v] of Object.entries(pareceres as Record<string, unknown>)) {
    if (ehResposta(v)) out[k] = v;
  }
  return out;
}

function dataHoraBR(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Linha de autoria: "Dr. Fulano · CRM 123 · 11/12/2026 10:30". */
export function autoriaResposta(r: RespostaParecer): string {
  return [r.por_nome, r.por_conselho ? `CRM ${r.por_conselho}` : "", dataHoraBR(r.em)]
    .filter(Boolean)
    .join(" · ");
}

/** Texto consolidado (resultado_texto), na ordem das especialidades do pedido. */
export function textoConsolidado(itens: unknown, respostas: Record<string, RespostaParecer>): string | null {
  const partes: string[] = [];
  for (const e of especialidadesDoPedido(itens)) {
    const r = respostas[e.chave];
    if (!r) continue;
    partes.push(`${r.especialidade} (${autoriaResposta(r)}):\n${r.texto.trim()}`);
  }
  return partes.length ? partes.join("\n\n") : null;
}

export interface AtualizacaoResposta {
  status: "em_andamento" | "concluido";
  resultado_texto: string | null;
  resultado_dados: Record<string, unknown>;
  /** true quando todas as especialidades citadas ficam respondidas */
  completo: boolean;
}

/**
 * Aplica a resposta de UMA especialidade sobre o estado atual do pedido.
 * Preserva as outras chaves de resultado_dados e as respostas das outras
 * especialidades. Lanca erro se a especialidade nao estiver no pedido ou se o
 * texto estiver vazio — quem chama mostra a mensagem.
 */
export function aplicarResposta(
  pedido: Pick<PedidoParecer, "itens" | "resultado_dados">,
  chave: string,
  resposta: Omit<RespostaParecer, "especialidade">,
): AtualizacaoResposta {
  const pedidas = especialidadesDoPedido(pedido.itens);
  const alvo = pedidas.find((e) => e.chave === chave);
  if (!alvo) throw new Error("Especialidade não consta neste pedido de parecer.");
  if (!resposta.texto || !resposta.texto.trim()) throw new Error("Escreva a resposta do parecer.");

  const base =
    pedido.resultado_dados && typeof pedido.resultado_dados === "object" && !Array.isArray(pedido.resultado_dados)
      ? { ...(pedido.resultado_dados as Record<string, unknown>) }
      : {};
  const anteriores = respostasDoPedido(base);
  const nova: RespostaParecer = {
    ...resposta,
    texto: resposta.texto.trim(),
    especialidade: alvo.canonica ?? alvo.original,
  };
  const respostas = { ...anteriores, [chave]: nova };
  const completo = pedidas.every((e) => !!respostas[e.chave]);
  return {
    status: completo ? "concluido" : "em_andamento",
    resultado_texto: textoConsolidado(pedido.itens, respostas),
    resultado_dados: { ...base, pareceres: respostas },
    completo,
  };
}

/**
 * Especialidades deste pedido que cabem a quem tem `minhas` e ainda nao foram
 * respondidas.
 */
export function pendentesParaMim(pedido: Pick<PedidoParecer, "itens" | "resultado_dados">, minhas: string[]): EspecialidadePedida[] {
  const minhasChaves = new Set(minhas.map(chaveEspecialidade).filter(Boolean));
  const respondidas = respostasDoPedido(pedido.resultado_dados);
  return especialidadesDoPedido(pedido.itens).filter((e) => minhasChaves.has(e.chave) && !respondidas[e.chave]);
}

/**
 * O pedido entra na fila de quem tem `minhas`?
 * - status pendente ou em_andamento;
 * - criado nos ultimos `dias` (padrao 7; decisao da Direcao Clinica para a fila
 *   nao nascer com os pedidos antigos, que foram resolvidos no papel);
 * - ha especialidade minha ainda sem resposta.
 */
export function pedidoNaMinhaFila(
  pedido: PedidoParecer,
  minhas: string[],
  agora: Date,
  dias = DIAS_FILA_PADRAO,
): boolean {
  if (pedido.status !== "pendente" && pedido.status !== "em_andamento") return false;
  const criado = new Date(pedido.criado_em).getTime();
  if (Number.isNaN(criado)) return false;
  if (criado < agora.getTime() - dias * 24 * 60 * 60 * 1000) return false;
  return pendentesParaMim(pedido, minhas).length > 0;
}

/** Urgente primeiro; dentro da mesma prioridade, o mais antigo primeiro. */
export function ordenarFila<T extends Pick<PedidoParecer, "prioridade" | "criado_em">>(pedidos: T[]): T[] {
  const peso = (p?: string | null) => (p === "urgente" ? 0 : 1);
  return [...pedidos].sort(
    (a, b) => peso(a.prioridade) - peso(b.prioridade) || a.criado_em.localeCompare(b.criado_em),
  );
}

/** Inicio da janela da fila, para filtrar no servidor (criado_em >= isso). */
export function inicioDaJanela(agora: Date, dias = DIAS_FILA_PADRAO): string {
  return new Date(agora.getTime() - dias * 24 * 60 * 60 * 1000).toISOString();
}
