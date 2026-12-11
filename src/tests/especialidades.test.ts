/**
 * Lista unica de especialidades: canonizacao das grafias livres dos pedidos de parecer.
 * Casos tirados das grafias reais vistas em solicitacoes_exame (sem dado de paciente).
 */
import {
  ESPECIALIDADES,
  canonizarEspecialidade,
  mesmaEspecialidade,
  especialidadesDoTipo,
  normalizarTexto,
} from "../lib/especialidades.ts";

let passed = 0;
let failed = 0;
function eq(label: string, got: unknown, want: unknown) {
  if (got === want) { console.log(`  ✅ ${label}`); passed++; }
  else { console.error(`  ❌ ${label} — veio ${JSON.stringify(got)}, esperado ${JSON.stringify(want)}`); failed++; }
}

console.log("\n── grafias reais ──");
const casos: Array<[string, string | null]> = [
  ["Neurocirurgia", "Neurocirurgia"],
  ["Neurocirugia", "Neurocirurgia"],
  ["ENDOSCOPIA", "Endoscopia Digestiva"],
  ["endoscopia", "Endoscopia Digestiva"],
  ["Endoscopia Digestiva Alta", "Endoscopia Digestiva"],
  ["ENDOSCOPIA DIGESTIVA ALTA", "Endoscopia Digestiva"],
  ["ENDOSCOPIA - GTT", "Endoscopia Digestiva"],
  ["Gastroenterologia/Endoscopia", "Endoscopia Digestiva"],
  ["Gastroenterologia / Endoscopia", "Endoscopia Digestiva"],
  ["Gastrologia/Endoscopia", "Endoscopia Digestiva"],
  ["Colonoscopia", "Endoscopia Digestiva"],
  ["Gastroenterologia", "Gastroenterologia"],
  ["Oftamologia", "Oftalmologia"],
  ["OFTAMOLOGIA", "Oftalmologia"],
  ["Cabeça e Pescoço", "Cirurgia de Cabeça e Pescoço"],
  ["Cirurgia de Cabeça e Pescoço", "Cirurgia de Cabeça e Pescoço"],
  ["Comissão de curativos", "Comissão de Curativos"],
  ["Cirurgia cardiovascular", "Cirurgia Cardiovascular"],
  ["Ortopedia", "Ortopedia e Traumatologia"],
  ["Medicina Intensiva / UTI", "Medicina Intensiva"],
  ["Fonoaudiologia", "Fonoaudiologia"],
  ["fonoterapia", "Fonoaudiologia"],
  ["  cirurgia   GERAL ", "Cirurgia Geral"],
];
for (const [entrada, esperado] of casos) eq(`"${entrada}"`, canonizarEspecialidade(entrada), esperado);

console.log("\n── nao reconhecidos e bordas ──");
eq("vazio", canonizarEspecialidade(""), null);
eq("null", canonizarEspecialidade(null), null);
eq("texto sem relacao", canonizarEspecialidade("Raio X de torax"), null);
eq("'cirurgia' sozinho nao vira nenhuma cirurgia", canonizarEspecialidade("Cirurgia"), null);
eq("apelido curto so no exato: 'uti' exato", canonizarEspecialidade("UTI"), "Medicina Intensiva");
eq("apelido curto nao vale como prefixo: 'go embora'", canonizarEspecialidade("go embora"), null);
eq("cirurgia vascular nao cai em cirurgia geral", canonizarEspecialidade("Cirurgia Vascular periferica"), "Cirurgia Vascular");

console.log("\n── consistencia da lista ──");
const nomes = ESPECIALIDADES.map((e) => e.nome);
eq("nomes unicos", new Set(nomes).size, nomes.length);
const chaves = new Map<string, string>();
let colisao = "";
for (const e of ESPECIALIDADES) {
  for (const k of [e.nome, ...(e.apelidos ?? [])].map(normalizarTexto)) {
    if (chaves.has(k) && chaves.get(k) !== e.nome) colisao = `${k}: ${chaves.get(k)} x ${e.nome}`;
    chaves.set(k, e.nome);
  }
}
eq("nenhum apelido aponta para duas especialidades", colisao, "");
eq("todo nome canoniza para ele mesmo", nomes.every((n) => canonizarEspecialidade(n) === n), true);
eq("Fonoaudiologia esta no apoio", especialidadesDoTipo("apoio").includes("Fonoaudiologia"), true);
eq("mesmaEspecialidade ENDOSCOPIA x Endoscopia Digestiva Alta", mesmaEspecialidade("ENDOSCOPIA", "Endoscopia Digestiva Alta"), true);
eq("mesmaEspecialidade com null", mesmaEspecialidade(null, "Neurologia"), false);
eq("Neurologia != Neurocirurgia", mesmaEspecialidade("Neurologia", "Neurocirurgia"), false);

console.log(`\n${passed} passaram, ${failed} falharam`);
if (failed > 0) process.exit(1);
