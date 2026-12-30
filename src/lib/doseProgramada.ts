/**
 * Dose PROGRAMADA: itens que nao sao dados todo dia (Direcao Clinica, 30/12/2026).
 *
 *  - "48/48h", "72/72h", "1x/semana": a cada N dias, contados da data da 1a dose;
 *  - "Semanas alternadas": semana sim, semana nao, nos dias da semana marcados
 *    (semana de domingo a sabado; a semana da 1a dose e "semana sim");
 *  - "Datas programadas": exatamente as datas que o medico marcou.
 *
 * A programacao fica DENTRO do item da prescricao (campo `programacao`), sem
 * mudanca de banco; a renovacao das 05h copia o item inteiro, entao ela persiste
 * no dia seguinte. O dia de referencia e o DIA CLINICO (05h -> 05h), o mesmo da
 * renovacao da prescricao.
 *
 * Sem data de 1a dose (itens antigos em 48/48h, 72/72h, 1x/semana) o item NAO
 * ganha horario: o aprazamento pede "defina a data da 1a dose" (decisao do
 * Artur, 30/12/2026). Antes disso esses itens eram aprazados TODO dia.
 *
 * Puro (sem Supabase/React), testavel via tsx.
 */
import { diaClinico } from "./atbCurso.ts";

export const POSOLOGIA_SEMANAS_ALTERNADAS = "Semanas alternadas";
export const POSOLOGIA_DATAS_PROGRAMADAS = "Datas programadas";

export interface ProgramacaoDose {
  /** YYYY-MM-DD: data da 1a dose (a cada N dias e semanas alternadas). */
  inicio?: string;
  /** 0 = domingo ... 6 = sabado (semanas alternadas). */
  diasSemana?: number[];
  /** YYYY-MM-DD: datas exatas (datas programadas). */
  datas?: string[];
}

export type ModoProgramado =
  | { modo: "a_cada"; dias: number }
  | { modo: "semanas_alternadas" }
  | { modo: "datas" };

export type SituacaoProgramada = "dose_hoje" | "sem_dose_hoje" | "sem_programacao" | "encerrada";

export interface EstadoProgramado {
  situacao: SituacaoProgramada;
  /** dia clinico avaliado (YYYY-MM-DD) */
  dia: string;
  /** proxima data de dose DEPOIS do dia avaliado; null quando nao ha */
  proxima: string | null;
  /** o que falta preencher (situacao sem_programacao) */
  pendencia: string | null;
}

export const DIAS_SEMANA_CURTO = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;

const DIA_MS = 86_400_000;
const RE_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;

function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/** Data YYYY-MM-DD valida (inclusive o dia existir no mes) -> ms UTC; senao null. */
function msData(s: unknown): number | null {
  if (typeof s !== "string") return null;
  const m = RE_DATA.exec(s.trim());
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return t;
}

function deMs(t: number): string {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function somarDias(dia: string, n: number): string {
  const t = msData(dia);
  if (t == null) return dia;
  return deMs(t + n * DIA_MS);
}

function diaDaSemana(t: number): number {
  return new Date(t).getUTCDay();
}

/** "2027-01-06" -> "06/01"; com ano -> "06/01/2027". */
export function dataCurta(dia: string | null | undefined, comAno = false): string {
  const t = msData(dia);
  if (t == null) return "";
  const [y, m, d] = deMs(t).split("-");
  return comAno ? `${d}/${m}/${y}` : `${d}/${m}`;
}

/** Qual programacao a posologia pede; null quando a posologia e diaria (ou outra). */
export function modoProgramado(posology: string | null | undefined): ModoProgramado | null {
  const p = semAcento(posology ?? "");
  if (!p) return null;
  if (p === "semanas alternadas") return { modo: "semanas_alternadas" };
  if (p === "datas programadas") return { modo: "datas" };
  if (p === "1x/semana") return { modo: "a_cada", dias: 7 };
  const m = /^(\d{2,3})\s*\/\s*(\d{2,3})\s*h$/.exec(p);
  if (m && m[1] === m[2]) {
    const h = Number(m[1]);
    if (h >= 48 && h % 24 === 0) return { modo: "a_cada", dias: h / 24 };
  }
  return null;
}

/** Limpa a programacao: datas validas, unicas e em ordem; dias da semana 0-6 unicos. */
export function normalizarProgramacao(prog: unknown): ProgramacaoDose {
  const p = (prog && typeof prog === "object" ? prog : {}) as Record<string, unknown>;
  const out: ProgramacaoDose = {};
  const ini = msData(p.inicio);
  if (ini != null) out.inicio = deMs(ini);
  if (Array.isArray(p.diasSemana)) {
    const ds = [...new Set(p.diasSemana.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b);
    if (ds.length) out.diasSemana = ds;
  }
  if (Array.isArray(p.datas)) {
    const ts = [...new Set(p.datas.map(msData).filter((t): t is number => t != null))].sort((a, b) => a - b);
    if (ts.length) out.datas = ts.map(deMs);
  }
  return out;
}

/**
 * Situacao do item programado no dia clinico `dia` (YYYY-MM-DD).
 * null quando a posologia nao e programada (item diario segue como sempre).
 */
export function estadoProgramado(posology: string | null | undefined, programacao: unknown, dia: string): EstadoProgramado | null {
  const modo = modoProgramado(posology);
  if (!modo) return null;
  const hoje = msData(dia);
  if (hoje == null) return null;
  const prog = normalizarProgramacao(programacao);
  const pend = (pendencia: string): EstadoProgramado => ({ situacao: "sem_programacao", dia, proxima: null, pendencia });

  if (modo.modo === "datas") {
    const datas = (prog.datas ?? []).map((d) => msData(d) as number);
    if (!datas.length) return pend("selecione as datas programadas");
    const proxima = datas.find((t) => t > hoje);
    if (datas.includes(hoje)) return { situacao: "dose_hoje", dia, proxima: proxima != null ? deMs(proxima) : null, pendencia: null };
    if (proxima != null) return { situacao: "sem_dose_hoje", dia, proxima: deMs(proxima), pendencia: null };
    return { situacao: "encerrada", dia, proxima: null, pendencia: null };
  }

  const ini = msData(prog.inicio);
  if (ini == null) return pend("defina a data da 1ª dose");

  if (modo.modo === "a_cada") {
    const n = modo.dias;
    if (hoje < ini) return { situacao: "sem_dose_hoje", dia, proxima: deMs(ini), pendencia: null };
    const resto = Math.round((hoje - ini) / DIA_MS) % n;
    if (resto === 0) return { situacao: "dose_hoje", dia, proxima: deMs(hoje + n * DIA_MS), pendencia: null };
    return { situacao: "sem_dose_hoje", dia, proxima: deMs(hoje + (n - resto) * DIA_MS), pendencia: null };
  }

  // semanas alternadas
  const dias = prog.diasSemana?.length ? prog.diasSemana : [diaDaSemana(ini)];
  const semana0 = ini - diaDaSemana(ini) * DIA_MS; // domingo da semana da 1a dose
  const ativo = (t: number) => {
    if (t < ini) return false;
    const semana = Math.floor(Math.round((t - semana0) / DIA_MS) / 7);
    return semana % 2 === 0 && dias.includes(diaDaSemana(t));
  };
  let proxima: string | null = null;
  for (let k = 1; k <= 21; k++) {
    const t = Math.max(hoje, ini - DIA_MS) + k * DIA_MS;
    if (ativo(t)) { proxima = deMs(t); break; }
  }
  if (ativo(hoje)) return { situacao: "dose_hoje", dia, proxima, pendencia: null };
  return { situacao: "sem_dose_hoje", dia, proxima, pendencia: null };
}

/** Situacao no dia clinico de `agora` (05h -> 05h). */
export function estadoProgramadoAgora(posology: string | null | undefined, programacao: unknown, agora: Date): EstadoProgramado | null {
  return estadoProgramado(posology, programacao, diaClinico(agora));
}

/** Rotulo curto da situacao: card, aprazamento e impresso. */
export function rotuloSituacao(e: EstadoProgramado | null): string {
  if (!e) return "";
  switch (e.situacao) {
    case "dose_hoje":
      return `Dose programada hoje (${dataCurta(e.dia)})${e.proxima ? ` · próxima ${dataCurta(e.proxima)}` : " · última data programada"}`;
    case "sem_dose_hoje":
      return `Sem dose hoje · próxima ${dataCurta(e.proxima)}`;
    case "encerrada":
      return "Programação encerrada: nenhuma data futura";
    default:
      return `Programação pendente: ${e.pendencia}`;
  }
}

/** Descricao da programacao em si (o que o medico marcou), para o impresso. */
export function descricaoProgramacao(posology: string | null | undefined, programacao: unknown): string {
  const modo = modoProgramado(posology);
  if (!modo) return "";
  const prog = normalizarProgramacao(programacao);
  if (modo.modo === "datas") {
    return prog.datas?.length ? `datas: ${prog.datas.map((d) => dataCurta(d)).join(", ")}` : "";
  }
  if (!prog.inicio) return "";
  if (modo.modo === "a_cada") return `1ª dose ${dataCurta(prog.inicio, true)}`;
  const t = msData(prog.inicio) as number;
  const dias = prog.diasSemana?.length ? prog.diasSemana : [diaDaSemana(t)];
  return `${dias.map((d) => DIAS_SEMANA_CURTO[d]).join(", ")} · semana da 1ª dose ${dataCurta(prog.inicio, true)}`;
}

/**
 * Programacao ao trocar a posologia no card:
 *  - posologia diaria (8/8h...): a programacao sai do item (undefined);
 *  - a cada N dias / semanas alternadas sem 1a dose: a 1a dose nasce no dia
 *    clinico de hoje (o medico ajusta); semanas alternadas marca o dia da semana dela;
 *  - datas programadas: as datas ja marcadas ficam; sem nenhuma, o item fica
 *    pendente ate o medico marcar (nao se presume data).
 * Itens antigos que NAO tem a posologia trocada nao passam por aqui: seguem
 * pendentes ("defina a data da 1a dose").
 */
export function programacaoAoTrocarPosologia(posNova: string | null | undefined, programacao: unknown, agora: Date): ProgramacaoDose | undefined {
  const modo = modoProgramado(posNova);
  if (!modo) return undefined;
  const prog = normalizarProgramacao(programacao);
  if (modo.modo === "datas") return { ...(prog.datas ? { datas: prog.datas } : {}) };
  const inicio = prog.inicio ?? diaClinico(agora);
  if (modo.modo === "a_cada") return { inicio };
  return { inicio, diasSemana: prog.diasSemana?.length ? prog.diasSemana : [diaDaSemana(msData(inicio) as number)] };
}

/** Alterna uma data (YYYY-MM-DD) na lista de datas programadas. */
export function alternarData(programacao: unknown, dia: string): ProgramacaoDose {
  const prog = normalizarProgramacao(programacao);
  if (msData(dia) == null) return prog;
  const datas = prog.datas ?? [];
  const nova = datas.includes(dia) ? datas.filter((d) => d !== dia) : [...datas, dia];
  return normalizarProgramacao({ ...prog, datas: nova });
}
