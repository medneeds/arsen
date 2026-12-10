/** Laudo AIH em janela propria (pagina unica, padrao APAC) e 2a via pelo snapshot. */
import { test } from "node:test";
import assert from "node:assert";
import { buildAihLaudoHtml, segundaViaAih, dataNascBR } from "../lib/aihLaudoHtml.ts";
import { montarSnapshotAih, lerSnapshotAih, AIH_CAMPOS_TEXTO } from "../lib/aihSnapshot.ts";

const form = lerSnapshotAih({
  ...Object.fromEntries(AIH_CAMPOS_TEXTO.map((k) => [k, ""])),
  aihPatientName: "Paciente Exemplo", patientCNS: "700000000000000", patientCPF: "000.000.000-00", patientDOB: "1964-03-10", patientSex: "F",
  procedureDescription: "Cateterismo cardiaco", procedureCode: "", caraterInternacao: "urgencia", doctorDocType: "CPF", doctorCPF: "111.111.111-11",
  signsSymptoms: "Dor torácica <script>alert(1)</script>", diagnosisInitial: "IAM sem supra; ICC",
}).form;

test("laudo: sexo e documento com as duas opcoes na mesma celula, CNS e CPF na mesma linha", () => {
  const html = buildAihLaudoHtml(form, { dataSolicitacao: "10/12/2026" });
  assert.ok(html.includes("(&nbsp;&nbsp;) 1 Masc.</span><span class=\"op\">(X) 3 Fem."));
  assert.ok(html.includes("(X) Urgência</span><span class=\"op\">(&nbsp;&nbsp;) Eletiva"));
  assert.ok(html.includes("(&nbsp;&nbsp;) CNS</span><span class=\"op\">(X) CPF"));
  const linhaPaciente = html.slice(html.indexOf("7 — Cartão Nacional"), html.indexOf("10 — Nome da Mãe"));
  assert.ok(linhaPaciente.includes("000.000.000-00") && linhaPaciente.includes("700000000000000") && linhaPaciente.includes("10/03/1964"));
  assert.ok(html.includes("IAM SEM SUPRA; ICC"));
  assert.ok(!html.includes("<script>alert"), "escapa texto clinico");
  assert.ok(!html.includes("2ª VIA"));
});

test("laudo: sem codigo SIGTAP sai com o campo 25 em branco (nao bloqueia)", () => {
  const html = buildAihLaudoHtml(form, { dataSolicitacao: "10/12/2026" });
  assert.match(html, /25 — Código do Procedimento<\/span><div class="mono"><\/div>/);
});

test("2a via: le o snapshot gravado, marca 2a via e usa a data do envio", () => {
  const snap = montarSnapshotAih(form, { tipoLabel: "Procedimento/Exame externo", procLabel: "x", requesterName: "y", emitidoEm: "2026-12-09T14:30:00" });
  const { form: f2, extra } = segundaViaAih(snap.data);
  assert.strictEqual(f2.patientCPF, "000.000.000-00");
  assert.strictEqual(extra.dataSolicitacao, "09/12/2026");
  assert.ok(buildAihLaudoHtml(f2, extra).includes("2ª VIA"));
});

test("2a via de snapshot antigo (sem CPF) continua completo e sai com CPF em branco", () => {
  const antigo = Object.fromEntries(AIH_CAMPOS_TEXTO.filter((k) => k !== "patientCPF").map((k) => [k, ""]));
  const lido = lerSnapshotAih(antigo);
  assert.strictEqual(lido.completo, true);
  assert.strictEqual(lido.form.patientCPF, "");
  assert.strictEqual(segundaViaAih(antigo).extra.dataSolicitacao, "");
});

test("data de nascimento", () => {
  assert.strictEqual(dataNascBR("1964-03-10"), "10/03/1964");
  assert.strictEqual(dataNascBR(""), "");
  assert.strictEqual(dataNascBR("10/03/1964"), "10/03/1964");
});
