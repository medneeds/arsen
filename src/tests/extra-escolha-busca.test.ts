/** Busca no seletor da prescricao extra: item escolhido -> fluxo da categoria. */
import { test } from "node:test";
import assert from "node:assert";
import { buscarNoSeletorExtra, fluxoDoItemEscolhido } from "../lib/extraEscolhaBusca.ts";

const m = (id: string, name: string, category: string, highAlert = false) => ({ id, name, presentation: "", category, highAlert });
const catalogo = [
  m("1", "Cefepime", "antimicrobial"),
  m("2", "Midazolam", "high_alert", true),
  m("3", "Noradrenalina", "medication", true),
  m("4", "Dipirona", "medication"),
  m("5", "Soro Fisiológico 0,9%", "hydration"),
  m("6", "Item legado", ""),
  m("7", "Vancomicina", "antimicrobial", true),
];

test("antimicrobiano escolhido pela busca abre o fluxo do antimicrobiano (Guia ATM)", () => {
  const [cef] = buscarNoSeletorExtra("cefepime", catalogo);
  assert.strictEqual(cef.name, "Cefepime");
  assert.strictEqual(fluxoDoItemEscolhido(cef), "antimicrobial");
});

test("MAV abre o fluxo de Alta Vigilancia, pela categoria ou pela flag", () => {
  assert.strictEqual(fluxoDoItemEscolhido(catalogo[1]), "high_alert");
  assert.strictEqual(fluxoDoItemEscolhido(catalogo[2]), "high_alert"); // MAV catalogado como medication
  assert.strictEqual(fluxoDoItemEscolhido({ category: "high_alert", highAlert: false }), "high_alert");
});

test("antimicrobiano que tambem e MAV segue a prioridade do roteamento da extra (ATM)", () => {
  assert.strictEqual(fluxoDoItemEscolhido(catalogo[6]), "antimicrobial");
});

test("item sem categoria ou com categoria desconhecida cai na busca completa", () => {
  assert.strictEqual(fluxoDoItemEscolhido(catalogo[5]), "all");
  assert.strictEqual(fluxoDoItemEscolhido({ category: null }), "all");
  assert.strictEqual(fluxoDoItemEscolhido({ category: "xyz" }), "all");
  assert.strictEqual(fluxoDoItemEscolhido(null), "all");
  assert.strictEqual(fluxoDoItemEscolhido(undefined), "all");
  assert.strictEqual(fluxoDoItemEscolhido(catalogo[3]), "medication");
  assert.strictEqual(fluxoDoItemEscolhido(catalogo[4]), "hydration");
});

test("termo vazio ou so espacos nao lista nada", () => {
  assert.deepStrictEqual(buscarNoSeletorExtra("", catalogo), []);
  assert.deepStrictEqual(buscarNoSeletorExtra("   ", catalogo), []);
});

test("acento e maiusculas sao ignorados", () => {
  assert.strictEqual(buscarNoSeletorExtra("MIDAZOLAM", catalogo)[0]?.name, "Midazolam");
  assert.strictEqual(buscarNoSeletorExtra("fisiologico", catalogo)[0]?.name, "Soro Fisiológico 0,9%");
  assert.strictEqual(buscarNoSeletorExtra("FISIOLÓGICO", catalogo)[0]?.name, "Soro Fisiológico 0,9%");
  assert.strictEqual(buscarNoSeletorExtra("Céfepime", catalogo)[0]?.name, "Cefepime");
});

test("limite de resultados e termo sem correspondencia", () => {
  assert.ok(buscarNoSeletorExtra("a", catalogo, 2).length <= 2);
  assert.deepStrictEqual(buscarNoSeletorExtra("zzzzzz", catalogo), []);
});
