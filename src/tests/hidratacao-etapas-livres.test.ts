/**
 * Hidratacao em N etapas sem intervalo fixo ("2 etapas"): horarios definidos
 * pelo medico no aprazamento (Direcao Clinica, 16/12/2026).
 * Rodar: npx tsx src/tests/hidratacao-etapas-livres.test.ts
 */
import { test } from "node:test";
import assert from "node:assert";
import { etapasLivres, etapasLivresValor, intervalToPhases, findInterval } from "../lib/prescriptionIntervals.ts";
import { buildHydrationLine } from "../lib/nutritionHydration.ts";
import { parseFrequencia } from "../lib/aprazamentoHmdm.ts";
import {
  aprazamentoParaGravar, definirHorasAvulsas, historicoDosItens, horasDaLinha, planejarAprazamentoMedico,
} from "../lib/aprazamentoMedico.ts";
import { fortalezaLocal, fortalezaParts } from "../lib/docPrefixes.ts";

const L = (d: number, h: number, m = 0) => fortalezaLocal(2026, 12, d, h, m);
const hm = (d: Date) => String(fortalezaParts(d).hour);
const soro = (pos: string) => ({ id: "h", name: "SF 0,9% 1000mL", dose: "1000mL", route: "Intravenosa", posology: pos,
  category: "hydration", status: "active", validated: true, schedule: "", volumeTotal: "1000" });
const quem = { nome: "Dr. Teste", crm: "0000" };

test("etapasLivres reconhece so 'N etapas' (2..24)", () => {
  assert.strictEqual(etapasLivres("2 etapas"), 2);
  assert.strictEqual(etapasLivres(" 3 Etapas "), 3);
  assert.strictEqual(etapasLivres(etapasLivresValor(4)), 4);
  for (const p of ["12/12h", "2x/dia", "1 etapas", "etapas", "", null, undefined, "2 etapas S/N"]) assert.strictEqual(etapasLivres(p), null, String(p));
  assert.strictEqual(findInterval("2 etapas"), undefined, "nao entra no seletor de medicamento");
});

test("fases para volume 24h: 2 etapas = 2; intervalos antigos inalterados", () => {
  assert.strictEqual(intervalToPhases("2 etapas"), 2);
  assert.strictEqual(intervalToPhases("12/12h"), 2);
  assert.strictEqual(intervalToPhases("6/6h"), 4);
  assert.strictEqual(intervalToPhases("ACM"), 0);
});

test("frase da hidratacao (tela compacta e impressos): sem intervalo, total 24h correto", () => {
  const s = buildHydrationLine({ posology: "2 etapas", volumeTotal: "1000", infusionTime: "6", infusionTimeUnit: "h", infusionMode: "BIC", route: "Intravenosa" } as never);
  assert.match(s, /1000mL\/fase/);
  assert.match(s, /2 etapas \(horários no aprazamento\)/);
  assert.doesNotMatch(s, /12\/12h/);
  assert.match(s, /total 2000mL\/24h/);
  // impresso (18/12/2026): mesma frase, sem o total/24h; tela mantem
  const imp = buildHydrationLine({ posology: "6/6h", volumeTotal: "500", infusionTime: "6", infusionTimeUnit: "h", infusionMode: "gts", route: "Intravenosa" } as never, { impresso: true });
  assert.strictEqual(imp, "500mL/fase · 4 fases (6/6h) · correr em 6h · (83.3 mL/h · 28 gts/min)");
  assert.doesNotMatch(imp, /total/);
  assert.match(buildHydrationLine({ posology: "6/6h", volumeTotal: "500", route: "Intravenosa" } as never), /total 2000mL\/24h/);
  // intervalo fixo continua igual
  const f = buildHydrationLine({ posology: "12/12h", volumeTotal: "1000", route: "Intravenosa" } as never);
  assert.match(f, /2 fases \(12\/12h\)/);
});

test("aprazamento: 2 etapas e manual com nota propria; medico define 14h e 2h; dia seguinte mantem", () => {
  assert.strictEqual(parseFrequencia("2 etapas").tipo, "desconhecida");
  const it = soro("2 etapas");
  const p = planejarAprazamentoMedico([it], [], L(15, 9));
  const l = p.linhas.find((x) => x.itemId === "h")!;
  assert.strictEqual(l.tipo, "manual");
  assert.deepStrictEqual(l.horarios, []);
  assert.match(l.semHorario ?? "", /2 etapas sem intervalo fixo/);
  const p2 = definirHorasAvulsas(p, "h", [14, 2]);
  const l2 = p2.linhas.find((x) => x.itemId === "h")!;
  assert.deepStrictEqual(l2.horarios.map(hm), ["14", "2"]);
  const a = aprazamentoParaGravar(l2, it, p2, quem, L(15, 9, 5));
  const l3 = planejarAprazamentoMedico([it], historicoDosItens([[{ ...it, aprazamentoMedico: a }]]), L(16, 9)).linhas[0];
  assert.deepStrictEqual(horasDaLinha(l3), [14, 2], "horarios do medico seguem na renovacao");
});
