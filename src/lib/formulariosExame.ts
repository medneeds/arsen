/**
 * Formularios que acompanham pedidos de exame (logica pura, sem banco).
 *
 * - Questionario de antecedentes alergicos: TC com contraste iodado (inclui
 *   angio-TC, uro-TC e entero-TC). Ressonancia fica de fora: gadolinio nao e
 *   o contraste iodado de que o questionario trata.
 * - Checklist de seguranca de endoscopia digestiva: EDA, colonoscopia,
 *   retossigmoidoscopia, CPRE, gastrostomia endoscopica (GTT) e SNE pos-pilorica.
 *   Broncoscopia nao e endoscopia digestiva.
 *
 * Os dados clinicos do sistema entram no impresso so como "dado do sistema —
 * conferir": as caixas Sim/Nao ficam sempre em branco, para quem checa
 * responder na hora com o paciente.
 */
import { isSemAlergia } from "./allergyStatus.ts";

export type ItemPedido = string | { name?: string | null } | null | undefined;

export const nomeDoItem = (it: ItemPedido): string =>
  (typeof it === "string" ? it : it?.name || "").toString().trim();

/** minusculas e sem acento, para casar padroes. */
export const normalizar = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const RE_RM = /\b(rm|ressonancia|angio-?\s*rm|colangio-?\s*rm)\b/;
const RE_TC = /\b(tc|tomografia|tomo)\b/;
const RE_COM_CONTRASTE = /(c\/|com|\+)\s*contraste|contrastad[ao]/;
const RE_TC_SEMPRE_CONTRASTE = /\b(angio-?\s*tc|angiotomografia|uro-?\s*tc|urotomografia|entero-?\s*tc|enterotomografia)\b/;

/** O item e uma TC que usa contraste iodado? */
export function itemPedeContrasteIodado(it: ItemPedido): boolean {
  const n = normalizar(nomeDoItem(it));
  if (!n) return false;
  if (RE_TC_SEMPRE_CONTRASTE.test(n)) return true;
  if (RE_RM.test(n) && !RE_TC.test(n)) return false;
  return RE_TC.test(n) && RE_COM_CONTRASTE.test(n);
}

export type TipoEndoscopia = "eda" | "colonoscopia" | "gtt" | "sne" | "outro";

/** Classifica o item como procedimento endoscopico digestivo, ou null. */
export function tipoEndoscopiaDoItem(it: ItemPedido): TipoEndoscopia | null {
  const n = normalizar(nomeDoItem(it));
  if (!n || /broncoscopia/.test(n)) return null;
  if (/gastrostomia|\bgtt\b/.test(n)) return "gtt";
  if (/\bsne\b|sonda naso-?\s*enteral/.test(n)) {
    // So a passagem endoscopica pos-pilorica; SNE a beira-leito nao e endoscopia.
    return /pos-?\s*pilor|endoscop/.test(n) ? "sne" : null;
  }
  if (/colonoscopia/.test(n)) return "colonoscopia";
  if (/retossigmoidoscopia|\bcpre\b|colangiopancreatografia/.test(n)) return "outro";
  if (/endoscopia digestiva|\beda\b|endoscopia alta|esofagogastroduodenoscopia|endoscopia/.test(n)) return "eda";
  return null;
}

export function precisaQuestionarioContraste(itens: ItemPedido[] | null | undefined): boolean {
  return (itens ?? []).some(itemPedeContrasteIodado);
}

export function precisaChecklistEndoscopia(itens: ItemPedido[] | null | undefined): boolean {
  return (itens ?? []).some((it) => tipoEndoscopiaDoItem(it) !== null);
}

/** Tipos marcados no checklist e os nomes que caem em "Outro". */
export function tiposEndoscopiaDoPedido(itens: ItemPedido[] | null | undefined): { tipos: Set<TipoEndoscopia>; outros: string[] } {
  const tipos = new Set<TipoEndoscopia>();
  const outros: string[] = [];
  for (const it of itens ?? []) {
    const t = tipoEndoscopiaDoItem(it);
    if (!t) continue;
    tipos.add(t);
    if (t === "outro") outros.push(nomeDoItem(it));
  }
  return { tipos, outros };
}

/** Exames de TC com contraste do pedido (para citar no questionario). */
export function examesContrasteDoPedido(itens: ItemPedido[] | null | undefined): string[] {
  return (itens ?? []).filter(itemPedeContrasteIodado).map(nomeDoItem);
}

/* ───────────── Prescricao: anticoagulante/antiagregante e metformina ───────────── */

export interface ItemPrescricao { name?: unknown; status?: unknown }

const ANTITROMBOTICOS: Array<[RegExp, string]> = [
  [/heparina/, "Heparina"],
  [/enoxaparina|clexane/, "Enoxaparina"],
  [/dalteparina|fondaparinux/, "Heparina de baixo peso / fondaparinux"],
  [/varfarina|marevan|warfarin/, "Varfarina"],
  [/rivaroxabana|xarelto/, "Rivaroxabana"],
  [/apixabana|eliquis/, "Apixabana"],
  [/dabigatrana|pradaxa/, "Dabigatrana"],
  [/edoxabana/, "Edoxabana"],
  [/\baas\b|acido acetilsalicilico|acetilsalicilico/, "AAS"],
  [/clopidogrel/, "Clopidogrel"],
  [/ticagrelor/, "Ticagrelor"],
  [/prasugrel/, "Prasugrel"],
  [/cilostazol/, "Cilostazol"],
  [/tirofibana/, "Tirofibana"],
];

const ativo = (it: ItemPrescricao) => {
  const st = String(it.status ?? "");
  return st !== "suspended" && st !== "inactive";
};

function nomesQueCasam(itens: ItemPrescricao[] | null | undefined, regras: Array<[RegExp, string]>): string[] {
  const achados = new Set<string>();
  for (const it of itens ?? []) {
    if (!it || !ativo(it)) continue;
    const n = normalizar(String(it.name ?? ""));
    if (!n) continue;
    for (const [re, rotulo] of regras) if (re.test(n)) achados.add(rotulo);
  }
  return [...achados];
}

export const antitromboticosNaPrescricao = (itens: ItemPrescricao[] | null | undefined) =>
  nomesQueCasam(itens, ANTITROMBOTICOS);

export const metforminaNaPrescricao = (itens: ItemPrescricao[] | null | undefined) =>
  nomesQueCasam(itens, [[/metformina|glifage/, "Metformina"]]).length > 0;

/* ───────────── Comorbidades ───────────── */

export type Condicao = "diabetes" | "hipertensao" | "renal" | "cardiaca" | "asma";

const CONDICOES: Record<Condicao, { sim: RegExp; nao?: RegExp }> = {
  diabetes: { sim: /\bdm\s*[12i]*\b|diabet/ },
  hipertensao: { sim: /\bhas\b|hipertens/, nao: /hipertensao (intracraniana|portal|pulmonar|ocular)/ },
  renal: { sim: /\birc\b|\bdrc\b|insuficiencia renal|doenca renal|nefropatia|hemodialise|dialise|\bdialitic/ },
  cardiaca: { sim: /\bicc\b|insuficiencia cardiaca|cardiopat|\biam\b|infarto|coronari|\bdac\b|\bfa\b|fibrilacao atrial|valvopat|arritmia|marcapasso/ },
  asma: { sim: /asma|bronquite|\bdpoc\b|broncoespasmo/ },
};

/** Separa um texto de comorbidades (cadastro) em entradas. */
export function separarComorbidades(texto: string | null | undefined): string[] {
  return (texto ?? "")
    .split(/[,;\n]|\s\+\s|\s\/\s/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Entradas (texto original) que indicam a condicao; vazio se nenhuma. */
export function entradasDaCondicao(entradas: string[], c: Condicao): string[] {
  const { sim, nao } = CONDICOES[c];
  const out: string[] = [];
  for (const e of entradas) {
    const n = normalizar(e);
    if (nao && nao.test(n) && !n.replace(nao, "").match(sim)) continue;
    if (sim.test(n) && !out.includes(e)) out.push(e);
  }
  return out;
}

/** Une listas de comorbidades sem repetir (comparacao sem acento/caixa). */
export function unirComorbidades(...listas: Array<string[] | null | undefined>): string[] {
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const l of listas) for (const e of l ?? []) {
    const k = normalizar(e).replace(/\s+/g, " ").trim();
    if (!k || vistos.has(k)) continue;
    vistos.add(k);
    out.push(e.trim());
  }
  return out;
}

/** Alergia registrada de fato (ignora "sem relato", "nega", "NKDA"...). */
export function alergiaRegistrada(txt: string | null | undefined): string | null {
  const t = (txt ?? "").trim();
  if (!t || isSemAlergia(t)) return null;
  const n = normalizar(t);
  if (/^(sem relato|sem alergias?|nega|nenhuma|nao|nao refere|nao informad[ao]|nkda|-+|—)\.?$/.test(n)) return null;
  return t;
}

/** Corta texto longo para caber numa linha de conferencia. */
export function resumir(txt: string | null | undefined, max = 320): string {
  const t = (txt ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}
