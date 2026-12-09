/** C3/ARS-07 — calculos da nutricao: NRS-2002, antropometria, oferta, curva, lista. */
import { test } from "node:test";
import assert from "node:assert";
import {
  calcularNrs, idadeAnos, proximaReavaliacao, calcularAntropometria, necessidades, conferirAvaliacao,
  dietasDaPrescricao, resumoBalanco, resumoGlicemia, calcularOferta, horasPausadas, curvaEvolutiva, situacaoNutricional,
} from "../lib/nutricao.ts";
import { buildNutritionParts } from "../lib/nutritionHydration.ts";
import { periodoBH } from "../lib/fluidBalance.ts";

test("NRS-2002: soma, idade >= 70 automatica, incompleta nao pontua", () => {
  const ref = new Date("2026-12-03T12:00:00Z");
  assert.strictEqual(idadeAnos("1956-12-04", ref), 69);
  assert.strictEqual(idadeAnos("1956-12-03", ref), 70);
  assert.strictEqual(idadeAnos(null, ref), null);
  assert.deepStrictEqual(calcularNrs({ estado: 1, gravidade: 1 }, 69), { completo: true, escore: 2, idade70: false, risco: false, texto: "Sem risco · retriar em 7 dias" });
  assert.strictEqual(calcularNrs({ estado: 1, gravidade: 1 }, 70).escore, 3);
  assert.strictEqual(calcularNrs({ estado: 1, gravidade: 1 }, 70).risco, true);
  assert.strictEqual(calcularNrs({ estado: null, gravidade: 3 }, 80).escore, null);
  assert.strictEqual(calcularNrs({ estado: 4, gravidade: 0 }, 20).completo, false);
});

test("reavaliacao pelo nivel, antropometria e necessidades (prancheta: 72 kg, 1,70 m)", () => {
  assert.strictEqual(proximaReavaliacao("2026-11-25T10:00:00Z", "terciario"), "2026-12-02");
  assert.strictEqual(proximaReavaliacao("2026-11-25", "primario"), "2026-12-10");
  assert.strictEqual(proximaReavaliacao("2026-11-25", null), null);
  const a = calcularAntropometria(72, 170);
  assert.strictEqual(a.imc, 24.9);
  assert.strictEqual(a.pesoIdeal, 63.6);
  assert.strictEqual(a.classificacaoImc, "Eutrofia");
  assert.deepStrictEqual(calcularAntropometria(null, 170), { imc: null, pesoIdeal: null, classificacaoImc: null });
  assert.deepStrictEqual(calcularAntropometria(72, 17), { imc: null, pesoIdeal: null, classificacaoImc: null }, "altura em metros digitada por engano nao gera IMC");
  assert.deepStrictEqual(necessidades(72, 25, 1.5), { getKcal: 1800, ptnG: 108 });
  assert.deepStrictEqual(necessidades(null, 25, 1.5), { getKcal: null, ptnG: null });
  const falt = conferirAvaliacao({ dataIso: "2026-12-03", nrs: { estado: null, gravidade: 2 }, idade: 50, nivel: null, pesoKg: null, alturaCm: null, kcalKg: 25, ptnGKg: 1.5, diagnostico: "", conduta: "" });
  assert.deepStrictEqual(falt, ["triagem NRS-2002", "nível de assistência", "peso", "diagnóstico nutricional", "conduta"]);
});

test("dieta vigente = mesma frase do impresso da prescricao", () => {
  const item = { category: "nutrition", name: "Dieta enteral", nutritionType: "diet_enteral", dietType: "Polimérica", nutVolDay: "1490", infusionRate: "62", nutRateMode: "mlh", nutMode: "Contínua" };
  const [d] = dietasDaPrescricao([item, { category: "medication", name: "Dipirona" }, { ...item, status: "suspended" }]);
  assert.strictEqual(d.texto, ["Dieta enteral", ...buildNutritionParts(item)].join(" · "));
  assert.strictEqual(d.modalidade, "enteral");
  assert.strictEqual(d.vazaoMlH, 62);
  assert.strictEqual(d.volumeDiaMl, 1490);
  assert.strictEqual(dietasDaPrescricao([{ ...item, nutRateMode: "gtt", infusionRate: "20" }])[0].vazaoMlH, null, "gotas/min nao vira mL/h");
  assert.strictEqual(dietasDaPrescricao([{ category: "nutrition", name: "Dieta zero", nutritionType: "zero", nutZeroReason: "Extubação" }])[0].modalidade, "zero");
  assert.deepStrictEqual(dietasDaPrescricao(null), []);
  assert.deepStrictEqual(dietasDaPrescricao([{ category: "nutrition", name: "Água filtrada", nutritionType: "water", nutVolDay: "1500" }]), [], "agua nao e dieta");
});

test("infundido vem do BH no periodo 07h-07h (mesmo total do ENF-BH)", () => {
  const p = periodoBH(new Date("2026-11-25T15:00:00Z")); // 12h em Fortaleza
  const lanc = [
    { data_hora: "2026-11-25T10:30:00Z", categoria: "dieta_enteral", volume_ml: 400 },
    { data_hora: "2026-11-25T20:00:00Z", categoria: "dieta_enteral", volume_ml: "780" },
    { data_hora: "2026-11-25T21:00:00Z", categoria: "dieta_enteral", volume_ml: 100, anulado_em: "2026-11-25T21:05:00Z" },
    { data_hora: "2026-11-26T10:30:00Z", categoria: "dieta_enteral", volume_ml: 999 }, // 07h30 do dia seguinte: fora
    { data_hora: "2026-11-25T13:00:00Z", categoria: "vomito", volume_ml: 50 },
    { data_hora: "2026-11-25T14:00:00Z", categoria: "evacuacao", volume_ml: 0 },
  ];
  const r = resumoBalanco(lanc, p.start, p.end);
  assert.strictEqual(r.infundidoEnteralMl, 1180);
  assert.strictEqual(r.vomitos, 1);
  assert.strictEqual(r.evacuacoes, 1);
  const g = resumoGlicemia([{ data_hora: "2026-11-25T12:00:00Z", valor: 142 }, { data_hora: "2026-11-25T18:00:00Z", valor: 218 }, { data_hora: "2026-11-25T23:00:00Z", valor: 190 }, { data_hora: "2026-11-24T23:00:00Z", valor: 400 }], p.start, p.end);
  assert.deepStrictEqual(g, { n: 3, min: 142, max: 218, media: 183, acima180: 2, abaixo70: 0 });
  assert.strictEqual(resumoGlicemia([], p.start, p.end).max, null);
});

test("oferta e adequacao (prancheta: 1.180 mL x 1,0 kcal/mL = 66% de 1.800)", () => {
  assert.deepStrictEqual(calcularOferta({ infundidoMl: 1180, densidadeKcalMl: 1.0, ptnGL: 57, kcalOutras: null, ptnOutrasG: null, metaKcal: 1800, metaPtnG: 108 }), { kcal: 1180, ptnG: 67, adequacaoKcal: 66, adequacaoPtn: 62 });
  assert.deepStrictEqual(calcularOferta({ infundidoMl: 0, densidadeKcalMl: null, ptnGL: null, kcalOutras: 600, ptnOutrasG: 20, metaKcal: null, metaPtnG: 0 }), { kcal: 600, ptnG: 20, adequacaoKcal: null, adequacaoPtn: null });
  assert.strictEqual(horasPausadas([{ inicio: "09:00", fim: "10:00", motivo: "Banho" }, { inicio: "15:00", fim: "17:00", motivo: "TC" }]), 3);
  assert.strictEqual(horasPausadas([{ inicio: "15:00", fim: "17:00", motivo: "a" }, { inicio: "16:00", fim: "18:00", motivo: "b" }]), 3, "sobreposicao conta uma vez");
  assert.strictEqual(horasPausadas([{ inicio: "05:00", fim: "06:30", motivo: "madrugada" }]), 1.5);
  assert.strictEqual(horasPausadas([{ inicio: "25:00", fim: "26:00", motivo: "x" }, { inicio: "10:00", fim: "09:00", motivo: "y" }]), 0);
});

test("curva e lista de trabalho: so acende o que tem acao", () => {
  const c = curvaEvolutiva([
    { data: "2026-11-25", status: "confirmado", volume_infundido_ml: "1180", kcal_ofertada: 1180, ptn_ofertada_g: 67, adequacao_pct: 66, adequacao_ptn_pct: 62, glicemias: { max: 218 }, tgi: { residuoMl: 120 } },
    { data: "2026-11-24", status: "rascunho", volume_infundido_ml: null, kcal_ofertada: 0, ptn_ofertada_g: 0, adequacao_pct: 0, adequacao_ptn_pct: 0, dieta: { modalidade: "zero" } },
  ]);
  assert.deepStrictEqual(c.map((x) => x.data), ["2026-11-24", "2026-11-25"]);
  assert.strictEqual(c[0].jejum, true);
  assert.strictEqual(c[1].infundidoMl, 1180);
  assert.strictEqual(c[1].glicemiaMax, 218);
  const agora = new Date("2026-12-03T12:00:00Z");
  const enteral = dietasDaPrescricao([{ category: "nutrition", name: "SNE", nutritionType: "diet_enteral" }]);
  const s1 = situacaoNutricional({ agora, entradaIso: "2026-12-01T19:00:00Z", ultimaAvaliacao: null, ultimoMonitoramento: null, dietas: enteral });
  assert.strictEqual(s1[0].chave, "avaliacao_pendente");
  assert.strictEqual(s1[0].texto, "Avaliação inicial · 41h de 48h");
  assert.strictEqual(s1[0].tom, "vermelho");
  assert.strictEqual(situacaoNutricional({ agora, entradaIso: "2026-11-01T12:00:00Z", ultimaAvaliacao: null, ultimoMonitoramento: null, dietas: enteral })[0].texto, "Avaliação inicial atrasada · 32 dias");
  assert.strictEqual(situacaoNutricional({ agora, entradaIso: "2026-12-01T06:00:00Z", ultimaAvaliacao: null, ultimoMonitoramento: null, dietas: enteral })[0].texto, "Avaliação inicial atrasada · 54h");
  const s2 = situacaoNutricional({ agora, entradaIso: null, ultimaAvaliacao: { data_hora: "2026-11-28T10:00:00Z", proxima_reavaliacao: "2026-12-04" }, ultimoMonitoramento: { data: "2026-12-02", adequacao_pct: 66 }, dietas: enteral });
  assert.deepStrictEqual(s2.map((x) => x.chave), ["abaixo_meta", "reavaliar"]);
  const s3 = situacaoNutricional({ agora, entradaIso: null, ultimaAvaliacao: { data_hora: "2026-12-01T10:00:00Z", proxima_reavaliacao: "2026-12-08" }, ultimoMonitoramento: { data: "2026-12-02", adequacao_pct: 92 }, dietas: enteral });
  assert.deepStrictEqual(s3.map((x) => x.texto), ["Na meta · 92%"]);
  const zero = dietasDaPrescricao([{ category: "nutrition", name: "Zero", nutritionType: "zero" }]);
  assert.strictEqual(situacaoNutricional({ agora, entradaIso: null, ultimaAvaliacao: { data_hora: "x", proxima_reavaliacao: null }, ultimoMonitoramento: null, dietas: zero })[0].chave, "jejum");
});

test("NUT-AVA: corpo do impresso com a linha gravada, ausente vira traco, escapa HTML", async () => {
  const { buildAvaliacaoNutricionalBody } = await import("../lib/nutricaoDoc.ts");
  const av = {
    data_hora: "2026-11-25T13:00:00Z", tipo: "avaliacao",
    nrs2002: { estado: 2, gravidade: 3, idade: 72, idade70: true }, nrs_escore: 6, nivel_assistencia: "terciario", proxima_reavaliacao: "2026-12-02",
    antropometria: { peso_kg: 72, peso_origem: "aferido", altura_cm: 170, imc: 24.9, classificacao: "Eutrofia", peso_ideal: 63.6 },
    exame_fisico: { deplecao: "Leve", edema: "+" }, peso_usado_kg: 72, meta_kcal_kg: 25, meta_ptn_g_kg: 1.5, get_kcal: 1800, meta_kcal: 1800, meta_ptn_g: 108,
    via: "Enteral", dieta_prescrita: "SNE <contínua>", diagnostico_nutricional: "Desnutrição não grave · doença aguda", conduta: "Progredir vazão", registrado_por_nome: "Nutri Teste",
  };
  const html = buildAvaliacaoNutricionalBody(av, [{ data: "2026-11-25", status: "confirmado", volume_infundido_ml: 1180, kcal_ofertada: 1180, ptn_ofertada_g: 67, adequacao_pct: 66, adequacao_ptn_pct: 62 }]);
  assert.ok(html.includes("<td><b>6</b></td><td><b>Com risco nutricional</b></td>"));
  assert.ok(html.includes("<td><b>1</b> · 72 anos</td>"), "idade >= 70 pontua 1");
  assert.ok(html.includes("<b>1.800 kcal</b> (25 kcal/kg)"));
  assert.ok(html.includes("<b>108 g</b> (1,5 g/kg/dia)"));
  assert.ok(html.includes("SNE &lt;contínua&gt;"), "escapa HTML da prescricao");
  assert.ok(html.includes("reavaliar até 02/12"));
  assert.ok(html.includes("1,70 m"));
  assert.ok(html.includes("<td>66 / 62</td>"), "meta kcal / ptn no monitoramento");
  for (const sec of ["1. Triagem", "2. Nível", "3. Exame", "4. Diagnóstico", "5. Monitoramento", "6. Conduta"]) assert.ok(html.includes(sec), sec);
  assert.ok(html.includes("<th>LPP sacral</th><td>—</td>"), "campo ausente sai como traco");
  assert.ok(!html.includes("ANULADA"));
  assert.ok(buildAvaliacaoNutricionalBody({ ...av, anulado_em: "x", motivo_anulacao: "Paciente errado" }).includes("AVALIAÇÃO ANULADA — Paciente errado"));
  assert.ok(buildAvaliacaoNutricionalBody(av, []).includes("Sem monitoramento registrado."));
});

test("NUT-MON: semana fixa de 7 dias, medias so de dias confirmados, campo ausente vira traco", async () => {
  const { diasDaSemana, resumoSemana, buildMonitoramentoSemanalBody } = await import("../lib/nutricaoDoc.ts");
  assert.deepStrictEqual(diasDaSemana("2026-12-03"), ["2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"]);
  assert.strictEqual(diasDaSemana("2026-03-01")[0], "2026-02-23", "virada de mes");
  const base = { dieta: { modalidade: "enteral", volumeDiaMl: 1500, vazaoMlH: 62 }, tgi: { residuoMl: 50, distensao: false, diarreia: true, constipacao: false, bristol: 6 }, glicemias: { min: 110, max: 190 }, pausas: [], volume_infundido_ml: 1200, kcal_ofertada: 1440, ptn_ofertada_g: 60, meta_kcal: 1800, meta_ptn_g: 90, conduta: null, registrado_por_nome: "Nutri Teste" };
  const rows = [
    { ...base, data: "2026-12-01", status: "confirmado", adequacao_pct: 80, adequacao_ptn_pct: 67, conduta: "Progredir vazão para 70 mL/h" },
    { ...base, data: "2026-12-02", status: "confirmado", adequacao_pct: 60, adequacao_ptn_pct: 50, pausas: [{ inicio: "10:00", fim: "12:30", motivo: "Exame" }] },
    { ...base, data: "2026-12-03", status: "rascunho", adequacao_pct: 100, adequacao_ptn_pct: 100 },
    { ...base, data: "2026-11-20", status: "confirmado", adequacao_pct: 10, adequacao_ptn_pct: 10, conduta: "fora da semana" },
    { ...base, data: "2026-11-30", status: "confirmado", adequacao_pct: null, adequacao_ptn_pct: null, dieta: { modalidade: "zero" } },
  ];
  const r = resumoSemana(rows, diasDaSemana("2026-12-03"));
  assert.strictEqual(r.diasComRegistro, 4, "fora da semana nao conta");
  assert.strictEqual(r.diasConfirmados, 3);
  assert.strictEqual(r.mediaKcalPct, 70, "rascunho (100%) e dia sem valor nao entram na media");
  assert.strictEqual(r.mediaPtnPct, 59);
  assert.strictEqual(r.diasMetaKcal, 1);
  assert.strictEqual(r.diasJejum, 1);
  assert.strictEqual(r.horasPausa, 2.5);
  const html = buildMonitoramentoSemanalBody(rows, "2026-12-03");
  assert.match(html, /Semana de 27\/11\/2026 a 03\/12\/2026/);
  assert.match(html, /Progredir vazão para 70 mL\/h/);
  assert.ok(!html.includes("fora da semana"));
  assert.match(html, /Exame · 2,5h/);
  assert.match(html, /<th>27\/11<\/th>/);
  const vazio = buildMonitoramentoSemanalBody([], "2026-12-03");
  assert.match(vazio, /0 de 7/);
  assert.match(vazio, /nenhum dia confirmado/);
  assert.ok(!/undefined|NaN|null/.test(vazio), "sem valor inventado");
  assert.ok(!/undefined|NaN/.test(html));
  assert.ok(!buildMonitoramentoSemanalBody([{ ...rows[0], conduta: "<script>x</script>" }], "2026-12-03").includes("<script>"), "escapa HTML");
});
