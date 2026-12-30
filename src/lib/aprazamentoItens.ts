/**
 * Ponte prescricao -> aprazamento -> checagem. Puro (sem Supabase), testavel via tsx.
 *
 * Fonte dos itens: a MESMA regra do card de prescricao ativa (useActivePrescription):
 * ultima prescricao nao-rascunho da internacao, itens com status != 'suspended'.
 * Dieta ('nutrition') nao se apraza na enfermagem (entra na etapa 5); no
 * aprazamento do medico entra agua e enteral em grade (incluirNutricao). Cuidados medicos
 * ('care', etapa 4e) entram pela regra de classificarCuidado: com frequencia ->
 * grade checavel; insulina de correcao -> S/N com MAV; medida registrada nos
 * controles (SSVV, HGT, diurese, BH) e cuidado sem horario -> orientacao.
 *
 * Volume por dose (vai para o BH quando a dose e checada como realizada):
 *   via EV   -> volumeTotal, senao diluentVolume  -> categoria "ev_intermitente"
 *   hidratacao enteral (sonda/ostomia) -> volumeTotal/doseValue -> "agua_enteral"
 *   hidratacao VO -> "oral"
 *   demais vias (VO comprimido, SC, IM, inalatoria) -> sem volume no BH
 */
import {
  gradeOptions, intervaloHoras, parseFrequencia, parseScheduleHours, suggestSchedule, validateFreeSchedule,
  type ClasseFarmaco, type Frequencia, type GradeOption, type ScheduleSuggestion,
} from "./aprazamentoHmdm.ts";
import { prescriptionValidityWindow, windowHourToDate, type ValidityWindow } from "./prescriptionValidity.ts";
import { fortalezaLocal, fortalezaParts } from "./docPrefixes.ts";
import { diaClinico } from "./atbCurso.ts";
import { dataCurta, estadoProgramado, type EstadoProgramado } from "./doseProgramada.ts";

/** orientacao: cuidado sem horario a checar (continuo, S/N, "comunicar se", registro nos controles). */
export type TipoAprazamento = "grade" | "sn" | "continuo" | "manual" | "orientacao";

export interface ItemAprazavel {
  itemId: string;
  nome: string;
  resumo: string;
  categoria: string;
  posologia: string;
  frequencia: Frequencia;
  tipo: TipoAprazamento;
  classe: ClasseFarmaco;
  novoAntibiotico: boolean;
  recomendacao: number[];
  volumeMl: number | null;
  bhCategoria: string | null;
  mav: boolean;
  /** observacao de exibicao (cuidados): por que o item nao tem grade ou como checar */
  nota: string | null;
  /** o nome do item cita outra frequencia que a posologia (ex.: "3x/dia" prescrito 2x/dia) */
  alerta?: string | null;
  /** origem prescricao de enfermagem (etapa 4e): grava em prescricao_enfermagem_id */
  prescricaoEnfermagemId?: string | null;
  /** Dieta/agua em etapas (so no aprazamento do medico): grade propria no lugar da grade da frequencia. */
  opcoesProprias?: GradeOption[] | null;
  /** Dieta/agua: como o volume se distribui pelos horarios (so no aprazamento do medico). */
  volumeBase?: VolumeBase | null;
  /** Dose programada (48/48h, 1x/semana, semanas alternadas, datas): situacao no dia clinico da vigencia. */
  programado?: EstadoProgramado | null;
}

/**
 * Volume da dieta/agua por horario (25/12/2026):
 *  - "dia": volume do dia dividido pelos horarios (dieta em etapas);
 *  - "oferta": o mesmo volume em cada horario (agua por oferta).
 */
export type VolumeBase = { tipo: "dia"; total: number; etapas: number } | { tipo: "oferta"; ml: number };

/**
 * Divide o volume do dia em n partes inteiras; o resto vai para a ULTIMA
 * (1000 em 3 = 333, 333, 334). A soma e sempre o total.
 */
export function dividirVolume(total: number, n: number): number[] {
  if (!Number.isFinite(total) || total <= 0 || !Number.isInteger(n) || n < 1) return [];
  const t = Math.round(total);
  const parte = Math.floor(t / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? t - parte * (n - 1) : parte));
}

/**
 * Grade da dieta e da agua em etapas (Direcao Clinica, 25/12/2026): de dia,
 * fora da troca de plantao. 5 a 8 etapas (Direcao Clinica, 28/12/2026):
 * intervalo regular nas 24h, inclusive madrugada, fora das 7h e 19h.
 * Quantidades fora da tabela seguem a regra de antes (divisor de 24h: grade
 * da frequencia; senao horario avulso).
 */
export const GRADE_ETAPAS_NUTRICAO: Readonly<Record<number, readonly number[]>> = Object.freeze({
  1: [9],
  2: [9, 21],
  3: [9, 15, 21],
  4: [9, 13, 17, 21],
  5: [3, 9, 14, 18, 22],
  6: [2, 6, 10, 14, 18, 22],
  7: [0, 3, 9, 12, 15, 18, 21],
  8: [0, 3, 6, 9, 12, 15, 18, 21],
});

/**
 * Opcoes do seletor para n etapas: padrao da dieta primeiro, grade da frequencia
 * como alternativa (sem repetir uma alternativa com os mesmos horarios do padrao).
 */
export function opcoesEtapasNutricao(n: number): GradeOption[] | null {
  const padrao = GRADE_ETAPAS_NUTRICAO[n];
  if (!padrao) return null;
  const chavePadrao = [...padrao].sort((a, b) => a - b).join(",");
  const alternativas = gradeOptions(parseFrequencia(`${n}x/dia`)).filter((o) => [...o.hours].sort((a, b) => a - b).join(",") !== chavePadrao).map((o) => {
    const ih = Math.round(24 / n);
    return { ...o, key: `etapas:${o.key}`, label: `Grade ${ih}/${ih}h ${o.label.toLowerCase()}` };
  });
  return [{ key: `etapas${n}:padrao`, label: "Padrão dieta", hours: [...padrao] }, ...alternativas];
}

interface RawItem {
  id?: unknown; name?: unknown; category?: unknown; status?: unknown; posology?: unknown;
  schedule?: unknown; route?: unknown; dose?: unknown; volumeTotal?: unknown; diluentVolume?: unknown;
  doseValue?: unknown; atbStartDate?: unknown; highAlert?: unknown; doubleCheck?: unknown; programacao?: unknown;
  securityCategory?: unknown;
  // nutricao (assistente de dieta / editor)
  nutritionType?: unknown; nutAccess?: unknown; nutWaterVolPerAdmin?: unknown; nutWaterFreq?: unknown;
  nutVolDay?: unknown; nutSteps?: unknown; nutFraction?: unknown; nutScheduleMode?: unknown;
  dietInterval?: unknown; infusionRate?: unknown; nutMode?: unknown;
}

const NAO_APRAZA = new Set(["nutrition"]);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const vazio = (s: string) => !s || s === "-" || s === "—";

export function parseVolume(v: unknown): number | null {
  const s = str(v).replace(",", ".");
  if (vazio(s)) return null;
  const n = Number.parseFloat(s);
  return Number.isFinite(n) && n > 0 && n < 10000 ? Math.round(n * 10) / 10 : null;
}

export function ehViaEV(route: string): boolean {
  return /^(ev|iv)\b|intraven|endoven/i.test(route.trim());
}
export function ehViaEnteral(route: string): boolean {
  return /sne|sng|sonda|gtt|gastrost|jejunost|enteral|ostomia|\bpeg\b/i.test(route);
}
export function ehViaOral(route: string): boolean {
  return /^vo\b|oral/i.test(route.trim()) && !ehViaEnteral(route);
}

const CLASSE_POR_NOME: [RegExp, ClasseFarmaco][] = [
  [/dipirona|paracetamol|metamizol/i, "antitermico"],
  [/tramadol|morfina|code[ií]na|fentanil|metadona|cetoprofeno|tenoxicam|ibuprofeno|cetorolaco/i, "analgesico"],
  [/ondansetrona|metoclopramida|bromoprida|dimenidrinato|droperidol/i, "antiemetico"],
];

export function classeDoItem(categoria: string, nome: string): ClasseFarmaco {
  if (categoria === "antimicrobial") return "antibiotico";
  for (const [re, c] of CLASSE_POR_NOME) if (re.test(nome)) return c;
  return "outro";
}

function dataLocal(d: Date): string {
  const p = fortalezaParts(d);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Medida que ja tem registro proprio nos controles (SSVV, HGT, diurese, BH): nao vira checagem. */
const REGISTRO_CONTROLES_RE = /sinais vitais|\bpani\b|\bssvv\b|glicemia capilar|\bhgt\b|dextro|diurese|balan[cç]o h[ií]drico|\bpvc\b|press[aã]o venosa central|press[aã]o intra-?abdominal/i;
const INSULINA_RE = /insulin/i;
/** Escala ou coleta registrada na evolucao/exames: orientacao, sem checagem (decisao clinica 03/12/2026). */
const ESCALA_COLETA_RE = /glasgow|\brass\b|escala de dor|\beva\b|neurocheck|gasometria/i;
/** Atividade de outra equipe: a enfermagem nao checa (a fisio evolui no modulo dela). */
const OUTRA_EQUIPE_RE = /fisioterap|fonoaudiol|terapia ocupacional|psicolog|servi[cç]o social|avalia[cç][aã]o (da |pela )?nutri/i;

export interface ClasseCuidado { tipo: TipoAprazamento; mav: boolean; nota: string | null }

/**
 * Cuidado medico (category 'care') no aprazamento. Insulina de correcao vem
 * prescrita como cuidado ("Esquema de correcao de insulina ... conforme HGT"):
 * entra como dose S/N, sempre MAV, para cada aplicacao ser checada com a
 * indicacao (HGT e unidades). Medidas de controle nao viram checagem horaria.
 */
export function classificarCuidado(nome: string, frequencia: Frequencia, opts: { insulina?: boolean } = {}): ClasseCuidado {
  if (opts.insulina !== false && INSULINA_RE.test(nome)) return { tipo: "sn", mav: true, nota: "aplicação conforme HGT: registre a glicemia e as unidades" };
  if (OUTRA_EQUIPE_RE.test(nome)) return { tipo: "orientacao", mav: false, nota: "executado pela equipe responsável, sem checagem da enfermagem" };
  if (ESCALA_COLETA_RE.test(nome)) return { tipo: "orientacao", mav: false, nota: "escala ou coleta registrada na evolução e nos exames, sem checagem" };
  if (REGISTRO_CONTROLES_RE.test(nome)) return { tipo: "orientacao", mav: false, nota: "registrado nos controles (sinais vitais, glicemia, balanço hídrico)" };
  switch (frequencia.tipo) {
    case "intervalo": case "vezes_dia": case "espacado": case "programado": case "agora":
      return { tipo: "grade", mav: false, nota: null };
    case "continuo": return { tipo: "orientacao", mav: false, nota: "cuidado contínuo" };
    case "sn": case "acm": return { tipo: "orientacao", mav: false, nota: "se necessário" };
    default: return { tipo: "orientacao", mav: false, nota: null };
  }
}

/**
 * Frequencia citada no texto do item ("3x/dia", "2x ao dia", "8/8h") que diverge
 * da posologia. Nao muda o aprazamento (vale a posologia): so avisa para
 * confirmar com o medico. null quando o texto nao cita frequencia ou bate.
 */
export function divergenciaFrequencia(nome: string, frequencia: Frequencia): string | null {
  const porDia = (f: Frequencia) => f.tipo === "intervalo" ? 24 / f.horas : f.tipo === "vezes_dia" ? f.vezes : null;
  const prescrito = porDia(frequencia);
  if (prescrito == null) return null;
  const citadas = new Map<number, string>();
  for (const m of nome.matchAll(/(?<![\d,.])(\d{1,2})\s*\/\s*(\d{1,2})\s*h(?![a-z])/gi)) {
    const h = Number(m[1]);
    if (m[1] === m[2] && h >= 1 && h <= 24 && 24 % h === 0) citadas.set(24 / h, `${h}/${h}h`);
  }
  for (const m of nome.matchAll(/(?<![\d,.])(\d{1,2})\s*x\s*(?:\/|ao|por)\s*dia/gi)) {
    const v = Number(m[1]);
    if (v >= 1 && v <= 24) citadas.set(v, `${v}x/dia`);
  }
  if (citadas.size === 0 || citadas.has(prescrito)) return null;
  return `o texto do item cita ${[...citadas.values()].join(" e ")}, mas a posologia é ${frequencia.tipo === "intervalo" ? `${frequencia.horas}/${frequencia.horas}h` : `${prescrito}x/dia`}: aprazado pela posologia, confirme com o médico`;
}

const mil = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 0 });

export interface NutricaoAprazavel {
  posologia: string; tipo: TipoAprazamento; volumeMl: number | null; nota: string | null;
  /** grade propria (etapas 1 a 4); ausente = grade da frequencia */
  opcoes?: GradeOption[] | null;
  volumeBase?: VolumeBase | null;
}

/**
 * Dieta e agua no aprazamento DO MEDICO (23/12/2026, pedido do Artur: volume
 * embaixo de cada horario). null = item de nutricao que segue fora da grade.
 *  - agua com frequencia fixa (via sonda ou VO ofertada): grade, volume por oferta;
 *    "livre demanda" e flush "antes/apos dieta" ficam fora.
 *  - dieta enteral em tomadas (etapas): N tomadas/dia, volume = vol/dia / N;
 *    N que nao divide 24h vira aprazamento manual.
 *  - dieta enteral continua ou ciclica: sem horario, com a vazao no texto.
 *  - dieta oral, NPT, suplemento, zero: fora (como antes).
 */
export function nutricaoNoAprazamento(raw: unknown): NutricaoAprazavel | null {
  const it = (raw ?? {}) as RawItem;
  const tipo = str(it.nutritionType);
  if (tipo === "water") {
    const posologia = str(it.nutWaterFreq) || str(it.posology);
    if (/livre/i.test(posologia)) return null;
    const f = parseFrequencia(posologia);
    if (!((f.tipo === "intervalo" || f.tipo === "vezes_dia") && !f.sn)) return null;
    const ml = parseVolume(it.nutWaterVolPerAdmin) ?? parseVolume(it.dose);
    // "Nx/dia" (etapas) usa a grade da dieta; intervalo (6/6h, 8/8h) segue a grade da frequencia.
    const opcoes = f.tipo === "vezes_dia" ? opcoesEtapasNutricao(f.vezes) : null;
    return { posologia, tipo: "grade", volumeMl: ml, nota: null, opcoes, volumeBase: ml ? { tipo: "oferta", ml } : null };
  }
  if (tipo !== "diet_enteral") return null;
  const volDia = parseVolume(it.nutVolDay);
  const modo = `${str(it.nutMode)} ${str(it.posology)} ${str(it.dietInterval)}`;
  const continua = /cont[ií]nu/i.test(modo) || (str(it.nutScheduleMode) === "interval" && /cont/i.test(str(it.dietInterval)));
  const ciclica = /c[ií]clic/i.test(modo);
  if (continua || ciclica) {
    const vazao = parseVolume(it.infusionRate);
    const partes = [vazao ? `${mil(vazao)} mL/h` : null, volDia ? `${mil(volDia)} mL/24h` : null].filter(Boolean);
    const rotulo = ciclica && !continua ? "Cíclica" : "Contínua";
    const detalhe = partes.length === 2 ? `${partes[0]} (${partes[1]})` : partes[0] ?? "";
    return { posologia: "Contínuo", tipo: "continuo", volumeMl: null, nota: `${rotulo}${detalhe ? ` — ${detalhe}` : ""}, sem horário fixo` };
  }
  const n = Number.parseInt(str(it.nutSteps) || str(it.nutFraction) || (/(\d+)\s*tomadas/i.exec(str(it.dose))?.[1] ?? ""), 10);
  if (!Number.isFinite(n) || n < 1 || n > 12) return null;
  const volume = volDia ? Math.round(volDia / n) : null;
  const volumeBase: VolumeBase | null = volDia ? { tipo: "dia", total: volDia, etapas: n } : null;
  const opcoes = opcoesEtapasNutricao(n);
  if (opcoes || (24 % n === 0 && n <= 9)) return { posologia: `${n}x/dia`, tipo: "grade", volumeMl: volume, nota: null, opcoes, volumeBase };
  return { posologia: `${n}x/dia`, tipo: "manual", volumeMl: volume, nota: `${n} tomadas/dia${volume ? ` de ${mil(volume)} mL` : ""} · defina os horários`, volumeBase };
}

/**
 * Resumo (coluna da esquerda) da dieta/agua no aprazamento, montado dos campos
 * que o editor atualiza (29/12/2026). Antes vinha de `dose`, texto que o
 * assistente escreve UMA vez: depois de o medico mudar vazao ou volume no
 * editor, a esquerda dizia "50 mL/h (300 mL/dia)" e a nota, "84 mL/h
 * (1.000 mL/24h)". null = sem campos estruturados, segue o resumo antigo.
 */
export function resumoNutricao(raw: unknown): string | null {
  const it = (raw ?? {}) as RawItem;
  const tipo = str(it.nutritionType);
  const via = str(it.route) || str(it.nutAccess);
  const juntar = (partes: (string | null)[]) => partes.filter((p): p is string => !!p && !vazio(p)).join(" · ") || null;
  if (tipo === "water") {
    const ml = parseVolume(it.nutWaterVolPerAdmin);
    const freq = str(it.nutWaterFreq);
    if (ml === null && !freq) return null;
    const qtd = ml !== null && freq ? `${mil(ml)} mL de ${freq}` : ml !== null ? `${mil(ml)} mL` : freq;
    return juntar([qtd, via]);
  }
  if (tipo !== "diet_enteral") return null;
  const volDia = parseVolume(it.nutVolDay);
  const modo = `${str(it.nutMode)} ${str(it.posology)} ${str(it.dietInterval)}`;
  const continua = /cont[ií]nu/i.test(modo) || (str(it.nutScheduleMode) === "interval" && /cont/i.test(str(it.dietInterval)));
  const ciclica = /c[ií]clic/i.test(modo);
  if (continua || ciclica) {
    const vazao = parseVolume(it.infusionRate);
    const qtd = vazao !== null && volDia !== null ? `${mil(vazao)} mL/h (${mil(volDia)} mL/dia)`
      : vazao !== null ? `${mil(vazao)} mL/h` : volDia !== null ? `${mil(volDia)} mL/dia` : null;
    if (!qtd) return null;
    return juntar([qtd, via, ciclica && !continua ? "Cíclica" : "Contínua"]);
  }
  const n = Number.parseInt(str(it.nutSteps) || str(it.nutFraction), 10);
  if (volDia === null) return null;
  const etapas = Number.isFinite(n) && n >= 1 ? ` em ${n} ${n === 1 ? "etapa" : "etapas"}` : "";
  return juntar([`${mil(volDia)} mL/dia${etapas}`, via]);
}

/** Volume que sai embaixo de cada horario no impresso (hidratacao e dieta/agua em grade). */
export function volumePorHorario(raw: unknown): number | null {
  const it = (raw ?? {}) as RawItem;
  const categoria = str(it.category);
  if (categoria === "hydration") return parseVolume(it.volumeTotal) ?? parseVolume(it.doseValue);
  if (categoria === "nutrition") {
    const n = nutricaoNoAprazamento(raw);
    return n && n.tipo !== "continuo" ? n.volumeMl : null;
  }
  return null;
}

/**
 * Itens da prescricao ativa que entram no aprazamento, na ordem da prescricao.
 * incluirNutricao: so o aprazamento do MEDICO (validacao e impresso) liga;
 * o aprazamento e a checagem da enfermagem e o balanco seguem sem dieta.
 */
export function itensAprazaveis(itens: unknown, agora: Date, opts: { incluirNutricao?: boolean; janela?: ValidityWindow } = {}): ItemAprazavel[] {
  if (!Array.isArray(itens)) return [];
  const hoje = dataLocal(agora);
  // Dose programada: cada dia clinico (05h -> 05h) cabe numa so vigencia, a que
  // comeca as 12h dele; ali a dose vai das 12h as 04h59. As 05h-11h da vigencia
  // ja sao do dia clinico seguinte e ficam para a vigencia seguinte (sem dose
  // dupla nem dose perdida na troca).
  const janelaProg = opts.janela ?? prescriptionValidityWindow(agora);
  const diaProg = diaClinico(janelaProg.start);
  const out: ItemAprazavel[] = [];
  itens.forEach((raw, idx) => {
    const it = (raw ?? {}) as RawItem;
    const nome = str(it.name);
    const categoria = str(it.category) || "medication";
    if (!nome || str(it.status) === "suspended") return;
    const nutricao = NAO_APRAZA.has(categoria) ? (opts.incluirNutricao ? nutricaoNoAprazamento(it) : null) : undefined;
    if (nutricao === null) return;
    const posologia = nutricao ? nutricao.posologia : str(it.posology);
    const frequencia = parseFrequencia(posologia);
    const cuidado = categoria === "care" ? classificarCuidado(nome, frequencia) : null;
    const programado = nutricao ? null : estadoProgramado(posologia, it.programacao, diaProg);
    const tipoBase: TipoAprazamento = nutricao ? nutricao.tipo : cuidado ? cuidado.tipo
      : frequencia.tipo === "continuo" ? "continuo"
        // "8/8h S/N": se necessario, com intervalo minimo — sem horario fixo
        // (Direcao Clinica, 11/12/2026). Antes virava grade e ganhava horarios.
        : frequencia.tipo === "sn" || frequencia.tipo === "acm"
          || ((frequencia.tipo === "intervalo" || frequencia.tipo === "vezes_dia") && frequencia.sn) ? "sn"
          : frequencia.tipo === "desconhecida" ? "manual" : "grade";
    // Fora do dia programado (ou sem programacao) nao ha horario a aprazar nem checar.
    const tipo: TipoAprazamento = programado && programado.situacao !== "dose_hoje" && tipoBase === "grade" ? "orientacao" : tipoBase;
    const route = str(it.route);
    let volumeMl: number | null = null;
    let bhCategoria: string | null = null;
    if (nutricao) {
      // dieta/agua: volume so para o impresso do medico; nao lanca no balanco
      volumeMl = nutricao.volumeMl;
    } else if (cuidado) {
      // cuidado nao lanca volume no balanco
    } else if (categoria === "hydration") {
      volumeMl = parseVolume(it.volumeTotal) ?? parseVolume(it.doseValue);
      bhCategoria = ehViaEV(route) ? "ev_intermitente" : ehViaOral(route) ? "oral" : "agua_enteral";
    } else if (ehViaEV(route)) {
      volumeMl = parseVolume(it.volumeTotal) ?? parseVolume(it.diluentVolume);
      bhCategoria = "ev_intermitente";
    }
    if (volumeMl == null) bhCategoria = null;
    const dose = str(it.dose);
    const resumoPosologia = nutricao ? str(it.posology) || posologia : posologia;
    const resumo = (nutricao ? resumoNutricao(it) : null)
      ?? [vazio(dose) ? "" : dose, vazio(route) ? "" : route, vazio(resumoPosologia) ? "" : resumoPosologia]
        .filter(Boolean).join(" · ");
    out.push({
      itemId: str(it.id) || `idx-${idx}`,
      nome,
      resumo,
      categoria,
      posologia,
      frequencia,
      tipo,
      classe: cuidado ? "outro" : classeDoItem(categoria, nome),
      novoAntibiotico: categoria === "antimicrobial" && str(it.atbStartDate) === hoje,
      recomendacao: (vazio(str(it.schedule)) ? [] : parseScheduleHours(str(it.schedule)))
        .filter((h) => !programado || HORAS_DOSE_PROGRAMADA.includes(h)),
      volumeMl,
      bhCategoria,
      mav: it.highAlert === true || it.highAlert === "true" || it.doubleCheck === true || it.doubleCheck === "true"
        || /^MAV/.test(str(it.securityCategory)) || !!cuidado?.mav,
      nota: programado ? notaProgramado(programado) : nutricao ? nutricao.nota : cuidado?.nota ?? null,
      alerta: divergenciaFrequencia(nome, frequencia),
      ...(nutricao ? { opcoesProprias: nutricao.opcoes ?? null, volumeBase: nutricao.volumeBase ?? null } : {}),
      ...(programado ? { programado, opcoesProprias: programado.situacao === "dose_hoje" ? opcoesDoseProgramada(frequencia) : null } : {}),
    });
  });
  return out;
}

/** Horas da vigencia que pertencem ao dia clinico dela: 12h-23h e 00h-04h. */
export const HORAS_DOSE_PROGRAMADA: readonly number[] = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4];

/** Grade da dose programada: a grade 24/24h sem as opcoes que caem no dia clinico seguinte (05h-11h). */
export function opcoesDoseProgramada(f: Frequencia): GradeOption[] {
  const ops = gradeOptions(f).filter((o) => o.hours.every((h) => HORAS_DOSE_PROGRAMADA.includes(h)));
  return ops.length ? ops : [{ key: "programada:16h", label: "Padrão", hours: [16] }];
}

function notaProgramado(e: EstadoProgramado): string {
  switch (e.situacao) {
    case "dose_hoje": return `dose programada do dia ${dataCurta(e.dia)}${e.proxima ? ` · próxima ${dataCurta(e.proxima)}` : " · última data programada"}`;
    case "sem_dose_hoje": return `dose programada: sem dose nesta vigência · próxima ${dataCurta(e.proxima)}`;
    case "encerrada": return "dose programada: nenhuma data futura, confirme com o médico";
    default: return `dose programada sem horário: ${e.pendencia} (médico)`;
  }
}

export interface HorarioExistente { itemId: string; horario: Date; cancelado: boolean; aprazadoEm?: Date; canceladoEm?: Date | null }

/**
 * Itens que contam como "ja aprazados" na vigencia: tem horario ativo, a menos que
 * o cancelamento mais recente seja posterior ao ultimo aprazamento ativo
 * (reaprazamento: os futuros foram riscados e o item volta para "A aprazar").
 */
export function itensJaAprazados(existentes: HorarioExistente[]): Set<string> {
  const ultimoAtivo = new Map<string, number>();
  const ultimoCancel = new Map<string, number>();
  for (const e of existentes) {
    if (e.cancelado) {
      const t = e.canceladoEm?.getTime() ?? 0;
      ultimoCancel.set(e.itemId, Math.max(ultimoCancel.get(e.itemId) ?? 0, t));
    } else {
      const t = e.aprazadoEm?.getTime() ?? 0;
      ultimoAtivo.set(e.itemId, Math.max(ultimoAtivo.get(e.itemId) ?? 0, t));
    }
  }
  const out = new Set<string>();
  for (const [id, t] of ultimoAtivo) if (!(ultimoCancel.has(id) && (ultimoCancel.get(id) as number) > t)) out.add(id);
  return out;
}

const HOUR_MS = 3_600_000;
function horaDaJanela(d: Date, w: ValidityWindow): number {
  return (12 + Math.floor((d.getTime() - w.start.getTime()) / HOUR_MS)) % 24;
}

export interface Sugestao { item: ItemAprazavel; sugestao: ScheduleSuggestion }

/**
 * Sugestao para os itens AINDA nao aprazados na janela. Itens ja aprazados entram
 * no mapa de ocupacao (regra de intercalar), e as sugestoes se acumulam na ordem:
 * antibioticos primeiro (1a dose e grade), depois a prescricao na ordem escrita.
 */
export function planejarAprazamento(
  itens: ItemAprazavel[],
  w: ValidityWindow,
  agora: Date,
  existentes: HorarioExistente[],
): Sugestao[] {
  const ativos = existentes.filter((e) => !e.cancelado);
  const jaAprazado = itensJaAprazados(existentes);
  const classePorItem = new Map(itens.map((i) => [i.itemId, i.classe]));
  const ocupados = new Map<number, ClasseFarmaco[]>();
  const ocupar = (h: number, c: ClasseFarmaco) => ocupados.set(h, [...(ocupados.get(h) ?? []), c]);
  for (const e of ativos) {
    const c = classePorItem.get(e.itemId);
    if (c) ocupar(horaDaJanela(e.horario, w), c);
  }
  const pendentes = itens.filter((i) => i.tipo === "grade" && !jaAprazado.has(i.itemId));
  const ordem = [...pendentes.filter((i) => i.classe === "antibiotico"), ...pendentes.filter((i) => i.classe !== "antibiotico")];
  return ordem.map((item) => {
    const sugestao = suggestSchedule(
      { frequencia: item.posologia, classe: item.classe, novoAntibiotico: item.novoAntibiotico, recomendacaoPrescricao: item.recomendacao, agora, opcoes: item.opcoesProprias ?? undefined },
      w,
      ocupados,
    );
    sugestao.horarios.forEach((d) => ocupar(horaDaJanela(d, w), item.classe));
    return { item, sugestao };
  });
}

// ── Checagem ────────────────────────────────────────────────────────────────

export type StatusDose = "pendente" | "proxima" | "atrasada" | "realizada" | "nao_realizada" | "cancelada";

/** Tolerancia institucional: dose checada ate 60 min depois do horario nao e atraso. */
export const TOLERANCIA_ATRASO_MIN = 60;

export function statusDose(
  horario: Date,
  agora: Date,
  checagem: { status: "realizado" | "nao_realizado" } | null,
  cancelado = false,
): StatusDose {
  if (cancelado) return "cancelada";
  if (checagem) return checagem.status === "realizado" ? "realizada" : "nao_realizada";
  const diffMin = (agora.getTime() - horario.getTime()) / 60_000;
  if (diffMin > TOLERANCIA_ATRASO_MIN) return "atrasada";
  if (diffMin >= -60) return "proxima";
  return "pendente";
}

/**
 * Regra 7 (suspensao) aplicada ao que ja foi aprazado: item que saiu da
 * prescricao ativa (suspenso/removido) tem os horarios FUTUROS e ainda nao
 * checados listados para cancelamento; os passados permanecem.
 */
export function horariosACancelar<T extends { itemId: string; horario: Date; cancelado: boolean; checado: boolean }>(
  aprazados: T[],
  itensAtivos: Set<string>,
  agora: Date,
): T[] {
  return aprazados.filter(
    (a) => !a.cancelado && !a.checado && !itensAtivos.has(a.itemId) && a.horario.getTime() >= agora.getTime(),
  );
}

/**
 * Horarios (a partir de agora) de uma opcao escolhida pelo enfermeiro
 * (alternativa da grade ou livre). ATB novo mantem a 1a dose imediata e tira
 * dose colada a ela (< metade do intervalo).
 */
export function horariosDaOpcao(item: ItemAprazavel, horas: number[], w: ValidityWindow, agora: Date): Date[] {
  const desde = agora.getTime() > w.start.getTime() ? agora : w.start;
  const ds = [...new Set(horas)].map((h) => windowHourToDate(w, h)).sort((a, b) => a.getTime() - b.getTime());
  const futuras = ds.filter((d) => d.getTime() >= desde.getTime() && d.getTime() < w.end.getTime());
  if (!item.novoAntibiotico) return futuras;
  const ih = intervaloHoras(item.frequencia) ?? 24;
  return [desde, ...futuras.filter((d) => d.getTime() - desde.getTime() >= (ih * HOUR_MS) / 2)];
}

/**
 * Livre: o enfermeiro informa as horas da vigencia inteira (ex. "10, 18, 02");
 * valida numero de doses e espacamento sobre o conjunto completo e devolve so
 * as futuras para gravar.
 */
export function validarLivre(item: ItemAprazavel, texto: string, w: ValidityWindow, agora: Date): { ok: boolean; erros: string[]; horarios: Date[] } {
  const horas = parseScheduleHours(texto);
  if (!horas.length) return { ok: false, erros: ["informe as horas, ex.: 10, 18, 02"], horarios: [] };
  const completos = horas.map((h) => windowHourToDate(w, h));
  const v = item.tipo === "manual" ? { ok: true, erros: [] as string[] } : validateFreeSchedule(completos, item.posologia, w);
  const horarios = horariosDaOpcao(item, horas, w, agora);
  if (v.ok && !horarios.length) return { ok: false, erros: ["todas as horas informadas já passaram nesta vigência"], horarios };
  return { ok: v.ok, erros: v.erros, horarios };
}

/** Instante da checagem a partir de "HH:MM", no dia mais proximo do horario aprazado. */
export function instanteChecagem(hhmm: string, referencia: Date): Date | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]); const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  const p = fortalezaParts(referencia);
  const base = fortalezaLocal(p.year, p.month, p.day, h, mi);
  const cands = [-1, 0, 1].map((k) => new Date(base.getTime() + k * 24 * HOUR_MS));
  return cands.reduce((a, b) => (Math.abs(b.getTime() - referencia.getTime()) < Math.abs(a.getTime() - referencia.getTime()) ? b : a));
}
