/** Aprazamento automatico na validacao medica (temporario) — casos de borda. */
import { test } from "node:test";
import assert from "node:assert";
import {
  aprazamentoParaGravar, aprazamentoParaImpressao, caixasDoImpresso, chaveItem, historicoDosItens,
  avisoHorasAvulsas, definirHorasAvulsas, horasDaLinha, janelaDaValidacao, planejarAprazamentoMedico,
  restaurarSugestao, rodapeAprazamento, trocarOpcao, type AprazamentoMedico,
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
  // Regra das 12h (15/12/2026): as 12h vao para o fim, como 12h do dia seguinte nesta prescricao.
  assert.deepStrictEqual(dip.horarios.map(hm), ["18", "0", "6", "12"]);
  assert.strictEqual(dip.horarios[3].getTime(), p.janela.end.getTime(), "12h do dia seguinte");
  assert.deepStrictEqual(dip.proximas, [], "12h nao fica mais como proxima");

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
  // intercala: ondansetrona divide no maximo 1 hora com dipirona e os ATB. Com
  // a regra das 12h a dipirona tambem ocupa as 12h do dia seguinte e nenhuma
  // opcao de 8/8h fica livre neste cenario: vence a de menor choque.
  const outros = new Set([...dip.horarios, ...ptz.horarios.slice(1), ...mero.horarios].map(hm));
  assert.ok(ond.horarios.filter((d) => outros.has(hm(d))).length <= 1, ond.horarios.map(hm).join(","));
  assert.match(ond.nota ?? "", /1 choque/);

  assert.strictEqual(linhaDe(p, "meto").origem, "sem_horario");
  assert.strictEqual(linhaDe(p, "meto").semHorario, "S/N · intervalo mín. 8h");
  assert.strictEqual(linhaDe(p, "nor").semHorario, "contínuo · sem aprazamento");
  assert.strictEqual(linhaDe(p, "ins").origem, "sem_horario");

  // nenhuma dose fora da vigencia nem antes da validacao (unica excecao: 12h do dia seguinte, no fim)
  for (const l of p.linhas) for (const d of l.horarios) {
    const fim = d.getTime() === p.janela.end.getTime();
    assert.ok(d.getTime() >= L(11, 12, 25).getTime() && (d.getTime() < p.janela.end.getTime() || fim), `${l.itemId} ${hm(d)}`);
  }
});

test("validacao 10:40 (antes das 12h): apraza a vigencia das 12h; ATB novo com 1a dose ja", () => {
  const p = planejarAprazamentoMedico(HOJE, hist, L(11, 10, 40));
  assert.strictEqual(p.janela.start.getTime(), L(11, 12).getTime());
  const ptz = linhaDe(p, "ptz");
  assert.strictEqual(hm(ptz.horarios[0]), "10:40");
  for (const d of ptz.horarios.slice(1)) assert.ok(d.getTime() >= L(11, 12).getTime());
  const dip = linhaDe(p, "dip");
  // Transicao: a conferencia de ontem (regra antiga) nao deixou as 12h de hoje
  // previstas, entao as 12h de hoje continuam, e as de amanha entram no fim.
  assert.deepStrictEqual(dip.horarios.map(hm), ["12", "18", "0", "6", "12"], "transicao: 12h de hoje + 12h do dia seguinte");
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
  assert.deepStrictEqual(caixasDoImpresso(a).map((c) => c.rotulo + (c.proxima ? "*" : "")), ["18h", "00h", "06h", "12h D+1"]);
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
  const semHora = aprazamentoParaGravar(linhaDe(p, "meto"), HOJE[9], p, { nome: "X", crm: "" }, L(11, 12, 27));
  assert.strictEqual(semHora.origem, "sem_horario");
  assert.strictEqual(aprazamentoParaImpressao({ ...HOJE[9], validatedAt: L(11, 12, 25).toISOString(), aprazamentoMedico: semHora }), null);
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

test("avulso: horarios fora da grade em item de horario fixo, com avisos que nao bloqueiam", () => {
  const p0 = planejarAprazamentoMedico(HOJE, hist, L(11, 12, 25));
  // Ondansetrona 8/8h -> 15h, 23h, 07h (fora da grade institucional)
  const p = definirHorasAvulsas(p0, "ond", [15, 23, 7]);
  const ond = linhaDe(p, "ond");
  assert.strictEqual(ond.origem, "medico");
  assert.strictEqual(ond.opcaoKey, null);
  assert.deepStrictEqual(ond.horarios.map(hm), ["15", "23", "7"]);
  assert.deepStrictEqual(ond.proximas, []);
  assert.strictEqual(ond.aviso, null, "8/8h certinho nao avisa");
  assert.ok(ond.sugestao && ond.sugestao.origem !== "medico", "guarda a sugestao do sistema");
  // so a linha mexida muda
  assert.deepStrictEqual(linhaDe(p, "dip"), linhaDe(p0, "dip"));

  // intervalo curto e numero de doses errado avisam
  const p2 = definirHorasAvulsas(p0, "ond", [15, 17]);
  const a = linhaDe(p2, "ond").aviso ?? "";
  assert.ok(a.includes("2 horários para 8/8h (esperado 3)"), a);
  assert.ok(a.includes("15h → 17h: 2h"), a);
  assert.strictEqual(avisoHorasAvulsas([18, 6], "grade", 12), null);
  assert.ok((avisoHorasAvulsas([10, 12], "grade", 12) ?? "").includes("10h → 12h: 2h"));
});

test("avulso: hora ja passada vai para a proxima; hora em curso vale como agora", () => {
  const p0 = planejarAprazamentoMedico(HOJE, hist, L(11, 14, 10));
  const p = definirHorasAvulsas(p0, "ond", [13, 14, 22]);
  const ond = linhaDe(p, "ond");
  assert.deepStrictEqual(ond.horarios.map(hm), ["14:10", "22"], "14h validando 14:10 = dose agora");
  assert.deepStrictEqual(ond.proximas, [13], "13h ja passou: fica para a proxima");
  assert.deepStrictEqual(horasDaLinha(ond), [13, 14, 22]);

  // ATB novo das 12:25: reabrir as horas da linha nao perde a 1a dose
  const q0 = planejarAprazamentoMedico(HOJE, hist, L(11, 12, 25));
  const ptz = linhaDe(q0, "ptz");
  const q = definirHorasAvulsas(q0, "ptz", horasDaLinha(ptz));
  assert.strictEqual(hm(linhaDe(q, "ptz").horarios[0]), "12:25");
});

test("avulso: S/N e controle recebem horario; lista vazia deixa sem horario", () => {
  const p0 = planejarAprazamentoMedico(HOJE, hist, L(11, 12, 25));
  assert.strictEqual(linhaDe(p0, "meto").origem, "sem_horario");
  const p = definirHorasAvulsas(p0, "meto", [18, 6]);
  const meto = linhaDe(p, "meto");
  assert.strictEqual(meto.origem, "medico");
  assert.deepStrictEqual(meto.horarios.map(hm), ["18", "6"]);
  assert.strictEqual(meto.aviso, null, "S/N nao cobra numero de doses");
  assert.ok((avisoHorasAvulsas([18, 20], "sn", 8) ?? "").includes("menor que o intervalo"), "S/N cobra intervalo minimo");

  const vazio = linhaDe(definirHorasAvulsas(p0, "dip", []), "dip");
  assert.strictEqual(vazio.horarios.length, 0);
  assert.strictEqual(vazio.semHorario, "sem horário · enfermagem apraza");
  const quem = { nome: "Dr. Teste", crm: "1" };
  const dipIt = HOJE.find((i) => i.id === "dip")!;
  const tomb = aprazamentoParaGravar(vazio, dipIt, p0, quem, L(11, 12, 30));
  assert.strictEqual(tomb.origem, "sem_horario");
  assert.strictEqual(aprazamentoParaImpressao({ ...dipIt, validatedAt: L(11, 12, 25).toISOString(), aprazamentoMedico: tomb }), null, "sem horario nao imprime");
  // registro vazio mais recente apaga o historico de ontem (dipirona 6/6h conferida em 10/12)
  const h2 = historicoDosItens([[{ ...dipIt, aprazamentoMedico: tomb }], ONTEM]);
  assert.ok(!h2.some((e) => e.chave === chaveItem(dipIt)), "nao ressuscita horario antigo");
  assert.ok(historicoDosItens([ONTEM]).some((e) => e.chave === chaveItem(dipIt)));
  // horas invalidas ignoradas
  assert.deepStrictEqual(linhaDe(definirHorasAvulsas(p0, "ond", [24, -1, 3.5, 15]), "ond").horarios.map(hm), ["15"]);
});

test("avulso: voltar a sugestao, trocar grade depois do ajuste e ajustes repetidos", () => {
  const p0 = planejarAprazamentoMedico(HOJE, hist, L(11, 12, 25));
  const orig = linhaDe(p0, "dip");
  const p1 = definirHorasAvulsas(definirHorasAvulsas(p0, "dip", [13, 19]), "dip", [13, 19, 1, 7]);
  assert.deepStrictEqual(linhaDe(p1, "dip").sugestao, orig, "sugestao e a do sistema, nao o ajuste anterior");
  assert.deepStrictEqual(linhaDe(restaurarSugestao(p1, "dip"), "dip"), orig);
  // linha nao ajustada: restaurar nao muda nada
  assert.deepStrictEqual(linhaDe(restaurarSugestao(p0, "dip"), "dip"), orig);
  // trocar grade apos ajuste: volta a origem do sistema
  const op = orig.opcoes.find((o) => o.key !== "anterior")!;
  const t = linhaDe(trocarOpcao(p1, "dip", op.key), "dip");
  assert.strictEqual(t.origem, orig.origem);
  assert.strictEqual(t.opcaoKey, op.key);
  // ATB ajustado e trocado de volta para grade mantem a regra do ATB novo
  const a1 = definirHorasAvulsas(p0, "ptz", [14, 20]);
  const ptzOrig = linhaDe(p0, "ptz");
  const a2 = linhaDe(trocarOpcao(a1, "ptz", ptzOrig.opcaoKey!), "ptz");
  assert.strictEqual(a2.origem, "atb_novo");
  assert.strictEqual(hm(a2.horarios[0]), "12:25");
});

test("avulso: gravado, impresso, rodape e continuidade no dia seguinte (inclusive S/N)", () => {
  const quem = { nome: "Dra. Avulso", crm: "123" };
  const p0 = planejarAprazamentoMedico(HOJE, hist, L(11, 12, 25));
  const p = definirHorasAvulsas(definirHorasAvulsas(p0, "ond", [15, 23, 7]), "meto", [18, 6]);
  const validados = HOJE.map((it) => {
    const l = p.linhas.find((x) => x.itemId === it.id);
    const a = l ? aprazamentoParaGravar(l, it, p, quem, L(11, 12, 30)) : null;
    return { ...it, validatedAt: L(11, 12, 25).toISOString(), ...(a ? { aprazamentoMedico: a } : {}) };
  });
  const ond = validados.find((i) => i.id === "ond")!;
  const apz = aprazamentoParaImpressao(ond)!;
  assert.strictEqual(apz.origem, "medico");
  assert.deepStrictEqual(caixasDoImpresso(apz).map((c) => c.rotulo), ["15h", "23h", "07h"]);
  assert.ok(aprazamentoParaImpressao(validados.find((i) => i.id === "meto")!), "S/N com horario avulso sai no impresso");
  assert.ok((rodapeAprazamento(validados) ?? "").includes("com horários ajustados pelo médico"));

  // Dia seguinte (renovacao copia o campo): mesmos horarios, origem "anterior"
  const amanha = validados.map((it) => ({ ...it, id: `${it.id}-2`, validatedAt: undefined }));
  const p2 = planejarAprazamentoMedico(amanha, historicoDosItens([amanha]), L(12, 12, 40));
  const ond2 = linhaDe(p2, "ond-2");
  assert.strictEqual(ond2.origem, "anterior");
  assert.deepStrictEqual(ond2.horarios.map(hm), ["15", "23", "7"]);
  const meto2 = linhaDe(p2, "meto-2");
  assert.strictEqual(meto2.origem, "anterior", "S/N com avulso continua com os horarios");
  assert.deepStrictEqual(meto2.horarios.map(hm), ["18", "6"]);
  // item editado (posologia mudou) nao herda o avulso
  const editado = amanha.map((it) => (it.id === "meto-2" ? { ...it, posology: "6/6h S/N" } : it));
  const p3 = planejarAprazamentoMedico(editado, historicoDosItens([editado]), L(12, 12, 40));
  assert.strictEqual(linhaDe(p3, "meto-2").origem, "sem_horario");
  // rodape sem ajuste manual mantem o texto original
  const semAjuste = HOJE.map((it) => {
    const l = p0.linhas.find((x) => x.itemId === it.id);
    const a = l ? aprazamentoParaGravar(l, it, p0, quem, L(11, 12, 30)) : null;
    return { ...it, validatedAt: L(11, 12, 25).toISOString(), ...(a ? { aprazamentoMedico: a } : {}) };
  });
  assert.ok(!(rodapeAprazamento(semAjuste) ?? "").includes("ajustados"));
});
