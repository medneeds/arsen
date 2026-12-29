/**
 * Agua e dieta: card da prescricao, assistente e aprazamento lendo a mesma
 * fonte (29/12/2026). Rodar: npx tsx src/tests/agua-dieta-sincronia.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AGUA_FREQUENCIAS, opcoesFrequenciaAgua, sincronizarAguaEditada, totalAgua24h,
} from "../lib/aguaAssistente.ts";
import { itensAprazaveis, nutricaoNoAprazamento, resumoNutricao } from "../lib/aprazamentoItens.ts";

const agora = new Date("2026-12-29T13:00:00Z");

test("total 24h: frequencias periodicas da lista", () => {
  assert.equal(totalAgua24h("250", "6/6h"), 1000);
  assert.equal(totalAgua24h("100", "4/4h"), 600);
  assert.equal(totalAgua24h("50", "1/1h"), 1200);
  assert.equal(totalAgua24h("200", "8/8h"), 600);
  assert.equal(totalAgua24h("250 mL", "6/6h"), 1000);
  assert.equal(totalAgua24h("12,5", "2/2h"), 150);
});

test("total 24h: sem previsao fica null (meta segue a do medico)", () => {
  for (const f of ["Livre demanda", "Após cada dieta", "Antes de cada medicação", "Após cada medicação", "6/6h S/N", "", "conforme aceitação"]) {
    assert.equal(totalAgua24h("250", f), null, f);
  }
  for (const v of ["", "0", "-", "abc"]) assert.equal(totalAgua24h(v, "6/6h"), null, `vol ${v}`);
});

test("toda frequencia periodica da lista tambem entra na grade do aprazamento", () => {
  for (const f of AGUA_FREQUENCIAS) {
    const total = totalAgua24h("100", f);
    const apz = nutricaoNoAprazamento({ category: "nutrition", nutritionType: "water", name: "Água filtrada", nutWaterVolPerAdmin: "100", nutWaterFreq: f });
    // periodica <=> aprazavel em grade; nao periodica <=> fora (flush/livre)
    assert.equal(total !== null, apz !== null && apz.tipo === "grade", f);
  }
});

test("opcoes do seletor: texto antigo digitado nao some", () => {
  assert.deepEqual(opcoesFrequenciaAgua("6/6h"), [...AGUA_FREQUENCIAS]);
  assert.deepEqual(opcoesFrequenciaAgua(""), [...AGUA_FREQUENCIAS]);
  assert.deepEqual(opcoesFrequenciaAgua(undefined), [...AGUA_FREQUENCIAS]);
  const o = opcoesFrequenciaAgua("antes/após dieta e meds");
  assert.equal(o[0], "antes/após dieta e meds");
  assert.equal(o.length, AGUA_FREQUENCIAS.length + 1);
});

test("caso da tela: 250 mL de 6/6h com meta 1500 -> editar volume recalcula meta e orientacao", () => {
  const item = {
    nutWaterVolPerAdmin: "300", nutWaterFreq: "6/6h", nutVolDay: "1500",
    guidance: "Total estimado 1000mL/24h · Temperatura ambiente · Lavar a sonda com 20-30 mL antes e após a oferta",
    instructions: "texto do medico com Total estimado 1000mL/24h",
  };
  const r = sincronizarAguaEditada(item);
  assert.equal(r.nutVolDay, "1200");
  assert.equal(r.guidance, "Total estimado 1200mL/24h · Temperatura ambiente · Lavar a sonda com 20-30 mL antes e após a oferta");
  assert.equal(r.instructions, item.instructions, "recomendacoes do medico nao sao tocadas");
});

test("trocar para livre demanda: meta fica, orientacao vira volume conforme demanda", () => {
  const r = sincronizarAguaEditada({ nutWaterVolPerAdmin: "250", nutWaterFreq: "Livre demanda", nutVolDay: "1000", guidance: "Total estimado 1000mL/24h · Temperatura ambiente" });
  assert.equal(r.nutVolDay, "1000");
  assert.equal(r.guidance, "Volume conforme demanda · Temperatura ambiente");
  const volta = sincronizarAguaEditada({ ...r, nutWaterFreq: "4/4h" });
  assert.equal(volta.nutVolDay, "1500");
  assert.equal(volta.guidance, "Total estimado 1500mL/24h · Temperatura ambiente");
});

test("orientacao sem trecho de total (escrita a mao ou outro assistente) nao e alterada", () => {
  const g = "Manter pérvia a sonda; usar água potável/filtrada à temperatura ambiente";
  const r = sincronizarAguaEditada({ nutWaterVolPerAdmin: "50", nutWaterFreq: "4/4h", guidance: g });
  assert.equal(r.guidance, g);
  assert.equal(r.nutVolDay, "300");
  const semG = sincronizarAguaEditada({ nutWaterVolPerAdmin: "50", nutWaterFreq: "4/4h" });
  assert.equal(semG.guidance, undefined);
});

test("volume apagado: meta nao e zerada", () => {
  const r = sincronizarAguaEditada({ nutWaterVolPerAdmin: "", nutWaterFreq: "6/6h", nutVolDay: "1000", guidance: "Total estimado 1000mL/24h" });
  assert.equal(r.nutVolDay, "1000");
  assert.equal(r.guidance, "Volume conforme demanda");
});

test("dieta continua: resumo vem da vazao e do volume atuais, nao do texto dose congelado", () => {
  const it = {
    id: "d1", category: "nutrition", nutritionType: "diet_enteral", name: "Dieta enteral",
    dose: "50 mL/h (300 mL/dia)", route: "SNE", posology: "Contínua (BIC)",
    nutMode: "Contínua", nutScheduleMode: "interval", dietInterval: "Contínua", infusionRate: "84", nutVolDay: "1000",
  };
  assert.equal(resumoNutricao(it), "84 mL/h (1.000 mL/dia) · SNE · Contínua");
  const [l] = itensAprazaveis([it], agora, { incluirNutricao: true });
  assert.equal(l.resumo, "84 mL/h (1.000 mL/dia) · SNE · Contínua");
  assert.match(l.nota ?? "", /84 mL\/h \(1\.000 mL\/24h\)/, "esquerda e nota com os mesmos numeros");
});

test("dieta que passou de continua para etapas no editor: resumo acompanha (posology antigo ignorado)", () => {
  const it = {
    id: "d2", category: "nutrition", nutritionType: "diet_enteral", name: "Dieta enteral",
    dose: "50 mL/h (300 mL/dia)", route: "SNE", posology: "Contínua (BIC)",
    nutMode: "", nutScheduleMode: "steps", nutSteps: "6", nutVolDay: "1200",
  };
  // posology "Contínua (BIC)" ainda marca continua na regra existente do aprazamento:
  // o resumo segue a mesma leitura que a nota, para nao divergirem.
  const n = nutricaoNoAprazamento(it);
  const r = resumoNutricao(it);
  if (n?.tipo === "continuo") assert.match(r ?? "", /Contínua/);
  else assert.equal(r, "1.200 mL/dia em 6 etapas · SNE");
  const semPos = { ...it, posology: "" };
  assert.equal(nutricaoNoAprazamento(semPos)?.tipo, "grade");
  assert.equal(resumoNutricao(semPos), "1.200 mL/dia em 6 etapas · SNE");
});

test("dieta ciclica, so vazao, so volume e sem campos", () => {
  const base = { category: "nutrition", nutritionType: "diet_enteral", name: "Dieta enteral", route: "GTT" };
  assert.equal(resumoNutricao({ ...base, nutMode: "Cíclica", infusionRate: "100", nutVolDay: "1200" }), "100 mL/h (1.200 mL/dia) · GTT · Cíclica");
  assert.equal(resumoNutricao({ ...base, nutMode: "Contínua", infusionRate: "60" }), "60 mL/h · GTT · Contínua");
  assert.equal(resumoNutricao({ ...base, nutMode: "Contínua", nutVolDay: "1000" }), "1.000 mL/dia · GTT · Contínua");
  assert.equal(resumoNutricao({ ...base, nutMode: "Contínua" }), null, "sem numeros: cai no resumo antigo");
  assert.equal(resumoNutricao({ ...base, nutSteps: "1", nutVolDay: "500" }), "500 mL/dia em 1 etapa · GTT");
});

test("agua: resumo do card; agua sem campos cai no resumo antigo", () => {
  const it = { id: "a1", category: "nutrition", nutritionType: "water", name: "Água filtrada", nutWaterVolPerAdmin: "250", nutWaterFreq: "6/6h", nutAccess: "SNE", dose: "100 mL/oferta", posology: "4/4h" };
  assert.equal(resumoNutricao(it), "250 mL de 6/6h · SNE");
  const [l] = itensAprazaveis([it], agora, { incluirNutricao: true });
  assert.equal(l.resumo, "250 mL de 6/6h · SNE");
  assert.equal(resumoNutricao({ nutritionType: "water", name: "Água" }), null);
});

test("medicamento e hidratacao: resumo inalterado", () => {
  const med = { id: "m1", category: "medication", name: "Dipirona", dose: "1 g", route: "Intravenosa", posology: "6/6h" };
  const [l] = itensAprazaveis([med], agora, { incluirNutricao: true });
  assert.equal(l.resumo, "1 g · Intravenosa · 6/6h");
  assert.equal(resumoNutricao(med), null);
});
