/**
 * Regra das 12h no fim do fluxo (Direcao Clinica, 15/12/2026) e item so com
 * doses da proxima prescricao (ex.: hidratacao 24/24h validada depois das 16h).
 * Aprazamento MEDICO na validacao; a enfermagem nao muda.
 */
import { test } from "node:test";
import assert from "node:assert";
import {
  aprazamentoParaGravar, aprazamentoParaImpressao, caixasDoImpresso, chaveItem, definirHorasAvulsas,
  historicoDosItens, horasDaLinha, planejarAprazamentoMedico, trocarOpcao, type AprazamentoMedico,
} from "../lib/aprazamentoMedico.ts";
import { suggestSchedule } from "../lib/aprazamentoHmdm.ts";
import { prescriptionValidityWindow } from "../lib/prescriptionValidity.ts";
import { fortalezaLocal, fortalezaParts } from "../lib/docPrefixes.ts";

const L = (d: number, h: number, m = 0) => fortalezaLocal(2026, 12, d, h, m);
const hm = (d: Date) => { const p = fortalezaParts(d); return p.minute ? `${p.hour}:${String(p.minute).padStart(2, "0")}` : `${p.hour}`; };
const item = (id: string, name: string, posology: string, category = "medication", extra: Record<string, unknown> = {}) =>
  ({ id, name, dose: "1g", route: "EV", posology, category, status: "active", validated: true, schedule: "", ...extra });
const linha = (p: ReturnType<typeof planejarAprazamentoMedico>, id: string) => p.linhas.find((l) => l.itemId === id)!;
const quem = { nome: "Dr. Teste", crm: "0000" };

/** Conferencia de ontem (vigencia 14/12 12h) com as doses dadas (instantes). */
const conferido = (it: Record<string, unknown>, doses: Date[], proximas: number[] = []): AprazamentoMedico => ({
  versao: 1, janelaInicio: L(14, 12).toISOString(), horarios: doses.map((d) => d.toISOString()), proximas,
  origem: "grade", opcao: null, assinatura: chaveItem(it as never), confirmadoPor: "Dr. Teste", confirmadoPorCrm: "0000",
  confirmadoEm: L(14, 9).toISOString(),
});

test("item novo 6/6h validado de manha: fluxo a partir das 13h, 12h no fim (dia seguinte)", () => {
  const p = planejarAprazamentoMedico([item("a", "Dipirona", "6/6h")], [], L(15, 8, 10));
  const l = linha(p, "a");
  assert.deepStrictEqual(l.horarios.map(hm), ["18", "0", "6", "12"]);
  assert.ok(l.horarios[0].getTime() >= L(15, 13).getTime(), "1a dose a partir das 13h");
  assert.strictEqual(l.horarios[3].getTime(), L(16, 12).getTime(), "12h de amanha");
  assert.ok(!l.horarios.some((d) => d.getTime() === L(15, 12).getTime()), "12h de hoje nao entra");
  assert.deepStrictEqual(l.proximas, []);
  assert.deepStrictEqual(horasDaLinha(l), [18, 0, 6, 12], "ordem do fluxo: 12h por ultimo");
});

test("todas as frequencias: nenhuma abre com 12h; com 12h na grade, 12h do dia seguinte e a ultima", () => {
  for (const f of ["24/24h", "12/12h", "8/8h", "6/6h", "4/4h", "3/3h", "2/2h", "1/1h"]) {
    for (const hora of [6, 10, 12.5, 14, 17, 20]) {
      const agora = L(15, Math.floor(hora), hora % 1 ? 30 : 10);
      const p = planejarAprazamentoMedico([item("x", "Omeprazol", f)], [], agora);
      const l = linha(p, "x");
      const fim = p.janela.end.getTime();
      assert.ok(!l.horarios.some((d) => d.getTime() === p.janela.start.getTime()), `${f} ${hora}: sem 12h de hoje`);
      if (l.horarios.some((d) => d.getTime() === fim)) {
        assert.strictEqual(l.horarios[l.horarios.length - 1].getTime(), fim, `${f} ${hora}: 12h no fim`);
        assert.ok(!l.proximas.includes(12), `${f} ${hora}: 12h nao repete como proxima`);
      }
      // nenhuma dose antes da validacao nem depois das 12h de amanha
      for (const d of l.horarios) assert.ok(d.getTime() >= Math.min(agora.getTime(), fim) && d.getTime() <= fim, `${f} ${hora} ${hm(d)}`);
      // horas totais (dose + proxima) = doses do dia
      const n = 24 / Number(f.split("/")[0]);
      assert.strictEqual(new Set(horasDaLinha(l)).size, n, `${f} ${hora}: ${horasDaLinha(l).join(",")}`);
    }
  }
});

test("2/2h (grade calculada): comeca 14h e termina 12h do dia seguinte", () => {
  const l = linha(planejarAprazamentoMedico([item("x", "Omeprazol", "2/2h")], [], L(15, 9)), "x");
  assert.strictEqual(hm(l.horarios[0]), "14");
  assert.strictEqual(hm(l.horarios[l.horarios.length - 1]), "12");
  assert.strictEqual(l.horarios.length, 12);
});

test("troca de opcao para grade com 12h (8/8h Alt 1): 20-04-12 do dia seguinte", () => {
  const p = planejarAprazamentoMedico([item("a", "Ondansetrona", "8/8h")], [], L(15, 8));
  const l = linha(trocarOpcao(p, "a", "8/8h:alt1"), "a");
  assert.deepStrictEqual(l.horarios.map(hm), ["20", "4", "12"]);
  assert.strictEqual(l.horarios[2].getTime(), L(16, 12).getTime());
});

test("ATB novo (excecao): 1a dose imediata e 12h de hoje continuam; intervalo nunca abaixo da metade", () => {
  const it = item("atb", "Piperacilina + tazobactam", "6/6h", "antimicrobial", { atbStartDate: "2026-12-15" });
  const p = planejarAprazamentoMedico([it], [], L(15, 5, 0));
  const l = linha(p, "atb");
  assert.strictEqual(l.origem, "atb_novo");
  assert.strictEqual(hm(l.horarios[0]), "5");
  assert.ok(l.horarios.some((d) => d.getTime() === L(15, 12).getTime()), "12h de hoje continua: senao 05h -> 18h");
  for (let i = 1; i < l.horarios.length; i++) {
    assert.ok(l.horarios[i].getTime() - l.horarios[i - 1].getTime() >= 3 * 3_600_000, l.horarios.map(hm).join(","));
  }
  const p2 = planejarAprazamentoMedico([it], [], L(15, 11, 30));
  const l2 = linha(p2, "atb");
  assert.ok(!l2.horarios.some((d) => d.getTime() === L(15, 12).getTime()), "12h colada a 1a dose (11:30) fica de fora");
});

test("transicao (17/12/2026): ontem com a regra antiga -> 12h de hoje NAO entram; so 12h de amanha", () => {
  const it = item("dip", "Dipirona", "6/6h");
  const ontem = [{ ...it, aprazamentoMedico: conferido(it, [L(14, 12), L(14, 18), L(15, 0), L(15, 6)]) }];
  const l = linha(planejarAprazamentoMedico([it], historicoDosItens([ontem]), L(15, 9)), "dip");
  assert.deepStrictEqual(l.horarios.map(hm), ["18", "0", "6", "12"]);
  assert.strictEqual(l.horarios[3].getTime(), L(16, 12).getTime());
  assert.strictEqual(l.manter12Hoje, false);
});

test("regra ja em uso: ontem previu as 12h de hoje -> nao duplica", () => {
  const it = item("dip", "Dipirona", "6/6h");
  const ontem = [{ ...it, aprazamentoMedico: conferido(it, [L(14, 18), L(15, 0), L(15, 6), L(15, 12)]) }];
  const l = linha(planejarAprazamentoMedico([it], historicoDosItens([ontem]), L(15, 9)), "dip");
  assert.deepStrictEqual(l.horarios.map(hm), ["18", "0", "6", "12"]);
  assert.strictEqual(l.horarios[3].getTime(), L(16, 12).getTime());
  assert.strictEqual(l.manter12Hoje, false);
});

test("dois dias seguidos com a regra: 12h sempre uma vez por dia, nunca duas", () => {
  const it = item("dip", "Dipirona", "6/6h");
  const p1 = planejarAprazamentoMedico([it], [], L(15, 9));
  const d1 = { ...it, aprazamentoMedico: aprazamentoParaGravar(linha(p1, "dip"), it, p1, quem, L(15, 9, 5)) };
  const p2 = planejarAprazamentoMedico([it], historicoDosItens([[d1]]), L(16, 9));
  const l2 = linha(p2, "dip");
  assert.deepStrictEqual(l2.horarios.map(hm), ["18", "0", "6", "12"]);
  assert.ok(!l2.horarios.some((d) => d.getTime() === L(16, 12).getTime()), "12h de 16/12 ja estava na prescricao de 15/12");
});

test("posologia mudou (17/12/2026): 12h de hoje NAO entram, mesmo com intervalo maior desde a ultima dose", () => {
  const velho = item("dip", "Dipirona", "8/8h");
  const novo = item("dip", "Dipirona", "6/6h");
  const ontem = [{ ...velho, aprazamentoMedico: conferido(velho, [L(14, 14), L(14, 22), L(15, 6)]) }];
  const l = linha(planejarAprazamentoMedico([novo], historicoDosItens([ontem]), L(15, 9)), "dip");
  assert.strictEqual(l.origem, "recalculado");
  assert.deepStrictEqual(l.horarios.map(hm), ["18", "0", "6", "12"]);
  assert.strictEqual(l.manter12Hoje, false);
  assert.match(l.nota ?? "", /12h desde a última dose/, "a nota mostra o intervalo para o medico conferir");
});

test("validacao de manha (8h a 12:59): nenhum item comum com dose antes das 13h, com ou sem historico", () => {
  const its = [item("a", "Dipirona", "6/6h"), item("b", "Bromoprida", "8/8h"), item("c", "Omeprazol", "12/12h"),
    item("d", "Enoxaparina", "24/24h"), item("e", "Paracetamol", "4/4h"), item("f", "Ondansetrona", "8/8h")];
  const ontem = its.map((it) => ({ ...it, aprazamentoMedico: conferido(it, [L(14, 12), L(14, 18), L(15, 0), L(15, 6)]) }));
  for (const hist of [[], historicoDosItens([ontem])]) {
    for (const [h, m] of [[6, 0], [8, 0], [10, 5], [11, 59], [12, 30]]) {
      const p = planejarAprazamentoMedico(its, hist, L(15, h, m));
      for (const l of p.linhas) for (const d of l.horarios) {
        assert.ok(d.getTime() >= L(15, 13).getTime(), `${l.nome} ${h}:${m} ${hm(d)} (${hist.length ? "historico" : "novo"})`);
      }
    }
  }
});

test("horarios avulsos: 12h vai para o dia seguinte; na hora em curso (12:25) vale como agora", () => {
  const it = item("a", "Dipirona", "6/6h");
  const manha = planejarAprazamentoMedico([it], [], L(15, 10));
  const l1 = linha(definirHorasAvulsas(manha, "a", [12, 18]), "a");
  assert.deepStrictEqual(l1.horarios.map((d) => d.toISOString()), [L(15, 18), L(16, 12)].map((d) => d.toISOString()));
  const meioDia = planejarAprazamentoMedico([it], [], L(15, 12, 25));
  const l2 = linha(definirHorasAvulsas(meioDia, "a", [12, 18]), "a");
  assert.strictEqual(hm(l2.horarios[0]), "12:25");
  const tarde = planejarAprazamentoMedico([it], [], L(15, 14));
  const l3 = linha(definirHorasAvulsas(tarde, "a", [12, 18]), "a");
  assert.deepStrictEqual(l3.horarios.map((d) => d.toISOString()), [L(15, 18), L(16, 12)].map((d) => d.toISOString()));
  assert.deepStrictEqual(l3.proximas, []);
});

test("impresso: 12h do dia seguinte marcada D+1", () => {
  const it = { ...item("a", "Dipirona", "6/6h"), validatedAt: L(15, 9).toISOString() };
  const p = planejarAprazamentoMedico([it], [], L(15, 9));
  const a = aprazamentoParaGravar(linha(p, "a"), it, p, quem, L(15, 9, 2));
  assert.deepStrictEqual(caixasDoImpresso(a).map((c) => c.rotulo), ["18h", "00h", "06h", "12h D+1"]);
});

test("item 24/24h validado depois das 16h: sai no impresso como proxima (antes ficava em branco)", () => {
  const it = { ...item("h", "Omeprazol", "24/24h"), validatedAt: L(15, 17, 10).toISOString() };
  const p = planejarAprazamentoMedico([it], [], L(15, 17, 10));
  const l = linha(p, "h");
  assert.strictEqual(l.horarios.length, 0);
  assert.deepStrictEqual(l.proximas, [16]);
  const a = aprazamentoParaGravar(l, it, p, quem, L(15, 17, 12));
  assert.notStrictEqual(a.origem, "sem_horario");
  const gravado = { ...it, aprazamentoMedico: a };
  assert.ok(aprazamentoParaImpressao(gravado), "coluna do impresso nao fica em branco");
  assert.deepStrictEqual(caixasDoImpresso(a).map((c) => c.rotulo + (c.proxima ? "*" : "")), ["16h*"]);
  // dia seguinte: historico com so a proxima mantem as 16h
  const p2 = planejarAprazamentoMedico([it], historicoDosItens([[gravado]]), L(16, 9));
  assert.deepStrictEqual(linha(p2, "h").horarios.map(hm), ["16"]);
});

test("enfermagem inalterada: sem a flag, a grade da enfermagem continua abrindo com 12h", () => {
  const w = prescriptionValidityWindow(L(15, 12));
  const s = suggestSchedule({ frequencia: "6/6h", agora: L(15, 12) }, w);
  assert.deepStrictEqual(s.horarios.map(hm), ["12", "18", "0", "6"]);
});

test("ATB novo: no dia seguinte a hora da 1a dose imediata NAO vira horario fixo", () => {
  const it = item("atb", "Cefepime", "6/6h", "antimicrobial", { atbStartDate: "2026-12-15" });
  const p1 = planejarAprazamentoMedico([it], [], L(15, 8, 10));
  const l1 = linha(p1, "atb");
  assert.strictEqual(hm(l1.horarios[0]), "8:10");
  const d1 = { ...it, aprazamentoMedico: aprazamentoParaGravar(l1, it, p1, quem, L(15, 8, 12)) };
  const l2 = linha(planejarAprazamentoMedico([it], historicoDosItens([[d1]]), L(16, 9)), "atb");
  assert.strictEqual(l2.origem, "anterior");
  assert.strictEqual(l2.horarios.length, 4, `6/6h = 4 doses: ${l2.horarios.map(hm).join(",")}`);
  assert.ok(!l2.horarios.some((d) => fortalezaParts(d).hour === 8), "sem 08h repetida");
  for (let i = 1; i < l2.horarios.length; i++) assert.ok(l2.horarios[i].getTime() - l2.horarios[i - 1].getTime() >= 5 * 3_600_000);
  // reabrir "Aprazar" no mesmo dia: so doses futuras, sem nova 1a dose
  const mesmo = linha(planejarAprazamentoMedico([it], historicoDosItens([[d1]]), L(15, 14)), "atb");
  assert.ok(mesmo.horarios.every((d) => d.getTime() >= L(15, 14).getTime()), mesmo.horarios.map(hm).join(","));
});

test("ATB novo 24/24h: dia seguinte vai para a grade, sem rotulo de posologia mudou", () => {
  const it = item("atb", "Ceftriaxona", "24/24h", "antimicrobial", { atbStartDate: "2026-12-15" });
  const p1 = planejarAprazamentoMedico([it], [], L(15, 17, 10));
  const d1 = { ...it, aprazamentoMedico: aprazamentoParaGravar(linha(p1, "atb"), it, p1, quem, L(15, 17, 12)) };
  const l2 = linha(planejarAprazamentoMedico([it], historicoDosItens([[d1]]), L(16, 9)), "atb");
  assert.strictEqual(l2.origem, "grade");
  assert.deepStrictEqual(l2.horarios.map(hm), ["16"]);
  assert.match(l2.nota ?? "", /desde a 1ª dose \(17:10\)/);
  assert.strictEqual(l2.aviso, null);
  // reabrir no mesmo dia: nao cria outra 1a dose
  const mesmo = linha(planejarAprazamentoMedico([it], historicoDosItens([[d1]]), L(15, 18)), "atb");
  assert.ok(!mesmo.horarios.some((d) => d.getTime() >= L(15, 18).getTime() && d.getTime() < L(15, 19).getTime()), mesmo.horarios.map(hm).join(","));
});

test("hidratacao nova: 1a fase na hora da validacao, seguintes na grade (como ATB novo)", () => {
  const soro = (pos: string) => item("h", "Soro fisiológico 0,9% 500mL", pos, "hydration", { dose: "500mL", route: "Intravenosa" });
  const l24 = linha(planejarAprazamentoMedico([soro("24/24h")], [], L(15, 17, 10)), "h");
  assert.strictEqual(l24.origem, "hidratacao_nova");
  assert.deepStrictEqual(l24.horarios.map(hm), ["17:10"], "comeca agora, nao amanha as 16h");
  // Validada de manha (17/12/2026): 1a fase as 14h, nao na hora da validacao.
  const l6 = linha(planejarAprazamentoMedico([soro("6/6h")], [], L(15, 8, 10)), "h");
  assert.strictEqual(hm(l6.horarios[0]), "14");
  for (const [h, m] of [[6, 0], [10, 5], [12, 59]]) {
    const lm = linha(planejarAprazamentoMedico([soro("24/24h")], [], L(15, h, m)), "h");
    assert.deepStrictEqual(lm.horarios.map(hm), ["14"], `24/24h validada ${h}:${m}`);
  }
  // 13h em diante: comeca na hora da validacao (regra de 16/12)
  assert.deepStrictEqual(linha(planejarAprazamentoMedico([soro("24/24h")], [], L(15, 13, 0)), "h").horarios.map(hm), ["13"]);
  // trocar a opcao da grade mantem a 1a fase as 14h
  const pm = planejarAprazamentoMedico([soro("12/12h")], [], L(15, 9));
  const lt = linha(trocarOpcao(pm, "h", "12/12h:alt1"), "h");
  assert.strictEqual(hm(lt.horarios[0]), "14");
  for (let i = 1; i < l6.horarios.length; i++) assert.ok(l6.horarios[i].getTime() - l6.horarios[i - 1].getTime() >= 3 * 3_600_000, l6.horarios.map(hm).join(","));
  // impresso marca a 1a fase
  const it = { ...soro("24/24h"), validatedAt: L(15, 17, 10).toISOString() };
  const p = planejarAprazamentoMedico([it], [], L(15, 17, 10));
  const a = aprazamentoParaGravar(linha(p, "h"), it, p, quem, L(15, 17, 12));
  assert.ok(caixasDoImpresso(a)[0].primeira);
  // dia seguinte: nao e mais nova; segue a grade, sem repetir 17h
  const l2 = linha(planejarAprazamentoMedico([it], historicoDosItens([[{ ...it, aprazamentoMedico: a }]]), L(16, 9)), "h");
  assert.strictEqual(l2.origem, "grade");
  assert.deepStrictEqual(l2.horarios.map(hm), ["16"]);
});

test("hidratacao com historico (renovada) nao comeca de novo na validacao", () => {
  const it = item("h", "Ringer lactato 500mL", "8/8h", "hydration", { dose: "500mL", route: "Intravenosa" });
  const ontem = [{ ...it, aprazamentoMedico: conferido(it, [L(14, 14), L(14, 22), L(15, 6)]) }];
  const l = linha(planejarAprazamentoMedico([it], historicoDosItens([ontem]), L(15, 9)), "h");
  assert.strictEqual(l.origem, "anterior");
  assert.deepStrictEqual(l.horarios.map(hm), ["14", "22", "6"]);
});
