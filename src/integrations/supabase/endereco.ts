/**
 * ENDERECO DO SUPABASE VISTO PELO NAVEGADOR (21/12/2026)
 *
 * Em 21/12 a rede do Hospital Djalma Marques passou a bloquear o endereco
 * supabase.arsen.com.br, mas continuou liberando hmdm.arsen.com.br: o app abria,
 * o login aparecia e nenhum dado carregava. Os dois nomes estao no mesmo
 * servidor; o bloqueio e pelo NOME.
 *
 * Correcao: em producao (build servido pelo Caddyfile.template da raiz), o
 * navegador fala com o Supabase pelo PROPRIO endereco do app, em /sb/. O Caddy
 * repassa /sb/* para VITE_SUPABASE_URL (a variavel do container, que continua
 * apontando para o Supabase real: teste na staging, producao na main).
 *
 * Fonte unica: todo codigo que monta URL do Supabase usa SUPABASE_URL daqui.
 */

export const PREFIXO_PROXY = "/sb";

/**
 * Decide o endereco usado pelo navegador.
 * - Build de producao servido por https → mesmo endereco do app + /sb.
 * - Desenvolvimento local (vite dev), http ou sem window → endereco direto.
 */
export function resolverUrlSupabase(
  direta: string,
  origem: string | null | undefined,
  emProducao: boolean,
): string {
  if (emProducao && origem && /^https:\/\/[^/]+$/.test(origem)) {
    return `${origem}${PREFIXO_PROXY}`;
  }
  return direta;
}

/**
 * Chave da sessao no localStorage. O supabase-js a deriva do HOST da URL;
 * trocar a URL trocaria a chave e deslogaria todo mundo. Fixa a chave antiga,
 * derivada do endereco direto (ex.: "sb-supabase-auth-token").
 */
export function chaveSessaoSupabase(direta: string): string {
  try {
    return `sb-${new URL(direta).hostname.split(".")[0]}-auth-token`;
  } catch {
    return "sb-auth-token";
  }
}
