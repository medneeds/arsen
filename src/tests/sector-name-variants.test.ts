/**
 * Variantes de grafia do nome do setor no banco precisam resolver para o codigo
 * canonico — senao o setor some em silencio da lista de destinos da
 * transferencia interna (MovimentacaoForm filtra quem nao tem codigo).
 * Origem: UCI 1 ausente em "Alterar destino" (14/12/2026); antes, a UCC.
 *
 * Rodar com: npx tsx src/tests/sector-name-variants.test.ts
 */
import test from "node:test";
import assert from "node:assert/strict";
import { resolveSectorCode } from "../config/sectorCoverage.ts";

test("nomes que ja resolviam continuam iguais", () => {
  assert.equal(resolveSectorCode("UCI 1"), "blue");
  assert.equal(resolveSectorCode("UCI 2"), "outside");
  assert.equal(resolveSectorCode("UTI 1"), "red");
  assert.equal(resolveSectorCode("UTI 2"), "yellow");
  assert.equal(resolveSectorCode("blue"), "blue");
  assert.equal(resolveSectorCode("UCC — Unidade de Cuidados Clínicos"), "ucc");
});

test("numero com zero a esquerda, hifen ou romano", () => {
  assert.equal(resolveSectorCode("UCI 01"), "blue");
  assert.equal(resolveSectorCode("UCI 02"), "outside");
  assert.equal(resolveSectorCode("UTI 01"), "red");
  assert.equal(resolveSectorCode("UTI 02"), "yellow");
  assert.equal(resolveSectorCode("uci-1"), "blue");
  assert.equal(resolveSectorCode("UCI I"), "blue");
  assert.equal(resolveSectorCode("UCI II"), "outside");
  assert.equal(resolveSectorCode("  uci   01 "), "blue");
});

test("descricao depois de travessao ou entre parenteses", () => {
  assert.equal(resolveSectorCode("UCI 1 - Unidade de Cuidados Intermediários 1"), "blue");
  assert.equal(resolveSectorCode("UCI 01 – Unidade de Cuidados Intermediários"), "blue");
  assert.equal(resolveSectorCode("UCI 2 (Cuidados Intermediários)"), "outside");
  assert.equal(resolveSectorCode("UCC (UNIDADE DE CUIDADOS CLÍNICOS)"), "ucc");
});

test("nao inventa setor: numero inexistente ou nome que so comeca parecido", () => {
  assert.equal(resolveSectorCode("UCI 3"), undefined);
  assert.equal(resolveSectorCode("UTI 10"), undefined);
  assert.equal(resolveSectorCode("UCI 1A"), undefined);
  assert.equal(resolveSectorCode("UCIP"), undefined);
  assert.equal(resolveSectorCode("Enfermaria UCI 1"), undefined);
  assert.equal(resolveSectorCode(""), undefined);
  assert.equal(resolveSectorCode(null), undefined);
});
