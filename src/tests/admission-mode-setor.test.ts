// Via inicial da admissao por setor (admissionModeForSector). D1, 03/12/2026:
// Sala Laranja passa a abrir em Urgencia e Emergencia; Posto de Internacao
// continua em enfermaria. Rodar: npx tsx src/tests/admission-mode-setor.test.ts
import { test } from "node:test";
import assert from "node:assert";
import { admissionModeForSector } from "../lib/sectorComplexity.ts";

test("urgencia: Vermelha e Laranja em emergencia, por codigo e por nome do banco", () => {
  for (const s of ["sala_vermelha", "Sala Vermelha", "SALA VERMELHA", "sala_laranja", "Sala Laranja", "SALA LARANJA"]) {
    assert.strictEqual(admissionModeForSector(s), "emergencia", s);
  }
});

test("Posto de Internacao e enfermarias continuam em enfermaria", () => {
  for (const s of ["internacao_ue", "Posto de Internação", "Enfermaria de Transição", "UCI 1", ""]) {
    assert.strictEqual(admissionModeForSector(s), "enfermaria", s);
  }
});

test("UTI/UCI 2 continuam em cuidados intensivos", () => {
  for (const s of ["red", "yellow", "UTI 1", "UTI 2", "UCI 2"]) {
    assert.strictEqual(admissionModeForSector(s), "uti", s);
  }
});
