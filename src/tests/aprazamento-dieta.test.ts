/**
 * Dieta e agua no aprazamento do medico, com volume embaixo de cada horario
 * (23/12/2026). Rodar: npx tsx src/tests/aprazamento-dieta.test.ts
 */
import { test } from "node:test";
import assert from "node:assert";
import { dividirVolume, itensAprazaveis, nutricaoNoAprazamento, volumePorHorario } from "../lib/aprazamentoItens.ts";
import {
  aprazamentoParaGravar, aprazamentoParaImpressao, caixasDoImpresso, chaveItem, checarPorVolume, definirHorasAvulsas, definirModoChecagem, definirVolumeEtapa,
  gruposDeFrequencia, historicoDosItens, horasDaLinha, planejarAprazamentoMedico, redistribuirVolumes, textoSemHorarioDoItem, trocarOpcao,
  type AprazamentoMedico, type PlanoAprazamento,
} from "../lib/aprazamentoMedico.ts";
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
  assert.deepStrictEqual(n, { posologia: "6/6h", tipo: "grade", volumeMl: 250, nota: null, opcoes: null, volumeBase: { tipo: "oferta", ml: 250 } });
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

test("9 tomadas (fora da tabela, nao divide 24h): manual, com volume e aviso", () => {
  const n = nutricaoNoAprazamento({ ...dieta5, id: "dieta9", nutSteps: "9", nutFraction: "9x", dose: "1800 mL/dia em 9 tomadas", nutVolDay: "1800" });
  assert.strictEqual(n?.tipo, "manual");
  assert.strictEqual(n?.volumeMl, 200);
  assert.match(n?.nota ?? "", /9 tomadas\/dia de 200 mL · defina os horários/);
});

test("5 tomadas (agora na tabela, 28/12): grade, 300 mL por tomada", () => {
  const n = nutricaoNoAprazamento(dieta5);
  assert.strictEqual(n?.tipo, "grade");
  assert.strictEqual(n?.volumeMl, 300);
  assert.strictEqual(n?.opcoes?.[0].label, "Padrão dieta");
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

// ─── Grade da dieta, volume por etapa e checagem por volume (25/12/2026) ─────

const dieta = (n: number, vol: number, id = `d${n}`) => ({
  ...base, id, name: "Dieta enteral", nutritionType: "diet_enteral", dose: `${vol} mL/dia em ${n} etapas`, route: "SNE",
  posology: "Intermitente", nutVolDay: String(vol), nutScheduleMode: "steps", nutSteps: String(n), nutFraction: `${n}x`, nutMode: "Gravitacional intermitente",
});
const linha = (p: PlanoAprazamento, id: string) => {
  const l = p.linhas.find((x) => x.itemId === id);
  assert.ok(l, `linha ${id}`);
  return l!;
};
const horasOrd = (p: PlanoAprazamento, id: string) => [...horasDaLinha(linha(p, id))].sort((a, b) => a - b);
const quem = { nome: "Medico Teste", crm: "0000" };

test("dividirVolume: resto na ultima, soma igual ao total", () => {
  assert.deepStrictEqual(dividirVolume(1000, 2), [500, 500]);
  assert.deepStrictEqual(dividirVolume(1000, 3), [333, 333, 334]);
  assert.deepStrictEqual(dividirVolume(1001, 2), [500, 501]);
  assert.deepStrictEqual(dividirVolume(100, 7).reduce((a, b) => a + b, 0), 100);
  assert.deepStrictEqual(dividirVolume(0, 2), []);
  assert.deepStrictEqual(dividirVolume(1000, 0), []);
});

test("grade da dieta: 1, 2, 3 e 4 etapas", () => {
  const p = planejarAprazamentoMedico([dieta(1, 500), dieta(2, 1000), dieta(3, 1200), dieta(4, 1200)], [], agora);
  assert.deepStrictEqual(horasOrd(p, "d1"), [9]);
  assert.deepStrictEqual(horasOrd(p, "d2"), [9, 21]);
  assert.deepStrictEqual(horasOrd(p, "d3"), [9, 15, 21]);
  assert.deepStrictEqual(horasOrd(p, "d4"), [9, 13, 17, 21]);
  assert.deepStrictEqual(linha(p, "d2").nutricao?.volumes, { 9: 500, 21: 500 });
  assert.deepStrictEqual(linha(p, "d3").nutricao?.volumes, { 9: 400, 15: 400, 21: 400 });
  assert.strictEqual(linha(p, "d2").nutricao?.modo, "horario", "padrao continua horario");
  assert.strictEqual(linha(p, "d2").nutricao?.aviso, null);
});

test("3 etapas de 1000: 333 + 333 + 334 = 1000, sem aviso", () => {
  const p = planejarAprazamentoMedico([dieta(3, 1000)], [], agora);
  const v = linha(p, "d3").nutricao!.volumes;
  assert.strictEqual(v[9] + v[15] + v[21], 1000);
  assert.deepStrictEqual(Object.values(v).sort(), [333, 333, 334]);
  assert.strictEqual(linha(p, "d3").nutricao?.aviso, null);
});

test("grade geral continua como alternativa no seletor", () => {
  const p = planejarAprazamentoMedico([dieta(2, 1000)], [], agora);
  const l = linha(p, "d2");
  assert.strictEqual(l.opcoes[0].label, "Padrão dieta");
  const alt = l.opcoes.find((o) => o.hours.includes(18) && o.hours.includes(6));
  assert.ok(alt, "12/12h 18-06 disponivel");
  const p2 = trocarOpcao(p, "d2", alt!.key);
  assert.deepStrictEqual(horasOrd(p2, "d2"), [6, 18]);
  assert.deepStrictEqual(linha(p2, "d2").nutricao?.volumes, { 6: 500, 18: 500 }, "volume acompanha os horarios");
});

test("9 etapas (fora da tabela): avulso definido pelo medico divide o volume", () => {
  const p = planejarAprazamentoMedico([dieta(9, 1800)], [], agora);
  assert.strictEqual(linha(p, "d9").horarios.length, 0, "sem sugestao");
  const p2 = definirHorasAvulsas(p, "d9", [6, 8, 10, 12, 14, 16, 18, 20, 22]);
  assert.deepStrictEqual(linha(p2, "d9").nutricao?.volumes, { 6: 200, 8: 200, 10: 200, 12: 200, 14: 200, 16: 200, 18: 200, 20: 200, 22: 200 });
  const p3 = definirHorasAvulsas(p, "d9", [8, 14, 20]);
  assert.match(linha(p3, "d9").nutricao?.aviso ?? "", /3 horários para 9 etapas/);
});

test("5 a 8 etapas (28/12): intervalo regular nas 24h, fora das 7h e 19h", () => {
  const p = planejarAprazamentoMedico([dieta(5, 1500), dieta(6, 1200), dieta(7, 1400), dieta(8, 1600)], [], agora);
  assert.deepStrictEqual(horasOrd(p, "d5"), [3, 9, 14, 18, 22]);
  assert.deepStrictEqual(horasOrd(p, "d6"), [2, 6, 10, 14, 18, 22]);
  assert.deepStrictEqual(horasOrd(p, "d7"), [0, 3, 9, 12, 15, 18, 21]);
  assert.deepStrictEqual(horasOrd(p, "d8"), [0, 3, 6, 9, 12, 15, 18, 21]);
  for (const id of ["d5", "d6", "d7", "d8"]) {
    const h = horasOrd(p, id);
    assert.ok(!h.includes(7) && !h.includes(19), `${id} fora da troca de plantao`);
    const v = linha(p, id).nutricao!.volumes;
    assert.strictEqual(Object.values(v).reduce((a, b) => a + b, 0), { d5: 1500, d6: 1200, d7: 1400, d8: 1600 }[id], `${id} soma do volume`);
    assert.strictEqual(linha(p, id).nutricao?.aviso, null, `${id} sem aviso`);
  }
  assert.deepStrictEqual(Object.values(linha(p, "d7").nutricao!.volumes), Array(7).fill(200));
});

test("seletor: alternativa com os mesmos horarios do padrao nao se repete", () => {
  const p = planejarAprazamentoMedico([dieta(6, 1200), dieta(8, 1600), dieta(5, 1500)], [], agora);
  const conj = (hs: number[]) => [...hs].sort((a, b) => a - b).join(",");
  for (const id of ["d6", "d8", "d5"]) {
    const ops = linha(p, id).opcoes;
    assert.strictEqual(ops[0].label, "Padrão dieta");
    assert.strictEqual(new Set(ops.map((o) => conj(o.hours))).size, ops.length, `${id} sem opcao repetida`);
  }
  assert.ok(linha(p, "d6").opcoes.length > 1, "6 etapas mantem as outras grades 4/4h");
  assert.strictEqual(linha(p, "d5").opcoes.length, 1, "5 etapas: so o padrao (nao ha grade geral)");
});

test("agua em Nx/dia segue a mesma tabela (5x/dia)", () => {
  const p = planejarAprazamentoMedico([{ ...aguaSne, id: "a5", posology: "5x/dia", nutWaterFreq: "5x/dia" }], [], agora);
  assert.deepStrictEqual(horasOrd(p, "a5"), [3, 9, 14, 18, 22]);
});

test("volume editado: aviso quando a soma nao bate; dividir igual corrige", () => {
  let p = planejarAprazamentoMedico([dieta(3, 1000)], [], agora);
  p = definirVolumeEtapa(p, "d3", 15, 400);
  assert.strictEqual(linha(p, "d3").nutricao?.volumes[15], 400);
  assert.match(linha(p, "d3").nutricao?.aviso ?? "", /soma dos volumes 1\.067 mL, prescrito 1\.000 mL\/dia/);
  p = definirVolumeEtapa(p, "d3", 9, 267);
  assert.strictEqual(linha(p, "d3").nutricao?.aviso, null, "300+400+300 fecha");
  assert.strictEqual(definirVolumeEtapa(p, "d3", 15, 0), p, "zero nao muda");
  assert.strictEqual(definirVolumeEtapa(p, "d3", 15, 9000), p, "acima de 5000 nao muda");
  assert.deepStrictEqual(linha(definirVolumeEtapa(p, "d3", 3, 100), "d3").nutricao, linha(p, "d3").nutricao, "hora fora da linha nao muda");
  p = redistribuirVolumes(p, "d3");
  assert.deepStrictEqual(Object.values(linha(p, "d3").nutricao!.volumes).sort(), [333, 333, 334]);
});

test("agua: Nx/dia usa a grade da dieta; intervalo segue a grade atual", () => {
  const agua3 = { ...aguaSne, id: "a3", posology: "3x/dia", nutWaterFreq: "3x/dia", nutWaterVolPerAdmin: "200", dose: "200 mL/oferta" };
  const p = planejarAprazamentoMedico([agua3, { ...aguaSne, id: "a8", posology: "8/8h", nutWaterFreq: "8/8h" }], [], agora);
  assert.deepStrictEqual(horasOrd(p, "a3"), [9, 15, 21]);
  assert.deepStrictEqual(linha(p, "a3").nutricao?.volumes, { 9: 200, 15: 200, 21: 200 });
  assert.deepStrictEqual(horasOrd(p, "a8"), [6, 14, 22], "8/8h na grade de sempre");
  assert.deepStrictEqual(linha(p, "a8").nutricao?.volumes, { 6: 250, 14: 250, 22: 250 });
});

test("checar por volume: grava modo e volumes; impresso sem hora", () => {
  let p = planejarAprazamentoMedico([dieta(2, 1000)], [], agora);
  p = definirModoChecagem(p, "d2", "volume");
  const it = dieta(2, 1000);
  const a = aprazamentoParaGravar(linha(p, "d2"), it, p, quem, agora);
  assert.strictEqual(a.modo, "volume");
  assert.deepStrictEqual(a.volumePorHora, { 9: 500, 21: 500 });
  assert.strictEqual(checarPorVolume(a), true);
  assert.deepStrictEqual(caixasDoImpresso(a).map((c) => c.volume), [500, 500]);
});

test("modo horario: volume gravado por hora sai embaixo de cada horario", () => {
  let p = planejarAprazamentoMedico([dieta(3, 1000)], [], agora);
  p = definirVolumeEtapa(definirVolumeEtapa(p, "d3", 15, 400), "d3", 9, 267);
  const a = aprazamentoParaGravar(linha(p, "d3"), dieta(3, 1000), p, quem, agora);
  assert.strictEqual(a.modo, "horario");
  assert.strictEqual(checarPorVolume(a), false);
  assert.deepStrictEqual(caixasDoImpresso(a).map((c) => [c.rotulo, c.volume]), [["15h", 400], ["21h", 333], ["09h", 267]]);
});

test("registro antigo (sem modo/volumes): impresso igual ao de antes", () => {
  const p = planejarAprazamentoMedico([aguaSne], [], agora);
  const a = aprazamentoParaGravar(linha(p, "agua"), aguaSne, p, quem, agora);
  const { modo: _m, volumePorHora: _v, ...antigo } = a;
  const velho = antigo as AprazamentoMedico;
  assert.strictEqual(checarPorVolume(velho), false);
  assert.ok(caixasDoImpresso(velho).every((c) => c.volume === undefined));
});

test("validada as 16h: etapa das 15h que passou vai para a proxima, com volume", () => {
  const tarde = fortalezaLocal(2026, 12, 10, 16, 5);
  const p = planejarAprazamentoMedico([dieta(3, 900)], [], tarde);
  const l = linha(p, "d3");
  assert.deepStrictEqual(l.proximas, [15]);
  assert.deepStrictEqual(l.horarios.map((d) => fortalezaParts(d).hour), [21, 9]);
  assert.deepStrictEqual(l.nutricao?.volumes, { 9: 300, 15: 300, 21: 300 });
  const a = aprazamentoParaGravar(l, dieta(3, 900), p, quem, tarde);
  assert.deepStrictEqual(caixasDoImpresso(a).map((c) => [c.rotulo, c.proxima, c.volume]), [["21h", false, 300], ["09h", false, 300], ["15h", true, 300]]);
});

test("proxima prescricao: modo e volumes ajustados voltam com 'Como na anterior'", () => {
  let p = planejarAprazamentoMedico([dieta(3, 1000)], [], agora);
  p = definirModoChecagem(definirVolumeEtapa(definirVolumeEtapa(p, "d3", 15, 400), "d3", 9, 267), "d3", "volume");
  const it = { ...dieta(3, 1000), aprazamentoMedico: aprazamentoParaGravar(linha(p, "d3"), dieta(3, 1000), p, quem, agora) };
  const amanha = fortalezaLocal(2026, 12, 11, 11, 40);
  const p2 = planejarAprazamentoMedico([dieta(3, 1000)], historicoDosItens([[it]]), amanha);
  const l = linha(p2, "d3");
  assert.strictEqual(l.origem, "anterior");
  assert.strictEqual(l.nutricao?.modo, "volume");
  assert.deepStrictEqual(l.nutricao?.volumes, { 9: 267, 15: 400, 21: 333 });
});

test("dieta em etapas fora do 'alternar todos' dos medicamentos", () => {
  const med = { status: "active", validated: true, schedule: "", id: "m", name: "Ondansetrona", category: "medication", dose: "8 mg", route: "EV", posology: "8/8h" };
  const med2 = { ...med, id: "m2", name: "Metoclopramida" };
  const p = planejarAprazamentoMedico([dieta(3, 1000), med, med2], [], agora);
  const g = gruposDeFrequencia(p).find((x) => x.intervaloH === 8);
  assert.ok(!g || g.itens === 2, `so os medicamentos: ${g?.itens}`);
});

test("hidratacao EV e medicamento: sem controles de dieta", () => {
  const p = planejarAprazamentoMedico([hidratacao, { status: "active", validated: true, schedule: "", id: "m", name: "Dipirona", category: "medication", dose: "1 g", route: "EV", posology: "6/6h" }], [], agora);
  for (const l of p.linhas) assert.strictEqual(l.nutricao, undefined, l.itemId);
  const a = aprazamentoParaGravar(linha(p, "sf"), hidratacao, p, quem, agora);
  assert.strictEqual(a.modo, undefined);
  assert.strictEqual(a.volumePorHora, undefined);
});

test("dieta 6 etapas: grade da frequencia, como antes, com volume", () => {
  const p = planejarAprazamentoMedico([dieta(6, 1200)], [], agora);
  assert.strictEqual(horasOrd(p, "d6").length, 6);
  assert.ok(Object.values(linha(p, "d6").nutricao!.volumes).every((v) => v === 200));
});

// Dieta evoluida no editor (28/12/2026): vol/dia e etapas mudam sem mexer em nome,
// dose, via ou posologia. O aprazamento nao pode trazer horarios/volumes antigos.
const ontem = fortalezaLocal(2026, 12, 9, 11, 50);
const conferir = (it: Record<string, unknown>, quando: Date) => {
  const p = planejarAprazamentoMedico([it], [], quando);
  return aprazamentoParaGravar(linha(p, String(it.id)), it, p, quem, quando);
};

test("dieta evoluida (vol/dia 1200 -> 1600): volumes recalculados, sem herdar 300 mL", () => {
  const d1 = dieta(4, 1200, "ev");
  const a = conferir(d1, ontem);
  const hist = historicoDosItens([[{ ...d1, aprazamentoMedico: a }]]);
  const d2 = { ...d1, nutVolDay: "1600" };
  const l = linha(planejarAprazamentoMedico([d2], hist, agora), "ev");
  assert.deepStrictEqual(l.nutricao?.volumes, { 9: 400, 13: 400, 17: 400, 21: 400 });
  assert.strictEqual(l.nutricao?.aviso, null);
  assert.notStrictEqual(l.origem, "anterior");
});

test("dieta evoluida (4 -> 5 etapas): horarios e volumes da nova quantidade", () => {
  const d1 = dieta(4, 1200, "ev");
  const hist = historicoDosItens([[{ ...d1, aprazamentoMedico: conferir(d1, ontem) }]]);
  const d2 = { ...d1, nutVolDay: "1500", nutSteps: "5", nutFraction: "5x" };
  const p = planejarAprazamentoMedico([d2], hist, agora);
  assert.deepStrictEqual(horasOrd(p, "ev"), [3, 9, 14, 18, 22]);
  assert.deepStrictEqual(Object.values(linha(p, "ev").nutricao!.volumes), [300, 300, 300, 300, 300]);
});

test("dieta etapas -> continua 50 mL/h: sai da grade, sem horarios antigos", () => {
  const d1 = dieta(4, 1200, "ev");
  const hist = historicoDosItens([[{ ...d1, aprazamentoMedico: conferir(d1, ontem) }]]);
  const d2 = { ...d1, nutScheduleMode: "interval", dietInterval: "Contínua", infusionRate: "50", nutMode: "Contínua BIC" };
  const l = linha(planejarAprazamentoMedico([d2], hist, agora), "ev");
  assert.strictEqual(l.horarios.length, 0);
  assert.match(l.semHorario ?? "", /50 mL\/h/);
});

test("dieta sem mudanca: continua 'como na anterior' com os volumes conferidos", () => {
  const d1 = dieta(3, 900, "ev");
  const hist = historicoDosItens([[{ ...d1, aprazamentoMedico: conferir(d1, ontem) }]]);
  const l = linha(planejarAprazamentoMedico([d1], hist, agora), "ev");
  assert.strictEqual(l.origem, "anterior");
  assert.deepStrictEqual(Object.values(l.nutricao!.volumes).sort(), [300, 300, 300]);
});

test("impresso: dieta evoluida depois da conferencia sai em branco (reaprazar)", () => {
  const d1 = dieta(4, 1200, "ev");
  const a = conferir(d1, agora);
  const validatedAt = agora.toISOString();
  assert.ok(aprazamentoParaImpressao({ ...d1, aprazamentoMedico: a, validatedAt }), "sem edicao: imprime");
  assert.strictEqual(aprazamentoParaImpressao({ ...d1, nutVolDay: "1600", aprazamentoMedico: a, validatedAt }), null);
  assert.strictEqual(aprazamentoParaImpressao({ ...d1, nutSteps: "3", nutFraction: "3x", aprazamentoMedico: a, validatedAt }), null);
});

test("registro gravado antes da correcao: vale se os volumes batem, cai se a dieta mudou", () => {
  const d1 = dieta(4, 1200, "ev");
  const antigo = { ...conferir(d1, agora), assinatura: [d1.name, d1.dose, d1.route, d1.posology].map((v) => String(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()).join("|") };
  assert.notStrictEqual(antigo.assinatura, chaveItem(d1));
  const validatedAt = agora.toISOString();
  assert.ok(aprazamentoParaImpressao({ ...d1, aprazamentoMedico: antigo, validatedAt }), "mesma dieta: continua imprimindo");
  assert.strictEqual(aprazamentoParaImpressao({ ...d1, nutVolDay: "1600", aprazamentoMedico: antigo, validatedAt }), null);
  assert.strictEqual(historicoDosItens([[{ ...d1, nutVolDay: "1600", aprazamentoMedico: antigo }]]).length, 0);
  assert.strictEqual(historicoDosItens([[{ ...d1, aprazamentoMedico: antigo }]]).length, 1);
});

test("medicamento: identidade nao muda (sem campos de dieta)", () => {
  const med = { name: "Dipirona", dose: "1 g", route: "EV", posology: "6/6h" };
  assert.strictEqual(chaveItem(med), "dipirona|1 g|ev|6/6h");
});
