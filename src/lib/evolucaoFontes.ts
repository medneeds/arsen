/**
 * Dados clinicos lidos das EVOLUCOES (soap) para pre-preencher a regulacao
 * externa e o Laudo AIH. Puro, testavel via tsx.
 *
 * Regra: cada campo vem da evolucao MAIS RECENTE que o tenha preenchido — a
 * ultima evolucao pode ser uma intercorrencia sem antecedentes, culturas etc.
 * Antes, a regulacao lia so a ultima evolucao (e as comorbidades do cadastro,
 * quase sempre vazias): comorbidades, culturas e antimicrobianos nao vinham.
 *
 * Os campos de antimicrobianos e culturas da evolucao sao texto livre: cada
 * linha e copiada como veio (nada e inventado); so a data de inicio/coleta e
 * extraida quando aparece de forma inequivoca.
 */
import { normalizeDiagnosisText, parseDiagnosesText } from "./diagnosesText.ts";

export type Soap = Record<string, unknown>;

const ENTIDADES: Record<string, string> = { "&nbsp;": " ", "&gt;": ">", "&lt;": "<", "&amp;": "&", "&quot;": '"', "&#39;": "'" };

/** HTML do editor -> texto com uma linha por paragrafo/item. */
export function htmlParaTexto(html: unknown): string {
  if (typeof html !== "string" || !html.trim()) return "";
  return html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "\n• ")
    .replace(/<\/\s*(p|div|li|h[1-6]|tr)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(nbsp|gt|lt|amp|quot|#39);/g, (m) => ENTIDADES[m] ?? m)
    .split("\n")
    .map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim())
    .filter((l, i, arr) => l.length > 0 || (i > 0 && arr[i - 1].length > 0))
    .join("\n")
    .trim();
}

const linhas = (txt: string) => txt.split("\n").map((l) => l.replace(/^•\s*/, "").trim()).filter(Boolean);

/** Primeiro soap (mais recente) em que `pegar` devolve algo nao vazio. */
function primeiro<T>(soaps: Soap[], pegar: (s: Soap) => T | null): T | null {
  for (const s of soaps) {
    const v = pegar(s);
    if (v != null) return v;
  }
  return null;
}

const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export interface AntimicrobianoEvolucao { nome: string; inicio: string; fim: string }
export interface CulturaEvolucao { data: string; material: string; microrganismo: string; perfil: string }
export interface DispositivoEvolucao { id: string; label: string; insertedAt?: string | null; removedAt?: string | null }

export interface DadosEvolucao {
  comorbidades: string[];
  hipoteses: string[];
  cidPrincipal: string;
  cidSecundario: string;
  dispositivos: DispositivoEvolucao[] | null; // null = nenhuma evolucao registrou dispositivos
  exames: string;
  culturas: CulturaEvolucao[];
  antimicrobianos: AntimicrobianoEvolucao[];
  /** Texto (subjetivo) da ultima evolucao de ROTINA (complementar so se nao houver rotina). */
  quadroEvolucao: string;
  /** Texto (subjetivo) da evolucao de admissao, se houver. */
  quadroAdmissao: string;
}

const DATA_RE = /\b(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/;
const SEM_ATB = /^(sem\b|n[aã]o\b|nenhum|aguarda)/i;

/** "Ceftriaxona DI: 23/10/2026 (Suspensa)" -> nome = linha inteira, inicio = data apos "DI". */
export function antimicrobianoDaLinha(linha: string): AntimicrobianoEvolucao | null {
  const l = linha.trim().replace(/\.$/, "");
  if (!l || SEM_ATB.test(l)) return null;
  const di = /\bD\.?I\.?\s*:?\s*(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/i.exec(l);
  return { nome: l, inicio: di ? di[1] : "", fim: "" };
}

/** "23/10 (Urocultura): Ausencia de crescimento" -> data 23/10, resto no microrganismo. */
export function culturaDaLinha(linha: string): CulturaEvolucao | null {
  const l = linha.trim();
  if (!l || /^checad[oa]\b/i.test(l) || /^sem (resultado|culturas?)\b/i.test(l)) return null;
  const m = /^(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s*[:\-–]?\s*/.exec(l);
  const data = m ? m[1] : (DATA_RE.exec(l)?.[1] ?? "");
  const resto = (m ? l.slice(m[0].length) : l).trim();
  const mat = /^\(([^)]+)\)\s*:?\s*/.exec(resto);
  return { data, material: mat ? mat[1].trim() : "", microrganismo: (mat ? resto.slice(mat[0].length) : resto).trim(), perfil: "" };
}

const cidCodigo = (v: unknown) => {
  const s = typeof v === "string" ? v.trim() : Array.isArray(v) && typeof v[0] === "string" ? String(v[0]).trim() : "";
  const m = /^([A-Z]\d{2}(?:\.\d{1,2})?)/i.exec(s);
  return m ? m[1].toUpperCase() : s.split(/\s[-–—]\s/)[0].trim();
};

const tipoDe = (s: Soap) => (typeof s.__evolution_type === "string" ? s.__evolution_type : typeof s.type === "string" ? s.type : "");
const ehAdmissao = (s: Soap) => s.__evolution_type === "admission" || s.type === "admission";
/** Vespertina, noturna e intercorrencia: registros curtos, complementares a rotina. */
export const ehComplementar = (s: Soap): boolean => ["intercurrence", "vespertina", "noturna"].includes(tipoDe(s));
const ehSuspensa = (s: Soap) => !!s.__suspended_at;

/**
 * Ordem de leitura (23/12/2026): a EVOLUCAO DE ROTINA e a fonte. Antes cada
 * campo vinha da evolucao mais recente de qualquer tipo: a vespertina/noturna/
 * intercorrencia (texto curto) passava na frente da rotina no campo Evolucao, e
 * os exames caiam no "objective" da ADMISSAO, que guarda antropometria e
 * sinais vitais (os exames da admissao ficam em internacoes.exames_relevantes).
 * Agora: suspensas fora; rotina e admissao primeiro (da mais recente para a mais
 * antiga); complementares so como ultimo recurso.
 */
export function ordenarFontes(soaps: Soap[]): Soap[] {
  const validas = soaps.filter((s) => s && typeof s === "object" && !ehSuspensa(s));
  return [...validas.filter((s) => !ehComplementar(s)), ...validas.filter(ehComplementar)];
}

/** `soaps`: evolucoes da internacao, da MAIS RECENTE para a mais antiga. */
export function extrairDaEvolucao(todas: Soap[]): DadosEvolucao {
  const soaps = ordenarFontes(todas);
  const comorbidades = primeiro(soaps, (s) => {
    const a = s.antecedentes;
    const arr = Array.isArray(a) ? a.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()) : parseDiagnosesText(htmlParaTexto(a));
    return arr.length ? arr : null;
  }) ?? [];

  const hipoteses = primeiro(soaps, (s) => {
    const txt = texto(s.__diagnostic_hypotheses);
    let arr = txt ? parseDiagnosesText(normalizeDiagnosisText(txt)) : [];
    if (!arr.length && Array.isArray(s.diagnosticHypotheses)) {
      arr = parseDiagnosesText((s.diagnosticHypotheses as unknown[]).filter((x) => typeof x === "string").join("\n"));
    }
    return arr.length ? arr : null;
  }) ?? [];

  const cidPrincipal = primeiro(soaps, (s) => (texto(s.__cid_primary) ? cidCodigo(s.__cid_primary) : null)) ?? "";
  const cidSecundario = primeiro(soaps, (s) => {
    const c = cidCodigo(s.__cid_secondary);
    return c ? c : null;
  }) ?? "";

  // Dispositivos: a evolucao mais recente que tem a lista (mesmo vazia = nenhum em uso).
  const dispositivos = primeiro(soaps, (s) => (Array.isArray(s.devices) ? (s.devices as DispositivoEvolucao[]).filter((d) => d && typeof d.label === "string") : null));

  // Exames: campo "Exames complementares" (objective) da evolucao — nunca o
  // objective da admissao (antropometria + SSVV admissionais).
  const exames = primeiro(soaps, (s) => (ehAdmissao(s) ? null : texto(htmlParaTexto(s.objective)))) ?? "";

  const culturas = primeiro(soaps, (s) => {
    const rows: CulturaEvolucao[] = [];
    for (const l of linhas(htmlParaTexto(s.culturesHtml))) {
      const c = culturaDaLinha(l);
      if (!c) continue;
      // Linha sem data nem material logo apos uma cultura = continuacao dela
      // (ex.: "Sensivel: amicacina, cefepima") -> vai para o perfil.
      const ant = rows[rows.length - 1];
      if (ant && !c.data && !c.material) { ant.perfil = ant.perfil ? `${ant.perfil}; ${c.microrganismo}` : c.microrganismo; continue; }
      rows.push(c);
    }
    return rows.length ? rows : null;
  }) ?? [];

  const antimicrobianos = primeiro(soaps, (s) => {
    const rows = linhas(htmlParaTexto(s.antibioticos)).map(antimicrobianoDaLinha).filter((x): x is AntimicrobianoEvolucao => !!x);
    return rows.length ? rows : null;
  }) ?? [];

  const quadroEvolucao = primeiro(soaps, (s) => (ehAdmissao(s) ? null : texto(htmlParaTexto(s.subjective)))) ?? "";
  const quadroAdmissao = primeiro(soaps, (s) => (ehAdmissao(s) ? texto(htmlParaTexto(s.subjective)) : null)) ?? "";

  return { comorbidades, hipoteses, cidPrincipal, cidSecundario, dispositivos, exames, culturas, antimicrobianos, quadroEvolucao, quadroAdmissao };
}

/**
 * HTML do campo Culturas da evolucao mais recente que o tenha, na mesma ordem de
 * extrairDaEvolucao (rotina antes de vespertina/noturna/intercorrencia, sem
 * suspensas). Para telas que exibem o texto como o medico escreveu.
 */
export function culturasHtmlDaEvolucao(todas: Soap[]): string {
  return primeiro(ordenarFontes(todas), (s) => (texto(htmlParaTexto(s.culturesHtml)) ? String(s.culturesHtml) : null)) ?? "";
}

/** Exames da evolucao (texto) -> itens de lista, uma linha por item. */
export function examesEmLinhas(exames: string): string[] {
  return linhas(exames);
}

/** Une ATB da prescricao com os da evolucao, sem repetir o mesmo farmaco (1a palavra). */
export function unirAntimicrobianos<T extends { nome: string }>(daPrescricao: T[], daEvolucao: T[]): T[] {
  const chave = (n: string) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z]+/).find((w) => w.length >= 4) ?? n.toLowerCase();
  const vistos = new Set(daPrescricao.map((x) => chave(x.nome)));
  return [...daPrescricao, ...daEvolucao.filter((x) => !vistos.has(chave(x.nome)))];
}
