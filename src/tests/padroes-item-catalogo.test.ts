/**
 * Padroes de entrada pelo catalogo: enoxaparina (Qtd em mL pela seringa) e
 * dipirona EV (bolus, sem "diluir em 100 mL").
 * Rodar: npx tsx src/tests/padroes-item-catalogo.test.ts
 */
import { padraoEnoxaparina, padraoDipironaEV, ehDipirona, observacaoPadrao, observacaoAoTrocarVia,
  padraoAtbInstitucional, tempoInfusaoItem, diluenteFinalItem, ajusteVancomicinaPorDose, qtdEnoxaparinaAoMudarDose } from "../lib/padroesItemCatalogo.ts";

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

console.log("Antibioticos - padrao institucional HMDM");
t("ceftriaxona: AD 10 mL, SF 100 mL, 90 min", () => {
  eq(padraoAtbInstitucional("Ceftriaxona"), { reconstitutionSolvent: "AD", reconstitutionVolume: "10", diluent: "SF 0,9%", diluentVolume: "100", volumeTotal: "100", infusionTime: "90", infusionTimeUnit: "min" });
});
t("piperacilina + tazobactam: AD 20 mL, SF 100, 4 h", () => {
  const r = padraoAtbInstitucional("Piperacilina + Tazobactam")!;
  eq([r.reconstitutionSolvent, r.reconstitutionVolume, r.diluentVolume, r.infusionTime, r.infusionTimeUnit], ["AD", "20", "100", "4", "h"]);
  eq(padraoAtbInstitucional("Tazocin")?.infusionTime, "4");
});
t("meropenem: AD 20 mL, SF 100, 3 h", () => {
  const r = padraoAtbInstitucional("Meropenem")!;
  eq([r.reconstitutionSolvent, r.reconstitutionVolume, r.diluent, r.diluentVolume, r.infusionTime, r.infusionTimeUnit], ["AD", "20", "SF 0,9%", "100", "3", "h"]);
});
t("polimixina B: AD 2 mL, SG 5% 250 mL, 90 min", () => {
  const r = padraoAtbInstitucional("Polimixina B")!;
  eq([r.reconstitutionSolvent, r.reconstitutionVolume, r.diluent, r.diluentVolume, r.infusionTime], ["AD", "2", "SG 5%", "250", "90"]);
});
t("vancomicina: AD 10 mL por FA, SF 250 mL, 90 min", () => {
  const r = padraoAtbInstitucional("Vancomicina")!;
  eq([r.reconstitutionSolvent, r.reconstitutionVolume, r.diluent, r.diluentVolume, r.infusionTime, r.infusionTimeUnit], ["AD", "10", "SF 0,9%", "250", "90", "min"]);
});
t("clindamicina (liquida): sem reconstituicao, SF 100, 90 min", () => {
  eq(padraoAtbInstitucional("Clindamicina"), { diluent: "SF 0,9%", diluentVolume: "100", volumeTotal: "100", infusionTime: "90", infusionTimeUnit: "min" });
});
t("metronidazol (frasco pronto): sem diluente, vol 100, 90 min", () => {
  eq(padraoAtbInstitucional("Metronidazol"), { diluent: "sem_diluente", diluentVolume: "", volumeTotal: "100", infusionTime: "90", infusionTimeUnit: "min" });
});
t("sem padrao institucional: cefepime, amicacina, linezolida -> null", () => {
  eq(padraoAtbInstitucional("Cefepime"), null);
  eq(padraoAtbInstitucional("Amicacina"), null);
  eq(padraoAtbInstitucional("Linezolida"), null);
});
t("tempo: 240 -> 4 h, 180 -> 3 h, 90 -> 90 min, 135 -> 135 min, vazio -> null", () => {
  eq(tempoInfusaoItem("240"), { infusionTime: "4", infusionTimeUnit: "h" });
  eq(tempoInfusaoItem("180"), { infusionTime: "3", infusionTimeUnit: "h" });
  eq(tempoInfusaoItem("90"), { infusionTime: "90", infusionTimeUnit: "min" });
  eq(tempoInfusaoItem("135"), { infusionTime: "135", infusionTimeUnit: "min" });
  eq(tempoInfusaoItem(""), null);
});
t("diluente da Guia: 'Ja pronto' vira sem diluente; '—' ignorado", () => {
  eq(diluenteFinalItem("Já pronto (500 mg / 100 mL)", "100"), { diluent: "sem_diluente", diluentVolume: "", volumeTotal: "100" });
  eq(diluenteFinalItem("—", "100"), null);
  eq(diluenteFinalItem("SG 5%", "300"), { diluent: "SG 5%", diluentVolume: "300", volumeTotal: "300" });
});
t("vancomicina: 1 g fica no padrao; 1,5 g -> 500 mL 135 min; 2 g -> 500 mL 3 h", () => {
  const padrao = { diluentVolume: "250", volumeTotal: "250", infusionTime: "90", infusionTimeUnit: "min" };
  eq(ajusteVancomicinaPorDose("Vancomicina", "1 g", padrao), null);
  eq(ajusteVancomicinaPorDose("Vancomicina", "1000 mg", padrao), null);
  eq(ajusteVancomicinaPorDose("Vancomicina", "1,5 g", padrao), { diluentVolume: "500", volumeTotal: "500", infusionTime: "135", infusionTimeUnit: "min" });
  eq(ajusteVancomicinaPorDose("Vancomicina", "2 g", padrao), { diluentVolume: "500", volumeTotal: "500", infusionTime: "3", infusionTimeUnit: "h" });
});
t("vancomicina: medico alterou volume/tempo -> nao mexe; outro ATB -> null", () => {
  eq(ajusteVancomicinaPorDose("Vancomicina", "2 g", { diluentVolume: "300", infusionTime: "90", infusionTimeUnit: "min" }), null);
  eq(ajusteVancomicinaPorDose("Vancomicina", "2 g", { diluentVolume: "250", infusionTime: "2", infusionTimeUnit: "h" }), null);
  eq(ajusteVancomicinaPorDose("Meropenem", "2 g", { diluentVolume: "250", infusionTime: "90" }), null);
});

console.log("Enoxaparina - Qtd acompanha a dose");
t("40 -> 60 mg: 0,4 -> 0,6 mL; 40 -> 20 mg: 0,2", () => {
  const it = { name: "Enoxaparina", presentation: "40mg/0,4mL - Seringa", dose: "40 mg", quantity: "0,4" };
  eq(qtdEnoxaparinaAoMudarDose(it, "60 mg"), "0,6");
  eq(qtdEnoxaparinaAoMudarDose(it, "20mg"), "0,2");
});
t("Qtd vazia tambem recalcula", () => {
  eq(qtdEnoxaparinaAoMudarDose({ name: "Enoxaparina", presentation: "40mg/0,4mL - Seringa", dose: "40 mg", quantity: "" }, "80 mg"), "0,8");
});
t("Qtd editada a mao nao e tocada", () => {
  eq(qtdEnoxaparinaAoMudarDose({ name: "Enoxaparina", presentation: "40mg/0,4mL - Seringa", dose: "40 mg", quantity: "0,5" }, "60 mg"), undefined);
});
t("dose nao calculavel (1 mg/kg) limpa a Qtd automatica", () => {
  eq(qtdEnoxaparinaAoMudarDose({ name: "Enoxaparina", presentation: "40mg/0,4mL - Seringa", dose: "40 mg", quantity: "0,4" }, "1 mg/kg"), "");
});
t("outro farmaco: undefined", () => {
  eq(qtdEnoxaparinaAoMudarDose({ name: "Heparina", presentation: "5.000UI/0,25mL", dose: "5000 UI", quantity: "1" }, "7500 UI"), undefined);
});

console.log(`\n${ok} ok, ${falhas} falha(s)`);
if (falhas) process.exit(1);
