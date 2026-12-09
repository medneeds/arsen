/** ARS-03 — Ctrl/Cmd+B em campo de texto nao pode abrir/fechar a sidebar. */
import { test } from "node:test";
import assert from "node:assert";
import { ehCampoEditavel, deveIgnorarAtalhoGlobal } from "../lib/atalhosTeclado.ts";

test("campos editaveis bloqueiam o atalho global", () => {
  for (const tagName of ["INPUT", "TEXTAREA", "SELECT", "textarea"]) assert.ok(ehCampoEditavel({ tagName }), tagName);
  assert.ok(ehCampoEditavel({ tagName: "DIV", isContentEditable: true }), "editor rico (contenteditable)");
  // span dentro do editor rico: closest encontra o contenteditable
  assert.ok(ehCampoEditavel({ tagName: "SPAN", closest: (sel: string) => (sel.includes("contenteditable") ? {} : null) }));
  assert.ok(deveIgnorarAtalhoGlobal({ target: { tagName: "TEXTAREA" } }));
});

test("fora de campo editavel o atalho da sidebar continua funcionando", () => {
  assert.strictEqual(ehCampoEditavel({ tagName: "BODY", closest: () => null }), false);
  assert.strictEqual(ehCampoEditavel({ tagName: "BUTTON" }), false);
  assert.strictEqual(ehCampoEditavel(null), false);
  assert.strictEqual(deveIgnorarAtalhoGlobal({ target: { tagName: "BODY", closest: () => null } }), false);
});

test("tecla ja tratada por outro componente (negrito do editor) nao dispara a sidebar", () => {
  assert.ok(deveIgnorarAtalhoGlobal({ target: { tagName: "BODY" }, defaultPrevented: true }));
});

test("closest que lanca nao derruba o atalho", () => {
  assert.strictEqual(ehCampoEditavel({ tagName: "DIV", closest: () => { throw new Error("x"); } }), false);
});
