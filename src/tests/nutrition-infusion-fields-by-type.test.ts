/**
 * TESTE: campos de infusão não vazam para tipos que não infundem
 *
 * Bug reportado em 27/07/2026: água ORAL exibia "Correr em: X gts/min".
 *
 * Causa: buildNutritionParts emitia infusionRate/volumeTotal/infusionTime
 * sempre que tivessem valor, sem olhar o nutritionType. Como setSubtype só
 * troca o tipo e NÃO limpa os campos, o caminho era:
 *   prescreve enteral -> preenche gotejamento -> troca subtipo para água
 *   -> o valor residual continua no item e reaparece no detalhamento.
 *
 * Como buildNutritionParts é fonte única da tela compacta e dos DOIS
 * impressos, o erro aparecia nas três superfícies ao mesmo tempo.
 *
 * Gotejamento é grandeza de infusão contínua. Água e dieta oral vão de copo
 * ou seringa; suplemento é tomado; jejum não infunde nada.
 *
 * Dados fictícios | Zero impacto em produção.
 */

import { apresentacaoRepeteNome, buildNutritionParts, buildNutritionPrintLines } from "../lib/nutritionHydration.ts";

let falhas = 0;
let total = 0;

function check(nome: string, cond: boolean, detalhe = "") {
  total++;
  if (cond) {
    console.log(`  OK   ${nome}`);
  } else {
    falhas++;
    console.log(`  FALHA ${nome}${detalhe ? ` — ${detalhe}` : ""}`);
  }
}

/** Campos residuais de infusão, como ficariam após troca de subtipo. */
const residuo = {
  infusionRate: "30",
  nutRateMode: "gtt",
  volumeTotal: "2000",
  infusionTime: "12",
  infusionTimeUnit: "h",
};

const temVazao = (p: string[]) => p.some((s) => s.startsWith("Correr em:"));
const temVol = (p: string[]) => p.some((s) => s.startsWith("Vol:"));
const temTempo = (p: string[]) => p.some((s) => s.startsWith("Tempo:"));

console.log("\n=== Tipos que NÃO infundem: não podem exibir vazão ===");

for (const tipo of ["water", "diet_oral", "supplement", "zero"]) {
  const partes = buildNutritionParts({ nutritionType: tipo, ...residuo });
  check(`${tipo}: sem "Correr em"`, !temVazao(partes), partes.join(" | "));
  check(`${tipo}: sem "Vol:"`, !temVol(partes), partes.join(" | "));
  check(`${tipo}: sem "Tempo:"`, !temTempo(partes), partes.join(" | "));
}

console.log("\n=== Caso exato do bug: água oral com gotejamento residual ===");
{
  const partes = buildNutritionParts({
    nutritionType: "water",
    nutWaterVolPerAdmin: "50",
    nutWaterFreq: "antes/após dieta e meds",
    nutVolDay: "800",
    ...residuo,
  });
  check("água mantém Vol/adm", partes.some((p) => p.includes("Vol/adm: 50 mL")));
  check("água mantém Freq", partes.some((p) => p.startsWith("Freq:")));
  check("água mantém Meta/dia", partes.some((p) => p.includes("Vol/dia: 800 mL")));
  check("água NÃO mostra gts/min", !partes.some((p) => p.includes("gts/min")), partes.join(" | "));
}

console.log("\n=== Tipos que infundem: vazão preservada ===");

for (const tipo of ["diet_enteral", "diet_parenteral", "npt"]) {
  const partes = buildNutritionParts({ nutritionType: tipo, ...residuo });
  check(`${tipo}: mantém "Correr em"`, temVazao(partes), partes.join(" | "));
  // Volume de bolsa e tempo so na NPT: o editor da enteral nunca grava
  // volumeTotal, o valor la e sobra de fluxo antigo (18/12/2026).
  const bolsa = tipo !== "diet_enteral";
  check(`${tipo}: ${bolsa ? "mantém" : "sem"} "Vol:"`, temVol(partes) === bolsa);
  check(`${tipo}: ${bolsa ? "mantém" : "sem"} "Tempo:"`, temTempo(partes) === bolsa);
}

console.log("\n=== Unidade correta conforme nutRateMode ===");
{
  const gtt = buildNutritionParts({ nutritionType: "diet_enteral", infusionRate: "30", nutRateMode: "gtt" });
  check("gtt -> gts/min", gtt.some((p) => p === "Correr em: 30 gts/min"), gtt.join(" | "));
  const mlh = buildNutritionParts({ nutritionType: "diet_enteral", infusionRate: "62", nutRateMode: "mlh" });
  check("mlh -> mL/h", mlh.some((p) => p === "Correr em: 62 mL/h"), mlh.join(" | "));
}

console.log("\n=== Legado: item sem nutritionType mantém comportamento antigo ===");
{
  const partes = buildNutritionParts({ ...residuo });
  check(
    "sem tipo definido: vazão preservada (não esconde dado preenchido de propósito)",
    temVazao(partes),
    partes.join(" | "),
  );
}

// Impresso (18/12/2026): duas linhas (o que/por onde; quanto/como), sem rotulos nem repeticao.
{
  const agua = { nutritionType: "water", nutVolDay: "1000", nutAccess: "VO ofertada (auxiliada)", nutWaterVolPerAdmin: "250", nutWaterFreq: "6/6h" };
  const L = (f: object, nome = "") => {
    const r = buildNutritionPrintLines(f as never, nome);
    return [r.linha1.join(" · "), r.linha2.join(" · "), r.perfil ?? ""].join(" || ");
  };
  check("tela agua: inalterada", buildNutritionParts(agua as never).join(" · ").includes("Vol/dia: 1000 mL"));
  check("papel agua: quantidade de freq · via", L(agua, "Água filtrada") === "250 mL de 6/6h · VO ofertada (auxiliada) ||  || ", L(agua, "Água filtrada"));
  check("papel agua legado (dose/posology)", L({ nutritionType: "water", dose: "200 mL", posology: "4/4h" }) === "200 mL de 4/4h ||  || ", L({ nutritionType: "water", dose: "200 mL", posology: "4/4h" }));

  const grav = { nutritionType: "diet_enteral", dietType: "Polimérica padrão", dietProfile: "Crítico/UTI", nutVolDay: "1000", nutScheduleMode: "steps", nutSteps: "2", infusionRate: "84", nutMode: "Gravitacional intermitente", nutBedHead: "30-45", nutAccess: "SNE" };
  check("papel enteral etapas", L(grav, "Dieta enteral") === "Polimérica padrão · via SNE · cabeceira 30-45° || 1000 mL/dia em 2 etapas de 500 mL · 84 mL/h || Crítico/UTI", L(grav, "Dieta enteral"));
  const bic = { nutritionType: "diet_enteral", dietType: "Polimérica padrão", nutVolDay: "1500", nutScheduleMode: "interval", dietInterval: "Contínua", infusionRate: "62", nutMode: "Contínua BIC", nutBedHead: "30", nutAccess: "SNE" };
  check("papel BIC: frase unica, sem Intervalo Contínua", L(bic, "Dieta enteral") === "Polimérica padrão · via SNE · cabeceira 30° || 1500 mL/dia · contínua em BIC a 62 mL/h || ", L(bic, "Dieta enteral"));
  check("papel 3 etapas arredonda como a tela (333)", L({ nutritionType: "diet_enteral", nutVolDay: "1000", nutScheduleMode: "steps", nutSteps: "3" }).includes("1000 mL/dia em 3 etapas de 333 mL"));
  check("papel 1 etapa", L({ nutritionType: "diet_enteral", nutVolDay: "500", nutScheduleMode: "steps", nutSteps: "1" }).includes("500 mL/dia em 1 etapa"));
  check("papel etapas sem volume", L({ nutritionType: "diet_enteral", nutScheduleMode: "steps", nutSteps: "4" }).includes("4 etapas/dia"));
  check("papel volume invalido nao divide", !L({ nutritionType: "diet_enteral", nutVolDay: "abc", nutScheduleMode: "steps", nutSteps: "2" }).includes("NaN"));
  check("papel gotas", L({ nutritionType: "diet_enteral", infusionRate: "30", nutRateMode: "gtt", nutMode: "Bolus" }).includes("30 gts/min · bolus"));
  check("papel: gravitacional intermitente nao sai", !L(grav, "Dieta enteral").toLowerCase().includes("gravitacional"));
  check("papel: bomba ciclada continua saindo", L({ nutritionType: "diet_enteral", nutMode: "Bomba ciclada" }).includes("bomba ciclada"));
  check("papel intervalo nao redundante fica", L({ nutritionType: "diet_enteral", dietInterval: "6/6h", nutMode: "Gravitacional intermitente" }).includes("6/6h"));
  check("papel sigla no modo nao vira minuscula", L({ nutritionType: "diet_enteral", nutMode: "VO fracionada" }).includes("VO fracionada"));
  const viaNome = L({ dietType: "Oligomérica", nutAccess: "SNE" }, "Dieta enteral (Sistema aberto) — Polimérica hipercalórica via SNE");
  check("papel: via que o nome ja diz sai; tipo divergente fica", viaNome === "Oligomérica ||  || ", viaNome);
  check("papel: so palavra inteira (SN x SNE)", L({ nutAccess: "SN" }, "Dieta via SNE").includes("via SN"));
  const oral = { nutritionType: "diet_oral", dietType: "Branda", nutConsistency: "Liquidificada (IDDSI 3)", dietProfile: "Hepatopata", dietInterval: "6x/dia" };
  check("papel oral: linha unica com consistencia", L(oral, "Dieta via oral") === "Branda · consistência liquidificada · 6x/dia ||  || Hepatopata", L(oral, "Dieta via oral"));
  check("papel oral: consistencia igual ao tipo some", L({ nutritionType: "diet_oral", dietType: "Branda", nutConsistency: "Branda" }) === "Branda ||  || ");
  const npt = { nutritionType: "diet_parenteral", dietType: "Específica renal", dietProfile: "DRC", volumeTotal: "1500", infusionTime: "24", infusionTimeUnit: "h", infusionRate: "62.5", nutAccess: "Central (PICC/CVC)" };
  check("papel NPT", L(npt, "NPT") === "Específica renal · via central (PICC/CVC) || bolsa 1500 mL em 24h · 62.5 mL/h || DRC", L(npt, "NPT"));
  // Enteral com volumeTotal residual (caso "bolsa 50 mL" da Dieta mista, 18/12/2026)
  const mista = { nutritionType: "diet_enteral", dietType: "Polimérica padrão", nutVolDay: "300", volumeTotal: "50", infusionRate: "50", nutMode: "Contínua BIC", nutAccess: "SNE" };
  check("papel enteral: volumeTotal residual nao vira bolsa", L(mista, "Dieta mista") === "Polimérica padrão · via SNE || 300 mL/dia · contínua em BIC a 50 mL/h || ", L(mista, "Dieta mista"));
  check("tela enteral: sem Vol residual", !buildNutritionParts(mista as never).some((p) => p.startsWith("Vol:")));
  check("papel legado sem tipo, nome NPT: bolsa fica", L({ volumeTotal: "1500", infusionTime: "24", infusionTimeUnit: "h" }, "NPT central").includes("bolsa 1500 mL em 24h"));
  check("papel legado sem tipo, enteral: sem bolsa", !L({ volumeTotal: "25" }, "Dieta enteral (Sistema fechado) — Polimérica padrão").includes("bolsa"));
  check("papel npt (tipo antigo): bolsa fica", L({ nutritionType: "npt", volumeTotal: "2000" }, "NPT").includes("bolsa 2000 mL"));
  check("papel jejum", L({ nutritionType: "zero", nutZeroReason: "pré-operatório" }, "Dieta zero (NPO)") === "motivo do jejum: pré-operatório ||  || ");
  check("papel: oral nao vaza vazao residual", !L({ nutritionType: "diet_oral", dietType: "Branda", infusionRate: "80" }).includes("80"));
  check("papel: item vazio", L({}) === " ||  || ");
  check("apresentacao igual ao nome some", apresentacaoRepeteNome("Água filtrada", "agua filtrada ") && !apresentacaoRepeteNome("NPT", "Bolsa NPT"));
}

console.log(`\n───────────────────────────────────────────`);
console.log(`${total - falhas}/${total} verificações passaram`);
if (falhas > 0) {
  console.error(`${falhas} FALHA(S)`);
  process.exit(1);
}
console.log("Todos os casos passaram.\n");
