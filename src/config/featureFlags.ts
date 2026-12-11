/**
 * Chaves liga/desliga de funcionalidades em desenvolvimento.
 *
 * MULTIPROFISSIONAL (capitulo Nutricao, Fisioterapia, Enfermagem e Regulacao
 * externa): so na staging. Ligada por VITE_FEATURE_MULTIPROFISSIONAL="true"
 * nas variaveis do Dokploy da aplicacao de teste. Desligada (padrao), nenhuma
 * aba, rota ou item de menu novo aparece — o cabecalho da Prescricao/Evolucao
 * fica identico ao atual. Protege um eventual merge staging -> producao.
 */
const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};

export const FEATURE_MULTIPROFISSIONAL: boolean = env.VITE_FEATURE_MULTIPROFISSIONAL === "true";

/**
 * APRAZAMENTO MEDICO NA VALIDACAO (temporario, Direcao Clinica 11/12/2026):
 * depois da senha, o medico confere o aprazamento sugerido e ele sai impresso
 * na coluna "Aprazamento / Checagem". Segue a chave do capitulo multi (ligada
 * so na staging) para nao exigir variavel nova; VITE_FEATURE_APRAZAMENTO_MEDICO
 * ="false" desliga sozinho, ="true" liga mesmo sem o multi. Desligado: tela e
 * impresso identicos ao que eram.
 */
const apzMedicoEnv = env.VITE_FEATURE_APRAZAMENTO_MEDICO;
export const FEATURE_APRAZAMENTO_MEDICO: boolean =
  apzMedicoEnv === "true" || (apzMedicoEnv !== "false" && FEATURE_MULTIPROFISSIONAL);
