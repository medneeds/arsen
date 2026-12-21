import { chaveSessaoSupabase, resolverUrlSupabase } from "./endereco";

/** Endereco direto do Supabase (variavel de build). Nao use no navegador. */
export const SUPABASE_URL_DIRETA = import.meta.env.VITE_SUPABASE_URL as string;

/** Endereco que o navegador deve usar para falar com o Supabase. */
export const SUPABASE_URL = resolverUrlSupabase(
  SUPABASE_URL_DIRETA,
  typeof window !== "undefined" ? window.location.origin : null,
  import.meta.env.PROD,
);

/** Chave da sessao principal no localStorage (inalterada pela troca de URL). */
export const SUPABASE_STORAGE_KEY = chaveSessaoSupabase(SUPABASE_URL_DIRETA);
