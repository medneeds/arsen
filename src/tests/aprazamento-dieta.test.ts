/**
 * Dieta e agua no aprazamento do medico, com volume embaixo de cada horario
 * (23/12/2026). Rodar: npx tsx src/tests/aprazamento-dieta.test.ts
 */
import { test } from "node:test";
import assert from "node:assert";
import { itensAprazaveis, nutricaoNoAprazamento, volumePorHorario } from "../lib/aprazamentoItens.ts";
import { planejarAprazamentoMedico, textoSemHorarioDoItem } from "../lib/aprazamentoMedico.ts";
import { fortalezaLocal, fortalezaParts } from "../lib/docPrefixes.ts";

const agora = fortalezaLocal(2026, 12, 10, 11, 50);
const base = { status: "active", validated: true, schedule: "", category: "nutrition" };

// Itens como o assistente de dieta grava
const aguaSne = { ...base, id: "agua", name: "Água filtrada via SNE", nutritionType: "water", dose: "250 mL/oferta", route: "SNE", posology: "6/6h", nutWaterVolPerAdmin: "250", nutWaterFreq: "6/6h" };
const aguaLivre = { ...base, id: "livre", name: "Água oral livre", nutritionType: "water", dose: "-", route: "Oral", posology: "Livre demanda" };
const flush = { ...base, id: "flush", name: "Água via sonda — flush de manutenção", nutritionType: "water", dose: "30 mL", route: "SNE", posology: "Antes/após dieta e medicações", nutWaterVolPerAdmin: "30" };
const dietaTomadas = { ...base, id: "dieta6", name: "Dieta enteral", nutritionType: "diet_enteral", dose: "1200 mL/dia em 6 tomadas", route: "SNE", posology: "Intermitente", nutVolDay: "1200", nutScheduleMode: "steps", nutSteps: "6", nutFraction: "6x", nutMode: "Gravitacional intermitente" };
const dietaContinua = { ...base, id: "dietaC", name: "Dieta enteral", nutritionType: "diet_enteral", dose: "50 mL/h (1200 mL/dia)", route: "SNE", posology: "Contínua (BIC)", nutVolDay: "1200", nutScheduleMode: "interval", dietInterval: "Contínua", infusionRate: "50", nutMode: "Contínua BIC" };
const dieta5 = { ...dietaTomadas, id: "dieta5", nutSteps: "5", nutFraction: "5x", dose: "1500 mL/dia em 5 tomadas", nutVolDay: "1500" };
const dietaOral = { ...base, id: "oral", name: "Dieta oral branda", nutritionType: "diet_oral", dose: "-", route: "Oral", posology: "6x/dia" };
const npt = { ...base, id: "npt", name: "NPT", nutritionType: "diet_parenteral", dose: "1500 mL", route: "Intravenosa", posology: "Contínuo", nutVolDay: "1500" };
const hidratacao = { status: "active", validated: true, schedule: "", id: "sf", name: "SF 0,9%", category: "hydration", dose: "500 mL", route: "EV", posology: "6/6h", volumeTotal: "500" };

test("agua via SNE 6/6h: grade, 250 por horario", () => {
  const n = nutricaoNoAprazamento(aguaSne);
  assert.deepStrictEqual(n, { posologia: "6/6h", tipo: "grade", volumeMl: 250, nota: null });
  assert.strictEqual(volumePorHorario(aguaSne), 250);
});

test("agua livre demanda e flush antes/apos dieta: fora da grade", () => {
  assert.strictEqual(nutricaoNoAprazamento(aguaLivre), null);
  assert.strictEqual(nutricaoNoAprazamento(flush), null);
  assert.strictEqual(volumePorHorario(flush), null);
});

test("dieta enteral em 6 tomadas: 6x/dia, 200 mL por tomada", () => {
  const n = nutricaoNoAprazamento(dietaTomadas);
  assert.strictEqual(n?.tipo, "grade");
  assert.strictEqual(n?.posologia, "6x/dia");
  assert.strictEqual(n?.volumeMl, 200);
});

test("dieta continua: sem horario, texto com vazao e volume/24h", () => {
  const n = nutricaoNoAprazamento(dietaContinua);
  assert.strictEqual(n?.tipo, "continuo");
  assert.strictEqual(n?.nota, "Contínua — 50 mL/h (1.200 mL/24h), sem horário fixo");
  assert.strictEqual(volumePorHorario(dietaContinua), null, "continua nao poe volume em horario");
  assert.strictEqual(textoSemHorarioDoItem(dietaContinua, agora), "Contínua — 50 mL/h (1.200 mL/24h), sem horário fixo");
});

test("5 tomadas (nao divide 24h): manual, com volume e aviso", () => {
  const n = nutricaoNoAprazamento(dieta5);
  assert.strictEqual(n?.tipo, "manual");
  assert.strictEqual(n?.volumeMl, 300);
  assert.match(n?.nota ?? "", /5 tomadas\/dia de 300 mL · defina os horários/);
});

test("dieta oral, NPT e item sem nutritionType: fora (como antes)", () => {
  assert.strictEqual(nutricaoNoAprazamento(dietaOral), null);
  assert.strictEqual(nutricaoNoAprazamento(npt), null);
  assert.strictEqual(nutricaoNoAprazamento({ ...base, name: "Dieta", posology: "Contínua" }), null);
});

test("enfermagem (sem incluirNutricao): dieta e agua continuam fora", () => {
  const ids = itensAprazaveis([aguaSne, dietaTomadas, dietaContinua, hidratacao], agora).map((i) => i.itemId);
  assert.deepStrictEqual(ids, ["sf"]);
});

test("medico (incluirNutricao): agua e dieta entram sem lancar no balanco", () => {
  const its = itensAprazaveis([aguaSne, dietaTomadas, dietaContinua, aguaLivre, hidratacao], agora, { incluirNutricao: true });
  assert.deepStrictEqual(its.map((i) => i.itemId), ["agua", "dieta6", "dietaC", "sf"]);
  for (const i of its.filter((x) => x.categoria === "nutrition")) assert.strictEqual(i.bhCategoria, null, i.itemId);
  assert.strictEqual(its.find((i) => i.itemId === "sf")?.bhCategoria, "ev_intermitente", "hidratacao segue no BH");
});

test("plano do medico: agua 6/6h ganha horarios; continua fica sem horario", () => {
  const plano = planejarAprazamentoMedico([aguaSne, dietaContinua], [], agora);
  const agua = plano.linhas.find((l) => l.itemId === "agua");
  const cont = plano.linhas.find((l) => l.itemId === "dietaC");
  assert.ok(agua && agua.horarios.length >= 3, `agua com horarios: ${agua?.horarios.length}`);
  const horas = new Set(agua!.horarios.map((d) => fortalezaParts(d).hour));
  assert.ok(horas.size === agua!.horarios.length, "sem horario repetido");
  assert.strictEqual(cont?.horarios.length ?? 0, 0);
});

test("hidratacao: volume por horario = volumeTotal, senao doseValue", () => {
  assert.strictEqual(volumePorHorario(hidratacao), 500);
  assert.strictEqual(volumePorHorario({ ...hidratacao, volumeTotal: "", doseValue: "1000" }), 1000);
  assert.strictEqual(volumePorHorario({ ...hidratacao, volumeTotal: "" }), null);
});

test("medicamento e cuidado: sem volume no horario", () => {
  assert.strictEqual(volumePorHorario({ category: "medication", name: "Dipirona", volumeTotal: "100", route: "EV" }), null);
  assert.strictEqual(volumePorHorario({ category: "care", name: "Mudança de decúbito" }), null);
});

test("agua com volume so em dose (editor antigo): le da dose", () => {
  assert.strictEqual(nutricaoNoAprazamento({ ...aguaSne, nutWaterVolPerAdmin: "" })?.volumeMl, 250);
});

test("agua S/N: fora da grade", () => {
  assert.strictEqual(nutricaoNoAprazamento({ ...aguaSne, nutWaterFreq: "6/6h S/N", posology: "6/6h S/N" }), null);
});
