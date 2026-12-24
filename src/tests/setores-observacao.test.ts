/**
 * "Setores:" das observacoes do hemocomponente (24/12/2026). Dados sinteticos.
 * Novos: gravam o rotulo da opcao marcada. Antigos: chave intacta + aviso de nao
 * resolvido, sem traduzir pelo catalogo atual. Rodar: npx tsx src/tests/setores-observacao.test.ts
 */
import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { AVISO_NAO_RESOLVIDO, linhaSetores, marcarSetoresNaoResolvidos, pareceChave } from "../lib/setoresObservacao.ts";

const OPCOES: Record<string, string> = { red: "UTI 1", yellow: "UTI 2", blue: "UCI 1", sala_vermelha: "Sala Vermelha" };

test("novo: grava o rotulo da opcao marcada", () => {
  assert.strictEqual(linhaSetores(["yellow"], OPCOES), "Setores: UTI 2");
  assert.strictEqual(linhaSetores(["blue", "sala_vermelha"], OPCOES), "Setores: UCI 1, Sala Vermelha");
});

test("novo: chave sem opcao correspondente fica como esta; vazio nao gera linha", () => {
  assert.strictEqual(linhaSetores(["setor_x"], OPCOES), "Setores: setor_x");
  assert.strictEqual(linhaSetores([], OPCOES), null);
  assert.strictEqual(linhaSetores(null, OPCOES), null);
  assert.strictEqual(linhaSetores(["", " "], OPCOES), null);
});

test("antigo: chave de cor NAO e traduzida, fica intacta e marcada", () => {
  const out = marcarSetoresNaoResolvidos("Médico: Dr. Sintetico — CRM 0000\nSetores: yellow");
  assert.strictEqual(out, `Médico: Dr. Sintetico — CRM 0000\nSetores: yellow ${AVISO_NAO_RESOLVIDO}`);
  assert.ok(!out!.includes("UTI 2"), "nenhuma suposicao historica");
});

test("antigo: chave ambigua, desconhecida ou lista mista tambem so e marcada", () => {
  assert.strictEqual(marcarSetoresNaoResolvidos("Setores: outside"), `Setores: outside ${AVISO_NAO_RESOLVIDO}`);
  assert.strictEqual(marcarSetoresNaoResolvidos("Setores: setor_extinto"), `Setores: setor_extinto ${AVISO_NAO_RESOLVIDO}`);
  assert.strictEqual(marcarSetoresNaoResolvidos("Setores: UTI 2, blue"), `Setores: UTI 2, blue ${AVISO_NAO_RESOLVIDO}`);
});

test("registro novo (ja com nome) passa intacto; marcacao e idempotente", () => {
  assert.strictEqual(marcarSetoresNaoResolvidos("Setores: UTI 2, Sala Vermelha"), "Setores: UTI 2, Sala Vermelha");
  const uma = marcarSetoresNaoResolvidos("Setores: red");
  assert.strictEqual(marcarSetoresNaoResolvidos(uma), uma);
});

test("texto fora da linha Setores nao muda; nulo e vazio preservados", () => {
  const t = "Observacao sintetica. Setores: yellow no meio da frase";
  assert.strictEqual(marcarSetoresNaoResolvidos(t), t);
  assert.strictEqual(marcarSetoresNaoResolvidos(null), null);
  assert.strictEqual(marcarSetoresNaoResolvidos(""), "");
});

test("pareceChave distingue codigo de nome", () => {
  for (const k of ["yellow", "sala_vermelha", "ue2"]) assert.ok(pareceChave(k), k);
  for (const n of ["UTI 2", "Sala Vermelha", "UCC", "Clínica Médica"]) assert.ok(!pareceChave(n), n);
});

test("ligacao: dialogo grava pelo rotulo da opcao; guia so marca, nao traduz", () => {
  const d = readFileSync(new URL("../components/HemocomponentRequestDialog.tsx", import.meta.url), "utf8");
  assert.ok(d.includes("linhaSetores(data.transfusion_sectors, ROTULO_DA_OPCAO_SETOR)"));
  assert.ok(!d.includes("`Setores: ${data.transfusion_sectors.join"), "gravacao crua removida");
  const g = readFileSync(new URL("../components/PrintableRequisitionGuide.tsx", import.meta.url), "utf8");
  assert.strictEqual((g.match(/marcarSetoresNaoResolvidos\(/g) ?? []).length, 3);
  assert.ok(!g.includes("rotularSetores"), "sem traducao por catalogo");
});
