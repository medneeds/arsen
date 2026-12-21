/**
 * Logout por inatividade entre abas (21/12/2026).
 * Rodar: npx tsx src/tests/inatividade.test.ts
 */
import { ultimaAtividade, restanteParaEncerrar } from "../lib/inatividade.ts";

let total = 0, falhas = 0;
function check(nome: string, cond: boolean, detalhe = "") {
  total++;
  if (cond) console.log(`  OK   ${nome}`);
  else { falhas++; console.error(`  FALHA ${nome}${detalhe ? ` — ${detalhe}` : ""}`); }
}
const MIN = 60_000, LIM = 30 * MIN, T0 = 1_800_000_000_000;

// Aba parada ha 30 min, outra aba digitou ha 2 min: NAO encerra.
const u1 = ultimaAtividade(T0 - 30 * MIN, String(T0 - 2 * MIN));
check("outra aba ativa adia o logout", restanteParaEncerrar(u1, T0, LIM) === 28 * MIN);
// Ninguem mexeu em 30 min: encerra.
const u2 = ultimaAtividade(T0 - 30 * MIN, String(T0 - 31 * MIN));
check("todas paradas encerra", restanteParaEncerrar(u2, T0, LIM) <= 0);
// Sem valor compartilhado / lixo / localStorage bloqueado: usa a local.
check("sem chave usa a local", ultimaAtividade(T0, null) === T0);
check("chave vazia usa a local", ultimaAtividade(T0, "") === T0);
check("chave invalida usa a local", ultimaAtividade(T0, "abc") === T0);
// Compartilhada mais antiga que a local nao rebaixa a local.
check("compartilhada antiga ignorada", ultimaAtividade(T0, String(T0 - 5 * MIN)) === T0);
// Relogio adiantado em outra aba: conta como atividade agora, nunca negativo.
check("data futura nao encerra", restanteParaEncerrar(T0 + 5 * MIN, T0, LIM) === LIM);
// Limite exato.
check("exatamente 30 min encerra", restanteParaEncerrar(T0 - LIM, T0, LIM) === 0);

console.log(`\n${total - falhas}/${total} passaram`);
if (falhas) process.exit(1);
