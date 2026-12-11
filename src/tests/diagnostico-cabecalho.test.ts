import { diagnosticoParaCabecalho, linhaHipoteses } from "../lib/diagnosticoCabecalho.ts";

let falhas = 0;
const eq = (nome: string, a: unknown, b: unknown) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) { falhas++; console.error(`FALHOU ${nome}\n  obtido:   ${JSON.stringify(a)}\n  esperado: ${JSON.stringify(b)}`); }
  else console.log(`ok ${nome}`);
};

// Evolucao mais recente sem hipoteses (intercorrencia) nao apaga o diagnostico.
const soaps = [
  { __evolution_type: "intercurrence", subjective: "Rebaixamento" },
  { __evolution_type: "soap", __diagnostic_hypotheses: "1. Sepse de foco pulmonar\n2. DPOC exacerbado\n2. DPOC exacerbado", __cid_primary: "A41.9 - Sepse nao especificada" },
  { __evolution_type: "admission", __diagnostic_hypotheses: "Pneumonia", __cid_primary: "J18.9" },
];
const d = diagnosticoParaCabecalho(soaps, "Hipotese antiga da internacao");
eq("hipoteses da evolucao mais recente que tem, sem numeracao e sem repetir", d.hipoteses, ["Sepse de foco pulmonar", "DPOC exacerbado"]);
eq("cid so o codigo", d.cid, "A41.9");
eq("linha no formato do round", linhaHipoteses(d), "Sepse de foco pulmonar • DPOC exacerbado");

eq("lista JSON vinda do banco", diagnosticoParaCabecalho([{ __diagnostic_hypotheses: '["AVCI","HAS"]' }], "").hipoteses, ["AVCI", "HAS"]);
eq("so a lista diagnosticHypotheses", diagnosticoParaCabecalho([{ diagnosticHypotheses: ["IRA", " "] }], "").hipoteses, ["IRA"]);

const semEvo = diagnosticoParaCabecalho([], "Fratura de femur\nHAS");
eq("reserva: hipotese da internacao", semEvo, { cid: "", hipoteses: ["Fratura de femur", "HAS"] });

const nada = diagnosticoParaCabecalho([{ subjective: "x" }], null);
eq("sem nada: vazio (cabecalho omite a linha)", [nada, linhaHipoteses(nada), linhaHipoteses(null)], [{ cid: "", hipoteses: [] }, "", ""]);

if (falhas) { console.error(`\n${falhas} falha(s)`); process.exit(1); }
console.log("\ntodos ok");
