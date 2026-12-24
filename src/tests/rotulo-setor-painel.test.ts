/**
 * Titulo dos documentos do Painel Clinico com o NOME do setor, nunca a chave
 * de cor (24/12/2026: Passagem de Plantao e Round saiam "blue"/"yellow").
 * Rodar: npx tsx src/tests/rotulo-setor-painel.test.ts
 */
import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { rotuloSetorDoFiltro } from "../lib/rotuloSetorPainel.ts";

test("chaves de cor viram nome do setor", () => {
  assert.strictEqual(rotuloSetorDoFiltro("red"), "UTI 1");
  assert.strictEqual(rotuloSetorDoFiltro("yellow"), "UTI 2");
  assert.strictEqual(rotuloSetorDoFiltro("blue"), "UCI 1");
  assert.strictEqual(rotuloSetorDoFiltro("outside"), "UCI 2");
  assert.strictEqual(rotuloSetorDoFiltro("ucc"), "UCC");
});

test("todos, vazio e nulo: Todos os setores", () => {
  assert.strictEqual(rotuloSetorDoFiltro("all"), "Todos os setores");
  assert.strictEqual(rotuloSetorDoFiltro(""), "Todos os setores");
  assert.strictEqual(rotuloSetorDoFiltro(null), "Todos os setores");
});

test("filtro que ja e nome de setor passa como esta", () => {
  assert.strictEqual(rotuloSetorDoFiltro("UTI 2"), "UTI 2");
  assert.strictEqual(rotuloSetorDoFiltro("Clínica Médica"), "Clínica Médica");
});

test("Painel Clinico: Passagem de Plantao e Round usam o rotulo, nao o filtro cru", () => {
  const src = readFileSync(new URL("../pages/PainelClinicoPage.tsx", import.meta.url), "utf8");
  const usos = src.match(/sectorLabel=\{[^}]*\}/g) ?? [];
  assert.strictEqual(usos.length, 2, `esperava 2 dialogos com sectorLabel, achou ${usos.length}`);
  for (const u of usos) assert.strictEqual(u, "sectorLabel={rotuloSetorDoFiltro(sectorFilter)}", u);
  assert.ok(/<PassagemPlantaoDialog[\s\S]*?sectorLabel=\{rotuloSetorDoFiltro\(sectorFilter\)\}/.test(src), "Passagem");
  assert.ok(/<RoundSectorPrintDialog[\s\S]*?sectorLabel=\{rotuloSetorDoFiltro\(sectorFilter\)\}/.test(src), "Round");
});
