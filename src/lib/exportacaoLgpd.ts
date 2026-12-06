/**
 * Exportacao dos dados pessoais do usuario (LGPD art. 18, II e V: acesso e
 * portabilidade), montada no navegador com as permissoes do proprio usuario.
 *
 * Titular aqui e o PROFISSIONAL logado. Dado de paciente nao e dado do titular:
 * conteudo clinico (valores alterados em logs, snapshot da passagem de plantao,
 * texto de notas, ids de paciente/internacao) fica fora do arquivo, para nao
 * levar informacao de saude de terceiros para fora do sistema.
 */

type Linha = Record<string, unknown>;

export interface FontesExportacaoLgpd {
  usuarioId: string;
  email: string | null;
  geradoEm: Date;
  profissional: Linha | null;
  consentimentos: Linha[];
  solicitacoes: Linha[];
  logs: Linha[];
  passagens: Linha[];
  notas: Linha[];
  favoritos: Linha[];
  sessoesRecepcao: Linha[];
}

const CAMPOS_PROFISSIONAL = [
  "nome", "email", "usuario", "cpf", "telefone", "conselho", "numero_conselho",
  "cargo", "papel", "especialidade", "ativo", "criado_em", "atualizado_em",
] as const;

const CAMPOS_LOG = [
  "criado_em", "tipo_evento", "acao", "nome_tabela", "papel_ator", "email_ator",
  "ip", "user_agent", "session_id",
] as const;

function pick(linha: Linha | null | undefined, campos: readonly string[]): Linha {
  const out: Linha = {};
  if (!linha) return out;
  for (const c of campos) if (c in linha) out[c] = linha[c] ?? null;
  return out;
}

export function montarExportacaoLgpd(f: FontesExportacaoLgpd) {
  return {
    metadados: {
      gerado_em: f.geradoEm.toISOString(),
      usuario_id: f.usuarioId,
      email_login: f.email,
      base_legal: "LGPD, Lei 13.709/2018, art. 18, incisos II (acesso) e V (portabilidade)",
      formato: "JSON",
      observacao:
        "Contem apenas dados pessoais do titular (o profissional). Conteudo clinico de pacientes " +
        "(valores em logs, snapshot de passagem de plantao, texto de notas e identificadores de " +
        "paciente) nao e incluido, por ser dado de terceiros.",
    },
    cadastro_profissional: f.profissional ? pick(f.profissional, CAMPOS_PROFISSIONAL) : null,
    consentimentos: f.consentimentos.map((c) =>
      pick(c, ["tipo_consentimento", "versao_consentimento", "aceito_em", "revogado_em", "motivo_revogacao", "ip", "user_agent"]),
    ),
    solicitacoes_lgpd: f.solicitacoes.map((s) =>
      pick(s, ["tipo_solicitacao", "status", "solicitado_em", "processado_em", "observacoes"]),
    ),
    registros_de_acesso_e_acao: f.logs.map((l) => pick(l, CAMPOS_LOG)),
    passagens_de_plantao: f.passagens.map((p) =>
      pick(p, ["criado_em", "tipo_turno", "total_pacientes", "leitos_ocupados"]),
    ),
    notas_e_lembretes: f.notas.map((n) =>
      pick(n, ["criado_em", "atualizado_em", "tipo", "concluido", "ativo", "horario_lembrete"]),
    ),
    medicamentos_favoritos: f.favoritos.map((m) =>
      pick(m, ["medicamento_id", "contagem_uso", "ultimo_uso_em", "criado_em"]),
    ),
    sessoes_de_recepcao: f.sessoesRecepcao.map((s) =>
      pick(s, ["ponto_recepcao", "iniciado_em", "finalizado_em", "ultimo_heartbeat_em"]),
    ),
  };
}

export function nomeArquivoExportacaoLgpd(geradoEm: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const d = geradoEm;
  return `meus-dados-arsen-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
}
