/**
 * Água do Assistente de Terapia Nutricional alinhada à modalidade (18/12/2026).
 * Rodar: npx tsx src/tests/agua-assistente.test.ts
 */
import { alinharAguaAModalidade, type AguaEstado } from "../lib/aguaAssistente.ts";

let total = 0, falhas = 0;
function check(nome: string, cond: boolean, detalhe = "") {
  total++;
  if (cond) console.log(`  OK   ${nome}`);
  else { falhas++; console.error(`  FALHA ${nome}${detalhe ? ` — ${detalhe}` : ""}`); }
}
const base = (o: Partial<AguaEstado>): AguaEstado => ({
  ofertaAtiva: false, aguaLivreOral: false,
  oferta: { route: "vo_livre", volumePerOffering: "100", fraction: "4/4h" }, ...o,
});
const J = (x: unknown) => JSON.stringify(x);

// 1. Enteral exclusiva vindo do estado inicial (oral, desligado)
let r = alinharAguaAModalidade(base({ aguaLivreOral: true }), { oral: false, enteral: true, viaEnteral: "sne" });
check("enteral exclusiva: liga programada, desliga agua livre oral", r.ofertaAtiva && !r.aguaLivreOral, J(r));
check("enteral exclusiva: 250 mL 6/6h pela SNE", r.oferta.route === "sne" && r.oferta.volumePerOffering === "250" && r.oferta.fraction === "6/6h", J(r.oferta));

// 2. Plano reaberto com agua oral programada -> vira sonda com padrao
r = alinharAguaAModalidade(base({ ofertaAtiva: true, oferta: { route: "vo_ofertada", volumePerOffering: "150", fraction: "4/4h" } }), { oral: false, enteral: true, viaEnteral: "gtt" });
check("plano oral reaberto em enteral exclusiva: GTT 250 6/6h", r.oferta.route === "gtt" && r.oferta.volumePerOffering === "250" && r.oferta.fraction === "6/6h", J(r.oferta));

// 3. Plano reaberto ja pela sonda: preserva volume/frequencia, acompanha a via
r = alinharAguaAModalidade(base({ ofertaAtiva: true, oferta: { route: "sng", volumePerOffering: "200", fraction: "4/4h" } }), { oral: false, enteral: true, viaEnteral: "sne" });
check("ja pela sonda: preserva 200 mL 4/4h, troca via para SNE", r.oferta.route === "sne" && r.oferta.volumePerOffering === "200" && r.oferta.fraction === "4/4h", J(r.oferta));

// 4. SOE e via vazia
r = alinharAguaAModalidade(base({}), { oral: false, enteral: true, viaEnteral: "soe" });
check("via SOE aceita", r.oferta.route === "soe", J(r.oferta));
r = alinharAguaAModalidade(base({}), { oral: false, enteral: true, viaEnteral: "" });
check("via vazia cai em SNE", r.oferta.route === "sne", J(r.oferta));

// 5. Oral + enteral (transicao): nada muda
const misto = base({ aguaLivreOral: true });
r = alinharAguaAModalidade(misto, { oral: true, enteral: true, viaEnteral: "sne" });
check("oral + enteral: escolha do medico preservada", J(r) === J(misto), J(r));

// 6. So oral: nada muda
r = alinharAguaAModalidade(misto, { oral: true, enteral: false, viaEnteral: "" });
check("so oral: inalterado", J(r) === J(misto));

// 7. Zero / parenteral: agua livre oral nao pode ficar marcada
r = alinharAguaAModalidade(base({ aguaLivreOral: true }), { oral: false, enteral: false, viaEnteral: "" });
check("sem oral nem enteral: desmarca agua livre oral", !r.aguaLivreOral && !r.ofertaAtiva, J(r));

console.log(`\n${total - falhas}/${total} verificações passaram`);
if (falhas > 0) { console.error(`${falhas} FALHA(S)`); process.exit(1); }
console.log("Todos os casos passaram.\n");
