/** Pacotes de cuidados: integridade do catalogo e sugestao por setor. */
import { test } from "node:test";
import assert from "node:assert";
import { CARE_OPTIONS, CARE_PROFILES } from "../data/medicationsDatabase.ts";
import { perfisSugeridosDoSetor, separarPerfisPorSetor } from "../lib/careProfilesSetor.ts";

const idsPerfis = new Set(CARE_PROFILES.map((p) => p.id));

test("todo item estruturado de perfil existe em CARE_OPTIONS", () => {
  for (const p of CARE_PROFILES) {
    for (const id of p.items) {
      assert.ok(CARE_OPTIONS.some((c) => c.id === id), `${p.id}: item ${id} inexistente`);
    }
  }
});

test("perfil nao repete item (por nome ou texto livre) e ids/rotulos sao unicos", () => {
  for (const p of CARE_PROFILES) {
    const nomes = [
      ...p.items.map((id) => {
        const c = CARE_OPTIONS.find((x) => x.id === id)!;
        return `${c.name} ${c.defaultPosology}`;
      }),
      ...p.extraItems,
    ];
    assert.strictEqual(new Set(nomes).size, nomes.length, `${p.id} repete item`);
    assert.ok(p.items.length + p.extraItems.length > 0, `${p.id} vazio`);
  }
  assert.strictEqual(idsPerfis.size, CARE_PROFILES.length);
  assert.strictEqual(new Set(CARE_PROFILES.map((p) => p.label)).size, CARE_PROFILES.length);
});

test("vascular nao inclui compressao mecanica de TEV (doenca arterial)", () => {
  const v = CARE_PROFILES.find((p) => p.id === "vascular")!;
  assert.ok(!v.items.includes("cp1") && !v.items.includes("cp2"));
});

// Nomes reais da tabela setores (banco de teste, 15/12/2026)
const SETORES: Record<string, string> = {
  "CC Bloco Cirúrgico": "",
  "CC Preparo": "",
  "CC RPA": "rpa",
  "Clínica Cirúrgica": "pos-op-enfermaria",
  "Enfermaria de Transição": "egresso-uti",
  "Enfermaria Vascular": "vascular",
  "Neuro 01": "neurologico-enfermaria",
  "Neuro 02": "neurologico-enfermaria",
  "Posto de Internação": "geral",
  "Sala Laranja": "sala-laranja",
  "Sala Vermelha": "sala-vermelha",
  "UCC — Unidade de Cuidados Clínicos": "egresso-uti",
  "UCI 1": "neurocritico",
  "UCI 2": "neurocritico",
  "UTI 1": "neurocritico",
  "UTI 2": "neurocritico",
};

test("cada setor sugere primeiro o pacote esperado", () => {
  for (const [setor, primeiro] of Object.entries(SETORES)) {
    const ids = perfisSugeridosDoSetor(setor);
    assert.strictEqual(ids[0] ?? "", primeiro, setor);
    for (const id of ids) assert.ok(idsPerfis.has(id), `${setor}: perfil ${id} inexistente`);
  }
});

test("setor vazio ou desconhecido nao sugere nada e nao some com pacote", () => {
  for (const s of ["", null, undefined, "Ambulatório"]) {
    assert.deepStrictEqual(perfisSugeridosDoSetor(s), []);
    const { sugeridos, outros } = separarPerfisPorSetor(CARE_PROFILES, s);
    assert.strictEqual(sugeridos.length, 0);
    assert.strictEqual(outros.length, CARE_PROFILES.length);
  }
});

test("separar mantem todos os pacotes, sem duplicar", () => {
  for (const setor of Object.keys(SETORES)) {
    const { sugeridos, outros } = separarPerfisPorSetor(CARE_PROFILES, setor);
    const todos = [...sugeridos, ...outros].map((p) => p.id);
    assert.strictEqual(todos.length, CARE_PROFILES.length, setor);
    assert.strictEqual(new Set(todos).size, CARE_PROFILES.length, setor);
  }
});
