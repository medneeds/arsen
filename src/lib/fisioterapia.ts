/**
 * Fisioterapia (C4/ARS-08) — regras puras do mapa do turno, evolucao com
 * procedimento SIGTAP e bundle PAV. Sem I/O; testado em src/tests/fisioterapia.test.ts.
 *
 * Fontes (o que "chega pronto"): sinais vitais (FC, PA, FR, SpO2), prescricao
 * (DVA, sedativos), evolucao medica (dispositivos IOT/TQT com data -> dias de
 * VM via devicesActive). A fisioterapeuta registra so o que e exame dela.
 */
import { fortalezaParts } from "./docPrefixes.ts";
import { VIA_AEREA_VM, calendarDays, getActiveDevices, ventilationStart, type Dispositivo } from "./devicesActive.ts";

// ── Turnos ───────────────────────────────────────────────────────────────────
export type TurnoFisio = "M" | "T" | "N";
export const TURNOS_FISIO: { key: TurnoFisio; label: string; faixa: string }[] = [
  { key: "M", label: "Manhã", faixa: "07h–13h" },
  { key: "T", label: "Tarde", faixa: "13h–19h" },
  { key: "N", label: "Noite", faixa: "19h–07h" },
];
export const rotuloTurno = (t: string | null | undefined) => TURNOS_FISIO.find((x) => x.key === t)?.label ?? "—";

const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Turno e dia do turno (noite depois da meia-noite pertence ao dia anterior), fuso de Sao Luis. */
export function turnoDe(ref: Date): { turno: TurnoFisio; data: string } {
  const p = fortalezaParts(ref);
  const h = p.hour;
  if (h >= 7 && h < 13) return { turno: "M", data: ymd(p.year, p.month, p.day) };
  if (h >= 13 && h < 19) return { turno: "T", data: ymd(p.year, p.month, p.day) };
  if (h >= 19) return { turno: "N", data: ymd(p.year, p.month, p.day) };
  const ontem = new Date(Date.UTC(p.year, p.month - 1, p.day) - 86_400_000);
  return { turno: "N", data: ymd(ontem.getUTCFullYear(), ontem.getUTCMonth() + 1, ontem.getUTCDate()) };
}

// ── Opcoes clicaveis (prancheta 5) ───────────────────────────────────────────
export const SUPORTE_O2 = ["AA", "O₂ CN", "MNB", "Venturi", "VNI", "VM"] as const;
export const PADRAO_VENT = ["Torácico", "Abdominal", "Toracoabdominal"] as const;
export const SECRECAO = ["Ausente", "Pouca", "Moderada", "Abundante"] as const;
export const ASPECTO_SECRECAO = ["Fluida", "Espessa", "Mucoide", "Mucopurulenta", "Purulenta", "Sanguinolenta"] as const;
export const MODOS_VM = ["PCV", "VCV", "PSV", "SIMV"] as const;
export const RASS = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4] as const;
export const MRC = ["Não avaliável", "0", "1", "2", "3", "4", "5"] as const;
export const CONDUTAS_VIA_AEREA = ["Troca de filtro HME", "Troca de fixação", "Troca do Stericath", "Aspiração traqueal", "Aspiração de VAS"] as const;
export const CONDUTAS_DESMAME = ["TRE em autonomia", "TRE em tubo T", "VNI pós-extubação", "Extubação"] as const;
export const CONDUTAS_CINESIO = [
  "Mobilização passiva", "Mobilização ativa", "Fortalecimento", "Alongamentos", "SBL (sedestação beira-leito)",
  "SFL (sedestação fora do leito)", "Ortostatismo", "Deambulação", "Posicionamento funcional",
] as const;

/** Parametros do ventilador, na ordem do impresso. */
export const PARAMETROS_VM: { key: keyof ParametrosVM; label: string; unidade?: string }[] = [
  { key: "vc", label: "VC", unidade: "mL" }, { key: "pinsp", label: "Pinsp" }, { key: "ps", label: "PS" },
  { key: "peep", label: "PEEP" }, { key: "fr", label: "FR" }, { key: "fio2", label: "FiO₂", unidade: "%" },
  { key: "pplato", label: "Pplatô" }, { key: "vmin", label: "Vmin", unidade: "L" }, { key: "cuff", label: "Cuff", unidade: "cmH₂O" },
  { key: "rima", label: "Rima", unidade: "cm" },
];
export interface ParametrosVM {
  vc?: number | null; pinsp?: number | null; ps?: number | null; peep?: number | null; fr?: number | null; fio2?: number | null;
  pplato?: number | null; vmin?: number | null; cuff?: number | null; rima?: number | null;
}

// ── Calculos ─────────────────────────────────────────────────────────────────
const ok = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Driving pressure = Pplato − PEEP; complacencia estatica = VC / DP. So com os dois lados. */
export function mecanicaVentilatoria(p: ParametrosVM): { drivingPressure: number | null; complacencia: number | null } {
  const dp = ok(p.pplato) && ok(p.peep) && p.pplato >= p.peep ? r1(p.pplato - p.peep) : null;
  const c = dp && ok(p.vc) && dp > 0 ? Math.round(p.vc / dp) : null;
  return { drivingPressure: dp, complacencia: c };
}

/** P/F = PaO2 / FiO2 (FiO2 em %, 21–100). */
export function relacaoPF(pao2: number | null | undefined, fio2Pct: number | null | undefined): number | null {
  if (!ok(pao2) || !ok(fio2Pct) || fio2Pct < 21 || fio2Pct > 100 || pao2 <= 0) return null;
  return Math.round(pao2 / (fio2Pct / 100));
}

export const RASS_ALVO_PADRAO = { min: -2, max: 0 };
export function rassNoAlvo(rass: number | null | undefined, alvo = RASS_ALVO_PADRAO): boolean | null {
  if (!ok(rass)) return null;
  return rass >= alvo.min && rass <= alvo.max;
}

export const cuffAdequado = (cuff: number | null | undefined): boolean | null => (ok(cuff) ? cuff >= 25 && cuff <= 30 : null);

// ── Dispositivos e dias de VM (fonte: evolucao medica, soap.devices) ─────────
export interface DeviceSoap { id?: string; catalogId?: string; label?: string; insertedAt?: string; removedAt?: string; detail?: string }

/** Le "DD/MM/AAAA" ou ISO como meio-dia de Sao Luis (evita virar o dia por fuso). */
export function parseDataDispositivo(s: string | null | undefined): Date | null {
  const t = String(s ?? "").trim();
  if (!t) return null;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(t);
  if (br) return new Date(`${br[3]}-${br[2]}-${br[1]}T12:00:00-03:00`);
  const iso = /^(\d{4})-(\d{2})-(\d{2})(T.*)?$/.exec(t);
  if (iso) return iso[4] ? new Date(t) : new Date(`${iso[1]}-${iso[2]}-${iso[3]}T12:00:00-03:00`);
  return null;
}

export function dispositivosDaEvolucao(devices: unknown): Dispositivo[] {
  if (!Array.isArray(devices)) return [];
  const out: Dispositivo[] = [];
  devices.forEach((raw, i) => {
    const d = (raw ?? {}) as DeviceSoap;
    const tipo = String(d.catalogId ?? d.id ?? "").toLowerCase();
    const ins = parseDataDispositivo(d.insertedAt);
    if (!tipo || !ins) return;
    out.push({ id: `${tipo}-${i}`, tipo, insertedAt: ins, removedAt: parseDataDispositivo(d.removedAt), detalhe: d.detail ?? null });
  });
  return out;
}

export interface ViaAerea { tipo: "IOT" | "TQT" | null; desde: Date | null; diasVaa: number | null; inicioVm: Date | null; diasVm: number | null }

/** Via aerea vigente e dias (D0 = dia da insercao, igual ao impresso). */
export function viaAerea(lista: Dispositivo[], at: Date): ViaAerea {
  const ativos = getActiveDevices(lista, at).filter((d) => VIA_AEREA_VM.includes(d.tipo));
  const atual = ativos[ativos.length - 1];
  if (!atual) return { tipo: null, desde: null, diasVaa: null, inicioVm: null, diasVm: null };
  const ini = ventilationStart(lista, at);
  return {
    tipo: atual.tipo === "tqt" ? "TQT" : "IOT", desde: atual.insertedAt, diasVaa: calendarDays(atual.insertedAt, at),
    inicioVm: ini, diasVm: ini ? calendarDays(ini, at) : null,
  };
}

// ── Prescricao: DVA e sedativos ──────────────────────────────────────────────
export const DVA_RE = /noradrenalina|norepinefrina|dobutamina|vasopressina|adrenalina|epinefrina|dopamina|milrinona/i;
export const SEDATIVO_RE = /fentanil|fentanila|midazolam|propofol|dexmedetomidina|precedex|cetamina|escetamina|remifentanil|morfina cont/i;

export interface ItemPrescricao { name?: unknown; status?: unknown; category?: unknown; dose?: unknown; infusionRate?: unknown }

/** Nome curto (primeiras palavras) dos itens ativos que casam com o padrao. */
export function drogasDaPrescricao(itens: unknown, re: RegExp): string[] {
  if (!Array.isArray(itens)) return [];
  const nomes = (itens as ItemPrescricao[])
    .filter((x) => x && x.status !== "suspended" && x.status !== "inactive")
    .map((x) => String(x.name ?? "").trim())
    .filter((n) => re.test(n))
    .map((n) => n.split(/\s+/)[0].replace(/[^\p{L}-]/gu, ""))
    .map((n) => n.charAt(0).toUpperCase() + n.slice(1).toLowerCase());
  return [...new Set(nomes)];
}

// ── SIGTAP (grupo 03.02 — atendimento fisioterapeutico) ──────────────────────
export const SIGTAP_FISIO: { codigo: string; nome: string }[] = [
  { codigo: "0302040013", nome: "Transtorno respiratório com complicações sistêmicas" },
  { codigo: "0302040021", nome: "Transtorno respiratório sem complicações sistêmicas" },
  { codigo: "0302040030", nome: "Transtorno clínico cardiovascular" },
  { codigo: "0302040048", nome: "Pré/pós cirurgia cardiovascular" },
  { codigo: "0302040056", nome: "Disfunções vasculares periféricas" },
  { codigo: "0302050019", nome: "Pré/pós-operatório disf. musculoesqueléticas" },
  { codigo: "0302050035", nome: "Pré/pós-op. musculoesqueléticas c/ complicações sistêmicas" },
  { codigo: "0302060014", nome: "Dist. neuro-cinético-funcionais s/ complicações sistêmicas" },
  { codigo: "0302060022", nome: "Dist. neuro-cinético-funcionais c/ complicações sistêmicas" },
  { codigo: "0302060030", nome: "Desordens do desenvolvimento neuromotor" },
  { codigo: "0302060057", nome: "Pré/pós-op. de neurocirurgia" },
  { codigo: "0302070010", nome: "Médio queimado" },
  { codigo: "0302070028", nome: "Grande queimado" },
];

/** 0302040013 -> 03.02.04.001-3 */
export function formatarSigtap(c: string): string {
  const d = c.replace(/\D/g, "");
  return d.length === 10 ? `${d.slice(0, 2)}.${d.slice(2, 4)}.${d.slice(4, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : c;
}
export const nomeSigtap = (c: string) => SIGTAP_FISIO.find((x) => x.codigo === c)?.nome ?? null;

/**
 * Sugestao (a fisioterapeuta confirma ou troca): suporte respiratorio com
 * droga vasoativa = transtorno respiratorio COM complicacoes sistemicas; so
 * suporte respiratorio = SEM. Fora disso, nao sugere.
 */
export function sugerirSigtap(s: { suporte: string | null; temDva: boolean }): { codigo: string; motivo: string } | null {
  const resp = !!s.suporte && s.suporte !== "AA";
  if (resp && s.temDva) return { codigo: "0302040013", motivo: `${s.suporte === "VM" ? "Paciente em VM" : `Suporte ${s.suporte}`} com droga vasoativa → transtorno respiratório com complicações sistêmicas.` };
  if (resp) return { codigo: "0302040021", motivo: `${s.suporte === "VM" ? "Paciente em VM" : `Suporte ${s.suporte}`} sem droga vasoativa → transtorno respiratório sem complicações sistêmicas.` };
  return null;
}

// ── Bundle PAV ───────────────────────────────────────────────────────────────
export type RespostaPav = "S" | "N" | null;
export type ItemPavKey = "cabeceira" | "higiene_oral" | "despertar" | "sedacao" | "cuff" | "hme";
export const BUNDLE_PAV: { key: ItemPavKey; label: string; fonte: string }[] = [
  { key: "cabeceira", label: "Cabeceira 30–45°", fonte: "Enfermagem" },
  { key: "higiene_oral", label: "Higiene oral com clorexidina", fonte: "Enfermagem" },
  { key: "despertar", label: "Despertar diário", fonte: "Prescrição" },
  { key: "sedacao", label: "Sedação em nível adequado", fonte: "RASS × alvo" },
  { key: "cuff", label: "Pressão do cuff 25–30", fonte: "Mapa da fisio" },
  { key: "hme", label: "HME/SFA no tempo adequado", fonte: "Mapa da fisio" },
];
export type ItensPav = Partial<Record<ItemPavKey, RespostaPav>>;

/** Itens que o mapa do turno preenche sozinho (o resto e marcado por quem registra). */
export function preencherPavDoMapa(m: { cuff?: number | null; rass?: number | null; rassAlvo?: { min: number; max: number } }): ItensPav {
  const out: ItensPav = {};
  const c = cuffAdequado(m.cuff);
  if (c !== null) out.cuff = c ? "S" : "N";
  const r = rassNoAlvo(m.rass, m.rassAlvo);
  if (r !== null) out.sedacao = r ? "S" : "N";
  return out;
}

export function conformidadePav(itens: ItensPav): { conforme: number; total: number; naoConformes: string[] } {
  let conforme = 0; let total = 0; const nao: string[] = [];
  for (const b of BUNDLE_PAV) {
    const v = itens[b.key];
    if (v === "S" || v === "N") total++;
    if (v === "S") conforme++;
    if (v === "N") nao.push(b.label);
  }
  return { conforme, total, naoConformes: nao };
}

/**
 * Pendencia do bundle PAV para o enfermeiro (plano, fase 5): o registro MAIS
 * RECENTE do leito (data, turno M<T<N) nas ultimas 24h com item "N". Um
 * registro posterior todo conforme encerra a pendencia; registro antigo nao conta.
 */
export function pendenciaPav(
  rows: { data: string; turno: string; itens: ItensPav | Record<string, unknown> | null }[] | null | undefined,
  agora: Date,
): { data: string; turno: TurnoFisio; naoConformes: string[] } | null {
  const ordem: Record<string, number> = { M: 0, T: 1, N: 2 };
  const atual = turnoDe(agora);
  const limite = turnoDe(new Date(agora.getTime() - 24 * 3_600_000));
  const chave = (d: string, t: string) => `${d}#${ordem[t] ?? 9}`;
  const validos = (rows ?? []).filter((r) => r.turno in ordem && /^\d{4}-\d{2}-\d{2}$/.test(r.data)
    && chave(r.data, r.turno) >= chave(limite.data, limite.turno) && chave(r.data, r.turno) <= chave(atual.data, atual.turno));
  if (!validos.length) return null;
  const ultimo = validos.reduce((a, b) => (chave(b.data, b.turno) > chave(a.data, a.turno) ? b : a));
  const { naoConformes } = conformidadePav((ultimo.itens ?? {}) as ItensPav);
  return naoConformes.length ? { data: ultimo.data, turno: ultimo.turno as TurnoFisio, naoConformes } : null;
}

// ── Mapa do turno -> texto da evolucao ───────────────────────────────────────
export interface MapaTurno {
  fc?: number | null; pas?: number | null; pad?: number | null; frPaciente?: number | null; spo2?: number | null;
  dva?: string[]; sedativos?: string[];
  suporte?: string | null; padrao?: string | null; dispneia?: string | null; ausculta?: string | null;
  secrecao?: string | null; aspecto?: string | null; rx?: string | null;
  via?: ViaAerea | null; modo?: string | null; vm?: ParametrosVM;
  glasgow?: string | null; rass?: number | null; rassAlvo?: { min: number; max: number }; mrc?: string | null; ims?: number | null;
  gaso?: { ph?: number | null; pao2?: number | null; paco2?: number | null; hco3?: number | null; be?: number | null; lactato?: number | null; hb?: number | null; hora?: string | null };
  condutas?: string[]; desmame?: string | null;
}

const num = (n: number | null | undefined) => (ok(n) ? n.toLocaleString("pt-BR") : null);
const sinal = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0");
export const rassTexto = (n: number | null | undefined) => (ok(n) ? sinal(n) : "—");

/** Texto montado a partir do mapa; a fisioterapeuta edita antes de assinar. Nunca inventa: campo vazio some. */
export function textoEvolucao(m: MapaTurno): string {
  const partes: string[] = [];
  const v = m.via;
  const vm = m.vm ?? {};
  if (m.suporte === "VM") {
    const via = v?.tipo ? `via ${v.tipo === "IOT" ? "TOT" : "TQT"}${ok(v.diasVm) ? ` (D${v.diasVm})` : ""}` : "";
    const p = [
      m.modo ? `modo ${m.modo}` : null,
      ok(vm.pinsp) ? `Pinsp ${num(vm.pinsp)}` : null, ok(vm.ps) ? `PS ${num(vm.ps)}` : null,
      ok(vm.peep) ? `PEEP ${num(vm.peep)}` : null, ok(vm.fio2) ? `FiO₂ ${num(vm.fio2)}%` : null,
      ok(vm.fr) ? `FR ${num(vm.fr)}` : null, ok(vm.vc) ? `VC ${num(vm.vc)} mL` : null, ok(vm.pplato) ? `Pplatô ${num(vm.pplato)}` : null,
    ].filter(Boolean);
    const dp = mecanicaVentilatoria(vm).drivingPressure;
    partes.push(`Paciente em VM invasiva${via ? ` ${via}` : ""}${p.length ? `, ${p.join(", ")}` : ""}${dp !== null ? `, driving pressure ${num(dp)}` : ""}.`);
  } else if (m.suporte === "AA") {
    partes.push("Paciente em ar ambiente.");
  } else if (m.suporte) {
    partes.push(`Paciente em ${m.suporte}${ok(vm.fio2) ? `, FiO₂ ${num(vm.fio2)}%` : ""}.`);
  }
  if (m.sedativos?.length) {
    const alvo = m.rassAlvo ?? RASS_ALVO_PADRAO;
    const r = rassNoAlvo(m.rass, alvo);
    partes.push(`Sob sedoanalgesia (${m.sedativos.join(" + ").toLowerCase()})${ok(m.rass) ? `, RASS ${rassTexto(m.rass)}${r === false ? ", fora do alvo prescrito" : r ? ", no alvo" : ""}` : ""}.`);
  } else if (ok(m.rass)) {
    partes.push(`RASS ${rassTexto(m.rass)}.`);
  }
  if (m.dva?.length) partes.push(`Em uso de ${m.dva.join(", ").toLowerCase()}.`);
  const resp = [
    m.padrao ? `padrão ${m.padrao.toLowerCase()}` : null,
    m.ausculta ? m.ausculta : null,
    m.secrecao ? (m.secrecao === "Ausente" ? "sem secreção" : `secreção ${m.secrecao.toLowerCase()}${m.aspecto ? ` ${m.aspecto.toLowerCase()}` : ""}`) : null,
  ].filter(Boolean);
  if (resp.length) partes.push(`${resp.join(", ").replace(/^./, (c) => c.toUpperCase())}.`);
  const pf = relacaoPF(m.gaso?.pao2, vm.fio2);
  if (pf !== null) partes.push(`Gasometria com P/F ${pf}.`);
  if (m.rx) partes.push(`RX: ${m.rx}.`);
  const mrc = m.mrc && m.mrc !== "Não avaliável" ? `MRC grau ${m.mrc}` : null;
  const ims = ok(m.ims) ? `IMS ${m.ims}/10` : null;
  if (mrc || ims) partes.push(`${[mrc, ims].filter(Boolean).join(", ")}.`);
  if (m.condutas?.length) partes.push(`Realizados: ${m.condutas.map((c) => c.toLowerCase()).join(", ")}.`);
  if (m.desmame) partes.push(`Desmame: ${m.desmame}.`);
  if (ok(vm.cuff)) partes.push(`Cuff ${num(vm.cuff)} cmH₂O.`);
  return partes.join(" ");
}

/** O que falta para assinar a evolucao. */
export function conferirEvolucao(e: { suporte: string | null; texto: string; sigtap: string[]; modo?: string | null }): string[] {
  const f: string[] = [];
  if (!e.suporte) f.push("suporte de O₂");
  if (e.suporte === "VM" && !e.modo) f.push("modo ventilatório");
  if (!e.sigtap.length) f.push("procedimento SIGTAP");
  if (e.texto.trim().length < 20) f.push("texto da evolução");
  return f;
}
