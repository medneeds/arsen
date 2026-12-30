/**
 * Dose programada (30/12/2026): 48/48h, 72/72h, 1x/semana, semanas alternadas
 * e datas programadas. Dia de referencia = dia clinico (05h -> 05h).
 * Rodar: npx tsx src/tests/dose-programada.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  alternarData, descricaoProgramacao, estadoProgramado, estadoProgramadoAgora, modoProgramado,
  normalizarProgramacao, programacaoAoTrocarPosologia, rotuloSituacao,
} from "../lib/doseProgramada.ts";
import { HORAS_DOSE_PROGRAMADA, itensAprazaveis, planejarAprazamento } from "../lib/aprazamentoItens.ts";
import { intervaloHoras, parseFrequencia } from "../lib/aprazamentoHmdm.ts";
import { textoSemHorarioDoItem } from "../lib/aprazamentoMedico.ts";
import { prescriptionValidityWindow } from "../lib/prescriptionValidity.ts";
import { fortalezaLocal, fortalezaParts } from "../lib/docPrefixes.ts";
import { PRESCRIPTION_INTERVAL_VALUES, ANTIMICROBIAL_INTERVAL_VALUES } from "../lib/prescriptionIntervals.ts";
import { POSOLOGIES } from "../data/medicationsDatabase.ts";

const est = (pos: string, prog: unknown, dia: string) => estadoProgramado(pos, prog, dia);

test("modo: quais posologias sao programadas", () => {
  assert.deepEqual(modoProgramado("48/48h"), { modo: "a_cada", dias: 2 });
  assert.deepEqual(modoProgramado("72/72h"), { modo: "a_cada", dias: 3 });
  assert.deepEqual(modoProgramado("96/96h"), { modo: "a_cada", dias: 4 });
  assert.deepEqual(modoProgramado("1x/semana"), { modo: "a_cada", dias: 7 });
  assert.deepEqual(modoProgramado("Semanas alternadas"), { modo: "semanas_alternadas" });
  assert.deepEqual(modoProgramado("datas programadas"), { modo: "datas" });
  for (const p of ["24/24h", "12/12h", "1x/dia", "Dose única", "ACM", "", "-", "60/60h"]) assert.equal(modoProgramado(p), null, p);
  assert.equal(estadoProgramado("8/8h", { inicio: "2026-12-30" }, "2026-12-30"), null);
});

test("a cada 2 dias: dia da dose, vespera, virada de ano", () => {
  const p = { inicio: "2026-12-30" };
  assert.deepEqual(est("48/48h", p, "2026-12-30"), { situacao: "dose_hoje", dia: "2026-12-30", proxima: "2027-01-01", pendencia: null });
  assert.deepEqual(est("48/48h", p, "2026-12-31"), { situacao: "sem_dose_hoje", dia: "2026-12-31", proxima: "2027-01-01", pendencia: null });
  assert.equal(est("48/48h", p, "2027-01-01")?.situacao, "dose_hoje");
});

test("a cada 2 dias: contagem exata em fevereiro (sem ano bissexto em 2027)", () => {
  // 30/12/2026 -> 28/02/2027 = 60 dias (dose); 01/03/2027 = 61 dias (sem dose)
  assert.equal(est("48/48h", { inicio: "2026-12-30" }, "2027-02-28")?.situacao, "dose_hoje");
  assert.deepEqual(est("48/48h", { inicio: "2026-12-30" }, "2027-03-01")?.proxima, "2027-03-02");
});

test("a cada 3 dias e 1x/semana atravessando mes e ano", () => {
  assert.equal(est("72/72h", { inicio: "2026-12-30" }, "2027-01-02")?.situacao, "dose_hoje");
  assert.deepEqual(est("72/72h", { inicio: "2026-12-30" }, "2027-01-01")?.proxima, "2027-01-02");
  assert.equal(est("1x/semana", { inicio: "2026-12-28" }, "2027-01-04")?.situacao, "dose_hoje");
  assert.deepEqual(est("1x/semana", { inicio: "2026-12-28" }, "2027-01-03")?.proxima, "2027-01-04");
  assert.deepEqual(est("1x/semana", { inicio: "2026-12-28" }, "2026-12-28")?.proxima, "2027-01-04");
});

test("antes da 1a dose: sem dose, proxima = 1a dose", () => {
  assert.deepEqual(est("1x/semana", { inicio: "2027-01-05" }, "2026-12-30"), { situacao: "sem_dose_hoje", dia: "2026-12-30", proxima: "2027-01-05", pendencia: null });
});

test("item antigo sem 1a dose: pendente, sem horario", () => {
  for (const pos of ["48/48h", "72/72h", "1x/semana", "Semanas alternadas"]) {
    const r = est(pos, undefined, "2026-12-30");
    assert.equal(r?.situacao, "sem_programacao", pos);
    assert.equal(r?.pendencia, "defina a data da 1ª dose", pos);
  }
  assert.equal(est("48/48h", { inicio: "2026-02-30" }, "2026-12-30")?.situacao, "sem_programacao"); // data inexistente
  assert.equal(est("48/48h", { inicio: "30/12/2026" }, "2026-12-30")?.situacao, "sem_programacao"); // formato errado
});

test("semanas alternadas: semana sim (dom-sab da 1a dose), semana nao", () => {
  // 29/12/2026 e terca; semana sim = 27/12 (dom) a 02/01 (sab)
  const p = { inicio: "2026-12-29", diasSemana: [2, 5] }; // ter, sex
  assert.equal(est("Semanas alternadas", p, "2026-12-29")?.situacao, "dose_hoje");
  assert.equal(est("Semanas alternadas", p, "2026-12-29")?.proxima, "2027-01-01");
  assert.equal(est("Semanas alternadas", p, "2027-01-01")?.situacao, "dose_hoje"); // sexta, ainda semana sim
  assert.equal(est("Semanas alternadas", p, "2026-12-31")?.situacao, "sem_dose_hoje"); // quinta
  assert.equal(est("Semanas alternadas", p, "2027-01-05")?.situacao, "sem_dose_hoje"); // terca da semana nao
  assert.equal(est("Semanas alternadas", p, "2027-01-05")?.proxima, "2027-01-12");
  assert.equal(est("Semanas alternadas", p, "2027-01-12")?.situacao, "dose_hoje");
  assert.equal(est("Semanas alternadas", p, "2027-01-15")?.situacao, "dose_hoje");
  assert.equal(est("Semanas alternadas", p, "2027-01-19")?.situacao, "sem_dose_hoje");
});

test("semanas alternadas: dia marcado antes da 1a dose na mesma semana nao conta", () => {
  const p = { inicio: "2026-12-29", diasSemana: [0] }; // domingo; 27/12 e antes da 1a dose
  const r = est("Semanas alternadas", p, "2026-12-29");
  assert.equal(r?.situacao, "sem_dose_hoje");
  assert.equal(r?.proxima, "2027-01-10"); // domingo da semana sim seguinte
  assert.equal(est("Semanas alternadas", p, "2026-12-27")?.situacao, "sem_dose_hoje");
});

test("semanas alternadas sem dias marcados: vale o dia da semana da 1a dose", () => {
  const p = { inicio: "2026-12-29" };
  assert.equal(est("Semanas alternadas", p, "2026-12-29")?.situacao, "dose_hoje");
  assert.equal(est("Semanas alternadas", p, "2026-12-29")?.proxima, "2027-01-12");
});

test("datas programadas: fora de ordem, repetidas, invalidas; ultima e encerrada", () => {
  const p = { datas: ["2027-01-05", "2026-12-30", "2026-12-30", "xx", "2027-02-30"] };
  assert.deepEqual(normalizarProgramacao(p).datas, ["2026-12-30", "2027-01-05"]);
  assert.deepEqual(est("Datas programadas", p, "2026-12-30"), { situacao: "dose_hoje", dia: "2026-12-30", proxima: "2027-01-05", pendencia: null });
  assert.deepEqual(est("Datas programadas", p, "2026-12-31")?.proxima, "2027-01-05");
  assert.deepEqual(est("Datas programadas", p, "2027-01-05"), { situacao: "dose_hoje", dia: "2027-01-05", proxima: null, pendencia: null });
  assert.equal(est("Datas programadas", p, "2027-01-06")?.situacao, "encerrada");
  assert.equal(est("Datas programadas", {}, "2026-12-30")?.pendencia, "selecione as datas programadas");
  assert.equal(est("Datas programadas", p, "2026-12-29")?.proxima, "2026-12-30");
});

test("dia clinico: 04h30 ainda e o dia anterior; 05h ja e o dia", () => {
  const p = { datas: ["2026-12-30"] };
  assert.equal(estadoProgramadoAgora("Datas programadas", p, fortalezaLocal(2026, 12, 31, 4, 30))?.situacao, "dose_hoje");
  assert.equal(estadoProgramadoAgora("Datas programadas", p, fortalezaLocal(2026, 12, 31, 5, 0))?.situacao, "encerrada");
  assert.equal(estadoProgramadoAgora("Datas programadas", p, fortalezaLocal(2026, 12, 30, 4, 59))?.situacao, "sem_dose_hoje");
});

test("rotulos e descricao", () => {
  assert.equal(rotuloSituacao(est("48/48h", { inicio: "2026-12-30" }, "2026-12-30")), "Dose programada hoje (30/12) · próxima 01/01");
  assert.equal(rotuloSituacao(est("48/48h", { inicio: "2026-12-30" }, "2026-12-31")), "Sem dose hoje · próxima 01/01");
  assert.equal(rotuloSituacao(est("Datas programadas", { datas: ["2026-12-30"] }, "2026-12-30")), "Dose programada hoje (30/12) · última data programada");
  assert.equal(rotuloSituacao(est("1x/semana", {}, "2026-12-30")), "Programação pendente: defina a data da 1ª dose");
  assert.equal(descricaoProgramacao("1x/semana", { inicio: "2026-12-28" }), "1ª dose 28/12/2026");
  assert.equal(descricaoProgramacao("Semanas alternadas", { inicio: "2026-12-29", diasSemana: [5, 2] }), "ter, sex · semana da 1ª dose 29/12/2026");
  assert.equal(descricaoProgramacao("Datas programadas", { datas: ["2027-01-05", "2026-12-30"] }), "datas: 30/12, 05/01");
  assert.equal(descricaoProgramacao("8/8h", { inicio: "2026-12-28" }), "");
});

test("trocar posologia no card: 1a dose nasce hoje (dia clinico), datas nao se presumem", () => {
  const madrugada = fortalezaLocal(2026, 12, 31, 3, 0); // dia clinico 30/12
  assert.equal(programacaoAoTrocarPosologia("8/8h", { inicio: "2026-12-30" }, madrugada), undefined);
  assert.deepEqual(programacaoAoTrocarPosologia("48/48h", undefined, madrugada), { inicio: "2026-12-30" });
  assert.deepEqual(programacaoAoTrocarPosologia("1x/semana", { inicio: "2026-12-20" }, madrugada), { inicio: "2026-12-20" });
  assert.deepEqual(programacaoAoTrocarPosologia("Semanas alternadas", undefined, madrugada), { inicio: "2026-12-30", diasSemana: [3] });
  assert.deepEqual(programacaoAoTrocarPosologia("Datas programadas", undefined, madrugada), {});
  assert.deepEqual(programacaoAoTrocarPosologia("Datas programadas", { datas: ["2027-01-02"] }, madrugada), { datas: ["2027-01-02"] });
});

test("calendario: clicar marca e desmarca a data", () => {
  let p = alternarData({}, "2027-01-02");
  p = alternarData(p, "2026-12-31");
  assert.deepEqual(p.datas, ["2026-12-31", "2027-01-02"]);
  p = alternarData(p, "2027-01-02");
  assert.deepEqual(p.datas, ["2026-12-31"]);
  assert.deepEqual(alternarData(p, "lixo").datas, ["2026-12-31"]);
});

test("listas de intervalo: opcoes novas no card; guia ATB sem as que pedem calendario", () => {
  for (const v of ["1x/semana", "Semanas alternadas", "Datas programadas"]) {
    assert.ok(PRESCRIPTION_INTERVAL_VALUES.includes(v), v);
    assert.ok(POSOLOGIES.includes(v), v);
  }
  assert.ok(POSOLOGIES.includes("72/72h"));
  assert.ok(ANTIMICROBIAL_INTERVAL_VALUES.includes("1x/semana"));
  assert.ok(!ANTIMICROBIAL_INTERVAL_VALUES.includes("Datas programadas"));
  assert.ok(!ANTIMICROBIAL_INTERVAL_VALUES.includes("Semanas alternadas"));
  assert.equal(parseFrequencia("Datas programadas").tipo, "programado");
  assert.equal(intervaloHoras(parseFrequencia("Semanas alternadas")), 24);
});

// ── Aprazamento ─────────────────────────────────────────────────────────────

const agora = fortalezaLocal(2026, 12, 30, 13, 0); // vigencia 30/12 12h -> 31/12 12h; dia clinico 30/12
const w = prescriptionValidityWindow(agora);
const hora = (d: Date) => fortalezaParts(d).hour;
const ITENS = [
  { id: "hoje", name: "Vancomicina", category: "antimicrobial", status: "active", route: "EV", posology: "48/48h", programacao: { inicio: "2026-12-30" }, atbStartDate: "2026-12-20" },
  { id: "ontem", name: "Polimixina B", category: "antimicrobial", status: "active", route: "EV", posology: "48/48h", programacao: { inicio: "2026-12-29" } },
  { id: "antigo", name: "Penicilina Benzatina", category: "medication", status: "active", route: "IM", posology: "1x/semana" },
  { id: "datas", name: "Metotrexato", category: "medication", status: "active", route: "VO", posology: "Datas programadas", programacao: { datas: ["2026-12-30", "2027-01-06"] }, schedule: "08h" },
  { id: "diario", name: "Omeprazol", category: "medication", status: "active", route: "VO", posology: "1x/dia", schedule: "06h" },
];

test("aprazamento: so o dia programado ganha horario; o resto fica sem horario e explica", () => {
  const its = itensAprazaveis(ITENS, agora);
  const by = new Map(its.map((i) => [i.itemId, i]));
  assert.equal(by.get("hoje")?.tipo, "grade");
  assert.match(by.get("hoje")?.nota ?? "", /dose programada do dia 30\/12 · próxima 01\/01/);
  assert.equal(by.get("ontem")?.tipo, "orientacao");
  assert.match(by.get("ontem")?.nota ?? "", /sem dose nesta vigência · próxima 31\/12/);
  assert.equal(by.get("antigo")?.tipo, "orientacao");
  assert.match(by.get("antigo")?.nota ?? "", /defina a data da 1ª dose/);
  assert.equal(by.get("datas")?.tipo, "grade");
  assert.deepEqual(by.get("datas")?.recomendacao, []); // 08h seria o dia clinico seguinte
  assert.equal(by.get("diario")?.tipo, "grade");
  assert.equal(by.get("diario")?.programado, undefined);
  assert.deepEqual(by.get("diario")?.recomendacao, [6]);
});

test("aprazamento: a dose programada nunca cai nas 05h-11h (dia clinico seguinte)", () => {
  const its = itensAprazaveis(ITENS, agora);
  for (const i of its.filter((x) => x.programado)) {
    for (const o of i.opcoesProprias ?? []) for (const h of o.hours) assert.ok(HORAS_DOSE_PROGRAMADA.includes(h), `${i.itemId} ${h}h`);
  }
  const plano = planejarAprazamento(its, w, agora, []);
  const ids = plano.map((p) => p.item.itemId);
  assert.ok(ids.includes("hoje") && ids.includes("datas"));
  assert.ok(!ids.includes("ontem") && !ids.includes("antigo"));
  for (const p of plano.filter((x) => x.item.programado)) {
    assert.equal(p.sugestao.horarios.length, 1, p.item.itemId);
    for (const d of p.sugestao.horarios) assert.ok(HORAS_DOSE_PROGRAMADA.includes(hora(d)), `${p.item.itemId} ${hora(d)}h`);
  }
});

test("aprazamento as 08h: a vigencia ainda e a do dia anterior; dose de hoje vai para a vigencia das 12h", () => {
  const manha = fortalezaLocal(2026, 12, 31, 8, 0); // vigencia 30/12 12h -> 31/12 12h
  const it = [{ id: "x", name: "Vancomicina", category: "antimicrobial", status: "active", route: "EV", posology: "48/48h", programacao: { inicio: "2026-12-31" } }];
  assert.equal(itensAprazaveis(it, manha)[0].tipo, "orientacao");
  const tarde = fortalezaLocal(2026, 12, 31, 12, 30); // vigencia 31/12 12h
  assert.equal(itensAprazaveis(it, tarde)[0].tipo, "grade");
});

test("impresso do medico: item fora do dia programado mostra a proxima data", () => {
  const txt = textoSemHorarioDoItem(ITENS[1], agora);
  assert.match(txt ?? "", /sem dose nesta vigência · próxima 31\/12/);
  assert.equal(textoSemHorarioDoItem(ITENS[0], agora), null); // dia da dose: tem grade
});
