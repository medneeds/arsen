/** ARS-02 — prescricao extra: busca unificada, agrupada por tipo. */
import { test } from "node:test";
import assert from "node:assert";
import { agruparPorCategoria, rotuloTipoExtra, fluxosAposAdicionar } from "../lib/extraPrescricaoBusca.ts";

const r = (name: string, category: string) => ({ name, category });
const resultados = [r("Dipirona", "medication"), r("SF 0,9%", "hydration"), r("Ondansetrona", "medication"), r("Ipratrópio", "inhalation"), r("Dieta enteral", "nutrition")];

test("agrupa por tipo mantendo a relevancia dentro do grupo", () => {
  const g = agruparPorCategoria(resultados);
  assert.deepStrictEqual(g.map((x) => x.categoria), ["medication", "hydration", "inhalation", "nutrition"]);
  assert.deepStrictEqual(g[0].itens.map((x) => x.name), ["Dipirona", "Ondansetrona"]);
});

test("o tipo escolhido no seletor vem primeiro, sem esconder os demais", () => {
  const g = agruparPorCategoria(resultados, "hydration");
  assert.deepStrictEqual(g.map((x) => x.categoria), ["hydration", "medication", "inhalation", "nutrition"]);
  assert.strictEqual(g.reduce((s, x) => s + x.itens.length, 0), resultados.length);
  assert.deepStrictEqual(agruparPorCategoria(resultados, "all").map((x) => x.categoria)[0], "medication");
  assert.deepStrictEqual(agruparPorCategoria(resultados, "care").map((x) => x.categoria)[0], "medication"); // sem resultado do tipo: ordem normal
  assert.deepStrictEqual(agruparPorCategoria([]), []);
  assert.strictEqual(agruparPorCategoria([{ category: "" }])[0].categoria, "medication");
});

test("rotulo do impresso: um tipo so -> rotulo; tipos misturados -> sem rotulo", () => {
  const label = (c: string) => ({ medication: "Medicação Geral", hydration: "Hidratação" } as Record<string, string>)[c];
  assert.strictEqual(rotuloTipoExtra([r("a", "medication"), r("b", "medication")], label), "Medicação Geral");
  assert.strictEqual(rotuloTipoExtra([r("a", "medication"), r("b", "hydration")], label), undefined);
  assert.strictEqual(rotuloTipoExtra([], label), undefined);
});

test("fluxos depois de adicionar seguem o tipo dos itens, nao o seletor", () => {
  assert.deepStrictEqual(fluxosAposAdicionar([r("a", "medication"), r("Cefepime", "antimicrobial")]), { guiaAntimicrobiano: true, formularioAltaVigilancia: false });
  assert.deepStrictEqual(fluxosAposAdicionar([r("Midazolam", "high_alert")]), { guiaAntimicrobiano: false, formularioAltaVigilancia: true });
  assert.deepStrictEqual(fluxosAposAdicionar([r("SF", "hydration")]), { guiaAntimicrobiano: false, formularioAltaVigilancia: false });
});
