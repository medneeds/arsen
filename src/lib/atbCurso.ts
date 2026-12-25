/**
 * Curso de antimicrobiano — FONTE UNICA (Direcao Clinica, 14/12/2026).
 *
 * Antes cada tela tinha sua conta: a prescricao e a guia contavam o termino
 * como inicio + N - 1, a regulacao como inicio + N; o "hoje" vinha do relogio
 * do navegador; a reimpressao pelo historico saia com o D do dia da
 * reimpressao. E a Guia ATM sempre abria com inicio = hoje, de modo que
 * reescrever um ATB em curso (ajuste de dose: "suspenda e reescreva") zerava
 * a contagem para D1 — e a enfermagem passava a tratar como ATB NOVO
 * ("1a dose agora").
 *
 * Regras:
 *  - Datas civis em America/Fortaleza (UTC-3), formato YYYY-MM-DD.
 *  - D1 = dia do inicio. Dia N = (data de referencia - inicio) + 1.
 *  - Termino = ULTIMO dia de tratamento = inicio + duracao - 1
 *    (7 dias a partir de 22/11 terminam em 28/11).
 *  - Curso em andamento: o mesmo antimicrobiano ativo agora, ou visto pela
 *    ultima vez (suspenso / fora da prescricao) ha ate 48h. Represcrever
 *    dentro dessa janela CONTINUA o curso (mesmo inicio).
 *
 * Puro (sem Supabase/React), testavel via tsx.
 */
import { fortalezaLocal, fortalezaParts } from "./docPrefixes.ts";

const DIA_MS = 86_400_000;
export const JANELA_CONTINUIDADE_H = 48;

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Data civil (Fortaleza) de um instante, YYYY-MM-DD. */
export function dataCivil(d: Date = new Date()): string {
  const p = fortalezaParts(d);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** YYYY-MM-DD (ou ISO com hora) -> dias desde a epoca, sem fuso. null se invalida. */
function diaAbsoluto(s: string | null | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? "").trim());
  if (!m) return null;
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null; // 31/02 etc.
  return Math.round(t / DIA_MS);
}

function deDiaAbsoluto(n: number): string {
  const d = new Date(n * DIA_MS);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** Referencia: Date (convertida para a data civil de Fortaleza) ou YYYY-MM-DD. */
function refDia(ref: Date | string | undefined): number | null {
  if (ref === undefined) return diaAbsoluto(dataCivil(new Date()));
  if (ref instanceof Date) return Number.isNaN(ref.getTime()) ? null : diaAbsoluto(dataCivil(ref));
  return diaAbsoluto(ref);
}

/**
 * Dia de terapia (D1 = dia do inicio) na data de referencia (padrao: hoje).
 * Pode ser <= 0 quando o inicio esta no futuro — quem exibe decide o texto.
 */
export function diaDeTerapia(inicio: string | null | undefined, ref?: Date | string): number | null {
  const a = diaAbsoluto(inicio);
  const b = refDia(ref);
  if (a === null || b === null) return null;
  return b - a + 1;
}

/** Duracao planejada em dias (inteiro > 0) ou null. */
export function duracaoDias(v: unknown): number | null {
  const n = typeof v === "number" ? v : parseInt(String(v ?? "").trim(), 10);
  return Number.isFinite(n) && n > 0 && n < 1000 ? Math.floor(n) : null;
}

/** Ultimo dia de tratamento (YYYY-MM-DD): inicio + duracao - 1. */
export function dataTermino(inicio: string | null | undefined, duracao: unknown): string | null {
  const a = diaAbsoluto(inicio);
  const n = duracaoDias(duracao);
  if (a === null || n === null) return null;
  return deDiaAbsoluto(a + n - 1);
}

/** YYYY-MM-DD -> dd/mm/aaaa ("" se invalida). */
export function dataBR(iso: string | null | undefined): string {
  const a = diaAbsoluto(iso);
  if (a === null) return "";
  const s = deDiaAbsoluto(a);
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
}

/** "D3/7", "D3", "inicia 16/12" ou null. */
export function rotuloDia(inicio: string | null | undefined, duracao?: unknown, ref?: Date | string): string | null {
  const dia = diaDeTerapia(inicio, ref);
  if (dia === null) return null;
  if (dia < 1) return `inicia ${dataBR(inicio)}`;
  const n = duracaoDias(duracao);
  return n ? `D${dia}/${n}` : `D${dia}`;
}

// ── Identidade do antimicrobiano ────────────────────────────────────────────

const NAO_FARMACO = new Set([
  "de", "da", "do", "dos", "das", "com", "em", "para", "e",
  "mg", "mcg", "ui", "ml", "fr", "amp", "frasco", "frascos", "ampola", "ampolas",
  "injetavel", "inj", "oral", "comprimido", "comprimidos", "cp", "solucao", "suspensao",
  "pomada", "creme", "po", "liofilizado", "ev", "iv", "im", "vo", "sc",
]);

/**
 * Chave do antimicrobiano pelo NOME: componentes separados por "+" ou "/",
 * cada um com as palavras de farmaco (sem dose, forma ou letras soltas),
 * em ordem alfabetica. "Piperacilina + Tazobactam" = "Piperacilina/Tazobactam";
 * "Ampicilina" != "Ampicilina + Sulbactam"; "Polimixina B" = "Polimixina".
 */
export function chaveAntimicrobiano(nome: unknown): string {
  const s = String(nome ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/\([^)]*\)/g, " ");
  const comps = s.split(/[+/]/).map((c) =>
    c.replace(/[^a-z\s]/g, " ").split(/\s+/)
      .filter((w) => w.length >= 3 && !NAO_FARMACO.has(w))
      .join(" "),
  ).filter(Boolean);
  return [...new Set(comps)].sort().join("+");
}

// ── Curso em andamento (continuidade) ──────────────────────────────────────

export interface CursoAtb {
  chave: string;
  nome: string;
  inicio: string;
  duracao: string;
  sitio: string;
  /** Ultimo momento em que o ATB estava em uso (agora, se ativo). */
  vistoEm: Date;
  ativo: boolean;
}

interface ItemAtb {
  name?: unknown; category?: unknown; status?: unknown;
  atbStartDate?: unknown; atbPlannedDays?: unknown; atbInfectionSite?: unknown;
  suspendedAt?: unknown;
}

const dataValida = (v: unknown): Date | null => {
  if (typeof v !== "string" && !(v instanceof Date)) return null;
  const d = new Date(v as string);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * Momento da suspensao. A tela grava "dd/MM HH:mm" (hora de Fortaleza, sem
 * ano); aceita tambem ISO. O ano e o que deixa a data no passado em relacao
 * a `ref` (a prescricao onde o item aparece).
 */
export function momentoSuspensao(v: unknown, ref: Date): Date | null {
  const s = String(v ?? "").trim();
  const m = /^(\d{2})\/(\d{2})\s+(\d{2}):(\d{2})$/.exec(s);
  if (m) {
    const [dia, mes, h, min] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31 || h > 23 || min > 59) return null;
    const ano = fortalezaParts(ref).year;
    let d = fortalezaLocal(ano, mes, dia, h, min);
    if (d.getTime() > ref.getTime() + DIA_MS) d = fortalezaLocal(ano - 1, mes, dia, h, min);
    return d;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return dataValida(s);
  return null;
}

/**
 * Cursos de antimicrobiano em andamento na internacao, um por farmaco
 * (o visto mais recentemente).
 *  - `atuais`: itens da prescricao aberta na tela (ativo = em uso agora;
 *    suspenso = visto em suspendedAt).
 *  - `anteriores`: prescricoes gravadas, qualquer ordem. Na mais recente, item
 *    ativo conta como em uso agora (segue vigente ate ser substituida); nas
 *    demais, ate a criacao da prescricao seguinte.
 * So entra o que foi visto ha ate 48h e tem data de inicio valida.
 */
export function cursosAtbEmAndamento(
  atuais: unknown[],
  anteriores: Array<{ criadoEm: string | Date; itens: unknown }>,
  agora: Date = new Date(),
): CursoAtb[] {
  const limite = agora.getTime() - JANELA_CONTINUIDADE_H * 3_600_000;
  const melhores = new Map<string, CursoAtb>();
  const considerar = (raw: unknown, vistoAtivo: Date) => {
    const it = (raw ?? {}) as ItemAtb;
    if (it.category !== "antimicrobial") return;
    const inicio = String(it.atbStartDate ?? "").trim();
    if (diaAbsoluto(inicio) === null) return;
    const chave = chaveAntimicrobiano(it.name);
    if (!chave) return;
    const status = String(it.status ?? "active");
    if (status !== "active" && status !== "suspended") return;
    const ativo = status === "active";
    const suspensoEm = ativo ? null : momentoSuspensao(it.suspendedAt, vistoAtivo);
    const vistoEm = suspensoEm && suspensoEm.getTime() < vistoAtivo.getTime() ? suspensoEm : vistoAtivo;
    if (vistoEm.getTime() < limite) return;
    const atual = melhores.get(chave);
    // Empate: vence o processado depois (prescricao mais nova; a tela por ultimo).
    if (atual && atual.vistoEm.getTime() > vistoEm.getTime()) return;
    melhores.set(chave, {
      chave, nome: String(it.name ?? ""), inicio,
      duracao: String(it.atbPlannedDays ?? "").trim(),
      sitio: String(it.atbInfectionSite ?? "").trim(),
      vistoEm, ativo,
    });
  };

  const ordenadas = anteriores
    .map((p) => ({ em: dataValida(p.criadoEm), itens: Array.isArray(p.itens) ? p.itens : [] }))
    .filter((p): p is { em: Date; itens: unknown[] } => !!p.em)
    .sort((a, b) => b.em.getTime() - a.em.getTime());
  for (let idx = ordenadas.length - 1; idx >= 0; idx--) {
    const ateQuando = idx === 0 ? agora : ordenadas[idx - 1].em;
    for (const raw of ordenadas[idx].itens) considerar(raw, ateQuando);
  }
  for (const raw of Array.isArray(atuais) ? atuais : []) considerar(raw, agora);
  return [...melhores.values()];
}

/** Curso em andamento do mesmo antimicrobiano (pelo nome), ou null. */
export function cursoDoAntimicrobiano(cursos: CursoAtb[], nome: unknown): CursoAtb | null {
  const chave = chaveAntimicrobiano(nome);
  if (!chave) return null;
  return cursos.find((c) => c.chave === chave) ?? null;
}

// ── Entrada da Guia ATM ─────────────────────────────────────────────────────

export interface EntradaContinuidade {
  medication: string;
  startDate: string;
  plannedDuration: string;
  infectionSite: string;
  /** Inicio herdado de um curso em andamento (banner "Continuacao"). */
  cursoContinuado?: string;
  /** O medico decidiu o inicio (novo curso D1 ou data digitada): nao automatizar. */
  inicioDecidido?: boolean;
}

/**
 * Aplica a continuidade a uma entrada da guia. Sem decisao manual do medico:
 *  - farmaco com curso em andamento -> herda inicio (e duracao/sitio vazios);
 *  - trocou para farmaco sem curso apos ter herdado -> volta a hoje (D1).
 * Retorna a mesma referencia quando nada muda.
 */
export function aplicarContinuidade<T extends EntradaContinuidade>(e: T, cursos: CursoAtb[], hoje: string): T {
  if (e.inicioDecidido) return e;
  const c = cursoDoAntimicrobiano(cursos, e.medication);
  if (c) {
    if (e.cursoContinuado === c.inicio && e.startDate === c.inicio) return e;
    return {
      ...e,
      startDate: c.inicio,
      plannedDuration: e.plannedDuration || c.duracao,
      infectionSite: e.infectionSite || c.sitio,
      cursoContinuado: c.inicio,
    };
  }
  if (e.cursoContinuado) {
    return { ...e, startDate: hoje, cursoContinuado: undefined };
  }
  return e;
}

// ── Evolucao: "Antibioticos em curso" a partir da prescricao ────────────────

interface ItemPrescrito extends ItemAtb {
  dose?: unknown; doseValue?: unknown; doseUnit?: unknown;
  posology?: unknown; route?: unknown;
}

const txt = (v: unknown) => String(v ?? "").trim();

/**
 * Uma linha por antimicrobiano ATIVO da prescricao, com o D calculado na data
 * de referencia: "Meropenem 1g 8/8h EV (D5/7, inicio 10/12/2026, termino 16/12/2026)".
 * Substitui o "(D3)" digitado a mao, que envelhecia a cada evolucao duplicada.
 */
export function linhasAntibioticosEmCurso(itens: unknown, ref?: Date | string): string[] {
  if (!Array.isArray(itens)) return [];
  const linhas: string[] = [];
  for (const raw of itens) {
    const it = (raw ?? {}) as ItemPrescrito;
    if (it.category !== "antimicrobial") continue;
    if (txt(it.status || "active") !== "active") continue;
    const nome = txt(it.name);
    if (!nome) continue;
    const total = [txt(it.doseValue), txt(it.doseUnit)].filter(Boolean).join(" ");
    const dose = txt(it.doseValue) ? total : txt(it.dose);
    const desc = [nome, dose, txt(it.posology), txt(it.route)].filter((p) => p && p !== "-").join(" ");
    const inicio = txt(it.atbStartDate);
    const extra: string[] = [];
    const rot = rotuloDia(inicio, it.atbPlannedDays, ref);
    if (rot) extra.push(rot);
    if (dataBR(inicio)) extra.push(`início ${dataBR(inicio)}`);
    const fim = dataTermino(inicio, it.atbPlannedDays);
    if (fim) extra.push(`término ${dataBR(fim)}`);
    if (!extra.length) extra.push("início não registrado");
    linhas.push(`${desc} (${extra.join(", ")})`);
  }
  return linhas;
}

/**
 * Curso continuado que ja passou da duracao prevista: a reescrita e uma
 * PRORROGACAO e exige nova duracao total (>= D de hoje). Retorna o D de hoje
 * quando a duracao informada ainda nao cobre o dia atual; senao null.
 */
export function prorrogacaoPendente(
  e: Pick<EntradaContinuidade, "startDate" | "plannedDuration" | "cursoContinuado">,
  ref?: Date | string,
): number | null {
  if (!e.cursoContinuado) return null;
  const dia = diaDeTerapia(e.startDate, ref);
  const n = duracaoDias(e.plannedDuration);
  if (dia === null || n === null) return null;
  return dia > n ? dia : null;
}

// ── Fim do esquema (Direcao Clinica, 25/12/2026) ────────────────────────────
//
// Regra: nenhum antimicrobiano continua depois do ultimo dia previsto sem
// decisao explicita do medico (Estender, com nova duracao e justificativa, ou
// Encerrar). A situacao segue o DIA CLINICO (05h -> 05h): de madrugada vale a
// prescricao do dia anterior, entao o esquema nao vira "concluido" a meia-noite.

/** Hora em que vira o dia clinico (mesma fronteira da renovacao da prescricao). */
export const HORA_VIRADA_DIA_CLINICO = 5;

/** Dia clinico (YYYY-MM-DD) de um instante: antes das 05h ainda e o dia anterior. */
export function diaClinico(d: Date = new Date()): string {
  return dataCivil(new Date(d.getTime() - HORA_VIRADA_DIA_CLINICO * 3_600_000));
}

export type SituacaoEsquema =
  | "sem_inicio" // sem data de inicio valida
  | "nao_iniciado" // inicio no futuro
  | "sem_duracao" // em curso sem duracao prevista
  | "em_curso" // D <= N-2
  | "penultimo" // D = N-1: termina amanha
  | "ultimo" // D = N: ultimo dia
  | "concluido"; // D > N: aguarda Estender ou Encerrar

export interface EsquemaAtb {
  situacao: SituacaoEsquema;
  /** Dia de terapia no dia clinico de referencia. */
  dia: number | null;
  /** Duracao prevista. */
  total: number | null;
  /** Ultimo dia (YYYY-MM-DD). */
  termino: string | null;
}

/**
 * Situacao do esquema no dia clinico de `ref` (padrao: agora). Fonte unica do
 * selo do card, do bloqueio da validacao e dos avisos.
 */
export function situacaoEsquemaAtb(
  item: { atbStartDate?: unknown; atbPlannedDays?: unknown } | null | undefined,
  ref: Date = new Date(),
): EsquemaAtb {
  const inicio = typeof item?.atbStartDate === "string" ? item.atbStartDate : null;
  const total = duracaoDias(item?.atbPlannedDays);
  const dia = diaDeTerapia(inicio, diaClinico(ref));
  const termino = dataTermino(inicio, total);
  if (dia === null) return { situacao: "sem_inicio", dia: null, total, termino };
  if (dia < 1) return { situacao: "nao_iniciado", dia, total, termino };
  if (total === null) return { situacao: "sem_duracao", dia, total, termino };
  const situacao: SituacaoEsquema = dia > total ? "concluido" : dia === total ? "ultimo" : dia === total - 1 ? "penultimo" : "em_curso";
  return { situacao, dia, total, termino };
}

/** Antimicrobiano ativo que exige decisao antes de validar (passou do ultimo dia). */
export function exigeDecisaoEsquema(
  item: { category?: unknown; status?: unknown; atbStartDate?: unknown; atbPlannedDays?: unknown },
  ref: Date = new Date(),
): boolean {
  return item.category === "antimicrobial" && item.status === "active" && situacaoEsquemaAtb(item, ref).situacao === "concluido";
}

/** Texto curto da situacao para selo/aviso; null quando nao ha o que sinalizar. */
export function rotuloSituacaoEsquema(e: EsquemaAtb): string | null {
  switch (e.situacao) {
    case "penultimo": return `Termina amanhã (${dataBR(e.termino).slice(0, 5)})`;
    case "ultimo": return "ÚLTIMO DIA — não será renovado amanhã sem extensão";
    case "concluido": return `Esquema concluído em ${dataBR(e.termino).slice(0, 5)} — estender ou encerrar`;
    case "sem_duracao": return "Duração não definida";
    default: return null;
  }
}

/** Motivo gravado ao encerrar pelo fim do esquema. */
export function motivoEncerramentoEsquema(e: EsquemaAtb): string {
  return `Esquema concluído${e.total ? ` (${e.total} dias${e.termino ? `, último dia ${dataBR(e.termino)}` : ""})` : ""} — encerrado pelo médico`;
}

/**
 * Formulario de extensao no fim do esquema: nova duracao TOTAL maior que a
 * atual e que cubra hoje; justificativa obrigatoria. null = valido.
 */
export function erroExtensaoEsquema(e: EsquemaAtb, dias: string, justificativa: string): string | null {
  const n = Number(dias);
  if (!dias.trim() || !Number.isInteger(n) || n < 1 || n > 90) return "Informe a nova duração total (1 a 90 dias).";
  if (e.total != null && n <= e.total) return `A nova duração deve ser maior que ${e.total} dias.`;
  if (e.dia != null && n < e.dia) return `A nova duração deve cobrir hoje (D${e.dia}).`;
  if (justificativa.trim().length < 5) return "Escreva a justificativa clínica da extensão.";
  return null;
}

// ── Alertas do paciente (cockpit / cabecalho), 25/12/2026 ──────────────────

export interface AlertaEsquemaAtb {
  nome: string;
  esquema: EsquemaAtb;
  /** "critico" = concluido ou ultimo dia; "atencao" = penultimo ou sem duracao. */
  nivel: "critico" | "atencao";
  texto: string;
}

const ORDEM_SITUACAO: Partial<Record<SituacaoEsquema, number>> = { concluido: 0, ultimo: 1, penultimo: 2, sem_duracao: 3 };

/**
 * Antimicrobianos ATIVOS da prescricao em vigor que pedem atencao, do mais
 * grave ao menos grave: concluido (aguarda decisao), ultimo dia, termina
 * amanha, duracao nao definida. Mesma regra do card da prescricao.
 */
export function alertasEsquemaAtb(itens: unknown, ref: Date = new Date()): AlertaEsquemaAtb[] {
  if (!Array.isArray(itens)) return [];
  const out: AlertaEsquemaAtb[] = [];
  for (const raw of itens) {
    const it = (raw ?? {}) as { category?: unknown; status?: unknown; name?: unknown; atbStartDate?: unknown; atbPlannedDays?: unknown };
    if (it.category !== "antimicrobial" || it.status === "suspended") continue;
    const esquema = situacaoEsquemaAtb(it, ref);
    if (ORDEM_SITUACAO[esquema.situacao] === undefined) continue;
    const nome = typeof it.name === "string" && it.name.trim() ? it.name.trim() : "Antimicrobiano";
    const d = esquema.dia != null ? `D${esquema.dia}${esquema.total ? `/${esquema.total}` : ""}` : "";
    const texto =
      esquema.situacao === "concluido" ? `esquema concluído em ${dataBR(esquema.termino).slice(0, 5)} — aguarda decisão (estender ou encerrar)`
      : esquema.situacao === "ultimo" ? `ÚLTIMO DIA (${d}) — não renova amanhã sem extensão`
      : esquema.situacao === "penultimo" ? `termina amanhã (${d})`
      : `duração não definida (${d})`;
    out.push({ nome, esquema, nivel: esquema.situacao === "concluido" || esquema.situacao === "ultimo" ? "critico" : "atencao", texto });
  }
  return out.sort((a, b) => (ORDEM_SITUACAO[a.esquema.situacao] ?? 9) - (ORDEM_SITUACAO[b.esquema.situacao] ?? 9) || a.nome.localeCompare(b.nome, "pt-BR"));
}
