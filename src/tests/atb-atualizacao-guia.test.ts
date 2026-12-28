// Atualizacao da Guia ATM (28/12/2026): extensao e edicao com historico,
// sincronizadas no item da prescricao e no snapshot que sai no impresso.
import { test } from "node:test";
import assert from "node:assert";
import {
  aplicarEdicaoGuia, guiaAtmEmitida, linhasAuditoriaGuia, mudancasGuia, validarEdicaoGuia,
  type ItemGuiaAtm,
} from "../lib/atbAtualizacao.ts";
import { dataTermino, diaDeTerapia, rotuloDia, situacaoEsquemaAtb } from "../lib/atbCurso.ts";

const HOJE = "2026-12-28";
const snapshot = {
  medication: "Meropenem", dose: "1 g", route: "EV", posology: "8/8h",
  startDate: "2026-12-25", plannedDuration: "7", justification: "Pneumonia hospitalar", infectionSite: "Pulmão",
};
const base = (): ItemGuiaAtm & { status: string; category: string } => ({
  id: "atb1", name: "Meropenem", status: "active", category: "antimicrobial",
  atbStartDate: "2026-12-25", atbPlannedDays: "7", atbInfectionSite: "Pulmão",
  atbJustification: "Pneumonia hospitalar", atbCultureCollected: "pendente", atbCultureResult: "",
  atbGuideSnapshot: { ...snapshot }, instructions: "Infundir em 3h",
});
const quem = { nome: "Dr. Teste", crm: "1234", userId: "u1", email: "t@x" };
const ed = (tipo: "edicao" | "extensao", id = "e1", em = "2026-12-28T13:00:00.000Z", motivo = "Antibiótico indisponível na farmácia") =>
  ({ id, tipo, em, motivo, por: quem, senhaConfirmada: tipo === "edicao" });

test("guia emitida = tem snapshot", () => {
  assert.strictEqual(guiaAtmEmitida(base()), true);
  assert.strictEqual(guiaAtmEmitida({ ...base(), atbGuideSnapshot: undefined }), false);
  assert.strictEqual(guiaAtmEmitida(null), false);
});

test("extensao 7 -> 10: item, snapshot, historico e nota sincronizados", () => {
  const it = base();
  assert.strictEqual(validarEdicaoGuia(it, { atbPlannedDays: "10" }, "Aguardar cultura de controle", "extensao", HOJE).erro, null);
  const r = aplicarEdicaoGuia(it, { atbPlannedDays: "10" }, ed("extensao", "x1", "2026-12-28T13:00:00.000Z", "Aguardar cultura de controle"));
  assert.strictEqual(r.atbPlannedDays, "10");
  assert.strictEqual(r.atbGuideSnapshot?.plannedDuration, "10");
  assert.strictEqual(r.atbGuideSnapshot?.startDate, "2026-12-25", "inicio nao muda");
  assert.strictEqual(r.atbGuideSnapshot?.updateKind, "extensao");
  assert.match(r.atbJustification ?? "", /Pneumonia hospitalar\nExtensão de 7 para 10 dias — Aguardar cultura/);
  assert.match(r.atbGuideSnapshot?.justification ?? "", /\[28\/12\/2026\] Extensão de 7 para 10 dias/);
  assert.match(r.instructions ?? "", /^Infundir em 3h\n\[28\/12\/2026\] Extensão de 7 para 10 dias/);
  assert.strictEqual(r.atbEdicoes?.length, 1);
  assert.deepStrictEqual(r.atbEdicoes?.[0].mudancas, [{ campo: "atbPlannedDays", antes: "7", depois: "10" }]);
  assert.strictEqual(dataTermino(r.atbStartDate, r.atbPlannedDays), "2027-01-03");
  assert.strictEqual(it.atbPlannedDays, "7", "nao muta o original");
});

test("extensao invalida: igual, menor, ou mexendo em outro campo", () => {
  const it = base();
  assert.match(validarEdicaoGuia(it, { atbPlannedDays: "7" }, "motivo suficiente", "extensao", HOJE).erro ?? "", /maior que a atual/);
  assert.match(validarEdicaoGuia(it, { atbPlannedDays: "5" }, "motivo suficiente", "extensao", HOJE).erro ?? "", /maior que a atual/);
  assert.match(validarEdicaoGuia(it, { atbPlannedDays: "10", atbStartDate: "2026-12-26" }, "motivo suficiente", "extensao", HOJE).erro ?? "", /Editar/);
  assert.match(validarEdicaoGuia(it, { atbPlannedDays: "10" }, "curto", "extensao", HOJE).erro ?? "", /mínimo 10/);
});

test("edicao: ATB indisponivel, inicio adiado de 25/12 para 27/12 — D e termino seguem", () => {
  const it = base();
  const novos = { atbStartDate: "2026-12-27", atbPlannedDays: "7" };
  const v = validarEdicaoGuia(it, novos, "Meropenem indisponível até 27/12", "edicao", HOJE);
  assert.strictEqual(v.erro, null);
  const r = aplicarEdicaoGuia(it, novos, ed("edicao"));
  assert.strictEqual(r.atbStartDate, "2026-12-27");
  assert.strictEqual(r.atbGuideSnapshot?.startDate, "2026-12-27");
  assert.strictEqual(r.atbGuideSnapshot?.updatedBy, "Dr. Teste");
  assert.strictEqual(diaDeTerapia(r.atbStartDate, HOJE), 2);
  assert.strictEqual(rotuloDia(r.atbStartDate, r.atbPlannedDays, HOJE), "D2/7");
  assert.strictEqual(dataTermino(r.atbStartDate, r.atbPlannedDays), "2027-01-02");
  assert.deepStrictEqual(r.atbEdicoes?.[0].mudancas, [{ campo: "atbStartDate", antes: "2026-12-25", depois: "2026-12-27" }], "so o que mudou");
  assert.strictEqual(r.atbEdicoes?.[0].senhaConfirmada, true);
  assert.match(r.instructions ?? "", /Guia atualizada \(início 25\/12\/2026 → 27\/12\/2026\) — Antibiótico indisponível/);
  assert.strictEqual(r.atbJustification, "Pneumonia hospitalar", "justificativa clinica intacta na edicao");
});

test("edicao muda tudo: inicio, duracao, sitio, justificativa e cultura", () => {
  const it = base();
  const novos = {
    atbStartDate: "2026-12-26", atbPlannedDays: "14", atbInfectionSite: "Corrente sanguínea",
    atbJustification: "Bacteremia por K. pneumoniae", atbCultureCollected: "sim", atbCultureResult: "K. pneumoniae KPC",
  };
  assert.strictEqual(validarEdicaoGuia(it, novos, "Resultado de hemocultura", "edicao", HOJE).erro, null);
  const r = aplicarEdicaoGuia(it, novos, ed("edicao"));
  assert.strictEqual(r.atbEdicoes?.[0].mudancas.length, 6);
  assert.strictEqual(r.atbGuideSnapshot?.infectionSite, "Corrente sanguínea");
  assert.strictEqual(r.atbGuideSnapshot?.justification, "Bacteremia por K. pneumoniae");
  assert.strictEqual(r.atbGuideSnapshot?.cultureCollected, "sim");
  assert.strictEqual(r.atbGuideSnapshot?.cultureResult, "K. pneumoniae KPC");
  assert.strictEqual(r.atbGuideSnapshot?.plannedDuration, "14");
});

test("limites: inicio ate 7 dias a frente e 60 atras; duracao 1 a 90 inteira; motivo; sem mudanca", () => {
  const it = base();
  const m = "motivo suficiente";
  assert.strictEqual(validarEdicaoGuia(it, { atbStartDate: "2027-01-04" }, m, "edicao", HOJE).erro, null, "+7 aceita");
  assert.match(validarEdicaoGuia(it, { atbStartDate: "2027-01-05" }, m, "edicao", HOJE).erro ?? "", /7 dias à frente/);
  assert.strictEqual(validarEdicaoGuia(it, { atbStartDate: "2026-10-29" }, m, "edicao", HOJE).erro, null, "-60 aceita");
  assert.match(validarEdicaoGuia(it, { atbStartDate: "2026-10-28" }, m, "edicao", HOJE).erro ?? "", /60 dias atrás/);
  assert.match(validarEdicaoGuia(it, { atbStartDate: "2026-02-30" }, m, "edicao", HOJE).erro ?? "", /data de início válida/);
  assert.match(validarEdicaoGuia(it, { atbStartDate: "" }, m, "edicao", HOJE).erro ?? "", /data de início válida/);
  for (const d of ["0", "91", "7.5", "-3", "abc", ""]) {
    assert.match(validarEdicaoGuia(it, { atbPlannedDays: d }, m, "edicao", HOJE).erro ?? "", /1 a 90/, `duracao ${JSON.stringify(d)}`);
  }
  assert.strictEqual(validarEdicaoGuia(it, { atbPlannedDays: "90" }, m, "edicao", HOJE).erro, null);
  assert.match(validarEdicaoGuia(it, { atbPlannedDays: "8" }, "   curto  ", "edicao", HOJE).erro ?? "", /mínimo 10/);
  assert.match(validarEdicaoGuia(it, { atbStartDate: "2026-12-25", atbPlannedDays: "7" }, m, "edicao", HOJE).erro ?? "", /Nenhum campo/);
  assert.deepStrictEqual(mudancasGuia(it, { atbPlannedDays: "07" }), [], "07 = 7");
});

test("avisos: termino ja passou, termino hoje, inicio futuro", () => {
  const it = base();
  const m = "motivo suficiente";
  const passou = validarEdicaoGuia(it, { atbPlannedDays: "3" }, m, "edicao", HOJE);
  assert.strictEqual(passou.erro, null);
  assert.match(passou.avisos.join(" "), /27\/12\/2026\) já passou/);
  assert.match(validarEdicaoGuia(it, { atbPlannedDays: "4" }, m, "edicao", HOJE).avisos.join(" "), /é hoje/);
  assert.match(validarEdicaoGuia(it, { atbStartDate: "2026-12-30" }, m, "edicao", HOJE).avisos.join(" "), /inicia 30\/12\/2026/);
});

test("termino passado depois da edicao: o fim de esquema pede decisao (mesma fonte)", () => {
  const r = aplicarEdicaoGuia(base(), { atbPlannedDays: "3" }, ed("edicao"));
  const sit = situacaoEsquemaAtb(r, new Date("2026-12-28T15:00:00Z"));
  assert.strictEqual(sit.situacao, "concluido");
});

test("item sem guia emitida (sem snapshot): atualiza campos e historico, nao inventa snapshot", () => {
  const it = { ...base(), atbGuideSnapshot: undefined };
  const r = aplicarEdicaoGuia(it, { atbStartDate: "2026-12-26" }, ed("edicao"));
  assert.strictEqual(r.atbStartDate, "2026-12-26");
  assert.strictEqual(r.atbGuideSnapshot, undefined);
  assert.strictEqual(r.atbEdicoes?.length, 1);
});

test("edicoes se acumulam em ordem; extensao apos edicao parte dos valores editados", () => {
  let r = aplicarEdicaoGuia(base(), { atbStartDate: "2026-12-27" }, ed("edicao", "e1"));
  r = aplicarEdicaoGuia(r, { atbPlannedDays: "10" }, ed("extensao", "e2", "2026-12-29T13:00:00.000Z", "Resposta parcial ao tratamento"));
  assert.deepStrictEqual(r.atbEdicoes?.map((e) => e.id), ["e1", "e2"]);
  assert.strictEqual(r.atbGuideSnapshot?.startDate, "2026-12-27");
  assert.strictEqual(r.atbGuideSnapshot?.plannedDuration, "10");
  assert.strictEqual(r.atbGuideSnapshot?.updateKind, "extensao");
  assert.strictEqual(dataTermino(r.atbStartDate, r.atbPlannedDays), "2027-01-05");
});

test("sem mudanca real: item volta identico, sem historico", () => {
  const it = base();
  assert.strictEqual(aplicarEdicaoGuia(it, { atbPlannedDays: "7" }, ed("edicao")), it);
});

test("auditoria: uma linha por campo, dedupe por edicao ja auditada", () => {
  let r = aplicarEdicaoGuia(base(), { atbStartDate: "2026-12-27", atbPlannedDays: "8" }, ed("edicao", "e1"));
  r = aplicarEdicaoGuia(r, { atbPlannedDays: "10" }, ed("extensao", "e2"));
  const ctx = { prescricaoId: "p1", internacaoId: "i1", pacienteId: "pa1", hospitalId: "h1" };
  const a = linhasAuditoriaGuia([r], new Set(), ctx);
  assert.deepStrictEqual(a.edicaoIds, ["e1", "e2"]);
  assert.strictEqual(a.linhas.length, 3);
  assert.deepStrictEqual(a.linhas.map((l) => l.tipo_evento), ["edicao_guia_atm", "edicao_guia_atm", "extensao_guia_atm"]);
  assert.deepStrictEqual(a.linhas.map((l) => [l.campo_alterado, l.valor_antigo, l.valor_novo]), [
    ["atbStartDate", "2026-12-25", "2026-12-27"], ["atbPlannedDays", "7", "8"], ["atbPlannedDays", "8", "10"],
  ]);
  assert.strictEqual(a.linhas[0].internacao_id, "i1");
  assert.strictEqual(a.linhas[0].motivo, "Antibiótico indisponível na farmácia");
  assert.strictEqual((a.linhas[0].dados_novos as { senha_confirmada: boolean }).senha_confirmada, true);
  const b = linhasAuditoriaGuia([r], new Set(["e1"]), ctx);
  assert.deepStrictEqual(b.edicaoIds, ["e2"]);
  assert.strictEqual(b.linhas.length, 1);
  assert.strictEqual(linhasAuditoriaGuia([base()], new Set(), ctx).linhas.length, 0);
});
