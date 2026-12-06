import { test } from "node:test";
import assert from "node:assert/strict";
import { montarExportacaoLgpd, nomeArquivoExportacaoLgpd } from "../lib/exportacaoLgpd.ts";

const base = {
  usuarioId: "u1",
  email: "x@y",
  geradoEm: new Date(2026, 11, 6, 9, 5),
  profissional: { nome: "Fulano", cpf: "000", papel: "medico", hospital_id: "h1", id: "p1" },
  consentimentos: [{ tipo_consentimento: "terms_of_use", versao_consentimento: "1", aceito_em: "2026-01-01", id: "c1" }],
  solicitacoes: [],
  logs: [{
    criado_em: "2026-12-01", acao: "update", nome_tabela: "prescricoes",
    dados_antigos: { dose: "1g" }, dados_novos: { dose: "2g" }, valor_antigo: "a", valor_novo: "b",
    paciente_id: "pac1", internacao_id: "int1", ip: "1.2.3.4",
  }],
  passagens: [{ criado_em: "2026-12-01", tipo_turno: "DIURNO", dados_snapshot: { leito: "L09", nome: "Paciente" }, observacoes: "anotacao-da-passagem" }],
  notas: [{ criado_em: "2026-12-01", conteudo: "paciente do L10 piorou", tipo: "nota" }],
  favoritos: [{ medicamento_id: "m1", contagem_uso: 3 }],
  sessoesRecepcao: [],
};

test("exportacao LGPD inclui dados do titular", () => {
  const e = montarExportacaoLgpd(base);
  assert.equal(e.metadados.usuario_id, "u1");
  assert.equal(e.cadastro_profissional?.nome, "Fulano");
  assert.equal(e.cadastro_profissional?.cpf, "000");
  assert.equal(e.consentimentos.length, 1);
  assert.equal(e.registros_de_acesso_e_acao[0].acao, "update");
  assert.equal(e.registros_de_acesso_e_acao[0].ip, "1.2.3.4");
  assert.equal(e.medicamentos_favoritos[0].contagem_uso, 3);
});

test("exportacao LGPD nao leva dado de paciente", () => {
  const txt = JSON.stringify(montarExportacaoLgpd(base));
  for (const proibido of ["pac1", "int1", "2g", "1g", "L09", "Paciente\"", "piorou", "anotacao-da-passagem", "hospital_id", "\"id\""]) {
    assert.ok(!txt.includes(proibido), `vazou: ${proibido}`);
  }
});

test("exportacao LGPD sem cadastro e listas vazias", () => {
  const e = montarExportacaoLgpd({ ...base, profissional: null, logs: [], passagens: [], notas: [] });
  assert.equal(e.cadastro_profissional, null);
  assert.deepEqual(e.registros_de_acesso_e_acao, []);
});

test("nome do arquivo com data e hora local", () => {
  assert.equal(nomeArquivoExportacaoLgpd(new Date(2026, 11, 6, 9, 5)), "meus-dados-arsen-20261206-0905.json");
});
