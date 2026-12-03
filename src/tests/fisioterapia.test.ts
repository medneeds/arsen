import { test } from "node:test";
import assert from "node:assert/strict";
import {
  turnoDe, mecanicaVentilatoria, relacaoPF, rassNoAlvo, cuffAdequado, parseDataDispositivo, dispositivosDaEvolucao, viaAerea,
  drogasDaPrescricao, DVA_RE, SEDATIVO_RE, sugerirSigtap, formatarSigtap, preencherPavDoMapa, conformidadePav, textoEvolucao,
  conferirEvolucao, SIGTAP_FISIO,
} from "../lib/fisioterapia.ts";

test("turno: 07-13 manha, 13-19 tarde, 19-07 noite; madrugada pertence ao dia anterior (Sao Luis)", () => {
  assert.deepEqual(turnoDe(new Date("2026-12-03T10:00:00Z")), { turno: "M", data: "2026-12-03" }); // 07h local
  assert.deepEqual(turnoDe(new Date("2026-12-03T15:59:00Z")), { turno: "M", data: "2026-12-03" }); // 12h59
  assert.deepEqual(turnoDe(new Date("2026-12-03T16:00:00Z")), { turno: "T", data: "2026-12-03" }); // 13h
  assert.deepEqual(turnoDe(new Date("2026-12-03T22:00:00Z")), { turno: "N", data: "2026-12-03" }); // 19h
  assert.deepEqual(turnoDe(new Date("2026-12-04T05:00:00Z")), { turno: "N", data: "2026-12-03" }); // 02h do dia 4
  assert.deepEqual(turnoDe(new Date("2027-01-01T09:59:00Z")), { turno: "N", data: "2026-12-31" }); // virada de ano
});

test("mecanica: DP = Pplato - PEEP, complacencia = VC/DP, P/F; sem dado nao calcula", () => {
  assert.deepEqual(mecanicaVentilatoria({ vc: 448, pplato: 22, peep: 8 }), { drivingPressure: 14, complacencia: 32 });
  assert.deepEqual(mecanicaVentilatoria({ vc: 448, peep: 8 }), { drivingPressure: null, complacencia: null });
  assert.deepEqual(mecanicaVentilatoria({ vc: 400, pplato: 8, peep: 8 }), { drivingPressure: 0, complacencia: null });
  assert.equal(relacaoPF(78, 40), 195);
  assert.equal(relacaoPF(78, 0.4), null, "FiO2 em fracao e recusada (espera %)");
  assert.equal(relacaoPF(null, 40), null);
});

test("RASS no alvo (-2 a 0) e cuff 25-30", () => {
  assert.equal(rassNoAlvo(-4), false);
  assert.equal(rassNoAlvo(-2), true);
  assert.equal(rassNoAlvo(0), true);
  assert.equal(rassNoAlvo(1), false);
  assert.equal(rassNoAlvo(null), null);
  assert.equal(cuffAdequado(28), true);
  assert.equal(cuffAdequado(31), false);
  assert.equal(cuffAdequado(undefined), null);
});

test("dispositivos da evolucao medica: datas BR/ISO, dias de VM com D0 no dia da IOT e troca IOT->TQT sem zerar", () => {
  assert.equal(parseDataDispositivo("21/11/2026")?.toISOString(), "2026-11-21T15:00:00.000Z");
  assert.equal(parseDataDispositivo("lixo"), null);
  const lista = dispositivosDaEvolucao([
    { id: "cvc", label: "CVC", insertedAt: "20/11/2026" },
    { id: "iot", label: "IOT", insertedAt: "21/11/2026", removedAt: "28/11/2026" },
    { id: "tqt", label: "TQT", insertedAt: "28/11/2026" },
    { id: "iot", label: "sem data" },
  ]);
  assert.equal(lista.length, 3, "sem data de insercao nao entra");
  const v = viaAerea(lista, new Date("2026-12-03T12:00:00Z"));
  assert.equal(v.tipo, "TQT");
  assert.equal(v.diasVaa, 5);
  assert.equal(v.diasVm, 12, "VM conta desde a IOT");
  assert.equal(viaAerea(dispositivosDaEvolucao([{ id: "cvc", insertedAt: "20/11/2026" }]), new Date()).tipo, null);
});

test("prescricao: DVA e sedativos ativos, sem repetir e sem suspensos", () => {
  const itens = [
    { name: "Noradrenalina 4mg/4mL", status: "active" },
    { name: "NORADRENALINA 8 mg", status: "active" },
    { name: "Fentanil 50mcg/mL", status: "active" },
    { name: "Midazolam 5mg/mL", status: "suspended" },
    { name: "Dipirona", status: "active" },
  ];
  assert.deepEqual(drogasDaPrescricao(itens, DVA_RE), ["Noradrenalina"]);
  assert.deepEqual(drogasDaPrescricao(itens, SEDATIVO_RE), ["Fentanil"]);
  assert.deepEqual(drogasDaPrescricao(null, DVA_RE), []);
});

test("SIGTAP: codigos existem no grupo 03.02, formatacao e sugestao", () => {
  assert.ok(SIGTAP_FISIO.every((s) => /^0302\d{6}$/.test(s.codigo)));
  assert.equal(new Set(SIGTAP_FISIO.map((s) => s.codigo)).size, SIGTAP_FISIO.length, "codigo nao repete (na ficha de papel 03.02.04.001-3 aparece duas vezes)");
  assert.equal(formatarSigtap("0302040013"), "03.02.04.001-3");
  assert.equal(sugerirSigtap({ suporte: "VM", temDva: true })?.codigo, "0302040013");
  assert.equal(sugerirSigtap({ suporte: "O₂ CN", temDva: false })?.codigo, "0302040021");
  assert.equal(sugerirSigtap({ suporte: "AA", temDva: true }), null);
  assert.equal(sugerirSigtap({ suporte: null, temDva: false }), null);
});

test("bundle PAV: cuff e sedacao do mapa, conformidade conta so os respondidos", () => {
  assert.deepEqual(preencherPavDoMapa({ cuff: 28, rass: -4 }), { cuff: "S", sedacao: "N" });
  assert.deepEqual(preencherPavDoMapa({}), {});
  const c = conformidadePav({ cabeceira: "S", higiene_oral: "S", despertar: null, sedacao: "N", cuff: "S", hme: "S" });
  assert.equal(c.conforme, 4);
  assert.equal(c.total, 5);
  assert.deepEqual(c.naoConformes, ["Sedação em nível adequado"]);
});

test("texto da evolucao: monta do mapa sem inventar; conferencia bloqueia sem SIGTAP", () => {
  const t = textoEvolucao({
    suporte: "VM", modo: "PCV", via: { tipo: "IOT", desde: null, diasVaa: 4, inicioVm: null, diasVm: 4 },
    vm: { pinsp: 14, peep: 8, fio2: 40, fr: 18, vc: 448, pplato: 22, cuff: 28 },
    sedativos: ["Fentanil", "Midazolam"], rass: -4, dva: ["Noradrenalina"],
    padrao: "Toracoabdominal", ausculta: "MV presente com roncos difusos", secrecao: "Moderada", aspecto: "Mucopurulenta",
    gaso: { pao2: 78 }, condutas: ["Troca de filtro HME", "Mobilização passiva"],
  });
  assert.ok(t.startsWith("Paciente em VM invasiva via TOT (D4), modo PCV, Pinsp 14, PEEP 8, FiO₂ 40%"));
  assert.ok(t.includes("driving pressure 14"));
  assert.ok(t.includes("RASS −4, fora do alvo prescrito"));
  assert.ok(t.includes("secreção moderada mucopurulenta"));
  assert.ok(t.includes("P/F 195"));
  assert.ok(t.includes("Cuff 28 cmH₂O."));
  assert.equal(textoEvolucao({}), "");
  assert.deepEqual(conferirEvolucao({ suporte: "VM", modo: null, texto: t, sigtap: [] }), ["modo ventilatório", "procedimento SIGTAP"]);
  assert.deepEqual(conferirEvolucao({ suporte: "AA", texto: t, sigtap: ["0302040021"] }), []);
});

test("FIS-EVO: corpo com as 6 secoes do modelo, ausente vira traco, escapa HTML", async () => {
  const { buildEvolucaoFisioBody } = await import("../lib/fisioDoc.ts");
  const ev = {
    data_hora: "2026-11-25T14:20:00Z", turno: "M", registrado_por_nome: "Fisio Teste",
    avaliacao: { fc: 96, pas: 128, pad: 76, fr: 18, spo2: 96, dva: ["Noradrenalina"], sedativos: ["Fentanil", "Midazolam"], padrao: "Toracoabdominal", ausculta: "MV <presente>", rass: -4, rassAlvo: { min: -2, max: 0 }, gasometria: { pao2: 78, ph: 7.32 } },
    ventilacao: { suporte: "VM", modo: "PCV", viaTipo: "IOT", diasVaa: 4, diasVm: 4, parametros: { vc: 448, pinsp: 14, peep: 8, fr: 18, fio2: 40, pplato: 22, cuff: 28 } },
    condutas: { viaAerea: ["Troca de filtro HME"], desmame: [], cinesio: ["Mobilização passiva"] },
    procedimentos_sigtap: ["0302040013"], texto_gerado: "Paciente em VM.",
  };
  const html = buildEvolucaoFisioBody(ev, { cabeceira: "S", sedacao: "N" });
  for (const s of ["1. Monitorização", "2. Ventilação mecânica", "3. Neurológico", "4. Conduta e procedimento", "5. Evolução", "6. Bundle PAV"]) assert.ok(html.includes(s), s);
  assert.ok(html.includes("MV &lt;presente&gt;"), "escapa HTML");
  assert.ok(html.includes("Driving pressure <b>14 cmH₂O</b>"));
  assert.ok(html.includes("<b>195</b>"), "P/F");
  assert.ok(html.includes("03.02.04.001-3"));
  assert.ok(html.includes("−4 (alvo −2 a 0)"));
  assert.ok(html.includes('class="fe-n">N<'), "nao conforme destacado");
  assert.ok(html.includes("<th>Dispneia</th><td>—</td>"), "ausente vira traco");
  assert.ok(buildEvolucaoFisioBody(ev, null).includes("Bundle PAV do turno não registrado."));
  assert.ok(buildEvolucaoFisioBody({ ...ev, anulado_em: "x", motivo_anulacao: "Paciente errado" }, null).includes("EVOLUÇÃO ANULADA — Paciente errado"));
});

test("pendencia PAV para o enfermeiro: ultimo registro das 24h com item N; registro posterior conforme encerra", async () => {
  const { pendenciaPav } = await import("../lib/fisioterapia.ts");
  const agora = new Date("2026-12-03T17:00:00Z"); // 14h local, turno T de 03/12
  const N = { cabeceira: "S", sedacao: "N" }; const S = { cabeceira: "S", sedacao: "S" };
  assert.deepEqual(pendenciaPav([{ data: "2026-12-03", turno: "M", itens: N }], agora), { data: "2026-12-03", turno: "M", naoConformes: ["Sedação em nível adequado"] });
  assert.equal(pendenciaPav([{ data: "2026-12-03", turno: "M", itens: N }, { data: "2026-12-03", turno: "T", itens: S }], agora), null, "posterior conforme encerra");
  assert.ok(pendenciaPav([{ data: "2026-12-02", turno: "N", itens: N }, { data: "2026-12-02", turno: "T", itens: S }], agora), "noite de ontem e mais recente que a tarde de ontem");
  assert.equal(pendenciaPav([{ data: "2026-12-02", turno: "M", itens: N }], agora), null, "fora das 24h");
  assert.equal(pendenciaPav([{ data: "2026-12-04", turno: "M", itens: N }], agora), null, "data futura ignorada");
  assert.equal(pendenciaPav([{ data: "2026-12-03", turno: "M", itens: { cabeceira: null } }], agora), null, "sem resposta nao e nao conformidade");
  assert.equal(pendenciaPav(null, agora), null);
});
