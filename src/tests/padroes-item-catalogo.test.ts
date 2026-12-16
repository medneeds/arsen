/**
 * Padroes de entrada pelo catalogo: enoxaparina (Qtd em mL pela seringa) e
 * dipirona EV (bolus, sem "diluir em 100 mL").
 * Rodar: npx tsx src/tests/padroes-item-catalogo.test.ts
 */
import { padraoEnoxaparina, padraoDipironaEV, ehDipirona, observacaoPadrao, observacaoAoTrocarVia } from "../lib/padroesItemCatalogo.ts";

let ok = 0, falhas = 0;
function t(nome: string, fn: () => void) {
  try { fn(); ok++; console.log("  ok  " + nome); }
  catch (e) { falhas++; console.error("  FALHA " + nome + ": " + (e as Error).message); }
}
function eq(a: unknown, b: unknown, msg = "") {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`);
}

console.log("Enoxaparina");
t("base local 40mg/0,4mL com dose 40mg -> 0,4 mL, dose preservada", () => {
  const r = padraoEnoxaparina({ name: "Enoxaparina (Clexane)", presentation: "40mg/0,4mL - Seringa", dose: "40mg" });
  eq(r, { quantity: "0,4", quantityUnit: "mL" });
});
t("20/60/80 mg -> 0,2/0,6/0,8 mL", () => {
  eq(padraoEnoxaparina({ name: "Enoxaparina", presentation: "20mg/0,2mL - Seringa", dose: "20mg" })?.quantity, "0,2");
  eq(padraoEnoxaparina({ name: "Enoxaparina", presentation: "60mg/0,6mL - Seringa", dose: "60 mg" })?.quantity, "0,6");
  eq(padraoEnoxaparina({ name: "Enoxaparina", presentation: "80mg/0,8mL - Seringa", dose: "80mg" })?.quantity, "0,8");
});
t("banco sem dose: dose vem da apresentacao", () => {
  const r = padraoEnoxaparina({ name: "Enoxaparina", presentation: "40mg/0,4mL — Seringa preenchida", dose: "" });
  eq(r, { quantity: "0,4", quantityUnit: "mL", dose: "40 mg", doseValue: "40", doseUnit: "mg" });
});
t("cadastro inconsistente 40MG/0,3ML -> 0,4 mL (100 mg/mL), nunca 0,3", () => {
  eq(padraoEnoxaparina({ name: "Enoxaparina", presentation: "40MG/0,3ML — Seringa (EV)", dose: "" })?.quantity, "0,4");
  eq(padraoEnoxaparina({ name: "Enoxaparina", presentation: "20MG/0,3ML — Seringa", dose: "" })?.quantity, "0,2");
});
t("protocolo TEV profilatico (Seringa 40 mg/0,4 mL, 40 mg) -> 0,4 mL", () => {
  eq(padraoEnoxaparina({ name: "Enoxaparina", presentation: "Seringa 40 mg/0,4 mL", dose: "40 mg" }), { quantity: "0,4", quantityUnit: "mL" });
});
t("150 mg/mL: 120mg/0,8mL -> 0,8 mL", () => {
  eq(padraoEnoxaparina({ name: "Enoxaparina", presentation: "120mg/0,8mL - Seringa", dose: "120mg" })?.quantity, "0,8");
});
t("dose plena 70 mg no multidose (sem razao) -> 0,7 mL", () => {
  eq(padraoEnoxaparina({ name: "Enoxaparina", presentation: "Seringa multidose", dose: "70 mg" })?.quantity, "0,7");
});
t("dose > 100 mg sem razao valida -> Qtd em branco (nao inventa)", () => {
  eq(padraoEnoxaparina({ name: "Enoxaparina", presentation: "Seringa multidose", dose: "120 mg" })?.quantity, "");
});
t("1 mg/kg -> null (nada a calcular)", () => {
  eq(padraoEnoxaparina({ name: "Enoxaparina", presentation: "Seringa multidose", dose: "1 mg/kg" }), null);
});
t("heparina nao e afetada", () => {
  eq(padraoEnoxaparina({ name: "Heparina", presentation: "5.000UI/0,25mL - Ampola", dose: "5000 UI" }), null);
});

console.log("Dipirona");
t("ehDipirona: isolada sim, associacao nao", () => {
  eq(ehDipirona("Dipirona Sódica"), true);
  eq(ehDipirona("Dipirona"), true);
  eq(ehDipirona("Escopolamina + Dipirona Sódica"), false);
});
t("banco 'Diluir em 100mL SF' + evidencia 100/15min -> bolus, SF 10 mL, sem tempo e sem vol 100", () => {
  const r = padraoDipironaEV("Dipirona Sódica", true, { route: "EV", diluent: "SF0,9%", diluentVolume: "100", volumeTotal: "100", infusionTime: "15" });
  eq(r, { ivBolus: true, infusionTime: "", infusionRate: "", diluent: "SF0,9%", diluentVolume: "10", volumeTotal: "" });
});
t("base local 18 mL e mantida", () => {
  const r = padraoDipironaEV("Dipirona", true, { route: "Intravenosa", diluent: "SF0,9%", diluentVolume: "18", volumeTotal: "20" });
  eq(r?.diluentVolume, "18");
  eq(r?.ivBolus, true);
});
t("sem diluente definido -> SF0,9%", () => {
  eq(padraoDipironaEV("Dipirona", true, { diluent: "", diluentVolume: "" })?.diluent, "SF0,9%");
  eq(padraoDipironaEV("Dipirona", true, { diluent: "sem_diluente" })?.diluent, "SF0,9%");
});
t("via 'IV' do banco vira 'Intravenosa'; 'EV' fica", () => {
  eq(padraoDipironaEV("Dipirona Sódica", true, { route: "IV" })?.route, "Intravenosa");
  eq(padraoDipironaEV("Dipirona Sódica", true, { route: "EV" })?.route, undefined);
});
t("dipirona oral nao e afetada", () => {
  eq(padraoDipironaEV("Dipirona", false, { route: "Oral" }), null);
});

console.log("Observacao padrao (domperidona VO)");
const OBS = "Administrar 30 minutos antes das principais refeições.";
t("domperidona VO/Oral: 30 min antes das principais refeicoes", () => {
  eq(observacaoPadrao("Domperidona", "VO"), OBS);
  eq(observacaoPadrao("DOMPERIDONA 10mg", "Oral"), OBS);
  eq(observacaoPadrao("Domperidona", "Via oral"), OBS);
});
t("domperidona por sonda/enteral ou sem via: nada", () => {
  for (const via of ["Sonda nasoenteral", "SNE", "SNG", "Enteral", "Gastrostomia", "Outra", "", undefined]) eq(observacaoPadrao("Domperidona", via), null, String(via));
});
t("outros medicamentos VO sem observacao padrao", () => {
  eq(observacaoPadrao("Dipirona", "VO"), null);
  eq(observacaoPadrao("Metoclopramida", "VO"), null);
});
t("troca de via: sonda -> VO poe; VO -> sonda tira a padrao; texto editado fica", () => {
  eq(observacaoAoTrocarVia("Domperidona", "SNE", "VO", ""), OBS);
  eq(observacaoAoTrocarVia("Domperidona", "VO", "SNE", OBS), "");
  eq(observacaoAoTrocarVia("Domperidona", "VO", "SNE", "Dar com agua"), undefined);
  eq(observacaoAoTrocarVia("Domperidona", "SNE", "VO", "Dar com agua"), undefined);
  eq(observacaoAoTrocarVia("Dipirona", "VO", "EV", ""), undefined);
});

console.log(`\n${ok} ok, ${falhas} falha(s)`);
if (falhas) process.exit(1);
