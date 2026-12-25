// Sino do cabecalho: escolha da prescricao em vigor, agregacao por paciente e selo.
// Dados sinteticos. Rodar: npx tsx src/tests/atb-alertas-setor.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { alertasAtbPorPaciente, chaveVisto, contagemSelo, prescricaoMaisRecentePorInternacao } from "../lib/atbAlertasSetor.ts";

// 17/12/2026 09h em Fortaleza (UTC-3)
const REF = new Date("2026-12-17T12:00:00Z");
const atb = (nome: string, inicio: string, dias: string, extra: Record<string, unknown> = {}) =>
  ({ category: "antimicrobial", status: "active", name: nome, atbStartDate: inicio, atbPlannedDays: dias, ...extra });

test("prescricao mais recente por internacao", () => {
  const m = prescricaoMaisRecentePorInternacao([
    { id: "a1", internacao_id: "A", criado_em: "2026-12-16T08:00:00Z" },
    { id: "a2", internacao_id: "A", criado_em: "2026-12-17T08:05:00Z" },
    { id: "a0", internacao_id: "A", criado_em: "2026-12-10T08:00:00Z" },
    { id: "b1", internacao_id: "B", criado_em: "2026-12-15T08:00:00Z" },
    { id: "x", internacao_id: "C", criado_em: "lixo" },
    { id: "", internacao_id: "D", criado_em: "2026-12-15T08:00:00Z" },
  ]);
  assert.deepEqual([...m].sort(), [["A", "a2"], ["B", "b1"]]);
  assert.equal(prescricaoMaisRecentePorInternacao(null).size, 0);
});

test("agregacao: so pacientes com alerta, criticos primeiro, leito em ordem natural", () => {
  const pacientes = [
    { internacaoId: "A", nome: "P1", leito: "10", setorCodigo: "uti" },
    { internacaoId: "B", nome: "P2", leito: "9", setorCodigo: "uti" },
    { internacaoId: "C", nome: "P3", leito: "2", setorCodigo: "uti" },
    { internacaoId: "D", nome: "P4", leito: "1", setorCodigo: "uti" },
    { internacaoId: "E", nome: "P5", leito: "3", setorCodigo: "uti" },
  ];
  const itens = new Map<string, unknown>([
    ["A", [atb("Meropenem", "2026-12-10", "7")]],                 // concluido -> critico
    ["B", [atb("Vancomicina", "2026-12-11", "7")]],               // ultimo -> critico
    ["C", [atb("Cefepime", "2026-12-12", "7")]],                  // penultimo -> atencao
    ["D", [atb("Pip/Tazo", "2026-12-16", "7")]],                  // em curso -> fora
    ["E", [atb("Meropenem", "2026-12-10", "7", { status: "suspended" })]], // suspenso -> fora
  ]);
  const r = alertasAtbPorPaciente(pacientes, itens, REF);
  assert.deepEqual(r.map((p) => [p.leito, p.critico, p.alertas[0].esquema.situacao]), [
    ["9", true, "ultimo"],
    ["10", true, "concluido"],
    ["2", false, "penultimo"],
  ]);
  // sem prescricao no mapa -> sem alerta, sem erro
  assert.deepEqual(alertasAtbPorPaciente([{ internacaoId: "Z", nome: "", leito: "1", setorCodigo: "" }], new Map(), REF), []);
});

test("selo: criticos sempre contam; atencao some quando vista e volta no dia clinico seguinte", () => {
  const pacientes = [
    { internacaoId: "A", nome: "P1", leito: "1", setorCodigo: "uti" },
    { internacaoId: "C", nome: "P3", leito: "2", setorCodigo: "uti" },
  ];
  const itens = new Map<string, unknown>([
    ["A", [atb("Meropenem", "2026-12-10", "7")]],
    ["C", [atb("Cefepime", "2026-12-12", "7"), atb("Ceftriaxona", "2026-12-15", "")]],
  ]);
  const lista = alertasAtbPorPaciente(pacientes, itens, REF);
  assert.deepEqual(contagemSelo(lista, new Set(), REF), { criticos: 1, novos: 2, total: 3 });
  const vistos = new Set(lista.flatMap((p) => p.alertas.filter((a) => a.nivel === "atencao").map((a) => chaveVisto(p.internacaoId, a, REF))));
  assert.deepEqual(contagemSelo(lista, vistos, REF), { criticos: 1, novos: 0, total: 1 });
  // dia clinico seguinte (18/12 06h): Cefepime vira ultimo (critico), Ceftriaxona sem duracao volta como nova
  const amanha = new Date("2026-12-18T09:00:00Z");
  const lista2 = alertasAtbPorPaciente(pacientes, itens, amanha);
  assert.deepEqual(contagemSelo(lista2, vistos, amanha), { criticos: 2, novos: 1, total: 3 });
  // madrugada de 18/12 (03h) ainda e o dia clinico de 17/12: chave igual
  const madrugada = new Date("2026-12-18T06:00:00Z");
  const a = lista[1].alertas[1];
  assert.equal(chaveVisto("C", a, madrugada), chaveVisto("C", a, REF));
});
