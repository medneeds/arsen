/**
 * Rotulo da apresentacao: sem "Outro" e sem via no texto (18/12/2026).
 * Rodar: npx tsx src/tests/apresentacao-catalogo.test.ts
 */
import { rotuloApresentacao, viaDoCatalogo, limparApresentacao } from "../lib/apresentacaoCatalogo.ts";

let total = 0, falhas = 0;
function eq(nome: string, obtido: string, esperado: string) {
  total++;
  if (obtido === esperado) console.log(`  OK   ${nome}`);
  else { falhas++; console.error(`  FALHA ${nome} — obtido "${obtido}", esperado "${esperado}"`); }
}

eq("forma Outro some", rotuloApresentacao("Outro", "667MG"), "667MG");
eq("forma normal", rotuloApresentacao("Ampola", "2MG/ML"), "2MG/ML — Ampola");
eq("concentracao n/a", rotuloApresentacao("Supositório", "n/a"), "Supositório");
eq("tudo vazio/Outro", rotuloApresentacao("Outro", "n/a"), "Apresentação padrão");
eq("so concentracao", rotuloApresentacao(null, "0,5%"), "0,5%");

eq("via Outra vira vazio", viaDoCatalogo("Outra"), "");
eq("via EV preservada", viaDoCatalogo("EV"), "EV");
eq("via nula", viaDoCatalogo(null), "");

eq("salvo: sufixo (EV)", limparApresentacao("2MG/ML — Ampola (EV)"), "2MG/ML — Ampola");
eq("salvo: sufixo (Subcutânea)", limparApresentacao("5.000UI/0,25mL — Ampola (Subcutânea)"), "5.000UI/0,25mL — Ampola");
eq("salvo: — Outro", limparApresentacao("667MG — Outro"), "667MG");
eq("salvo: — Outro e (Outra)", limparApresentacao("0,9% — Outro (Outra)"), "0,9%");
eq("salvo: so Outro", limparApresentacao("Outro"), "");
eq("parentese que nao e via fica", limparApresentacao("500mg — Comprimido (sulcado)"), "500mg — Comprimido (sulcado)");
eq("nome com outro no meio fica", limparApresentacao("Outros sais — Frasco"), "Outros sais — Frasco");
eq("vazio", limparApresentacao(""), "");

console.log(`\n${total - falhas}/${total} verificações passaram`);
if (falhas > 0) { console.error(`${falhas} FALHA(S)`); process.exit(1); }
console.log("Todos os casos passaram.\n");
