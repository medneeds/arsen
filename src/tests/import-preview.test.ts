import { test } from "node:test";
import assert from "node:assert";
import {
  decidirObservacoes, decidirDiagnostico, textoObservacoes, linhasRepetidas, resumoEfeito, podeDesfazer,
} from "../lib/importPreview.ts";

const BLOCO = "QP: QUEIXA\nHDA: HISTORIA\nHD: HIPOTESE\nConduta: CONDUTA";

test("observacoes: so vazio e ja-presente sao automaticos", () => {
  assert.equal(decidirObservacoes("", BLOCO, false), "preencher");
  assert.equal(decidirObservacoes("   \n ", BLOCO, false), "preencher");
  assert.equal(decidirObservacoes(BLOCO, BLOCO, false), "ja_presente");
  assert.equal(decidirObservacoes(BLOCO + "\nNOTA", BLOCO, false), "ja_presente");
  assert.equal(decidirObservacoes("TEXTO LIVRE", BLOCO, false), "previa");
  assert.equal(decidirObservacoes("QP: OUTRA QUEIXA\nHDA: HISTORIA\nHD: HIPOTESE\nConduta: CONDUTA", BLOCO, false), "previa");
  assert.equal(decidirObservacoes("Queixa: QUEIXA\nHDA: HISTORIA\nHD: HIPOTESE\nConduta: CONDUTA", BLOCO, false), "previa");
  assert.equal(decidirObservacoes("TEXTO", "  ", false), "nada_a_importar");
});

test("observacoes: editado na busca nunca e automatico, nem vazio nem identico", () => {
  assert.equal(decidirObservacoes("", BLOCO, true), "previa");
  assert.equal(decidirObservacoes(BLOCO, BLOCO, true), "previa");
});

test("diagnostico: diferente => escolha; vazio preenche; igual nao muda", () => {
  assert.equal(decidirDiagnostico("", "PNEUMONIA", false), "preencher");
  assert.equal(decidirDiagnostico("PNEUMONIA", "PNEUMONIA", false), "ja_presente");
  assert.equal(decidirDiagnostico(" PNEUMONIA ", "PNEUMONIA", false), "ja_presente");
  assert.equal(decidirDiagnostico("SEPSE", "PNEUMONIA", false), "previa");
  assert.equal(decidirDiagnostico("SEPSE", "", false), "nada_a_importar");
  assert.equal(decidirDiagnostico("", "PNEUMONIA", true), "previa");
});

test("texto resultante de cada opcao", () => {
  assert.equal(textoObservacoes("NOTA", BLOCO, "nao_alterar"), "NOTA");
  assert.equal(textoObservacoes("NOTA", BLOCO, "acrescentar"), "NOTA\n\n" + BLOCO);
  assert.equal(textoObservacoes("NOTA", BLOCO, "substituir"), BLOCO);
  assert.equal(textoObservacoes("  ", BLOCO, "acrescentar"), BLOCO);
});

test("linhas repetidas: so linha inteira conta", () => {
  assert.equal(linhasRepetidas("QP: QUEIXA\nNOTA", BLOCO), 1);
  assert.equal(linhasRepetidas("  HDA: HISTORIA  \nQP: QUEIXA", BLOCO), 2);
  assert.equal(linhasRepetidas("Paciente refere QP: QUEIXA", BLOCO), 0);
  assert.equal(linhasRepetidas("", BLOCO), 0);
});

test("resumo do efeito nomeia exatamente os campos", () => {
  const r1 = resumoEfeito({ atual: "NOTA", bloco: BLOCO, opcao: "acrescentar" }, { atual: "SEPSE", origem: "PNEUMONIA", opcao: "manter" });
  assert.equal(r1.muda.length, 1);
  assert.match(r1.muda[0], /^Observações/);
  assert.deepEqual(r1.naoMuda, ["Diagnóstico Inicial", "CID-10 e demais campos"]);
  const r2 = resumoEfeito({ atual: "NOTA", bloco: BLOCO, opcao: "substituir" }, { atual: "SEPSE", origem: "PNEUMONIA", opcao: "usar_origem" });
  assert.equal(r2.muda.length, 2);
  assert.match(r2.muda[0], /4 caracteres/);
  assert.deepEqual(r2.naoMuda, ["CID-10 e demais campos"]);
  const r3 = resumoEfeito({ atual: "NOTA", bloco: BLOCO, opcao: "nao_alterar" }, null);
  assert.equal(r3.muda.length, 0);
  // substituir por texto identico nao conta como mudanca
  const r4 = resumoEfeito({ atual: BLOCO, bloco: BLOCO, opcao: "substituir" }, null);
  assert.equal(r4.muda.length, 0);
});

test("desfazer so com valor aplicado e sem gesto posterior", () => {
  assert.equal(podeDesfazer({ valorAtual: "A", valorAplicado: "A", gestosAtuais: 3, gestosNaAplicacao: 3 }), true);
  assert.equal(podeDesfazer({ valorAtual: "A!", valorAplicado: "A", gestosAtuais: 3, gestosNaAplicacao: 3 }), false);
  // editou e voltou ao mesmo texto: gesto conta, nao desfaz
  assert.equal(podeDesfazer({ valorAtual: "A", valorAplicado: "A", gestosAtuais: 5, gestosNaAplicacao: 3 }), false);
});
