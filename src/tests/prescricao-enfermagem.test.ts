/** Prescricao de enfermagem (etapa 4e): validacao e entrada no aprazamento/checagem. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { FREQUENCIAS_ENF, validarPrescricaoEnf, itensDaPrescricaoEnfermagem, type PrescricaoEnfermagemRow } from "../lib/prescricaoEnfermagem.ts";
import { planejarAprazamento, itensAprazaveis } from "../lib/aprazamentoItens.ts";
import { itensSemAprazamento } from "../lib/plantaoEnfermagem.ts";
import { prescriptionValidityWindow } from "../lib/prescriptionValidity.ts";
import { fortalezaLocal, fortalezaParts } from "../lib/docPrefixes.ts";
import { parseFrequencia } from "../lib/aprazamentoHmdm.ts";

const agora = fortalezaLocal(2026, 12, 3, 13, 0);
const w = prescriptionValidityWindow(agora);
const row = (id: string, cuidado: string, frequencia: string, extra: Partial<PrescricaoEnfermagemRow> = {}): PrescricaoEnfermagemRow => ({
  id, internacao_id: "int-1", diagnostico: null, cuidado, frequencia, observacao: null, origem: "manual",
  prescrito_por_nome: "Enf Teste", criado_em: `2026-12-03T1${id.length}:00:00Z`, suspenso_em: null, suspenso_por_nome: null, motivo_suspensao: null, ...extra,
});

test("frequencias do formulario sao todas reconhecidas pelo parser do aprazamento", () => {
  for (const f of FREQUENCIAS_ENF) assert.notEqual(parseFrequencia(f).tipo, "desconhecida", f);
});

test("validacao: cuidado, frequencia da lista, sem medicamento ou dose", () => {
  assert.deepEqual(validarPrescricaoEnf({ diagnostico: "", cuidado: "Mudança de decúbito", frequencia: "2/2h", observacao: "" }), []);
  assert.ok(validarPrescricaoEnf({ diagnostico: "", cuidado: "ab", frequencia: "2/2h", observacao: "" }).includes("informe o cuidado"));
  assert.ok(validarPrescricaoEnf({ diagnostico: "", cuidado: "Curativo", frequencia: "5/5h", observacao: "" }).includes("escolha a frequência"));
  for (const c of ["Insulina regular 4 UI se HGT > 200", "Dipirona se febre", "Heparina 5000 UI SC", "Aplicar 10 UI"]) {
    assert.ok(validarPrescricaoEnf({ diagnostico: "", cuidado: c, frequencia: "S/N", observacao: "" }).some((e) => /prescrição médica/.test(e)), c);
  }
  // limiar de comunicacao com unidade nao e medicamento
  assert.deepEqual(validarPrescricaoEnf({ diagnostico: "", cuidado: "Comunicar se HGT < 70 mg/dL", frequencia: "S/N", observacao: "" }), []);
});

test("itens: so ativos, origem gravada, sem MAV e sem BH; tipo pela frequencia", () => {
  const itens = itensDaPrescricaoEnfermagem([
    row("a", "Mudança de decúbito", "2/2h", { diagnostico: "Risco de LPP" }),
    row("bb", "Higiene oral", "3x/dia"),
    row("ccc", "Elevar grades do leito", "Contínuo"),
    row("dddd", "Aspiração de vias aéreas", "S/N"),
    row("eeeee", "Curativo", "1x/dia", { suspenso_em: "2026-12-03T14:00:00Z" }),
    row("ffffff", "Medir e registrar diurese", "1/1h"),
  ]);
  const m = new Map(itens.map((i) => [i.itemId, i]));
  assert.ok(!m.has("eeeee"), "suspenso fora");
  assert.deepEqual(itens.map((i) => [i.itemId, i.tipo]), [["a", "grade"], ["bb", "grade"], ["ccc", "orientacao"], ["dddd", "orientacao"], ["ffffff", "orientacao"]]);
  for (const i of itens) {
    assert.equal(i.prescricaoEnfermagemId, i.itemId);
    assert.equal(i.categoria, "nursing");
    assert.equal(i.mav, false);
    assert.equal(i.bhCategoria, null);
    assert.equal(i.volumeMl, null);
  }
  assert.equal(m.get("a")!.resumo, "2/2h · Dx: Risco de LPP");
  assert.deepEqual(itensDaPrescricaoEnfermagem(null), []);
});

test("insulina digitada na prescricao de enfermagem nao vira dose MAV (bloqueada na validacao, neutra no item)", () => {
  const [i] = itensDaPrescricaoEnfermagem([row("x", "Insulina", "6/6h")]);
  assert.equal(i.mav, false);
  assert.equal(i.tipo, "grade");
});

test("entra no planejamento junto com a medica, sem mudar os horarios dos medicamentos", () => {
  const med = itensAprazaveis([
    { id: "atb", name: "Ceftriaxona", category: "antimicrobial", status: "active", route: "EV", posology: "12/12h", diluentVolume: "100" },
    { id: "dip", name: "Dipirona", category: "medication", status: "active", route: "EV", posology: "6/6h" },
  ], agora);
  const enf = itensDaPrescricaoEnfermagem([row("a", "Mudança de decúbito", "2/2h"), row("bb", "Higiene oral", "3x/dia")]);
  const so = planejarAprazamento(med, w, agora, []);
  const junto = planejarAprazamento([...med, ...enf], w, agora, []);
  const h = (ds: Date[]) => ds.map((d) => fortalezaParts(d).hour);
  assert.deepEqual(junto.filter((p) => p.item.categoria !== "nursing").map((p) => h(p.sugestao.horarios)), so.map((p) => h(p.sugestao.horarios)));
  assert.deepEqual(junto.filter((p) => p.item.categoria === "nursing").map((p) => p.item.itemId), ["a", "bb"]);
  // ja aprazado sai do "sem horario"; os demais aparecem
  const sem = itensSemAprazamento([...med, ...enf], w, agora, [{ itemId: "a", horario: fortalezaLocal(2026, 12, 3, 14, 0), cancelado: false }]).map((i) => i.itemId);
  assert.ok(!sem.includes("a") && sem.includes("bb"));
});
