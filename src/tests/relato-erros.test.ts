/** Registro de erros da tela: filtro de ruido, repeticao, limite e rota sem dado de paciente. */
import { test } from "node:test";
import assert from "node:assert";
import { FiltroErros, mensagemDe, rotaSemQuery } from "../lib/relatoErrosCore.ts";

test("rota nunca leva query string (URL da prescricao tem nome do paciente)", () => {
  assert.strictEqual(rotaSemQuery("/prescricao?patientName=Fulano&bed=L09"), "/prescricao");
  assert.strictEqual(rotaSemQuery("/mapa#x"), "/mapa");
  assert.strictEqual(rotaSemQuery(""), "/");
});

test("mesmo erro so e registrado uma vez por sessao", () => {
  const f = new FiltroErros();
  const e = { mensagem: "x is undefined", origem: "window.error" };
  assert.ok(f.avaliar(e, "/a", "abc"));
  assert.strictEqual(f.avaliar(e, "/b", "abc"), null);
  assert.ok(f.avaliar({ ...e, origem: "unhandledrejection" }, "/a", "abc"));
});

test("ruido conhecido e mensagem vazia sao ignorados", () => {
  const f = new FiltroErros();
  for (const m of ["Failed to fetch dynamically imported module: /x.js", "ResizeObserver loop limit exceeded", "Script error.", "", "  "]) {
    assert.strictEqual(f.avaliar({ mensagem: m, origem: "window.error" }, "/", ""), null, m);
  }
});

test("limite por sessao", () => {
  const f = new FiltroErros(3);
  const ok = [1, 2, 3, 4, 5].map((i) => f.avaliar({ mensagem: `erro ${i}`, origem: "o" }, "/", ""));
  assert.deepStrictEqual(ok.map((r) => !!r), [true, true, true, false, false]);
});

test("registro corta textos longos e guarda rota e commit", () => {
  const f = new FiltroErros();
  const r = f.avaliar({ mensagem: "m".repeat(900), stack: "s".repeat(5000), origem: "error-boundary" }, "/prescricao?p=1", "c0ffee")!;
  assert.strictEqual(r.motivo.length, 500);
  assert.strictEqual(r.dados.stack.length, 2000);
  assert.strictEqual(r.dados.rota, "/prescricao");
  assert.strictEqual(r.dados.commit, "c0ffee");
});

test("mensagemDe aceita Error, texto, objeto do Supabase e lixo", () => {
  assert.strictEqual(mensagemDe(new Error("boom")).mensagem, "boom");
  assert.strictEqual(mensagemDe("texto").mensagem, "texto");
  assert.strictEqual(mensagemDe({ message: "permission denied", code: "42501" }).mensagem, "permission denied");
  assert.strictEqual(typeof mensagemDe(undefined).mensagem, "string");
});
