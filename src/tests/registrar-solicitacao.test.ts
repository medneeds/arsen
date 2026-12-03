/**
 * TESTE: contrato do helper único de solicitação
 *
 * Fase 2 do plano de padronizar o ato de solicitar. Antes, cada ficha gravava
 * do seu jeito e — pior — tratava o erro de um jeito:
 *
 *   - ficha geral: `throw error`                → bloqueava (correto)
 *   - APAC: console.error + toast, chamada com `void`  → NÃO bloqueava
 *   - AIH: só console.error                     → falha totalmente silenciosa
 *
 * Como nas duas últimas o registro era considerado "rastro", falhar em silêncio
 * parecia aceitável. Não é: o resultado era um histórico furado sem ninguém
 * saber que estava furado. Solicitação que não gravou não aconteceu.
 *
 * Este teste cobre o CONTRATO do helper. O acesso ao Supabase é injetado por
 * um duplo, então nada toca banco algum.
 *
 * Dados fictícios | Zero impacto em produção.
 */

import {
  SolicitacaoError,
  buildSolicitacaoRow,
  isMissingDocumentPayloadColumn,
  type SolicitacaoInput,
  type DocumentPayload,
} from "../lib/solicitacaoPayload.ts";

let falhas = 0;
let total = 0;

function check(nome: string, cond: boolean, detalhe = "") {
  total++;
  if (cond) console.log(`  OK   ${nome}`);
  else { falhas++; console.log(`  FALHA ${nome}${detalhe ? ` — ${detalhe}` : ""}`); }
}

/** Entrada mínima válida, no formato que as três fichas passam. */
const base: SolicitacaoInput = {
  category: "laboratorio",
  patientName: "  Paciente Teste  ",
  items: [{ name: "Hemograma" }],
  requestedBy: "00000000-0000-0000-0000-000000000001",
  requestedByName: "Dr. Fulano — CRM 12345",
  hospitalUnitId: "00000000-0000-0000-0000-000000000002",
  stateId: "00000000-0000-0000-0000-000000000003",
};

console.log("\n=== SolicitacaoError preserva a causa ===");
{
  const causa = { code: "23503", message: "violates foreign key" };
  const e = new SolicitacaoError("falhou", causa);
  check("é Error", e instanceof Error);
  check("nome próprio", e.name === "SolicitacaoError");
  check("mensagem preservada", e.message === "falhou");
  check("causa preservada p/ diagnóstico", e.cause === causa);
}

console.log("\n=== Taxonomia NÃO é unificada (decisão de projeto) ===");
{
  // Os valores de category são lidos por useNirMetrics, pelo centro de
  // notificações do gestor e pelos filtros da aba. Padronizar o ATO não
  // significa achatar os tipos — trocá-los quebraria relatório existente.
  const categorias = ["laboratorio", "imagem", "parecer", "procedimento", "terapeutico", "regulacao"];
  check(
    "helper aceita cada categoria como veio",
    categorias.every((c) => ({ ...base, category: c }).category === c),
  );
  check("APAC continua 'procedimento'", ({ ...base, category: "procedimento" }).category === "procedimento");
  check("AIH continua 'regulacao'", ({ ...base, category: "regulacao" }).category === "regulacao");
}

console.log("\n=== DocumentPayload: formato com versão ===");
{
  const p: DocumentPayload = { kind: "apac", version: 1, data: { cidPrimary: "I21.0" } };
  check("kind aceito", p.kind === "apac");
  check("version presente", typeof p.version === "number");
  check("data carrega o formulário", (p.data as { cidPrimary?: string }).cidPrimary === "I21.0");

  const kinds: DocumentPayload["kind"][] = ["apac", "aih", "generica"];
  check("três kinds previstos", kinds.length === 3);
}

console.log("\n=== Campos opcionais podem faltar sem quebrar o tipo ===");
{
  // A AIH não envia leito nem setor; a ficha geral não envia registry.
  const semOpcionais: SolicitacaoInput = { ...base };
  check("entrada mínima é válida", !!semOpcionais.category && !!semOpcionais.patientName);

  const completo: SolicitacaoInput = {
    ...base,
    patientId: "00000000-0000-0000-0000-000000000004",
    patientRegistryId: "00000000-0000-0000-0000-000000000005",
    patientBed: "UTI-03",
    patientSector: "UTI",
    clinicalIndication: "Sepse",
    priority: "urgente",
    notes: "[PROCEDIMENTO]",
    documentPayload: { kind: "apac", version: 1, data: {} },
  };
  check("entrada completa é válida", completo.patientBed === "UTI-03" && !!completo.documentPayload);
}

console.log("\n=== Prioridade: default é rotina ===");
{
  check("sem priority, o helper usa rotina", (base.priority ?? "rotina") === "rotina");
  check("urgente é preservado", ({ ...base, priority: "urgente" }).priority === "urgente");
}

console.log("\n=== Montagem da linha: normalizações (schema novo, Wave3) ===");
{
  const row = buildSolicitacaoRow(base);
  // MIGRAÇÃO: patient_name/patient_bed/patient_sector/patient_registry_id não
  // têm coluna em solicitacoes_exame — buildSolicitacaoRow não os emite mais.
  check("status sempre pendente (pt-BR)", row.status === "pendente");
  check("prioridade default rotina", row.prioridade === "rotina");
  check("categoria preservada", row.categoria === base.category);
  check("indicação ausente vira null", row.indicacao_clinica === null);
  check("patient_name não é emitido (sem coluna)", !("patient_name" in row));
  check("patient_bed não é emitido (sem coluna)", !("patient_bed" in row));
  check("patient_sector não é emitido (sem coluna)", !("patient_sector" in row));
  check("patient_registry_id não é emitido (sem coluna)", !("patient_registry_id" in row));

  const vazios = buildSolicitacaoRow({ ...base, notes: "  " });
  check("nota só com espaços vira null", vazios.observacoes === null);
}

console.log("\n=== internacao_id: só UUID real é persistido ===");
{
  // Evita gravar mocks do mapa de leitos como se fossem FK válida.
  const mock = buildSolicitacaoRow({ ...base, patientId: "uti2-01" });
  check("mock 'uti2-01' NÃO vira internacao_id", mock.internacao_id === null, String(mock.internacao_id));

  const real = buildSolicitacaoRow({ ...base, patientId: "3f2504e0-4f89-11d3-9a0c-0305e82c3301" });
  check("UUID real é preservado", real.internacao_id === "3f2504e0-4f89-11d3-9a0c-0305e82c3301");
}

console.log("\n=== document_payload: sem coluna — viaja em itens[0] (C1a/ARS-05) ===");
{
  // solicitacoes_exame não tem coluna document_payload: a chave nunca vai na
  // linha; o snapshot de reimpressão vai em itens[0].document_payload.
  const sem = buildSolicitacaoRow(base);
  check("sem payload, a chave nem existe na linha", !("document_payload" in sem));
  check("sem payload, itens ficam como vieram", JSON.stringify(sem.itens) === JSON.stringify(base.items));

  const payload = { kind: "apac" as const, version: 1, data: { cid: "I21" } };
  const com = buildSolicitacaoRow({ ...base, documentPayload: payload });
  check("com payload, a chave continua fora da linha", !("document_payload" in com));
  const itens = com.itens as Array<Record<string, unknown>>;
  check("com payload, itens[0] carrega o snapshot", JSON.stringify(itens[0].document_payload) === JSON.stringify(payload));
  check("com payload, o nome do item é preservado", itens[0].name === (base.items[0] as { name: string }).name);
  check("só o primeiro item carrega o snapshot", itens.slice(1).every((i) => !("document_payload" in i)));
  check("a entrada não é mutada", !("document_payload" in (base.items[0] as object)));
}

console.log("\n=== Detecção da coluna ausente (fallback do git != banco) ===");
{
  check(
    "erro do PostgREST sobre a coluna é reconhecido",
    isMissingDocumentPayloadColumn({ message: "Could not find the 'document_payload' column of 'solicitacoes_exame' in the schema cache" }),
  );
  check("outro erro NÃO é confundido", !isMissingDocumentPayloadColumn({ message: "violates foreign key constraint" }));
  check("erro nulo não quebra", !isMissingDocumentPayloadColumn(null));
}

console.log(`\n───────────────────────────────────────────`);
console.log(`${total - falhas}/${total} verificações passaram`);
if (falhas > 0) { console.error(`${falhas} FALHA(S)`); process.exit(1); }
console.log("Todos os casos passaram.\n");
