/**
 * Fim do esquema antimicrobiano (25/12/2026): situacao pelo dia clinico
 * (05h -> 05h), bloqueio do esquema concluido e textos.
 * Rodar: npx tsx src/tests/atb-fim-esquema.test.ts
 */
import { test } from "node:test";
import assert from "node:assert";
import { alertasEsquemaAtb, diaClinico, erroExtensaoEsquema, exigeDecisaoEsquema, motivoEncerramentoEsquema, rotuloSituacaoEsquema, situacaoEsquemaAtb } from "../lib/atbCurso.ts";
import { fortalezaLocal } from "../lib/docPrefixes.ts";
import { buildAtbDayLine } from "../lib/atbLine.ts";

const atb = (inicio: string, dias: string | undefined, extra: Record<string, unknown> = {}) =>
  ({ category: "antimicrobial", status: "active", atbStartDate: inicio, atbPlannedDays: dias, ...extra });
// Meropenem 7 dias iniciado em 10/12: ultimo dia 16/12
const mero = atb("2026-12-10", "7");
const as = (d: number, h: number, m = 0) => fortalezaLocal(2026, 12, d, h, m);

test("dia clinico: antes das 05h e o dia anterior", () => {
  assert.strictEqual(diaClinico(as(16, 4, 59)), "2026-12-15");
  assert.strictEqual(diaClinico(as(16, 5, 0)), "2026-12-16");
  assert.strictEqual(diaClinico(as(16, 23, 59)), "2026-12-16");
  assert.strictEqual(diaClinico(fortalezaLocal(2027, 1, 1, 2, 0)), "2026-12-31", "virada de ano");
});

test("em curso, penultimo, ultimo e concluido", () => {
  assert.deepStrictEqual(situacaoEsquemaAtb(mero, as(14, 10)), { situacao: "em_curso", dia: 5, total: 7, termino: "2026-12-16" });
  assert.strictEqual(situacaoEsquemaAtb(mero, as(15, 10)).situacao, "penultimo");
  assert.strictEqual(situacaoEsquemaAtb(mero, as(16, 10)).situacao, "ultimo");
  const c = situacaoEsquemaAtb(mero, as(17, 6));
  assert.strictEqual(c.situacao, "concluido");
  assert.strictEqual(c.dia, 8);
});

test("madrugada: continua ultimo dia ate as 05h (nao conclui a meia-noite)", () => {
  assert.strictEqual(situacaoEsquemaAtb(mero, as(17, 0, 30)).situacao, "ultimo");
  assert.strictEqual(situacaoEsquemaAtb(mero, as(17, 4, 59)).situacao, "ultimo");
  assert.strictEqual(situacaoEsquemaAtb(mero, as(17, 5, 0)).situacao, "concluido");
});

test("esquemas curtos: 1 dia e 2 dias", () => {
  const um = atb("2026-12-10", "1");
  assert.strictEqual(situacaoEsquemaAtb(um, as(10, 9)).situacao, "ultimo", "D1/1 ja e ultimo dia");
  assert.strictEqual(situacaoEsquemaAtb(um, as(11, 9)).situacao, "concluido");
  const dois = atb("2026-12-10", "2");
  assert.strictEqual(situacaoEsquemaAtb(dois, as(10, 9)).situacao, "penultimo");
  assert.strictEqual(situacaoEsquemaAtb(dois, as(11, 9)).situacao, "ultimo");
});

test("sem duracao, sem inicio, inicio futuro, duracao invalida", () => {
  assert.strictEqual(situacaoEsquemaAtb(atb("2026-12-10", ""), as(14, 9)).situacao, "sem_duracao");
  assert.strictEqual(situacaoEsquemaAtb(atb("2026-12-10", "abc"), as(14, 9)).situacao, "sem_duracao");
  assert.strictEqual(situacaoEsquemaAtb(atb("2026-12-10", "0"), as(14, 9)).situacao, "sem_duracao");
  assert.strictEqual(situacaoEsquemaAtb(atb("", "7"), as(14, 9)).situacao, "sem_inicio");
  assert.strictEqual(situacaoEsquemaAtb(atb("2026-02-31", "7"), as(14, 9)).situacao, "sem_inicio");
  assert.strictEqual(situacaoEsquemaAtb(atb("2026-12-20", "7"), as(14, 9)).situacao, "nao_iniciado");
  assert.strictEqual(situacaoEsquemaAtb(null, as(14, 9)).situacao, "sem_inicio");
});

test("extensao: aumentar a duracao tira do concluido", () => {
  const ext = { ...mero, atbPlannedDays: "10" };
  assert.strictEqual(situacaoEsquemaAtb(ext, as(17, 9)).situacao, "em_curso");
  assert.strictEqual(situacaoEsquemaAtb(ext, as(19, 9)).situacao, "ultimo");
});

test("exige decisao: so antimicrobiano ativo concluido", () => {
  assert.strictEqual(exigeDecisaoEsquema(mero, as(17, 9)), true);
  assert.strictEqual(exigeDecisaoEsquema(mero, as(16, 9)), false, "ultimo dia nao bloqueia");
  assert.strictEqual(exigeDecisaoEsquema({ ...mero, status: "suspended" }, as(17, 9)), false);
  assert.strictEqual(exigeDecisaoEsquema({ ...mero, category: "medication" }, as(17, 9)), false);
  assert.strictEqual(exigeDecisaoEsquema(atb("2026-12-10", ""), as(30, 9)), false, "sem duracao nao bloqueia");
});

test("textos", () => {
  assert.strictEqual(rotuloSituacaoEsquema(situacaoEsquemaAtb(mero, as(15, 9))), "Termina amanhã (16/12)");
  assert.match(rotuloSituacaoEsquema(situacaoEsquemaAtb(mero, as(16, 9))) ?? "", /^ÚLTIMO DIA/);
  assert.strictEqual(rotuloSituacaoEsquema(situacaoEsquemaAtb(mero, as(17, 9))), "Esquema concluído em 16/12 — estender ou encerrar");
  assert.strictEqual(rotuloSituacaoEsquema(situacaoEsquemaAtb(mero, as(13, 9))), null);
  assert.strictEqual(motivoEncerramentoEsquema(situacaoEsquemaAtb(mero, as(17, 9))), "Esquema concluído (7 dias, último dia 16/12/2026) — encerrado pelo médico");
});

test("impresso: ultimo dia sai marcado; demais dias sem marca", () => {
  assert.strictEqual(buildAtbDayLine(mero, { ref: "2026-12-16" }), "D7/7 — 16/12/2026 (início 10/12/2026, previsão 16/12/2026) · ÚLTIMO DIA");
  assert.strictEqual(buildAtbDayLine(mero, { ref: "2026-12-15" }), "D6/7 — 15/12/2026 (início 10/12/2026, previsão 16/12/2026)");
  assert.strictEqual(buildAtbDayLine(atb("2026-12-10", ""), { ref: "2026-12-16" }), "D7 — 16/12/2026 (início 10/12/2026, previsão —)");
  // o selo do card usa so a parte antes do travessao
  assert.strictEqual(buildAtbDayLine(mero, { ref: "2026-12-16" })!.split(" — ")[0], "D7/7");
});

test("extensao: duracao maior, cobrindo hoje, com justificativa", () => {
  const c = situacaoEsquemaAtb(mero, as(18, 9)); // D9 de 7
  assert.match(erroExtensaoEsquema(c, "", "pneumonia grave") ?? "", /nova duração total/);
  assert.match(erroExtensaoEsquema(c, "7", "pneumonia grave") ?? "", /maior que 7/);
  assert.match(erroExtensaoEsquema(c, "8", "pneumonia grave") ?? "", /cobrir hoje \(D9\)/);
  assert.match(erroExtensaoEsquema(c, "10", "ok") ?? "", /justificativa/);
  assert.match(erroExtensaoEsquema(c, "7.5", "pneumonia grave") ?? "", /nova duração total/);
  assert.match(erroExtensaoEsquema(c, "120", "pneumonia grave") ?? "", /1 a 90/);
  assert.strictEqual(erroExtensaoEsquema(c, "10", "pneumonia grave, sem melhora"), null);
  assert.strictEqual(situacaoEsquemaAtb({ ...mero, atbPlannedDays: "10" }, as(18, 9)).situacao, "penultimo", "depois de estender");
});

test("alertas do paciente: ordem por gravidade, so ativos, texto", () => {
  const itens = [
    { ...atb("2026-12-12", "7"), name: "Vancomicina" },           // D6/7 em 17/12 -> penultimo? (12..18) D6 -> penultimo
    { ...atb("2026-12-10", "7"), name: "Meropenem" },              // D8 -> concluido
    { ...atb("2026-12-11", "7"), name: "Amicacina" },              // D7 -> ultimo
    { ...atb("2026-12-15", ""), name: "Ceftriaxona" },             // sem duracao
    { ...atb("2026-12-16", "7"), name: "Pip/Tazo" },               // D2 -> em curso (fora)
    { ...atb("2026-12-10", "7"), name: "Cefepime", status: "suspended" }, // suspenso (fora)
    { category: "medication", status: "active", name: "Dipirona" },
    null,
  ];
  const a = alertasEsquemaAtb(itens, as(17, 9));
  assert.deepStrictEqual(a.map((x) => [x.nome, x.esquema.situacao, x.nivel]), [
    ["Meropenem", "concluido", "critico"],
    ["Amicacina", "ultimo", "critico"],
    ["Vancomicina", "penultimo", "atencao"],
    ["Ceftriaxona", "sem_duracao", "atencao"],
  ]);
  assert.strictEqual(a[0].texto, "esquema concluído em 16/12 — aguarda decisão (estender ou encerrar)");
  assert.strictEqual(a[1].texto, "ÚLTIMO DIA (D7/7) — não renova amanhã sem extensão");
  assert.strictEqual(a[2].texto, "termina amanhã (D6/7)");
  assert.strictEqual(a[3].texto, "duração não definida (D3)");
  assert.deepStrictEqual(alertasEsquemaAtb(undefined), []);
  assert.deepStrictEqual(alertasEsquemaAtb("x"), []);
  // madrugada: Meropenem ainda e ultimo dia ate as 05h de 17/12
  assert.strictEqual(alertasEsquemaAtb(itens, as(17, 3))[0].esquema.situacao, "ultimo");
});
