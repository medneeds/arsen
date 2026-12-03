/** C1c/ARS-05 — acompanhamento da regulacao (linha do tempo + status valido). */
import { test } from "node:test";
import assert from "node:assert";
import { lerAcompanhamento, etapaAtual, proximasAcoes, aplicarEvento, marcosDoAcompanhamento, encerrada } from "../lib/regulacaoAcompanhamento.ts";

const agora = new Date("2026-12-03T12:00:00Z");
const ini = [{ evento: "Solicitado", data_hora: "2026-12-03T10:00:00Z", por: "Dr A" }];

test("sequencia completa com status sempre dentro do CHECK do banco", () => {
  const validos = new Set(["pendente", "aprovada", "concluida", "cancelada"]);
  let row: { acompanhamento: unknown; codigo_sisreg?: string | null; unidade_destino?: string | null } = { acompanhamento: ini };
  const passos: [Parameters<typeof aplicarEvento>[1], Partial<Parameters<typeof aplicarEvento>[2]>, string][] = [
    ["Recebido pelo NIR", {}, "pendente"],
    ["Inserido na CRLM/SISREG", { codigoSisreg: "123456" }, "pendente"],
    ["Vaga autorizada", { unidadeDestino: "Hospital X — UTI" }, "aprovada"],
    ["Transferido", {}, "concluida"],
  ];
  for (const [ev, extra, st] of passos) {
    const r = aplicarEvento(row, ev, { por: "NIR B", agora, ...extra });
    assert.deepStrictEqual(r.erros, [], ev);
    assert.strictEqual(r.update!.status, st);
    assert.ok(validos.has(r.update!.status));
    row = { ...row, ...r.update };
  }
  assert.strictEqual(row.codigo_sisreg, "123456");
  assert.strictEqual(row.unidade_destino, "Hospital X — UTI");
  const a = lerAcompanhamento(row.acompanhamento);
  assert.deepStrictEqual(a.map((x) => x.evento), ["Solicitado", "Recebido pelo NIR", "Inserido na CRLM/SISREG", "Vaga autorizada", "Transferido"]);
  assert.strictEqual(a[2].detalhe, "Código 123456");
  assert.ok(encerrada(a));
  assert.deepStrictEqual(proximasAcoes(a), []);
});

test("ordem e campos obrigatorios", () => {
  assert.deepStrictEqual(proximasAcoes(ini), ["Recebido pelo NIR", "Negada pela Central", "Cancelada"]);
  assert.ok(aplicarEvento({ acompanhamento: ini }, "Vaga autorizada", { por: null, agora, unidadeDestino: "X" }).erros[0].includes("não é a próxima"));
  const rec = aplicarEvento({ acompanhamento: ini }, "Recebido pelo NIR", { por: null, agora }).update!;
  assert.ok(aplicarEvento({ acompanhamento: rec.acompanhamento }, "Inserido na CRLM/SISREG", { por: null, agora, codigoSisreg: " " }).erros.includes("informe o código SISREG/CRLM"));
  assert.ok(aplicarEvento({ acompanhamento: ini }, "Cancelada", { por: null, agora, motivo: "" }).erros.includes("informe o motivo"));
  const neg = aplicarEvento({ acompanhamento: ini }, "Negada pela Central", { por: "NIR", agora, motivo: "Sem vaga na rede" });
  assert.strictEqual(neg.update!.status, "cancelada");
  assert.deepStrictEqual(proximasAcoes(lerAcompanhamento(neg.update!.acompanhamento)), []);
  assert.strictEqual(etapaAtual(lerAcompanhamento(neg.update!.acompanhamento)), "Negada pela Central");
});

test("jsonb vazio, invalido ou antigo e marcos para o painel do NIR", () => {
  assert.deepStrictEqual(lerAcompanhamento(null), []);
  assert.deepStrictEqual(lerAcompanhamento([{ x: 1 }, "a", { evento: "Solicitado" }]), []);
  assert.strictEqual(etapaAtual([]), "Solicitado");
  assert.deepStrictEqual(proximasAcoes([]), ["Recebido pelo NIR", "Negada pela Central", "Cancelada"]);
  const m = marcosDoAcompanhamento([...ini, { evento: "Vaga autorizada", data_hora: "2026-12-03T11:00:00Z" }]);
  assert.deepStrictEqual(m, { approvedAt: "2026-12-03T11:00:00Z", completedAt: null, reason: null, etapa: "Vaga autorizada" });
  assert.strictEqual(marcosDoAcompanhamento([...ini, { evento: "Cancelada", data_hora: "x", detalhe: "Óbito" }]).reason, "Óbito");
});

test("status de exibicao derivado da linha do tempo", async () => {
  const { statusPainel } = await import("../lib/regulacaoAcompanhamento.ts");
  assert.strictEqual(statusPainel("pendente", ini), "pendente");
  assert.strictEqual(statusPainel("pendente", null), "pendente");
  assert.strictEqual(statusPainel("pendente", [...ini, { evento: "Recebido pelo NIR", data_hora: "x" }]), "em_analise");
  assert.strictEqual(statusPainel("cancelada", [...ini, { evento: "Negada pela Central", data_hora: "x" }]), "negada");
  assert.strictEqual(statusPainel("cancelada", [...ini, { evento: "Cancelada", data_hora: "x" }]), "cancelada");
  assert.strictEqual(statusPainel("aprovada", []), "aprovada");
});

test("regulacao antiga sem linha do tempo: status gravado e o ponto de partida", async () => {
  const { proximasAcoes, aplicarEvento, statusPainel } = await import("../lib/regulacaoAcompanhamento.ts");
  assert.deepStrictEqual(proximasAcoes([], "aprovada"), ["Transferido", "Negada pela Central", "Cancelada"]);
  assert.deepStrictEqual(proximasAcoes([], "concluida"), []);
  assert.deepStrictEqual(proximasAcoes([], "cancelada"), []);
  assert.deepStrictEqual(proximasAcoes([], "pendente"), ["Recebido pelo NIR", "Negada pela Central", "Cancelada"]);
  // nunca regride aprovada -> pendente
  assert.ok(aplicarEvento({ acompanhamento: [], status: "aprovada" }, "Recebido pelo NIR", { por: null, agora }).erros.length === 1);
  const r = aplicarEvento({ acompanhamento: [], status: "aprovada" }, "Transferido", { por: null, agora });
  assert.strictEqual(r.update!.status, "concluida");
  assert.strictEqual(statusPainel("cancelada", []), "cancelada");
});
