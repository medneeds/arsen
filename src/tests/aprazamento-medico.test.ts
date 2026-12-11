/** Aprazamento automatico na validacao medica (temporario) — casos de borda. */
import { test } from "node:test";
import assert from "node:assert";
import {
  aprazamentoParaGravar, aprazamentoParaImpressao, caixasDoImpresso, chaveItem, historicoDosItens,
  janelaDaValidacao, planejarAprazamentoMedico, rodapeAprazamento, trocarOpcao, type AprazamentoMedico,
} from "../lib/aprazamentoMedico.ts";
import { itensAprazaveis } from "../lib/aprazamentoItens.ts";
import { fortalezaLocal, fortalezaParts } from "../lib/docPrefixes.ts";

const L = (d: number, h: number, m = 0) => fortalezaLocal(2026, 12, d, h, m);
const hm = (d: Date) => { const p = fortalezaParts(d); return p.minute ? `${p.hour}:${String(p.minute).padStart(2, "0")}` : `${p.hour}`; };

const item = (id: string, name: string, dose: string, route: string, posology: string, category = "medication", extra: Record<string, unknown> = {}) =>
  ({ id, name, dose, route, posology, category, status: "active", validated: true, schedule: "", ...extra });

/** aprazamentoMedico conferido na vigencia de 10/12 12h. */
const conferido = (it: Record<string, unknown>, horas: number[], extra: Partial<AprazamentoMedico> = {}): AprazamentoMedico => ({
  versao: 1,
  janelaInicio: L(10, 12).toISOString(),
  horarios: horas.map((h) => (h >= 12 ? L(10, h) : L(11, h)).toISOString()),
  proximas: [],
  origem: "grade",
  opcao: null,
  assinatura: chaveItem(it as never),
  confirmadoPor: "Dr. Teste",
  confirmadoPorCrm: "0000",
  confirmadoEm: L(10, 11, 52).toISOString(),
  ...extra,
});

// Prescricao de ontem (10/12), ja conferida.
const ONTEM = (() => {
  const mero = item("m0", "Meropenem", "1g", "EV", "8/8h", "antimicrobial", { atbStartDate: "2026-12-08" });
  const dip = item("d0", "Dipirona", "1g", "EV", "6/6h");
  const ome = item("o0", "Omeprazol", "40mg", "EV", "1x/dia");
  const eno = item("e0", "Enoxaparina", "40mg", "SC", "24/24h", "high_alert", { highAlert: true });
  const fur = item("f0", "Furosemida", "20mg", "EV", "1x/dia");
  return [
    { ...mero, aprazamentoMedico: conferido(mero, [14, 22, 6]) },
    { ...dip, aprazamentoMedico: conferido(dip, [18, 0, 6, 12]) },
    { ...ome, aprazamentoMedico: conferido(ome, [6]) },
    { ...eno, aprazamentoMedico: conferido(eno, [22]) },
    { ...fur, aprazamentoMedico: conferido(fur, [16]) },
  ];
})();

const HOJE = [
  item("mero", "Meropenem", "1g", "EV", "8/8h", "antimicrobial", { atbStartDate: "2026-12-08" }),
  item("ptz", "Piperacilina + tazobactam", "4,5g", "EV", "6/6h", "antimicrobial", { atbStartDate: "2026-12-11" }),
  item("dip", "Dipirona", "1g", "EV", "6/6h"),
  item("ond", "Ondansetrona", "8mg", "EV", "8/8h"),
  item("ome", "Omeprazol", "40mg", "EV", "1x/dia", "medication", { schedule: "08:00" }),
  item("eno", "Enoxaparina", "40mg", "SC", "24/24h", "high_alert", { highAlert: true }),
  item("fur", "Furosemida", "20mg", "EV", "12/12h"),
  item("nor", "Noradrenalina", "4mg/250ml", "EV", "Contínua (BIC)", "high_alert", { highAlert: true }),
  item("ins", "Insulina regular (correção)", "conforme HGT", "SC", "Conforme glicemia capilar"),
  item("meto", "Metoclopramida", "10mg", "EV", "8/8h S/N"),
  item("pend", "Tramadol", "100mg", "EV", "8/8h", "medication", { validated: false }),
  item("susp", "Bromoprida", "10mg", "EV", "8/8h", "medication", { status: "suspended" }),
];

const hist = historicoDosItens([ONTEM]);
const linhaDe = (p: ReturnType<typeof planejarAprazamentoMedico>, id: string) => p.linhas.find((l) => l.itemId === id)!;

test("vigencia: sempre a que comeca as 12h", () => {
  assert.strictEqual(janelaDaValidacao(L(11, 10, 40)).start.getTime(), L(11, 12).getTime());
  assert.strictEqual(janelaDaValidacao(L(11, 11, 59)).start.getTime(), L(11, 12).getTime());
  assert.strictEqual(janelaDaValidacao(L(11, 12, 0)).start.getTime(), L(11, 12).getTime());
  assert.strictEqual(janelaDaValidacao(L(11, 23, 30)).start.getTime(), L(11, 12).getTime());
  assert.strictEqual(janelaDaValidacao(L(12, 3, 0)).start.getTime(), L(12, 12).getTime());
});

test("validacao 12:25: historico, ATB novo, grade, posologia mudou, sem horario", () => {
  const p = planejarAprazamentoMedico(HOJE, hist, L(11, 12, 25));
  const ids = p.linhas.map((l) => l.itemId);
  assert.ok(!ids.includes("pend"), "item pendente de validacao fica fora");
  assert.ok(!ids.includes("susp"), "suspenso fica fora");

  const mero = linhaDe(p, "mero");
  assert.strictEqual(mero.origem, "anterior");
  assert.deepStrictEqual(mero.horarios.map(hm), ["14", "22", "6"]);

  const dip = linhaDe(p, "dip");
  assert.strictEqual(dip.origem, "anterior");
  assert.deepStrictEqual(dip.horarios.map(hm), ["18", "0", "6"]);
  assert.deepStrictEqual(dip.proximas, [12], "12h ja passou as 12:25: vai para a proxima prescricao");

  const ptz = linhaDe(p, "ptz");
  assert.strictEqual(ptz.origem, "atb_novo");
  assert.strictEqual(hm(ptz.horarios[0]), "12:25", "1a dose no momento da validacao");
  assert.match(ptz.aviso ?? "", /4h35/);

  const ome = linhaDe(p, "ome");
  assert.deepStrictEqual(ome.horarios.map(hm), ["6"], "catalogo 08:00 ignorado, historico 06h mantido");

  const fur = linhaDe(p, "fur");
  assert.strictEqual(fur.origem, "recalculado");
  assert.match(fur.nota ?? "", /desde a última dose/);

  const ond = linhaDe(p, "ond");
  assert.strictEqual(ond.origem, "grade");
  // intercala: ondansetrona nao divide hora com dipirona nem com os ATB
  const outros = new Set([...dip.horarios, ...ptz.horarios.slice(1), ...mero.horarios].map(hm));
  assert.ok(ond.horarios.every((d) => !outros.has(hm(d))), ond.horarios.map(hm).join(","));

  assert.strictEqual(linhaDe(p, "meto").origem, "sem_horario");
  assert.strictEqual(linhaDe(p, "meto").semHorario, "S/N · intervalo mín. 8h");
  assert.strictEqual(linhaDe(p, "nor").semHorario, "contínuo · sem aprazamento");
  assert.strictEqual(linhaDe(p, "ins").origem, "sem_horario");

  // nenhuma dose fora da vigencia nem antes da validacao
  for (const l of p.linhas) for (const d of l.horarios) {
    assert.ok(d.getTime() >= L(11, 12, 25).getTime() && d.getTime() < p.janela.end.getTime(), `${l.itemId} ${hm(d)}`);
  }
});

test("validacao 10:40 (antes das 12h): apraza a vigencia das 12h; ATB novo com 1a dose ja", () => {
  const p = planejarAprazamentoMedico(HOJE, hist, L(11, 10, 40));
  assert.strictEqual(p.janela.start.getTime(), L(11, 12).getTime());
  const ptz = linhaDe(p, "ptz");
  assert.strictEqual(hm(ptz.horarios[0]), "10:40");
  for (const d of ptz.horarios.slice(1)) assert.ok(d.getTime() >= L(11, 12).getTime());
  const dip = linhaDe(p, "dip");
  assert.deepStrictEqual(dip.horarios.map(hm), ["12", "18", "0", "6"], "vigencia inteira: 12h entra");
  assert.deepStrictEqual(dip.proximas, []);
  for (const l of p.linhas) if (l.itemId !== "ptz") for (const d of l.horarios) assert.ok(d.getTime() >= L(11, 12).getTime(), l.itemId);
});

test("posologia mudou com intervalo curto desde a ultima dose: aviso", () => {
  const fur = item("f0", "Furosemida", "20mg", "EV", "1x/dia");
  const h = historicoDosItens([[{ ...fur, aprazamentoMedico: conferido(fur, [10]) }]]); // ultima dose 11/12 10h
  const p = planejarAprazamentoMedico([item("fur", "Furosemida", "20mg", "EV", "12/12h")], h, L(11, 12, 25));
  const l = linhaDe(p, "fur");
  assert.strictEqual(l.origem, "recalculado");
  assert.match(l.aviso ?? "", /menor que 12h/);
});

test("historico ignora item editado depois da conferencia", () => {
  const dip = item("d0", "Dipirona", "1g", "EV", "6/6h");
  const editado = { ...dip, dose: "500mg", aprazamentoMedico: conferido(dip, [18, 0, 6, 12]) };
  assert.deepStrictEqual(historicoDosItens([[editado]]), []);
});

test("revalidacao na mesma vigencia reaproveita o que foi conferido", () => {
  const p1 = planejarAprazamentoMedico(HOJE, hist, L(11, 12, 25));
  const gravados = HOJE.map((it) => {
    const l = p1.linhas.find((x) => x.itemId === it.id);
    const a = l ? aprazamentoParaGravar(l, it, p1, { nome: "Dr. Teste", crm: "0000" }, L(11, 12, 27)) : null;
    return a ? { ...it, aprazamentoMedico: a } : it;
  });
  const p2 = planejarAprazamentoMedico(gravados, historicoDosItens([gravados, ONTEM]), L(11, 15, 0));
  const ond = linhaDe(p2, "ond");
  assert.strictEqual(ond.origem, "anterior");
  assert.strictEqual(ond.opcoes[0].label, "Como conferido");
  // as doses que ja passaram as 15h nao reaparecem
  for (const l of p2.linhas) for (const d of l.horarios) assert.ok(d.getTime() >= L(11, 15).getTime(), l.itemId);
});

test("impresso: so sai com item intacto e validado na mesma vigencia", () => {
  const p = planejarAprazamentoMedico(HOJE, hist, L(11, 12, 25));
  const it = { ...HOJE[2], validatedAt: L(11, 12, 25).toISOString() };
  const a = aprazamentoParaGravar(linhaDe(p, "dip"), it, p, { nome: "Dr. Teste", crm: "0000" }, L(11, 12, 27))!;
  const gravado = { ...it, aprazamentoMedico: a };
  assert.ok(aprazamentoParaImpressao(gravado));
  assert.deepStrictEqual(caixasDoImpresso(a).map((c) => c.rotulo + (c.proxima ? "*" : "")), ["18h", "00h", "06h", "12h*"]);
  // editado depois
  assert.strictEqual(aprazamentoParaImpressao({ ...gravado, posology: "8/8h" }), null);
  // renovado na virada (05h do dia 12) e revalidado as 09h do dia 12: outra vigencia
  assert.strictEqual(aprazamentoParaImpressao({ ...gravado, validatedAt: L(12, 9, 0).toISOString() }), null);
  // renovado sem validar
  assert.strictEqual(aprazamentoParaImpressao({ ...gravado, validatedAt: undefined }), null);
  // suspenso
  assert.strictEqual(aprazamentoParaImpressao({ ...gravado, status: "suspended" }), null);
  // campo corrompido
  assert.strictEqual(aprazamentoParaImpressao({ ...gravado, aprazamentoMedico: { versao: 2 } }), null);
  assert.match(rodapeAprazamento([gravado]) ?? "", /DR\. TESTE · CRM 0000 em 11\/12\/2026 12:27/);
  assert.strictEqual(rodapeAprazamento([it]), null);
});

test("ATB novo: 1a dose marcada no impresso; sem horario nao grava", () => {
  const p = planejarAprazamentoMedico(HOJE, hist, L(11, 12, 25));
  const ptz = { ...HOJE[1], validatedAt: L(11, 12, 25).toISOString() };
  const a = aprazamentoParaGravar(linhaDe(p, "ptz"), ptz, p, { nome: "X", crm: "" }, L(11, 12, 27))!;
  const cx = caixasDoImpresso(a);
  assert.strictEqual(cx[0].rotulo, "12:25");
  assert.ok(cx[0].primeira && !cx[1].primeira);
  assert.strictEqual(aprazamentoParaGravar(linhaDe(p, "meto"), HOJE[9], p, { nome: "X", crm: "" }, L(11, 12, 27)), null);
});

test("trocar opcao da grade recalcula so aquela linha", () => {
  const p = planejarAprazamentoMedico(HOJE, hist, L(11, 12, 25));
  const ond = linhaDe(p, "ond");
  const outra = ond.opcoes.find((o) => o.key !== ond.opcaoKey)!;
  const p2 = trocarOpcao(p, "ond", outra.key);
  const l2 = linhaDe(p2, "ond");
  assert.strictEqual(l2.opcaoKey, outra.key);
  assert.ok(l2.horarios.every((d) => outra.hours.includes(fortalezaParts(d).hour)));
  assert.strictEqual(linhaDe(p2, "dip"), linhaDe(p, "dip"));
  // ATB novo mantem a 1a dose ao trocar de grade
  const ptz = linhaDe(p, "ptz");
  const p3 = trocarOpcao(p, "ptz", ptz.opcoes.find((o) => o.key !== ptz.opcaoKey)!.key);
  assert.strictEqual(hm(linhaDe(p3, "ptz").horarios[0]), "12:25");
});

test("S/N com intervalo nao ganha horario fixo tambem no aprazamento da enfermagem", () => {
  const [m] = itensAprazaveis([item("m", "Metoclopramida", "10mg", "EV", "8/8h S/N")], L(11, 13));
  assert.strictEqual(m.tipo, "sn");
  const [v] = itensAprazaveis([item("v", "Dipirona", "1g", "EV", "4x/dia S/N")], L(11, 13));
  assert.strictEqual(v.tipo, "sn");
  const [g] = itensAprazaveis([item("g", "Dipirona", "1g", "EV", "6/6h")], L(11, 13));
  assert.strictEqual(g.tipo, "grade");
});

test("impresso: texto para item sem horario fixo", async () => {
  const { textoSemHorarioDoItem } = await import("../lib/aprazamentoMedico.ts");
  assert.strictEqual(textoSemHorarioDoItem(item("m", "Metoclopramida", "10mg", "EV", "8/8h S/N")), "S/N · intervalo mín. 8h");
  assert.strictEqual(textoSemHorarioDoItem(item("n", "Noradrenalina", "4mg", "EV", "Contínua (BIC)")), "contínuo · sem aprazamento");
  assert.strictEqual(textoSemHorarioDoItem(item("d", "Dipirona", "1g", "EV", "6/6h")), null, "item com grade nao recebe texto");
  assert.strictEqual(textoSemHorarioDoItem(item("x", "Dieta", "-", "SNE", "Contínua", "nutrition")), null, "dieta fora");
  assert.strictEqual(textoSemHorarioDoItem(item("s", "Bromoprida", "10mg", "EV", "8/8h S/N", "medication", { status: "suspended" })), null);
});
