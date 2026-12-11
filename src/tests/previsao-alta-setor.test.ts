import { tipoSetorAlta, rotuloAltaSetor, ehEvolucaoDeRotina, isoDaPrevisao, hojeMaisDias, avisosPrevisao } from "../lib/previsaoAltaSetor.ts";

let falhas = 0;
const eq = (nome: string, a: unknown, b: unknown) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) { falhas++; console.error(`FALHOU ${nome}\n  obtido:   ${JSON.stringify(a)}\n  esperado: ${JSON.stringify(b)}`); }
  else console.log(`ok ${nome}`);
};

eq("tipo por codigo", ["red", "yellow", "blue", "outside", "sala_laranja", "neuro_01", ""].map((c) => tipoSetorAlta(c)), ["uti", "uti", "uci", "uci", "sala_laranja", "setor", "setor"]);
eq("tipo por rotulo quando o codigo nao vem", [tipoSetorAlta("", "UTI 2"), tipoSetorAlta(null, "UCI 1"), tipoSetorAlta(undefined, "SALA LARANJA"), tipoSetorAlta("", "Neuro 01")], ["uti", "uci", "sala_laranja", "setor"]);
eq("rotulos", [rotuloAltaSetor("yellow", "UTI 2"), rotuloAltaSetor("blue", "UCI 1"), rotuloAltaSetor("red", ""), rotuloAltaSetor("sala_laranja", "Sala Laranja"), rotuloAltaSetor("neuro_01", "Neuro 01"), rotuloAltaSetor("", "")],
  ["Alta da UTI 2", "Alta da UCI 1", "Alta da UTI", "Alta da Sala Laranja", "Alta do setor (Neuro 01)", "Alta do setor"]);

eq("so rotina abre a caixa", ["soap", null, undefined, "intercurrence", "vespertina", "noturna", "admission"].map(ehEvolucaoDeRotina), [true, true, true, false, false, false, false]);

eq("previsao ISO e BR viram ISO", [isoDaPrevisao("2026-12-15"), isoDaPrevisao("15/12/2026"), isoDaPrevisao("2026-12-15T00:00:00Z")], ["2026-12-15", "2026-12-15", "2026-12-15"]);
eq("previsao invalida vira vazio", [isoDaPrevisao(""), isoDaPrevisao(null), isoDaPrevisao("31/02/2026"), isoDaPrevisao("sem previsão"), isoDaPrevisao("2026-13-01")], ["", "", "", "", ""]);

const hoje = new Date(2026, 11, 30); // 30/12/2026, local
eq("atalhos de dias atravessam o ano", [hojeMaisDias(0, hoje), hojeMaisDias(2, hoje), hojeMaisDias(7, hoje)], ["2026-12-30", "2027-01-01", "2027-01-06"]);
eq("sem avisos no caso normal", avisosPrevisao("2027-01-02", "2027-01-05", hoje), []);
eq("avisos: passado e ordem invertida", avisosPrevisao("2026-12-29", "2026-12-28", hoje),
  ["A alta do setor está no passado.", "A alta hospitalar está no passado.", "A alta hospitalar está antes da alta do setor."]);
eq("sem previsao nao gera aviso", avisosPrevisao("", "", hoje), []);

if (falhas) { console.error(`\n${falhas} falha(s)`); process.exit(1); }
console.log("\ntodos ok");
