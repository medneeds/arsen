/**
 * Previsao de alta confirmada na VALIDACAO da evolucao de rotina.
 *
 * Decisao clinica (Artur, 11/12/2026): em TODOS os setores a caixa pede as duas
 * previsoes — a alta do SETOR (UTI, UCI, Sala Laranja, enfermaria...) e a alta
 * HOSPITALAR —, so na evolucao de rotina.
 *
 * Colunas (sem mudanca de banco): internacoes.previsao_alta guarda a alta do
 * setor (antes rotulada "UTI/UCI"); internacoes.previsao_alta_hospitalar a alta
 * hospitalar. Puro, testavel via tsx: o chamador passa o codigo de setor ja
 * resolvido (resolveSectorCode) e o rotulo de exibicao.
 */

export type TipoSetorAlta = "uti" | "uci" | "sala_laranja" | "setor";

const UTI = new Set(["red", "yellow", "uti_01", "uti_02"]);
const UCI = new Set(["blue", "outside", "uci_01", "uci_02"]);

export function tipoSetorAlta(code: string | null | undefined, label?: string | null): TipoSetorAlta {
  const c = (code ?? "").trim().toLowerCase();
  if (UTI.has(c)) return "uti";
  if (UCI.has(c)) return "uci";
  if (c === "sala_laranja") return "sala_laranja";
  const l = (label ?? "").toUpperCase();
  if (/\bUTI\b/.test(l)) return "uti";
  if (/\bUCI\b/.test(l)) return "uci";
  if (l.includes("LARANJA")) return "sala_laranja";
  return "setor";
}

/** Rotulo do campo de alta do setor: "Alta da UTI 2", "Alta da UCI 1", "Alta da Sala Laranja", "Alta do setor (Neuro 01)". */
export function rotuloAltaSetor(code: string | null | undefined, label?: string | null): string {
  const t = tipoSetorAlta(code, label);
  const lab = (label ?? "").trim();
  if (t === "uti") return /\bUTI\b/i.test(lab) ? `Alta da ${lab}` : "Alta da UTI";
  if (t === "uci") return /\bUCI\b/i.test(lab) ? `Alta da ${lab}` : "Alta da UCI";
  if (t === "sala_laranja") return "Alta da Sala Laranja";
  return lab ? `Alta do setor (${lab})` : "Alta do setor";
}

/** Evolucao de rotina = nao e intercorrencia, vespertina, noturna nem admissao. */
export function ehEvolucaoDeRotina(tipo: unknown): boolean {
  const t = typeof tipo === "string" ? tipo : "";
  return !["intercurrence", "vespertina", "noturna", "admission"].includes(t);
}

/**
 * Normaliza a previsao gravada para ISO (yyyy-MM-dd). A coluna e texto e ja
 * recebeu os dois formatos (a admissao/evolucao gravam ISO; a edicao avancada
 * do mapa grava dd/MM/yyyy). Valor que nao e data valida volta vazio.
 */
export function isoDaPrevisao(v: string | null | undefined): string {
  const s = (v ?? "").trim();
  let y: number, m: number, d: number;
  let r = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (r) { y = +r[1]; m = +r[2]; d = +r[3]; }
  else if ((r = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s))) { d = +r[1]; m = +r[2]; y = +r[3]; }
  else return "";
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Data local de hoje + n dias, em ISO. */
export function hojeMaisDias(n: number, hoje: Date = new Date()): string {
  const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Avisos (nao bloqueiam): data no passado; alta hospitalar antes da alta do setor. */
export function avisosPrevisao(setor: string, hospitalar: string, hoje: Date = new Date()): string[] {
  const out: string[] = [];
  const h = hojeMaisDias(0, hoje);
  if (setor && setor < h) out.push("A alta do setor está no passado.");
  if (hospitalar && hospitalar < h) out.push("A alta hospitalar está no passado.");
  if (setor && hospitalar && hospitalar < setor) out.push("A alta hospitalar está antes da alta do setor.");
  return out;
}
