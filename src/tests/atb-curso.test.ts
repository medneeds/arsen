/** Curso de antimicrobiano: fonte unica de D, termino e continuidade (48h). */
import { test } from "node:test";
import assert from "node:assert";
import {
  dataCivil, diaDeTerapia, dataTermino, dataBR, rotuloDia, duracaoDias,
  chaveAntimicrobiano, cursosAtbEmAndamento, cursoDoAntimicrobiano,
} from "../lib/atbCurso.ts";

// Instantes em UTC; Fortaleza = UTC-3.
const utc = (s: string) => new Date(s);

test("data civil de Fortaleza, independente do fuso do navegador", () => {
  assert.strictEqual(dataCivil(utc("2026-12-15T02:30:00Z")), "2026-12-14"); // 23h30 do dia 14 em Fortaleza
  assert.strictEqual(dataCivil(utc("2026-12-15T03:00:00Z")), "2026-12-15"); // 00h00 do dia 15
});

test("dia de terapia: D1 no inicio, vira a meia-noite de Fortaleza", () => {
  assert.strictEqual(diaDeTerapia("2026-12-10", "2026-12-10"), 1);
  assert.strictEqual(diaDeTerapia("2026-12-10", "2026-12-14"), 5);
  assert.strictEqual(diaDeTerapia("2026-12-10", utc("2026-12-15T02:59:00Z")), 5); // 23h59 do dia 14
  assert.strictEqual(diaDeTerapia("2026-12-10", utc("2026-12-15T03:00:00Z")), 6);
  assert.strictEqual(diaDeTerapia("2026-12-16", "2026-12-14"), -1); // inicio futuro
  assert.strictEqual(diaDeTerapia("", "2026-12-14"), null);
  assert.strictEqual(diaDeTerapia("2026-02-31", "2026-12-14"), null);
  // atravessa virada de mes e de ano
  assert.strictEqual(diaDeTerapia("2026-12-28", "2027-01-03"), 7);
});

test("termino = ultimo dia de tratamento (inicio + N - 1)", () => {
  assert.strictEqual(dataTermino("2026-11-22", 7), "2026-11-28");
  assert.strictEqual(dataTermino("2026-11-22", "7"), "2026-11-28");
  assert.strictEqual(dataTermino("2026-11-22", 1), "2026-11-22");
  assert.strictEqual(dataTermino("2026-12-28", 14), "2027-01-10");
  assert.strictEqual(dataTermino("2026-11-22", ""), null);
  assert.strictEqual(dataTermino("2026-11-22", "0"), null);
  assert.strictEqual(dataTermino("", 7), null);
  // no ultimo dia, D == N
  assert.strictEqual(diaDeTerapia("2026-11-22", dataTermino("2026-11-22", 7)!), 7);
});

test("rotulos e formatos", () => {
  assert.strictEqual(dataBR("2026-11-28"), "28/11/2026");
  assert.strictEqual(dataBR("lixo"), "");
  assert.strictEqual(rotuloDia("2026-12-10", 7, "2026-12-14"), "D5/7");
  assert.strictEqual(rotuloDia("2026-12-10", "", "2026-12-14"), "D5");
  assert.strictEqual(rotuloDia("2026-12-16", 7, "2026-12-14"), "inicia 16/12/2026");
  assert.strictEqual(duracaoDias(" 10 "), 10);
  assert.strictEqual(duracaoDias("abc"), null);
});

test("chave do antimicrobiano pelo nome", () => {
  assert.strictEqual(chaveAntimicrobiano("Piperacilina + Tazobactam"), chaveAntimicrobiano("Piperacilina/Tazobactam"));
  assert.strictEqual(chaveAntimicrobiano("Piperacilina + Tazobactam 4g + 0,5g Fr-amp"), chaveAntimicrobiano("PIPERACILINA+TAZOBACTAM"));
  assert.notStrictEqual(chaveAntimicrobiano("Ampicilina"), chaveAntimicrobiano("Ampicilina + Sulbactam"));
  assert.strictEqual(chaveAntimicrobiano("Polimixina B"), "polimixina");
  assert.strictEqual(chaveAntimicrobiano("Meropeném 1g"), "meropenem");
  assert.strictEqual(chaveAntimicrobiano("Meropenem 1 g pó para solução injetável"), "meropenem");
  assert.notStrictEqual(chaveAntimicrobiano("Penicilina Benzatina"), chaveAntimicrobiano("Penicilina Cristalina"));
  assert.strictEqual(chaveAntimicrobiano(""), "");
  assert.strictEqual(chaveAntimicrobiano(undefined), "");
});

const atb = (name: string, extra: Record<string, unknown> = {}) => ({
  name, category: "antimicrobial", status: "active",
  atbStartDate: "2026-12-10", atbPlannedDays: "7", atbInfectionSite: "Pulmonar", ...extra,
});

test("continuidade: ATB ativo na prescricao vigente continua o curso", () => {
  const agora = utc("2026-12-14T13:00:00Z");
  const cursos = cursosAtbEmAndamento([], [{ criadoEm: "2026-12-13T15:00:00Z", itens: [atb("Vancomicina 1g")] }], agora);
  const c = cursoDoAntimicrobiano(cursos, "Vancomicina 500mg");
  assert.ok(c);
  assert.strictEqual(c!.inicio, "2026-12-10");
  assert.strictEqual(c!.duracao, "7");
  assert.strictEqual(c!.sitio, "Pulmonar");
  assert.strictEqual(c!.ativo, true);
});

test("continuidade: suspenso agora para reescrever (ajuste de dose) continua", () => {
  const agora = utc("2026-12-14T13:00:00Z");
  const atuais = [atb("Vancomicina 1g", { status: "suspended", suspendedAt: "2026-12-14T12:55:00Z" })];
  const c = cursoDoAntimicrobiano(cursosAtbEmAndamento(atuais, [], agora), "Vancomicina 1,5g");
  assert.strictEqual(c?.inicio, "2026-12-10");
});

test("continuidade: janela de 48h desde a ultima vez em uso", () => {
  const agora = utc("2026-12-14T13:00:00Z");
  const suspensoHa = (h: number) => [atb("Meropenem", {
    status: "suspended", suspendedAt: new Date(agora.getTime() - h * 3_600_000).toISOString(),
  })];
  assert.ok(cursoDoAntimicrobiano(cursosAtbEmAndamento(suspensoHa(47), [], agora), "Meropenem"));
  assert.ok(cursoDoAntimicrobiano(cursosAtbEmAndamento(suspensoHa(48), [], agora), "Meropenem"));
  assert.strictEqual(cursoDoAntimicrobiano(cursosAtbEmAndamento(suspensoHa(49), [], agora), "Meropenem"), null);
});

test("continuidade: prescricao antiga conta ate a criacao da seguinte", () => {
  const agora = utc("2026-12-14T13:00:00Z");
  const anteriores = [
    // ATB saiu da prescricao no dia 11 (nao estava na seguinte): visto ate 11/12 15h -> > 48h
    { criadoEm: "2026-12-10T15:00:00Z", itens: [atb("Ceftriaxona")] },
    { criadoEm: "2026-12-11T15:00:00Z", itens: [] },
    { criadoEm: "2026-12-13T15:00:00Z", itens: [atb("Cefepima", { atbStartDate: "2026-12-11" })] },
  ];
  const cursos = cursosAtbEmAndamento([], anteriores, agora);
  assert.strictEqual(cursoDoAntimicrobiano(cursos, "Ceftriaxona"), null);
  assert.strictEqual(cursoDoAntimicrobiano(cursos, "Cefepima")?.inicio, "2026-12-11");

  // saiu ha menos de 48h: continua
  const recentes = [
    { criadoEm: "2026-12-12T15:00:00Z", itens: [atb("Ceftriaxona")] },
    { criadoEm: "2026-12-13T15:00:00Z", itens: [] },
  ];
  assert.ok(cursoDoAntimicrobiano(cursosAtbEmAndamento([], recentes, agora), "Ceftriaxona"));
});

test("continuidade: prevalece o registro mais recente do mesmo farmaco", () => {
  const agora = utc("2026-12-14T13:00:00Z");
  const anteriores = [{ criadoEm: "2026-12-13T15:00:00Z", itens: [atb("Meropenem", { atbStartDate: "2026-12-05" })] }];
  // reiniciado conscientemente hoje (D1 novo) na prescricao aberta
  const atuais = [atb("Meropenem 2g", { atbStartDate: "2026-12-14", atbPlannedDays: "14" })];
  const c = cursoDoAntimicrobiano(cursosAtbEmAndamento(atuais, anteriores, agora), "Meropenem");
  assert.strictEqual(c?.inicio, "2026-12-14");
  assert.strictEqual(c?.duracao, "14");
});

test("continuidade: nao mistura farmacos, ignora nao-ATB e item sem data", () => {
  const agora = utc("2026-12-14T13:00:00Z");
  const atuais = [
    atb("Ampicilina"),
    { name: "Ampicilina + Sulbactam", category: "medication", status: "active", atbStartDate: "2026-12-01" },
    atb("Vancomicina", { atbStartDate: "" }),
  ];
  const cursos = cursosAtbEmAndamento(atuais, [], agora);
  assert.strictEqual(cursoDoAntimicrobiano(cursos, "Ampicilina + Sulbactam"), null);
  assert.strictEqual(cursoDoAntimicrobiano(cursos, "Vancomicina"), null);
  assert.ok(cursoDoAntimicrobiano(cursos, "Ampicilina"));
});

test("continuidade: entradas malformadas nao quebram", () => {
  const agora = utc("2026-12-14T13:00:00Z");
  assert.deepStrictEqual(cursosAtbEmAndamento([null, 1, "x"], [{ criadoEm: "lixo", itens: [atb("Meropenem")] }, { criadoEm: "2026-12-13T15:00:00Z", itens: null }], agora), []);
});

import { aplicarContinuidade, momentoSuspensao } from "../lib/atbCurso.ts";

test("suspensao gravada como dd/MM HH:mm (hora de Fortaleza)", () => {
  const ref = utc("2026-12-14T13:00:00Z");
  assert.strictEqual(momentoSuspensao("14/12 09:55", ref)?.toISOString(), "2026-12-14T12:55:00.000Z");
  // virada de ano: suspenso em 31/12, prescricao de 01/01
  assert.strictEqual(momentoSuspensao("31/12 22:00", utc("2027-01-01T13:00:00Z"))?.toISOString(), "2027-01-01T01:00:00.000Z");
  assert.strictEqual(momentoSuspensao("2026-12-14T12:00:00Z", ref)?.toISOString(), "2026-12-14T12:00:00.000Z");
  assert.strictEqual(momentoSuspensao("", ref), null);
  assert.strictEqual(momentoSuspensao("32/12 10:00", ref), null);
});

test("suspenso ha 3 dias na prescricao vigente nao continua", () => {
  const agora = utc("2026-12-14T13:00:00Z");
  const anteriores = [{ criadoEm: "2026-12-11T10:00:00Z", itens: [atb("Meropenem", { status: "suspended", suspendedAt: "11/12 08:00" })] }];
  assert.strictEqual(cursoDoAntimicrobiano(cursosAtbEmAndamento([], anteriores, agora), "Meropenem"), null);
});

test("guia: aplica, preserva campos digitados, desfaz ao trocar de farmaco e respeita decisao", () => {
  const cursos = cursosAtbEmAndamento([atb("Vancomicina", { atbPlannedDays: "14", atbInfectionSite: "Bacteremia" })], [], utc("2026-12-14T13:00:00Z"));
  const vazia = { medication: "Vancomicina 1g", startDate: "2026-12-14", plannedDuration: "", infectionSite: "" };
  const a = aplicarContinuidade(vazia, cursos, "2026-12-14");
  assert.strictEqual(a.startDate, "2026-12-10");
  assert.strictEqual(a.plannedDuration, "14");
  assert.strictEqual(a.infectionSite, "Bacteremia");
  assert.strictEqual(a.cursoContinuado, "2026-12-10");
  assert.strictEqual(aplicarContinuidade(a, cursos, "2026-12-14"), a); // idempotente

  const digitada = aplicarContinuidade({ ...vazia, plannedDuration: "7", infectionSite: "Pele" }, cursos, "2026-12-14");
  assert.strictEqual(digitada.plannedDuration, "7");
  assert.strictEqual(digitada.infectionSite, "Pele");

  const trocou = aplicarContinuidade({ ...a, medication: "Linezolida" }, cursos, "2026-12-14");
  assert.strictEqual(trocou.startDate, "2026-12-14");
  assert.strictEqual(trocou.cursoContinuado, undefined);

  const novo = { ...vazia, inicioDecidido: true };
  assert.strictEqual(aplicarContinuidade(novo, cursos, "2026-12-14"), novo);

  const semCurso = { ...vazia, medication: "Cefepima" };
  assert.strictEqual(aplicarContinuidade(semCurso, cursos, "2026-12-14"), semCurso);
});

import { linhasAntibioticosEmCurso } from "../lib/atbCurso.ts";

test("evolucao: linhas dos antibioticos ativos com D calculado", () => {
  const itens = [
    { name: "Meropenem", category: "antimicrobial", status: "active", dose: "1g", posology: "8/8h", route: "EV", atbStartDate: "2026-12-10", atbPlannedDays: "7" },
    { name: "Vancomicina", category: "antimicrobial", status: "active", dose: "500mg", doseValue: "1", doseUnit: "g", posology: "12/12h", route: "EV", atbStartDate: "2026-12-14", atbPlannedDays: "" },
    { name: "Ceftriaxona", category: "antimicrobial", status: "suspended", atbStartDate: "2026-12-01" },
    { name: "Dipirona", category: "medication", status: "active" },
    { name: "Fluconazol", category: "antimicrobial", status: "active", dose: "200mg", posology: "-", route: "VO" },
  ];
  assert.deepStrictEqual(linhasAntibioticosEmCurso(itens, "2026-12-14"), [
    "Meropenem 1g 8/8h EV (D5/7, início 10/12/2026, término 16/12/2026)",
    "Vancomicina 1 g 12/12h EV (D1, início 14/12/2026)",
    "Fluconazol 200mg VO (início não registrado)",
  ]);
  assert.deepStrictEqual(linhasAntibioticosEmCurso(null), []);
});

import { prorrogacaoPendente } from "../lib/atbCurso.ts";

test("guia: curso continuado alem da duracao exige nova duracao", () => {
  const base = { startDate: "2026-12-01", cursoContinuado: "2026-12-01" };
  assert.strictEqual(prorrogacaoPendente({ ...base, plannedDuration: "10" }, "2026-12-14"), 14); // D14/10
  assert.strictEqual(prorrogacaoPendente({ ...base, plannedDuration: "14" }, "2026-12-14"), null); // ultimo dia
  assert.strictEqual(prorrogacaoPendente({ ...base, plannedDuration: "21" }, "2026-12-14"), null);
  assert.strictEqual(prorrogacaoPendente({ ...base, plannedDuration: "" }, "2026-12-14"), null); // sem duracao
  assert.strictEqual(prorrogacaoPendente({ ...base, cursoContinuado: undefined, plannedDuration: "10" }, "2026-12-14"), null); // curso novo
});
