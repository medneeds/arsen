/**
 * Formularios anexos a pedidos de exame: questionario de contraste (TC com
 * contraste iodado) e checklist de endoscopia digestiva.
 */
import assert from "node:assert/strict";
import {
  itemPedeContrasteIodado, precisaQuestionarioContraste, precisaChecklistEndoscopia,
  tipoEndoscopiaDoItem, tiposEndoscopiaDoPedido, antitromboticosNaPrescricao,
  metforminaNaPrescricao, separarComorbidades, entradasDaCondicao, unirComorbidades,
  alergiaRegistrada, resumir, examesContrasteDoPedido,
} from "../lib/formulariosExame.ts";

let pass = 0;
let fail = 0;
function test(nome: string, fn: () => void) {
  try { fn(); pass++; console.log(`  ok  ${nome}`); }
  catch (e) { fail++; console.log(`  FALHOU  ${nome}\n    ${(e as Error).message}`); }
}

console.log("\n=== contraste iodado ===");
test("TC com contraste do catalogo dispara", () => {
  for (const n of ["TC Crânio c/ contraste", "TC Abdome Total c/ contraste", "TC Pelve c/ contraste", "TC Pescoço c/ contraste"]) assert.ok(itemPedeContrasteIodado(n), n);
});
test("angio-TC, uro-TC e entero-TC sempre disparam", () => {
  for (const n of ["Angio-TC Tórax (TEP)", "Angio-TC de Aorta", "Uro-TC", "Entero-TC", "angiotomografia de MMII"]) assert.ok(itemPedeContrasteIodado(n), n);
});
test("texto livre com contraste dispara", () => {
  assert.ok(itemPedeContrasteIodado("Tomografia de abdome com contraste"));
  assert.ok(itemPedeContrasteIodado({ name: "TC tórax + contraste" }));
});
test("TC sem contraste nao dispara", () => {
  for (const n of ["TC Crânio s/ contraste", "TC Coluna", "TC Seios da Face", "TC Tórax s/ contraste"]) assert.ok(!itemPedeContrasteIodado(n), n);
});
test("RM nao dispara (decisao: gadolinio fora)", () => {
  for (const n of ["RM Crânio c/ contraste (gadolínio)", "Angio-RM", "Colangio-RM (CPRM)", "Ressonância de abdome com contraste"]) assert.ok(!itemPedeContrasteIodado(n), n);
});
test("pedido misto e vazio", () => {
  assert.ok(precisaQuestionarioContraste(["Raio-X de tórax", "TC Tórax c/ contraste"]));
  assert.ok(!precisaQuestionarioContraste(["Raio-X de tórax", "USG abdome"]));
  assert.ok(!precisaQuestionarioContraste(null));
  assert.ok(!precisaQuestionarioContraste([null, undefined, "", { name: null }]));
  assert.deepEqual(examesContrasteDoPedido(["TC Coluna", "Uro-TC"]), ["Uro-TC"]);
});

console.log("\n=== endoscopia digestiva ===");
test("itens do catalogo", () => {
  assert.equal(tipoEndoscopiaDoItem("Endoscopia Digestiva Alta (EDA)"), "eda");
  assert.equal(tipoEndoscopiaDoItem("Colonoscopia"), "colonoscopia");
  assert.equal(tipoEndoscopiaDoItem("Retossigmoidoscopia"), "outro");
  assert.equal(tipoEndoscopiaDoItem("CPRE (colangiopancreatografia)"), "outro");
  assert.equal(tipoEndoscopiaDoItem("Gastrostomia endoscópica (GTT)"), "gtt");
  assert.equal(tipoEndoscopiaDoItem("Passagem de SNE pós-pilórica (endoscópica)"), "sne");
});
test("broncoscopia e SNE a beira-leito nao disparam", () => {
  assert.equal(tipoEndoscopiaDoItem("Broncoscopia"), null);
  assert.equal(tipoEndoscopiaDoItem("Passagem de sonda nasoenteral"), null);
  assert.equal(tipoEndoscopiaDoItem("TC Abdome Total c/ contraste"), null);
  assert.ok(!precisaChecklistEndoscopia(["Broncoscopia", "Raio-X"]));
});
test("tipos e outros do pedido", () => {
  const r = tiposEndoscopiaDoPedido(["EDA", "Colonoscopia", "Retossigmoidoscopia", "Hemograma"]);
  assert.deepEqual([...r.tipos].sort(), ["colonoscopia", "eda", "outro"]);
  assert.deepEqual(r.outros, ["Retossigmoidoscopia"]);
  assert.ok(precisaChecklistEndoscopia([{ name: "endoscopia digestiva alta" }]));
});

console.log("\n=== prescricao ===");
test("antitromboticos ativos, sem repetir, ignorando suspensos", () => {
  const itens = [
    { name: "Enoxaparina 40 mg SC" }, { name: "Clexane 60mg", status: "active" },
    { name: "AAS 100 mg" }, { name: "Clopidogrel 75mg", status: "suspended" },
    { name: "Dipirona 1g" }, { name: null },
  ];
  assert.deepEqual(antitromboticosNaPrescricao(itens), ["Enoxaparina", "AAS"]);
  assert.deepEqual(antitromboticosNaPrescricao(null), []);
});
test("metformina", () => {
  assert.ok(metforminaNaPrescricao([{ name: "Metformina 850 mg" }]));
  assert.ok(!metforminaNaPrescricao([{ name: "Metformina 850 mg", status: "suspended" }]));
  assert.ok(!metforminaNaPrescricao([{ name: "Insulina NPH" }]));
});

console.log("\n=== comorbidades e alergia ===");
test("separa o texto do cadastro", () => {
  assert.deepEqual(separarComorbidades("HAS, DM2; IRC dialítica\nICC"), ["HAS", "DM2", "IRC dialítica", "ICC"]);
  assert.deepEqual(separarComorbidades(null), []);
});
test("condicoes", () => {
  const e = ["HAS", "DM2", "IRC dialítica", "ICC FE reduzida", "Asma", "Hipertensão intracraniana"];
  assert.deepEqual(entradasDaCondicao(e, "hipertensao"), ["HAS"]);
  assert.deepEqual(entradasDaCondicao(e, "diabetes"), ["DM2"]);
  assert.deepEqual(entradasDaCondicao(e, "renal"), ["IRC dialítica"]);
  assert.deepEqual(entradasDaCondicao(e, "cardiaca"), ["ICC FE reduzida"]);
  assert.deepEqual(entradasDaCondicao(e, "asma"), ["Asma"]);
  assert.deepEqual(entradasDaCondicao(["Admissão por queda"], "diabetes"), []);
});
test("une cadastro e evolucao sem repetir", () => {
  assert.deepEqual(unirComorbidades(["HAS", "DM2"], ["has", "Dm2 ", "DPOC"], null), ["HAS", "DM2", "DPOC"]);
});
test("alergia: so o que foi registrado de fato", () => {
  assert.equal(alergiaRegistrada("Dipirona"), "Dipirona");
  for (const v of ["Sem relato", "nega", "NKDA", "", null, "Não", "—"]) assert.equal(alergiaRegistrada(v), null, String(v));
});
test("resumir", () => {
  assert.equal(resumir("  a   b  "), "a b");
  assert.equal(resumir("x".repeat(10), 5), "xxxx…");
  assert.equal(resumir(null), "");
});

console.log(`\n${pass} passaram, ${fail} falharam`);
if (fail) process.exit(1);
