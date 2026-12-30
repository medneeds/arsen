/**
 * Observacao livre por dispositivo (30/12/2026): aparece no rotulo unico
 * (formatDeviceLabel), usado pela tela, pelo impresso e pela admissao.
 * Rodar: npx tsx src/tests/dispositivo-observacao.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDeviceLabel } from "../lib/devicesCatalog.ts";

test("sem observacao: rotulo de antes", () => {
  assert.equal(formatDeviceLabel({ label: "TOT" }), "TOT");
  assert.equal(formatDeviceLabel({ label: "Dreno", detail: "Torácico" }), "Dreno — Torácico");
  assert.equal(formatDeviceLabel({ label: "TOT", obs: "   " }), "TOT");
  assert.equal(formatDeviceLabel({ label: "TOT", obs: undefined }), "TOT");
});

test("com observacao: entre parenteses, depois do subtipo", () => {
  assert.equal(formatDeviceLabel({ label: "TOT", obs: "22 cm na rima labial" }), "TOT (22 cm na rima labial)");
  assert.equal(formatDeviceLabel({ label: "Dreno", detail: "Torácico", obs: " sem débito " }), "Dreno — Torácico (sem débito)");
});

test("registro sem rotulo nao vira so a observacao", () => {
  assert.equal(formatDeviceLabel({ label: "", obs: "x" }), "");
});

test("valor nao-string vindo do JSONB e ignorado", () => {
  assert.equal(formatDeviceLabel({ label: "SVD", obs: 12 as unknown as string }), "SVD");
});
