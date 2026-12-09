import { test } from "node:test";
import assert from "node:assert/strict";
import { diagnosisLineForPrint } from "../lib/diagnosesText.ts";

test("hipoteses da evolucao tem prioridade e viram uma linha", () => {
  assert.equal(diagnosisLineForPrint("1. Sepse pulmonar\n2) DRC agudizada", "Pneumonia"), "Sepse pulmonar; DRC agudizada");
});

test("sem hipoteses na evolucao usa a coluna da internacao", () => {
  assert.equal(diagnosisLineForPrint("", "Pneumonia\nICC"), "Pneumonia; ICC");
  assert.equal(diagnosisLineForPrint(null, "Pneumonia"), "Pneumonia");
  assert.equal(diagnosisLineForPrint("   \n  ", "Pneumonia"), "Pneumonia");
});

test("lista serializada em JSON e aceita nas duas fontes", () => {
  assert.equal(diagnosisLineForPrint('["AVCI","ME?"]', null), "AVCI; ME?");
  assert.equal(diagnosisLineForPrint(undefined, '["Cirrose"]'), "Cirrose");
});

test("duplicadas e marcadores removidos", () => {
  assert.equal(diagnosisLineForPrint("- Sepse\n• Sepse\n- Choque", null), "Sepse; Choque");
});

test("nenhuma fonte devolve vazio", () => {
  assert.equal(diagnosisLineForPrint(null, null), "");
  assert.equal(diagnosisLineForPrint("", "   "), "");
});
