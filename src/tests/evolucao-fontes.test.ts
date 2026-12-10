import { htmlParaTexto, extrairDaEvolucao, antimicrobianoDaLinha, culturaDaLinha, unirAntimicrobianos } from "../lib/evolucaoFontes.ts";

let falhas = 0;
const eq = (nome: string, a: unknown, b: unknown) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) { falhas++; console.error(`FALHOU ${nome}\n  obtido:   ${JSON.stringify(a)}\n  esperado: ${JSON.stringify(b)}`); }
  else console.log(`ok ${nome}`);
};

eq("html -> linhas", htmlParaTexto("<p>Ceftriaxona DI: 23/10 &gt; Suspensa</p><p>Piperacilina + Tazobactam - DI: 25/10</p>"), "Ceftriaxona DI: 23/10 > Suspensa\nPiperacilina + Tazobactam - DI: 25/10");
eq("html vazio/nao string", [htmlParaTexto(""), htmlParaTexto(null), htmlParaTexto(["x"])], ["", "", ""]);
eq("nbsp e div", htmlParaTexto("Sem atb&nbsp;"), "Sem atb");

eq("atb com DI", antimicrobianoDaLinha("Ceftriaxona DI: 23/10/2026 (Suspensa)"), { nome: "Ceftriaxona DI: 23/10/2026 (Suspensa)", inicio: "23/10/2026", fim: "" });
eq("atb (DI 16/10 ...)", antimicrobianoDaLinha("Ceftriaxona (DI 16/10 - descontinuado em 17/10)")?.inicio, "16/10");
eq("atb sem data", antimicrobianoDaLinha("Tazocin"), { nome: "Tazocin", inicio: "", fim: "" });
eq("'Sem atb' nao vira item", [antimicrobianoDaLinha("Sem atb"), antimicrobianoDaLinha("Não iniciado"), antimicrobianoDaLinha("Sem indicação por enquanto")], [null, null, null]);

eq("cultura com material", culturaDaLinha("23/10 (Urocultura): Ausência de crescimento microbiano"), { data: "23/10", material: "Urocultura", microrganismo: "Ausência de crescimento microbiano", perfil: "" });
eq("cultura sem material", culturaDaLinha("Secreção traqueal (13/10): K. pneumoniae multissensível."), { data: "13/10", material: "", microrganismo: "Secreção traqueal (13/10): K. pneumoniae multissensível.", perfil: "" });
eq("'Checado' ignorado", culturaDaLinha("Checado 27/10"), null);

const soaps = [
  // mais recente: intercorrencia sem quase nada
  { __evolution_type: "intercurrence", subjective: "<p>Rebaixamento súbito.</p>", devices: [] },
  { __evolution_type: "soap", subjective: "Estável", antecedentes: ["HAS", "DM2"], __diagnostic_hypotheses: "AVC isquêmico\nPneumonia aspirativa", __cid_primary: "I63.9 - Infarto cerebral", __cid_secondary: ["J69.0 - Pneumonite"],
    devices: [{ id: "cvc", label: "CVC", insertedAt: "22/10/2026" }], objective: "<div>23/10: Hb 10,2 | Cr 2,30</div>",
    culturesHtml: "<p>Checado 27/10</p><p>21/10:&nbsp;(Hemocultura): Negativa</p>", antibioticos: "<p>Ceftriaxona DI: 23/10</p>" },
  { __evolution_type: "admission", subjective: "<p><b>HDA:</b> deu entrada pelo SAMU.</p>", antecedentes: ["Antigo"] },
];
const d = extrairDaEvolucao(soaps);
eq("comorbidades da evolucao que tem", d.comorbidades, ["HAS", "DM2"]);
eq("hipoteses", d.hipoteses, ["AVC isquêmico", "Pneumonia aspirativa"]);
eq("cid principal/secundario so codigo", [d.cidPrincipal, d.cidSecundario], ["I63.9", "J69.0"]);
eq("devices: lista vazia mais recente vence (nenhum em uso)", d.dispositivos, []);
eq("exames do objetivo", d.exames, "23/10: Hb 10,2 | Cr 2,30");
eq("culturas", d.culturas, [{ data: "21/10", material: "Hemocultura", microrganismo: "Negativa", perfil: "" }]);
eq("antimicrobianos", d.antimicrobianos, [{ nome: "Ceftriaxona DI: 23/10", inicio: "23/10", fim: "" }]);
eq("quadro da evolucao (nao admissao)", d.quadroEvolucao, "Rebaixamento súbito.");
eq("quadro da admissao", d.quadroAdmissao, "HDA: deu entrada pelo SAMU.");

eq("continuacao da cultura vai para o perfil", extrairDaEvolucao([{ culturesHtml: "<p>27/10 (Abscesso renal): Proteus mirabilis</p><p>Sensível: Amicacina, Cefepima</p><p>Resistente: Ampicilina</p>" }]).culturas,
  [{ data: "27/10", material: "Abscesso renal", microrganismo: "Proteus mirabilis", perfil: "Sensível: Amicacina, Cefepima; Resistente: Ampicilina" }]);

const vazio = extrairDaEvolucao([]);
eq("sem evolucoes", [vazio.comorbidades, vazio.hipoteses, vazio.dispositivos, vazio.exames], [[], [], null, ""]);
eq("hipoteses em formato de lista JSON", extrairDaEvolucao([{ __diagnostic_hypotheses: '["AVCI","ME?"]' }]).hipoteses, ["AVCI", "ME?"]);
eq("hipoteses so no array", extrairDaEvolucao([{ diagnosticHypotheses: ["Sepse", ""] }]).hipoteses, ["Sepse"]);

eq("unir ATB sem duplicar", unirAntimicrobianos([{ nome: "Ceftriaxona 1g" }], [{ nome: "Ceftriaxona DI: 23/10" }, { nome: "Metronidazol" }]).map((x) => x.nome), ["Ceftriaxona 1g", "Metronidazol"]);

if (falhas) { console.error(`\n${falhas} falha(s)`); process.exit(1); }
console.log("\nevolucao-fontes: tudo ok");
