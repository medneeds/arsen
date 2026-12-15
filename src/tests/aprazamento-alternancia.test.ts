/** Botoes de alternancia entre os horarios padrao no aprazamento medico (15/12/2026). */
import { test } from "node:test";
import assert from "node:assert";
import {
  alternarFrequencia, chaveItem, choquesDeHorario, definirHorasAvulsas, gruposDeFrequencia, historicoDosItens,
  planejarAprazamentoMedico, proximaOpcao, trocarOpcao, type AprazamentoMedico,
} from "../lib/aprazamentoMedico.ts";
import { fortalezaLocal, fortalezaParts } from "../lib/docPrefixes.ts";

const L = (d: number, h: number, m = 0) => fortalezaLocal(2026, 12, d, h, m);
const hm = (d: Date) => String(fortalezaParts(d).hour);
const item = (id: string, name: string, posology: string, category = "medication", extra: Record<string, unknown> = {}) =>
  ({ id, name, dose: "1g", route: "EV", posology, category, status: "active", validated: true, schedule: "", ...extra });
const linha = (p: ReturnType<typeof planejarAprazamentoMedico>, id: string) => p.linhas.find((l) => l.itemId === id)!;

test("botao do item: gira Padrao -> Alt 1 -> Alt 2 -> Alt 3 -> Padrao", () => {
  let p = planejarAprazamentoMedico([item("a", "Omeprazol", "6/6h")], [], L(15, 8));
  const vistos: string[] = [];
  for (let i = 0; i < 5; i++) {
    const l = linha(p, "a");
    vistos.push(l.opcaoKey!);
    p = trocarOpcao(p, "a", proximaOpcao(l)!);
  }
  assert.deepStrictEqual(vistos, ["6/6h:padrao", "6/6h:alt1", "6/6h:alt2", "6/6h:alt3", "6/6h:padrao"]);
});

test("botao do item: regra das 12h vale em todas as opcoes; avulso volta para a 1a opcao", () => {
  let p = planejarAprazamentoMedico([item("a", "Omeprazol", "6/6h")], [], L(15, 8));
  p = trocarOpcao(p, "a", "6/6h:alt1");
  assert.ok(!linha(p, "a").horarios.some((d) => d.getTime() === p.janela.start.getTime()));
  p = definirHorasAvulsas(p, "a", [9, 21]);
  assert.strictEqual(proximaOpcao(linha(p, "a")), "6/6h:padrao");
  assert.strictEqual(proximaOpcao(linha(planejarAprazamentoMedico([item("c", "Noradrenalina", "Contínuo")], [], L(15, 8)), "c")), null);
});

test("lote: alterna todos os 8/8h da grade; 'como na anterior' fica como esta", () => {
  const ant = item("ant", "Ceftriaxona", "8/8h", "medication");
  const ontem = [{ ...ant, aprazamentoMedico: {
    versao: 1, janelaInicio: L(14, 12).toISOString(), horarios: [L(14, 17), L(15, 1), L(15, 9)].map((d) => d.toISOString()), proximas: [],
    origem: "grade", opcao: "8/8h:alt3", assinatura: chaveItem(ant as never), confirmadoPor: "x", confirmadoPorCrm: "1", confirmadoEm: L(14, 9).toISOString(),
  } as AprazamentoMedico }];
  const itens = [item("a", "Omeprazol", "8/8h"), item("b", "Bromoprida", "8/8h"), ant, item("c", "Dipirona", "6/6h")];
  let p = planejarAprazamentoMedico(itens, historicoDosItens([ontem]), L(15, 8));
  const g = gruposDeFrequencia(p).find((x) => x.intervaloH === 8)!;
  assert.strictEqual(g.itens, 2, "anterior fica fora do lote");
  const antes = linha(p, "ant").horarios.map(hm);
  const keyA = linha(p, "a").opcaoKey;
  const keyC = linha(p, "c").opcaoKey;
  p = alternarFrequencia(p, 8);
  assert.notStrictEqual(linha(p, "a").opcaoKey, keyA);
  assert.strictEqual(linha(p, "a").opcaoKey, linha(p, "b").opcaoKey, "todos na mesma opcao");
  assert.deepStrictEqual(linha(p, "ant").horarios.map(hm), antes);
  assert.strictEqual(linha(p, "c").opcaoKey, keyC, "outra frequencia nao muda");
  // ciclo completo volta ao inicio
  const k1 = linha(p, "a").opcaoKey;
  for (let i = 0; i < 4; i++) p = alternarFrequencia(p, 8);
  assert.strictEqual(linha(p, "a").opcaoKey, k1);
});

test("lote: ATB novo mantem a 1a dose imediata ao alternar", () => {
  const atb = item("atb", "Cefepime", "8/8h", "antimicrobial", { atbStartDate: "2026-12-15" });
  let p = planejarAprazamentoMedico([atb, item("a", "Omeprazol", "8/8h")], [], L(15, 9, 40));
  p = alternarFrequencia(p, 8);
  const l = linha(p, "atb");
  assert.strictEqual(l.horarios[0].getTime(), L(15, 9, 40).getTime());
  for (let i = 1; i < l.horarios.length; i++) assert.ok(l.horarios[i].getTime() - l.horarios[i - 1].getTime() >= 4 * 3_600_000);
});

test("choque de horario entre classes que se intercalam aparece; outras classes nao", () => {
  let p = planejarAprazamentoMedico([item("d", "Dipirona", "6/6h"), item("t", "Tramadol", "6/6h"), item("o", "Omeprazol", "6/6h")], [], L(15, 8));
  p = trocarOpcao(trocarOpcao(p, "d", "6/6h:padrao"), "t", "6/6h:padrao");
  const c = choquesDeHorario(p);
  assert.match(c.get("d") ?? "", /18h com Tramadol/);
  assert.match(c.get("t") ?? "", /Dipirona/);
  assert.ok(!c.has("o"), "omeprazol nao intercala");
});
