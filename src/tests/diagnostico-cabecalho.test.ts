import { diagnosticoParaCabecalho, linhaAntecedentes, linhaHipoteses, linhasCabecalhoDiagnostico } from "../lib/diagnosticoCabecalho.ts";
import { buildHeaderLayout } from "../lib/documentHeaderLayout.ts";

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
eq("reserva: hipotese da internacao", semEvo, { cid: "", hipoteses: ["Fratura de femur", "HAS"], antecedentes: [] });

const nada = diagnosticoParaCabecalho([{ subjective: "x" }], null);
eq("sem nada: vazio (cabecalho omite a linha)", [nada, linhaHipoteses(nada), linhaHipoteses(null)], [{ cid: "", hipoteses: [], antecedentes: [] }, "", ""]);

// Antecedentes: campo "antecedentes" da evolucao mais recente que o tenha (lista ou HTML).
const comAnt = diagnosticoParaCabecalho([
  { __evolution_type: "intercurrence", subjective: "x" },
  { antecedentes: ["HAS", "DM2", " "] },
  { antecedentes: "<p>Asma</p>" },
], null);
eq("antecedentes da mais recente que tem", comAnt.antecedentes, ["HAS", "DM2"]);
eq("linha de antecedentes", linhaAntecedentes(comAnt), "HAS • DM2");
eq("antecedentes em HTML", diagnosticoParaCabecalho([{ antecedentes: "<p>HAS</p><p>DPOC</p>" }], null).antecedentes, ["HAS", "DPOC"]);
eq("linha vazia sem antecedentes", linhaAntecedentes(null), "");

// Linhas do cabecalho: CID divide a linha com antecedentes; spans somam 8 colunas.
const l = linhasCabecalhoDiagnostico("A41.9", "HAS • DM2", "Sepse");
eq("linha CID | Antecedentes", l.extraRows[0].map((c) => [c.label, c.value, c.span]), [["CID", "A41.9", 1], ["Antecedentes", "HAS • DM2", 5]]);
eq("hipoteses em linha propria", l.extras, [["Hipóteses diagnósticas", "Sepse"]]);
eq("hipoteses vazias omitidas", linhasCabecalhoDiagnostico("", "", "").extras, [["Hipóteses diagnósticas", undefined]]);

// No layout: a linha so sai com algum valor; campo vazio vira travessao.
const base = { model: "assistencial" as const, title: "T", emission: "", patient: { name: "X" } };
const rowsCom = buildHeaderLayout({ ...base, ...linhasCabecalhoDiagnostico("", "HAS", "") }).rows;
const ultima = rowsCom[rowsCom.length - 1];
eq("layout: CID vazio vira travessao, antecedentes preenchido", ultima.map((c) => [c.label, c.value, c.span]), [["CID", "—", 1], ["Antecedentes", "HAS", 5]]);
const nSem = buildHeaderLayout({ ...base, ...linhasCabecalhoDiagnostico("", "", "") }).rows.length;
const nBase = buildHeaderLayout(base).rows.length;
eq("layout: sem CID nem antecedentes, linha nao sai", nSem, nBase);

if (falhas) { console.error(`\n${falhas} falha(s)`); process.exit(1); }
console.log("\ntodos ok");
