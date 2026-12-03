/**
 * ARS-01 — cultura solicitada precisa aparecer no historico (aba Laboratorio)
 * e poder ser reimpressa. Monta a linha que vai para solicitacoes_exame e
 * confere os campos que a aba usa para listar.
 */
import { test } from "node:test";
import assert from "node:assert";
import { buildCulturaRow, categoriasDaAba, CATEGORIAS_DA_ABA, culturaObservacoes } from "../lib/culturaSolicitacao.ts";

const INT = "38347253-3b3b-46d7-9f20-a074a5eeb2e4";
const data = {
  patient_name: "Paciente Teste",
  items: [{ name: "Hemocultura para aeróbios", samples: 2 }, "Urocultura"],
  created_at: "2026-12-02T12:00:00.000Z",
  clinical_indication: "  Febre sem foco  ",
  requested_by_name: "Dr. Teste",
  hospitalized_last_30d: false,
  used_antibiotic_last_24h: true,
  antibiotic_name: "Cefepime",
  mother_name: "Mae Teste",
};

test("aba Laboratorio lista a categoria da cultura (causa do ARS-01)", () => {
  const row = buildCulturaRow({ internacaoId: INT, data, solicitadoPor: "prof-1", menorDeIdade: false });
  assert.ok(categoriasDaAba("laboratorio").includes(row.categoria), "a aba precisa buscar a categoria gravada");
  assert.strictEqual(row.categoria, "cultura");
  // as demais abas seguem iguais (sem regressao no historico de outras categorias)
  assert.deepStrictEqual(categoriasDaAba("terapeutico"), ["terapeutico", "hemocomponente", "sat"]);
  assert.deepStrictEqual(categoriasDaAba("regulacao"), ["regulacao", "transferencia", "vaga", "externo"]);
  assert.deepStrictEqual(categoriasDaAba("imagem"), ["imagem"]);
  assert.deepStrictEqual(categoriasDaAba("parecer"), ["parecer"]);
  // a funcao devolve copia: quem chama nao altera o mapa
  categoriasDaAba("laboratorio").push("x");
  assert.deepStrictEqual([...CATEGORIAS_DA_ABA.laboratorio], ["laboratorio", "cultura"]);
});

test("linha da cultura: internacao, status, prioridade e indicacao", () => {
  const row = buildCulturaRow({ internacaoId: INT, data, solicitadoPor: "prof-1", menorDeIdade: false });
  assert.strictEqual(row.internacao_id, INT);   // filtro da aba (.eq internacao_id)
  assert.strictEqual(row.status, "pendente");    // status valido no CHECK do banco -> "pending" na aba
  assert.strictEqual(row.prioridade, "rotina");
  assert.strictEqual(row.indicacao_clinica, "Febre sem foco");
  assert.strictEqual(row.solicitado_por, "prof-1");
});

test("snapshot kind cultura em itens[0] para reimprimir pelo historico", () => {
  const row = buildCulturaRow({ internacaoId: INT, data, solicitadoPor: null, menorDeIdade: false });
  assert.strictEqual(row.itens.length, 2);
  const dp = (row.itens[0] as { document_payload?: { kind: string; v: number; data: Record<string, unknown> } }).document_payload;
  assert.ok(dp, "itens[0] carrega o snapshot");
  assert.strictEqual(dp!.kind, "cultura");
  assert.strictEqual(dp!.v, 1);
  assert.strictEqual(dp!.data.patient_id, INT);
  assert.deepStrictEqual(dp!.data.items, data.items);
  // so o primeiro item carrega o snapshot; nomes preservados para os badges do card
  assert.strictEqual((row.itens[1] as Record<string, unknown>).document_payload, undefined);
  assert.deepStrictEqual(row.itens.map((i) => (i as { name: string }).name), ["Hemocultura para aeróbios", "Urocultura"]);
  assert.strictEqual((row.itens[0] as { samples?: number }).samples, 2);
});

test("observacoes: campos vazios somem; mae so para menor de idade", () => {
  assert.strictEqual(culturaObservacoes(data, false), "Médico: Dr. Teste\nInternado 30d: Não\nATB 24h: Sim — Cefepime");
  assert.ok(culturaObservacoes(data, true)!.endsWith("Mãe: Mae Teste"));
  assert.strictEqual(culturaObservacoes({ items: [], created_at: "x" }, true), null);
  const vazio = buildCulturaRow({ internacaoId: INT, data: { items: ["Urocultura"], created_at: "x", clinical_indication: " " }, solicitadoPor: null, menorDeIdade: false });
  assert.strictEqual(vazio.indicacao_clinica, null);
  assert.strictEqual(vazio.observacoes, null);
});
