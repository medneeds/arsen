/*
  Importacao de dados (Admissao / Evolucao) para os campos do laudo APAC com
  decisao explicita do medico (24/12/2026).

  Regras (aprovadas pelo diretor clinico):
  - Nada e mesclado sem decisao. Os unicos casos automaticos sao os que nao
    apagam nem repetem nada: campo vazio (preenche) e conteudo ja presente
    (nao muda). Todo o resto abre a previa.
  - Se o campo mudou enquanto a consulta aguardava, NUNCA e automatico: abre a
    previa sobre o texto atual.
  - Observacoes: Acrescentar abaixo | Substituir | Nao alterar (padrao).
  - Diagnostico: escolha separada; manter o atual e o padrao.
  - Funcoes puras: nada aqui toca estado do React.
*/

export type DecisaoCampo = "preencher" | "ja_presente" | "previa" | "nada_a_importar";

/** Decisao para o campo Observacoes. `editadoNaBusca` forca a previa. */
export function decidirObservacoes(atual: string, bloco: string, editadoNaBusca: boolean): DecisaoCampo {
  if (!bloco.trim()) return "nada_a_importar";
  if (editadoNaBusca) return "previa";
  if (!atual.trim()) return "preencher";
  const linhas = bloco.split("\n").filter((l) => l.trim());
  if (linhas.every((l) => atual.includes(l))) return "ja_presente";
  return "previa";
}

/** Decisao para o campo Diagnostico. Diferente do atual => escolha (manter e o padrao). */
export function decidirDiagnostico(atual: string, daOrigem: string, editadoNaBusca: boolean): DecisaoCampo {
  const origem = (daOrigem || "").trim();
  if (!origem) return "nada_a_importar";
  if (editadoNaBusca) return "previa";
  if (!atual.trim()) return "preencher";
  if (atual.trim() === origem) return "ja_presente";
  return "previa";
}

export type OpcaoObservacoes = "nao_alterar" | "acrescentar" | "substituir";
export type OpcaoDiagnostico = "manter" | "usar_origem";

/** Texto resultante das observacoes para a opcao escolhida. */
export function textoObservacoes(atual: string, bloco: string, opcao: OpcaoObservacoes): string {
  if (opcao === "nao_alterar") return atual;
  if (opcao === "substituir") return bloco;
  return atual.trim() ? `${atual}\n\n${bloco}` : bloco;
}

/** Quantas linhas do bloco ja aparecem identicas (linha inteira, sem espacos nas pontas) no texto atual. */
export function linhasRepetidas(atual: string, bloco: string): number {
  const existentes = new Set(atual.split("\n").map((l) => l.trim()).filter(Boolean));
  return bloco.split("\n").map((l) => l.trim()).filter((l) => l && existentes.has(l)).length;
}

/** Frase exata do que muda e do que nao muda, para a previa. */
export function resumoEfeito(
  obs: { atual: string; bloco: string; opcao: OpcaoObservacoes } | null,
  diag: { atual: string; origem: string; opcao: OpcaoDiagnostico } | null,
): { muda: string[]; naoMuda: string[] } {
  const muda: string[] = [];
  const naoMuda: string[] = [];
  if (obs && obs.opcao !== "nao_alterar" && textoObservacoes(obs.atual, obs.bloco, obs.opcao) !== obs.atual) {
    muda.push(obs.opcao === "substituir"
      ? `Observações / Justificativa: o texto atual (${obs.atual.length} caracteres) é apagado e trocado pelo importado`
      : `Observações / Justificativa: o texto importado entra abaixo do atual, que fica como está`);
  } else naoMuda.push("Observações / Justificativa");
  if (diag && diag.opcao === "usar_origem" && diag.origem.trim() !== diag.atual.trim()) {
    muda.push("Diagnóstico Inicial: trocado pelo da internação");
  } else naoMuda.push("Diagnóstico Inicial");
  naoMuda.push("CID-10 e demais campos");
  return { muda, naoMuda };
}

/**
  O Desfazer so restaura se o campo ainda tem exatamente o valor aplicado e
  nenhum gesto do medico ocorreu no campo desde a aplicacao.
*/
export function podeDesfazer(r: {
  valorAtual: string; valorAplicado: string; gestosAtuais: number; gestosNaAplicacao: number;
}): boolean {
  return r.valorAtual === r.valorAplicado && r.gestosAtuais === r.gestosNaAplicacao;
}
