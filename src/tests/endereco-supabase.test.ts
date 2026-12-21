/**
 * Endereco do Supabase pelo proprio app (/sb) — bloqueio na rede do hospital, 21/12/2026.
 * Rodar: npx tsx src/tests/endereco-supabase.test.ts
 */
import { resolverUrlSupabase, chaveSessaoSupabase } from "../integrations/supabase/endereco.ts";

let total = 0, falhas = 0;
function check(nome: string, cond: boolean, detalhe = "") {
  total++;
  if (cond) console.log(`  OK   ${nome}`);
  else { falhas++; console.error(`  FALHA ${nome}${detalhe ? ` — ${detalhe}` : ""}`); }
}
const PROD = "https://supabase.arsen.com.br", TESTE = "https://api.arsen.com.br";

check("producao usa o proprio endereco + /sb",
  resolverUrlSupabase(PROD, "https://hmdm.arsen.com.br", true) === "https://hmdm.arsen.com.br/sb");
check("arsen.com.br tambem",
  resolverUrlSupabase(PROD, "https://arsen.com.br", true) === "https://arsen.com.br/sb");
check("staging usa dev-hmdm + /sb",
  resolverUrlSupabase(TESTE, "https://dev-hmdm.arsen.com.br", true) === "https://dev-hmdm.arsen.com.br/sb");
check("vite dev (nao producao) usa o direto",
  resolverUrlSupabase(TESTE, "http://localhost:8080", false) === TESTE);
check("build servido em http (preview local) usa o direto",
  resolverUrlSupabase(TESTE, "http://localhost:4173", true) === TESTE);
check("sem window usa o direto", resolverUrlSupabase(TESTE, null, true) === TESTE);
check("origem estranha (file://) usa o direto", resolverUrlSupabase(TESTE, "file://", true) === TESTE);

// A chave da sessao NAO muda com a troca de endereco (ninguem e deslogado).
check("chave de producao igual a do supabase-js antes da troca",
  chaveSessaoSupabase(PROD) === "sb-supabase-auth-token");
check("chave de teste", chaveSessaoSupabase(TESTE) === "sb-api-auth-token");
check("url invalida nao quebra", chaveSessaoSupabase("") === "sb-auth-token");

console.log(`\n${total - falhas}/${total} passaram`);
if (falhas) process.exit(1);
