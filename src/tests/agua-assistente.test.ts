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

// 8. Oral exclusiva com agua programada pela sonda (vinda da enteral ou de plano
//    reaberto): sai da sonda, desliga a programada, volta a agua livre (23/12/2026)
const pelaSonda = base({ ofertaAtiva: true, aguaLivreOral: false, oferta: { route: "sne", volumePerOffering: "250", fraction: "6/6h" } });
r = alinharAguaAModalidade(pelaSonda, { oral: true, enteral: false, viaEnteral: "sne" });
check("oral exclusiva: SNE desmarcada (programada desligada)", !r.ofertaAtiva, J(r));
check("oral exclusiva: agua livre volta marcada", r.aguaLivreOral, J(r));
check("oral exclusiva: via vira VO livre demanda", r.oferta.route === "vo_livre", J(r.oferta));
check("oral exclusiva: volume e frequencia preservados", r.oferta.volumePerOffering === "250" && r.oferta.fraction === "6/6h", J(r.oferta));

// 9. Ida e volta: enteral -> oral nao deixa sobra de sonda
const ida = alinharAguaAModalidade(base({ aguaLivreOral: true }), { oral: false, enteral: true, viaEnteral: "gtt" });
const volta = alinharAguaAModalidade(ida, { oral: true, enteral: false, viaEnteral: "gtt" });
check("enteral -> oral: sem agua pela GTT", !volta.ofertaAtiva && volta.oferta.route === "vo_livre" && volta.aguaLivreOral, J(volta));

// 10. Oral exclusiva com agua programada ORAL escolhida pelo medico: preservada
const oralProg = base({ ofertaAtiva: true, aguaLivreOral: false, oferta: { route: "vo_ofertada", volumePerOffering: "150", fraction: "4/4h" } });
r = alinharAguaAModalidade(oralProg, { oral: true, enteral: false, viaEnteral: "" });
check("oral exclusiva com programada VO: inalterado", J(r) === J(oralProg), J(r));

// 11. Oral exclusiva com hipodermoclise (nao e sonda): preservada
const hipo = base({ ofertaAtiva: true, oferta: { route: "hipodermo", volumePerOffering: "500", fraction: "12/12h" } });
r = alinharAguaAModalidade(hipo, { oral: true, enteral: false, viaEnteral: "" });
check("oral exclusiva com hipodermoclise: inalterado", J(r) === J(hipo), J(r));

// 12. Oral + enteral com agua pela sonda: escolha preservada (transicao)
r = alinharAguaAModalidade(pelaSonda, { oral: true, enteral: true, viaEnteral: "sne" });
check("oral + enteral com agua pela SNE: inalterado", J(r) === J(pelaSonda), J(r));

console.log(`\n${total - falhas}/${total} verificações passaram`);
if (falhas > 0) { console.error(`${falhas} FALHA(S)`); process.exit(1); }
console.log("Todos os casos passaram.\n");
