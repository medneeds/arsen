/** C1a/ARS-05 — snapshot do Laudo AIH para a 2a via pelo historico. */
import { test } from "node:test";
import assert from "node:assert";
import { montarSnapshotAih, lerSnapshotAih, AIH_CAMPOS_TEXTO, AIH_CAMPOS_BOOLEANOS, type AihFormulario } from "../lib/aihSnapshot.ts";

const form = Object.fromEntries([
  ...AIH_CAMPOS_TEXTO.map((k) => [k, `v-${k}`]),
  ...AIH_CAMPOS_BOOLEANOS.map((k) => [k, true]),
]) as unknown as AihFormulario;
form.caraterInternacao = "eletiva";
form.doctorDocType = "CNS";
const meta = { tipoLabel: "Transferência", procLabel: "X (0301)", requesterName: "Dr. A — CRM 1", regulacaoType: "transferencia", emitidoEm: "2026-12-03T12:00:00.000Z" };

test("snapshot v2 guarda o formulario inteiro e volta igual (ida e volta)", () => {
  const snap = montarSnapshotAih(form, meta);
  assert.strictEqual(snap.kind, "aih");
  assert.strictEqual(snap.version, 2);
  const lido = lerSnapshotAih(snap.data);
  assert.deepStrictEqual(lido.form, form);
  assert.strictEqual(lido.completo, true);
  assert.deepStrictEqual(lido.meta, meta);
});

test("snapshot v1 (7 campos) le sem quebrar e marca incompleto", () => {
  const v1 = { aihPatientName: "Fulano", procedureCode: "0301", procLabel: "P", tipoLabel: "T", diagnosisInitial: "Sepse", caraterInternacao: "urgencia", requesterName: "Dr" };
  const lido = lerSnapshotAih(v1);
  assert.strictEqual(lido.completo, false);
  assert.strictEqual(lido.form.aihPatientName, "Fulano");
  assert.strictEqual(lido.form.diagnosisInitial, "Sepse");
  assert.strictEqual(lido.form.cidPrimary, "");        // ausente -> vazio, nunca inventado
  assert.strictEqual(lido.form.acidenteTransito, false);
});

test("valores invalidos e entradas estranhas caem no padrao do formulario", () => {
  const lido = lerSnapshotAih({ caraterInternacao: "x", doctorDocType: 5, cidPrimary: 123, acidenteTransito: "sim" });
  assert.strictEqual(lido.form.caraterInternacao, "urgencia");
  assert.strictEqual(lido.form.doctorDocType, "CPF");
  assert.strictEqual(lido.form.cidPrimary, "");
  assert.strictEqual(lido.form.acidenteTransito, false);
  assert.strictEqual(lerSnapshotAih(null).completo, false);
  assert.strictEqual(lerSnapshotAih("x").form.aihPatientName, "");
});
