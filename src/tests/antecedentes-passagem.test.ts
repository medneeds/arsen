/**
 * Passagem de Plantao: antecedentes das evolucoes sem condicao de corrida
 * (24/12/2026). Dados 100% sinteticos. Rodar: npx tsx src/tests/antecedentes-passagem.test.ts
 */
import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  carregarAntecedentes, chaveDaSessao, chaveDosIds, comorbidadesDasLinhas, estadoVisivel, linhasDaInternacao,
  podeImprimir, MAX_PAGINAS, TAMANHO_PAGINA,
  type BuscaPorInternacao, type Cursor, type LinhaEvolucao,
} from "../lib/antecedentesPassagem.ts";

const rotina = (ant: string): LinhaEvolucao => ({ antecedentes: ant, tipo: "soap" });
const BASE: Record<string, LinhaEvolucao[]> = {
  "int-teste-a": [rotina("HAS\nDM2")],
  "int-teste-b": [{ antecedentes: "Asma", tipo: "intercurrence" }, rotina("DPOC")],
  "int-teste-c": [],
};
/** Da id e data_hora sinteticos (mais recente primeiro), como o banco devolve. */
function comChaves(lista: LinhaEvolucao[], prefixo = "e"): LinhaEvolucao[] {
  const t0 = Date.UTC(2026, 11, 24, 12);
  return lista.map((r, i) => ({ ...r, id: r.id ?? `${prefixo}-${String(99999 - i).padStart(5, "0")}`, data_hora: r.data_hora ?? new Date(t0 - i * 3600_000).toISOString() }));
}
const antes = (r: LinhaEvolucao, c: Cursor) =>
  (r.data_hora as string) < c.data_hora || ((r.data_hora as string) === c.data_hora && (r.id as string) < c.id);

/** Fonte por cursor sobre listas sinteticas (simula o .or/.order/.limit do dialogo). */
function paginada(dados: Record<string, LinhaEvolucao[]>, log: string[] = []): BuscaPorInternacao {
  const comIds: Record<string, LinhaEvolucao[]> = {};
  for (const [k, v] of Object.entries(dados)) comIds[k] = comChaves(v, k);
  return async (id, cursor, limite) => {
    log.push(`${id}:${cursor ? "cursor" : "topo"}`);
    const base = comIds[id] ?? [];
    return { data: (cursor ? base.filter((r) => antes(r, cursor)) : base).slice(0, limite), error: null };
  };
}
const fake = (dados = BASE): BuscaPorInternacao => paginada(dados);
const comp = (ant: string, tipo = "vespertina"): LinhaEvolucao => ({ antecedentes: ant, tipo });

test("caminho feliz: rotina primeiro, sem antecedente fica fora do mapa", async () => {
  const r = await carregarAntecedentes(["int-teste-a", "int-teste-b", "int-teste-c"], fake());
  assert.strictEqual(r.status, "pronto");
  assert.deepStrictEqual(r.mapa["int-teste-a"], ["HAS", "DM2"]);
  assert.deepStrictEqual(r.mapa["int-teste-b"], ["DPOC"], "rotina antes da intercorrencia");
  assert.ok(!("int-teste-c" in r.mapa));
});

test("primeiro desenho: sem estado = carregando e Imprimir bloqueado", () => {
  const e = estadoVisivel(null, chaveDosIds(["int-teste-a"]));
  assert.strictEqual(e.status, "carregando");
  assert.strictEqual(podeImprimir(e, 1), false);
});

test("troca de pacientes antes do efeito: pronto anterior NAO vale", async () => {
  const anterior = await carregarAntecedentes(["int-teste-a"], fake());
  assert.strictEqual(anterior.status, "pronto");
  const visivel = estadoVisivel(anterior, chaveDosIds(["int-teste-a", "int-teste-b"]));
  assert.strictEqual(visivel.status, "carregando");
  assert.deepStrictEqual(visivel.mapa, {}, "nada do mapa anterior aparece");
  assert.strictEqual(podeImprimir(visivel, 2), false);
});

test("reabertura (estado descartado ao fechar): volta a carregando", () => {
  assert.strictEqual(estadoVisivel(null, chaveDosIds(["int-teste-a"])).status, "carregando");
});

test("mesma lista em outra ordem: mesma chave, estado vale", async () => {
  const r = await carregarAntecedentes(["int-teste-b", "int-teste-a"], fake());
  const v = estadoVisivel(r, chaveDosIds(["int-teste-a", "int-teste-b"]));
  assert.strictEqual(v.status, "pronto");
  assert.strictEqual(podeImprimir(v, 2), true);
});

test("resposta atrasada da lista antiga nao contamina a nova", async () => {
  let soltar!: () => void;
  const lenta: BuscaPorInternacao = (id) => new Promise((res) => { soltar = () => res({ data: BASE[id] ?? [], error: null }); });
  const p = carregarAntecedentes(["int-teste-a"], lenta);
  soltar();
  const velho = await p;
  assert.strictEqual(estadoVisivel(velho, chaveDosIds(["int-teste-b"])).status, "carregando");
});

test("consulta devolve erro: status erro, mapa vazio, impressao permitida com aviso", async () => {
  const r = await carregarAntecedentes(["int-teste-a", "int-teste-b"], async (id) =>
    id === "int-teste-b" ? { data: null, error: { message: "falha sintetica" } } : { data: BASE[id], error: null });
  assert.strictEqual(r.status, "erro");
  assert.deepStrictEqual(r.mapa, {}, "nao mistura fontes");
  assert.strictEqual(podeImprimir(r, 2), true);
});

test("consulta rejeita (excecao): erro, nunca fica carregando para sempre", async () => {
  const r = await carregarAntecedentes(["int-teste-a"], async () => { throw new Error("rede sintetica"); });
  assert.strictEqual(r.status, "erro");
});

test("data nao-lista: erro", async () => {
  const r = await carregarAntecedentes(["int-teste-a"], async () => ({ data: null, error: null }));
  assert.strictEqual(r.status, "erro");
});

test("sem pacientes: pronto, mas nada a imprimir", async () => {
  const r = await carregarAntecedentes([], fake());
  assert.strictEqual(r.status, "pronto");
  assert.strictEqual(podeImprimir(r, 0), false);
  assert.strictEqual(estadoVisivel(null, "").status, "pronto");
});

test("truncamento: 45 complementares recentes + rotina antiga -> rotina vence (2 paginas)", async () => {
  const lista = [...Array.from({ length: 45 }, (_, i) => comp(`Texto curto ${i}`)), rotina("HAS\nDM2")];
  const log: string[] = [];
  const r = await carregarAntecedentes(["int-teste-x"], paginada({ "int-teste-x": lista }, log));
  assert.strictEqual(r.status, "pronto");
  assert.deepStrictEqual(r.mapa["int-teste-x"], ["HAS", "DM2"]);
  assert.deepStrictEqual(log, ["int-teste-x:topo", "int-teste-x:cursor"]);
});

test("evidencia: o corte fixo em 40 escolhia a complementar no mesmo cenario", () => {
  const lista = [...Array.from({ length: 45 }, (_, i) => comp(`Texto curto ${i}`)), rotina("HAS")];
  assert.deepStrictEqual(comorbidadesDasLinhas(lista.slice(0, 40)), ["Texto curto 0"], "comportamento antigo");
  assert.deepStrictEqual(comorbidadesDasLinhas(lista), ["HAS"], "fonte certa");
});

test("truncamento: 169 linhas (maximo atual do banco de teste) com rotina na ultima", async () => {
  const lista = [...Array.from({ length: 168 }, (_, i) => comp(`c${i}`, i % 3 ? "noturna" : "intercurrence")), rotina("DPOC")];
  const log: string[] = [];
  const r = await carregarAntecedentes(["int-teste-y"], paginada({ "int-teste-y": lista }, log));
  assert.deepStrictEqual(r.mapa["int-teste-y"], ["DPOC"]);
  assert.strictEqual(log.length, 5, "169 linhas = 5 paginas de 40");
});

test("sem rotina nenhuma: esgota a internacao e usa a complementar mais recente", async () => {
  const lista = Array.from({ length: 85 }, (_, i) => comp(`c${i}`));
  const log: string[] = [];
  const r = await carregarAntecedentes(["int-teste-z"], paginada({ "int-teste-z": lista }, log));
  assert.strictEqual(r.status, "pronto");
  assert.deepStrictEqual(r.mapa["int-teste-z"], ["c0"]);
  assert.strictEqual(log.length, 3, "40 + 40 + 5: para quando a pagina vem incompleta");
});

test("rotina com antecedentes vazios ou suspensa nao encerra a busca", async () => {
  const lista = [
    rotina(""), { antecedentes: "Falsa", tipo: "soap", suspensa_em: "2026-12-01" },
    ...Array.from({ length: 50 }, () => comp("")), rotina("IRC"),
  ];
  const r = await carregarAntecedentes(["int-teste-w"], paginada({ "int-teste-w": lista }));
  assert.deepStrictEqual(r.mapa["int-teste-w"], ["IRC"]);
});

test("rotina na primeira pagina: uma unica consulta", async () => {
  const log: string[] = [];
  await carregarAntecedentes(["int-teste-a"], paginada(BASE, log));
  assert.strictEqual(log.length, 1);
});

test("teto de paginas atingido: erro declarado, nunca corte silencioso", async () => {
  let n = 0;
  const infinita: BuscaPorInternacao = async () => ({ data: comChaves(Array.from({ length: TAMANHO_PAGINA }, () => comp("x")), `p${n++}`), error: null });
  const r = await linhasDaInternacao("int-teste-inf", infinita);
  assert.strictEqual(r.ok, false);
  const e = await carregarAntecedentes(["int-teste-inf"], infinita);
  assert.strictEqual(e.status, "erro");
  assert.ok(MAX_PAGINAS * TAMANHO_PAGINA >= 2000);
});

test("falha na segunda pagina: erro, sem resultado parcial", async () => {
  const lista = comChaves(Array.from({ length: 60 }, () => comp("c")));
  const r = await carregarAntecedentes(["int-teste-p"], async (_id, cursor, limite) =>
    !cursor ? { data: lista.slice(0, limite), error: null } : { data: null, error: { message: "falha sintetica" } });
  assert.strictEqual(r.status, "erro");
});

test("setor grande: 30 internacoes, cada uma pagina sozinha", async () => {
  const dados: Record<string, LinhaEvolucao[]> = {};
  for (let i = 0; i < 30; i++) dados[`int-teste-${i}`] = [...Array.from({ length: 41 }, () => comp("c")), rotina(`Comorbidade ${i}`)];
  const r = await carregarAntecedentes(Object.keys(dados), paginada(dados));
  assert.strictEqual(Object.keys(r.mapa).length, 30);
  assert.deepStrictEqual(r.mapa["int-teste-29"], ["Comorbidade 29"]);
});

test("dados mudam entre paginas: linha suspensa/apagada nao faz pular a rotina (cursor)", async () => {
  const lista = comChaves([...Array.from({ length: 40 }, (_, i) => comp(`c${i}`)), rotina("HAS")]);
  let pagina = 0;
  const viva = [...lista];
  const busca: BuscaPorInternacao = async (_id, cursor, limite) => {
    const out = (cursor ? viva.filter((r) => antes(r, cursor)) : viva).slice(0, limite);
    if (pagina++ === 0) viva.splice(3, 1); // uma complementar some depois da 1a pagina
    return { data: out, error: null };
  };
  const r = await carregarAntecedentes(["int-teste-m"], busca);
  assert.deepStrictEqual(r.mapa["int-teste-m"], ["HAS"]);
});

test("evidencia: com offset, o mesmo cenario pulava a rotina", () => {
  const lista = comChaves([...Array.from({ length: 40 }, (_, i) => comp(`c${i}`)), rotina("HAS")]);
  const pag1 = lista.slice(0, 40);
  const depois = [...lista]; depois.splice(3, 1);
  const pag2 = depois.slice(40, 80); // offset 40 apos a remocao
  assert.strictEqual(pag2.length, 0, "a rotina subiu para a posicao 39, ja lida como pagina 1 antiga");
  assert.deepStrictEqual(comorbidadesDasLinhas([...pag1, ...pag2]), ["c0"]);
});

test("pagina cheia sem id/data_hora: erro (nao ha cursor confiavel)", async () => {
  const r = await linhasDaInternacao("int-teste-s", async () => ({ data: Array.from({ length: TAMANHO_PAGINA }, () => comp("x")), error: null }));
  assert.strictEqual(r.ok, false);
});

test("sessao: reabrir com os mesmos pacientes nao reaproveita o pronto anterior", async () => {
  const ids = ["int-teste-a", "int-teste-b"];
  const s1 = await carregarAntecedentes(ids, fake(), chaveDaSessao(ids, 1));
  assert.strictEqual(estadoVisivel(s1, chaveDaSessao(ids, 1)).status, "pronto");
  const reaberto = estadoVisivel(s1, chaveDaSessao(ids, 2));
  assert.strictEqual(reaberto.status, "carregando");
  assert.strictEqual(podeImprimir(reaberto, 2), false);
});

test("troca com consulta antiga em voo: a resposta velha chega depois e nao vale", async () => {
  let soltarVelha!: () => void;
  const lenta: BuscaPorInternacao = (id, c, l) => new Promise((res) => { soltarVelha = () => res({ data: comChaves(BASE[id] ?? []).slice(0, l), error: null }); void c; });
  const velhaP = carregarAntecedentes(["int-teste-a"], lenta, chaveDaSessao(["int-teste-a"], 1));
  const nova = await carregarAntecedentes(["int-teste-b"], fake(), chaveDaSessao(["int-teste-b"], 1));
  soltarVelha();
  const velha = await velhaP;
  const atual = chaveDaSessao(["int-teste-b"], 1);
  assert.strictEqual(estadoVisivel(velha, atual).status, "carregando", "velha nao pertence a chave atual");
  assert.deepStrictEqual(estadoVisivel(nova, atual).mapa["int-teste-b"], ["DPOC"]);
});

test("chaveDaSessao: sem pacientes e vazia; ordem dos ids nao importa", () => {
  assert.strictEqual(chaveDaSessao([], 3), "");
  assert.strictEqual(chaveDaSessao(["b", "a"], 1), chaveDaSessao(["a", "b"], 1));
  assert.notStrictEqual(chaveDaSessao(["a"], 1), chaveDaSessao(["a"], 2));
});

test("ligacao React: sessao ajustada no render, efeito com descarte, dialogo desmontado ao fechar", () => {
  const d = readFileSync(new URL("../components/PassagemPlantaoDialog.tsx", import.meta.url), "utf8");
  assert.ok(/if \(enabled !== abertoAntes\) \{[\s\S]*?setEstado\(null\);[\s\S]*?setSessao/.test(d), "reset no render");
  assert.ok(d.includes("const chave = chaveDaSessao(ids, sessao);"));
  assert.ok(d.includes("if (vivo) setEstado(r)"), "descarta resposta antiga");
  const p = readFileSync(new URL("../pages/PainelClinicoPage.tsx", import.meta.url), "utf8");
  assert.ok(p.includes("{handoverOpen && <PassagemPlantaoDialog"), "desmonta ao fechar");
});

test("dialogo: consulta por internacao, paginada com ordem estavel", () => {
  const src = readFileSync(new URL("../components/PassagemPlantaoDialog.tsx", import.meta.url), "utf8");
  assert.ok(src.includes('.eq("internacao_id", internacaoId)'), "por internacao");
  assert.ok(src.includes('data_hora.lt."${cursor.data_hora}",and(data_hora.eq."${cursor.data_hora}",id.lt.${cursor.id})'), "cursor (data_hora, id)");
  assert.ok(!src.includes(".range("), "sem offset");
  assert.ok(src.includes('.order("id", { ascending: false })'), "desempate estavel entre paginas");
  const busca = src.slice(src.indexOf("buscarDaInternacao"), src.indexOf("function useAntecedentes"));
  assert.ok(busca.includes(".limit(limite)") && !/\.limit\(\d/.test(busca), "limite = tamanho da pagina, nunca corte fixo");
  assert.ok(src.includes('.not("soap->antecedentes", "is", null)'), "so evolucoes com antecedentes");
  assert.ok(!src.includes(".limit(5000)"), "consulta unica do setor removida");
  assert.ok(src.includes("disabled={!imprimivel}"), "Imprimir amarrado ao estado");
});
