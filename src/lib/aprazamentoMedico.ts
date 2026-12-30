/**
 * Aprazamento automatico na VALIDACAO da prescricao, conferido pelo medico.
 * Funcionalidade TEMPORARIA (Direcao Clinica, 11/12/2026): agiliza o fluxo
 * enquanto a equipe multi nao tem computadores. Desligavel pela chave
 * FEATURE_APRAZAMENTO_MEDICO; desligada, nada aparece e o impresso volta a
 * sair com a coluna "Aprazamento / Checagem" em branco.
 *
 * Puro (sem Supabase), testavel via tsx. Reusa o motor da enfermagem
 * (aprazamentoHmdm + aprazamentoItens) e acrescenta o HISTORICO:
 *  1. Item igual ao da prescricao anterior (nome + dose + via + posologia) com
 *     horario conferido -> repete os mesmos horarios (continuidade).
 *  2. Mesmo farmaco com posologia/dose/via diferente -> recalcula pela grade e
 *     informa o intervalo desde a ultima dose aprazada.
 *  3. Item novo -> grade HMDM (intercala, evita 07h/19h). ATB novo: 1a dose no
 *     momento da validacao, seguintes na grade.
 *  4. Continuo, S/N, ACM, conforme HGT, orientacao -> sem horario fixo.
 *  5. O medico pode trocar por horarios AVULSOS (hora cheia), em qualquer item,
 *     inclusive S/N e controles (Direcao Clinica, 11/12/2026). Origem "medico";
 *     na proxima prescricao o mesmo item volta com esses horarios ("anterior").
 * O horario legado do catalogo (item.schedule) e IGNORADO aqui.
 *
 * Vigencia: sempre a que comeca as 12h. Validacao antes das 12h apraza a
 * vigencia que comeca as 12h do mesmo dia.
 *
 * Dose das 12h no FIM do fluxo (Direcao Clinica, 15/12/2026): quando a grade
 * tem 12h, a dose das 12h nao abre a prescricao; ela vai para o fim, como
 * 12h do dia seguinte, ja prevista nesta prescricao. O fluxo comeca a partir
 * das 13h. Unica excecao em que a dose das 12h de hoje continua: ATB novo
 * (1a dose imediata, seguintes na grade).
 *
 * Validacao de manha (Direcao Clinica, 17/12/2026): nada antes das 13h. As
 * excecoes da transicao (ontem sem as 12h de hoje previstas) e da posologia
 * que mudou deixaram de existir: a enfermagem via 12h numa prescricao
 * validada as 8-10h. Hidratacao nova validada antes das 13h comeca as 14h.
 *
 * Gravacao: campo `aprazamentoMedico` dentro do proprio item em
 * prescricoes.itens (sem tabela nova). A tabela `aprazamentos` continua
 * exclusiva do enfermeiro e nao e tocada.
 */
import {
  gradeOptions, intervaloHoras, suggestSchedule,
  type ClasseFarmaco, type GradeOption,
} from "./aprazamentoHmdm.ts";
import { dividirVolume, itensAprazaveis, nutricaoNoAprazamento, type ItemAprazavel, type TipoAprazamento, type VolumeBase } from "./aprazamentoItens.ts";
import { etapasLivres } from "./prescriptionIntervals.ts";
import { nextWindow, prescriptionValidityWindow, windowHourToDate, type ValidityWindow } from "./prescriptionValidity.ts";
import { fortalezaParts } from "./docPrefixes.ts";

const HOUR_MS = 3_600_000;

export type OrigemAprazamento = "anterior" | "recalculado" | "grade" | "atb_novo" | "hidratacao_nova" | "sem_horario" | "medico";

/**
 * Origens com 1a dose IMEDIATA (na hora da validacao) e seguintes na grade:
 * ATB novo e hidratacao nova (Direcao Clinica, 16/12/2026: hidratacao nova
 * nao espera o horario da grade, ex.: 24/24h validada depois das 16h).
 */
export function iniciaNaValidacao(origem: OrigemAprazamento | null | undefined): boolean {
  return origem === "atb_novo" || origem === "hidratacao_nova";
}

/** O que fica gravado no item (prescricoes.itens[i].aprazamentoMedico). */
export interface AprazamentoMedico {
  versao: 1;
  /** Inicio da vigencia aprazada (12h), ISO. */
  janelaInicio: string;
  /** Doses aprazadas, ISO, em ordem. */
  horarios: string[];
  /** Horas da grade que ja passaram na validacao: ficam para a proxima prescricao. */
  proximas: number[];
  origem: OrigemAprazamento;
  /** Opcao da grade usada ("6/6h:padrao", "anterior"...). */
  opcao: string | null;
  /** Nome+dose+via+posologia (e campos da dieta/agua) na conferencia: item editado depois sai em branco. */
  assinatura: string;
  confirmadoPor: string;
  confirmadoPorCrm: string;
  confirmadoEm: string;
  /**
   * Dieta/agua (25/12/2026). "volume": o impresso mostra so os volumes para a
   * equipe checar (sem hora). Ausente = "horario" (como sempre).
   */
  modo?: ModoChecagem;
  /** Dieta/agua: volume (mL) de cada hora do dia ("9" -> 500). Ausente = registro antigo. */
  volumePorHora?: Record<string, number>;
}

/** Como a equipe checa a dieta/agua no impresso: pelo horario (com o volume embaixo) ou so pelo volume. */
export type ModoChecagem = "horario" | "volume";

const norm = (v: unknown) =>
  (typeof v === "string" ? v : typeof v === "number" ? String(v) : "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

interface ItemBase { name?: unknown; dose?: unknown; route?: unknown; posology?: unknown }

/**
 * Campos da dieta/agua que mudam horario ou volume sem mexer em nome, dose,
 * via ou posologia (28/12/2026). Antes ficavam fora da identidade: o medico
 * evoluia a dieta no editor (vol/dia, etapas) e o aprazamento achava que era o
 * mesmo item, trazendo horarios e volumes da conferencia anterior.
 */
const CAMPOS_NUTRICAO = [
  "nutritionType", "nutVolDay", "nutSteps", "nutFraction", "nutScheduleMode",
  "dietInterval", "infusionRate", "nutMode", "nutWaterVolPerAdmin", "nutWaterFreq",
] as const;

function chaveBase(it: ItemBase): string {
  return [norm(it.name), norm(it.dose), norm(it.route), norm(it.posology)].join("|");
}

function sufixoNutricao(it: ItemBase): string {
  const r = it as Record<string, unknown>;
  const partes = CAMPOS_NUTRICAO.map((c) => norm(r[c]));
  return partes.some(Boolean) ? `|nut:${partes.join("|")}` : "";
}

/** Identidade do item para o historico: mesmo farmaco, dose, via e posologia (e, na dieta/agua, volume e etapas). */
export function chaveItem(it: ItemBase | null | undefined): string {
  if (!it) return "";
  return chaveBase(it) + sufixoNutricao(it);
}

/**
 * Registro de antes de 28/12/2026 (assinatura sem os campos da dieta): so vale
 * se os volumes gravados ainda batem com o item atual. Senao a dieta foi
 * evoluida depois da conferencia e o registro e descartado.
 */
function registroAntigoDaNutricaoConfere(a: AprazamentoMedico, it: ItemBase): boolean {
  const n = nutricaoNoAprazamento(it);
  if (!n) return true;
  const horas = new Set([...a.horarios.map((s) => horaLocal(new Date(s))), ...(a.proximas ?? [])]);
  if (n.tipo === "continuo") return a.origem === "sem_horario" || horas.size === 0;
  const base = n.volumeBase;
  if (!base) return n.tipo === "grade";
  const vols = Object.values(lerVolumes(a.volumePorHora));
  if (!vols.length) return false;
  if (base.tipo === "oferta") return vols.every((v) => v === Math.round(base.ml));
  return vols.length === base.etapas && vols.reduce((t, v) => t + v, 0) === Math.round(base.total);
}

/** O registro gravado ainda corresponde ao item (nao foi editado depois da conferencia)? */
function assinaturaConfere(a: AprazamentoMedico, it: ItemBase): boolean {
  if (a.assinatura === chaveItem(it)) return true;
  return !!sufixoNutricao(it) && a.assinatura === chaveBase(it) && registroAntigoDaNutricaoConfere(a, it);
}

/** So o farmaco (detecta "posologia mudou"). */
export function chaveFarmaco(it: ItemBase | null | undefined): string {
  return norm(it?.name);
}

/** Vigencia aprazada: a que comeca as 12h. Antes das 12h, a do mesmo dia. */
export function janelaDaValidacao(d: Date): ValidityWindow {
  const w = prescriptionValidityWindow(d);
  return fortalezaParts(d).hour >= 12 ? w : nextWindow(w);
}

function lerAprazamento(v: unknown): AprazamentoMedico | null {
  const a = v as Partial<AprazamentoMedico> | null | undefined;
  if (!a || a.versao !== 1 || typeof a.janelaInicio !== "string" || !Array.isArray(a.horarios)) return null;
  if (Number.isNaN(new Date(a.janelaInicio).getTime())) return null;
  return a as AprazamentoMedico;
}

/** Hora local (0-23) de um instante. */
const horaLocal = (d: Date) => fortalezaParts(d).hour;

export interface EntradaHistorico {
  chave: string;
  farmaco: string;
  posologia: string;
  janelaInicio: Date;
  /** Horas do dia das doses aprazadas (inclui as que ficaram para a proxima). */
  horas: number[];
  ultimaDose: Date | null;
  /** Doses aprazadas (instantes): diz se as 12h de hoje ja estavam previstas. */
  doses: Date[];
  /**
   * Horas para uma vigencia SEGUINTE: sem a 1a dose imediata do ATB novo, que
   * nao vira horario fixo. Na mesma vigencia (reabrir "Aprazar") valem `horas`.
   */
  horasFixas: number[];
  /** Dieta/agua: modo e volumes conferidos (voltam na proxima prescricao). */
  modo?: ModoChecagem;
  volumePorHora?: Record<number, number>;
}

/**
 * Historico a partir de qualquer lista de itens (a prescricao atual, que na
 * renovacao das 05h herda o campo, e as anteriores). Fica a entrada mais
 * recente por chave.
 */
export function historicoDosItens(listas: unknown[][]): EntradaHistorico[] {
  const porChave = new Map<string, EntradaHistorico>();
  for (const lista of listas) {
    if (!Array.isArray(lista)) continue;
    for (const raw of lista) {
      const it = (raw ?? {}) as ItemBase & { aprazamentoMedico?: unknown };
      const a = lerAprazamento(it.aprazamentoMedico);
      if (!a) continue;
      // So vale se o item nao foi editado depois da conferencia.
      if (!assinaturaConfere(a, it)) continue;
      const ds = a.horarios.map((s) => new Date(s)).filter((d) => !Number.isNaN(d.getTime()));
      // Registro sem horario tambem entra (horas vazias): o mais recente vence e
      // apaga horarios de conferencias mais antigas.
      const horas = a.origem === "sem_horario" ? [] : [...new Set([...ds.map(horaLocal), ...(a.proximas ?? [])])];
      // ATB novo: a 1a dose imediata (hora da validacao) NAO entra nas horas que
      // se repetem no dia seguinte; senao um 6/6h iniciado as 08:10 voltava com
      // 08h e 09h. As seguintes ja estao na grade (regra 2 do HMDM).
      const fixas = iniciaNaValidacao(a.origem) ? ds.slice(1) : ds;
      const horasFixas = a.origem === "sem_horario" ? [] : [...new Set([...fixas.map(horaLocal), ...(a.proximas ?? [])])];
      const e: EntradaHistorico = {
        chave: chaveItem(it),
        farmaco: chaveFarmaco(it),
        posologia: norm(it.posology),
        janelaInicio: new Date(a.janelaInicio),
        horas,
        ultimaDose: ds.length ? ds.reduce((x, y) => (y > x ? y : x)) : null,
        doses: a.origem === "sem_horario" ? [] : ds,
        horasFixas,
        ...(a.modo ? { modo: a.modo } : {}),
        ...(a.volumePorHora ? { volumePorHora: lerVolumes(a.volumePorHora) } : {}),
      };
      const atual = porChave.get(e.chave);
      if (!atual || e.janelaInicio > atual.janelaInicio) porChave.set(e.chave, e);
    }
  }
  return [...porChave.values()].filter((e) => e.horas.length > 0);
}

export interface LinhaAprazamento {
  itemId: string;
  nome: string;
  resumo: string;
  mav: boolean;
  tipo: TipoAprazamento;
  /** Intervalo da posologia em horas (null sem grade). */
  intervaloH: number | null;
  origem: OrigemAprazamento;
  /** Opcoes de grade para o seletor ("anterior" quando ha historico). */
  opcoes: GradeOption[];
  opcaoKey: string | null;
  horarios: Date[];
  proximas: number[];
  /** Texto quando nao ha horario fixo. */
  semHorario: string | null;
  nota: string | null;
  aviso: string | null;
  /** Sugestao do sistema antes do ajuste manual (para "voltar a sugestao"). */
  sugestao?: LinhaAprazamento | null;
  /** Excecao da regra das 12h: a dose das 12h de HOJE continua (ATB novo, intervalo, transicao). */
  manter12Hoje?: boolean;
  /** Classe para intercalar (antitermico, analgesico, antibiotico, antiemetico). */
  classe?: ClasseFarmaco;
  /** Dieta/agua: volume por horario e modo de checagem. Ausente nos demais itens. */
  nutricao?: NutricaoDaLinha | null;
}

export interface NutricaoDaLinha {
  base: VolumeBase | null;
  modo: ModoChecagem;
  /** hora (0-23) -> mL */
  volumes: Record<number, number>;
  /** volumes editados pelo medico (nao recalcula ate trocar os horarios) */
  ajustado: boolean;
  aviso: string | null;
}

/** Le volumePorHora gravado ("9": 500) como hora -> mL validos. */
function lerVolumes(v: unknown): Record<number, number> {
  const out: Record<number, number> = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, ml] of Object.entries(v as Record<string, unknown>)) {
    const h = Number(k);
    if (Number.isInteger(h) && h >= 0 && h < 24 && typeof ml === "number" && Number.isFinite(ml) && ml > 0 && ml < 10000) out[h] = Math.round(ml);
  }
  return out;
}

const mlBr = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 0 });

/** Aviso da dieta: horarios diferentes das etapas, ou soma dos volumes diferente do volume do dia. */
function avisoVolumes(base: VolumeBase | null, horas: number[], volumes: Record<number, number>): string | null {
  if (!base || base.tipo !== "dia" || !horas.length) return null;
  const avisos: string[] = [];
  if (horas.length !== base.etapas) avisos.push(`${horas.length} ${horas.length === 1 ? "horário" : "horários"} para ${base.etapas} ${base.etapas === 1 ? "etapa" : "etapas"} prescritas`);
  const soma = horas.reduce((t, h) => t + (volumes[h] ?? 0), 0);
  if (soma !== Math.round(base.total)) avisos.push(`soma dos volumes ${mlBr(soma)} mL, prescrito ${mlBr(base.total)} mL/dia`);
  return avisos.length ? avisos.join(" · ") : null;
}

/** Volumes recalculados pelos horarios da linha (dia: divide o total; oferta: o mesmo em cada horario). */
function volumesPelosHorarios(base: VolumeBase | null, horas: number[]): Record<number, number> {
  const out: Record<number, number> = {};
  if (!base || !horas.length) return out;
  const partes = base.tipo === "dia" ? dividirVolume(base.total, horas.length) : horas.map(() => Math.round(base.ml));
  horas.forEach((h, i) => { if (partes[i] > 0) out[h] = partes[i]; });
  return out;
}

/**
 * Recalcula o volume por horario depois de mudar os horarios da linha
 * (grade, avulso, voltar a sugestao). Mantem o modo; volumes editados a mao
 * so permanecem se os horarios nao mudaram.
 */
function comVolumes(l: LinhaAprazamento, anterior?: NutricaoDaLinha | null): LinhaAprazamento {
  const nut = anterior ?? l.nutricao;
  if (!nut) return l;
  const horas = horasDaLinha(l);
  const mesmas = nut.ajustado && horas.length === Object.keys(nut.volumes).length && horas.every((h) => nut.volumes[h] != null);
  const volumes = mesmas ? { ...nut.volumes } : volumesPelosHorarios(nut.base, horas);
  return { ...l, nutricao: { ...nut, volumes, ajustado: mesmas, aviso: avisoVolumes(nut.base, horas, volumes) } };
}

export interface PlanoAprazamento {
  janela: ValidityWindow;
  agora: Date;
  linhas: LinhaAprazamento[];
}

const fmtHora = (d: Date) => {
  const p = fortalezaParts(d);
  return p.minute ? `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}` : `${String(p.hour).padStart(2, "0")}h`;
};
const fmtDuracao = (ms: number) => {
  const min = Math.round(ms / 60_000);
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
};

function textoSemHorario(item: ItemAprazavel): string {
  const f = item.frequencia;
  // Dieta/agua (23/12/2026): o texto ja vem pronto (vazao, tomadas).
  if (item.categoria === "nutrition" && item.nota) return item.nota;
  if (item.tipo === "continuo") return "contínuo · sem aprazamento";
  if (item.tipo === "manual") {
    // Hidratacao em "N etapas" (sem intervalo fixo): e manual de proposito.
    const etapas = f.tipo === "desconhecida" ? etapasLivres(f.bruto) : null;
    if (etapas) return `${etapas} etapas sem intervalo fixo · defina os horários`;
    return "frequência não reconhecida · aprazar à mão";
  }
  if (item.tipo === "orientacao") return item.nota ?? "orientação · sem horário";
  if (f.tipo === "acm") return "a critério médico";
  const ih = intervaloHoras(f);
  if (ih && (f.tipo === "intervalo" || f.tipo === "vezes_dia")) return `S/N · intervalo mín. ${ih}h`;
  if (item.nota) return item.nota;
  return "se necessário";
}

/**
 * Texto da coluna do impresso para item SEM horario fixo (S/N, continuo...),
 * usado quando a prescricao tem aprazamento conferido. null = nada a escrever
 * (dieta, item suspenso, item com grade).
 */
export function textoSemHorarioDoItem(raw: unknown, agora: Date = new Date()): string | null {
  const [i] = itensAprazaveis([raw], agora, { incluirNutricao: true, janela: janelaDaValidacao(agora) });
  if (!i || i.tipo === "grade") return null;
  return textoSemHorario(i);
}

/** Horas da opcao que caem antes de `desde` (ja passaram): vao para a proxima prescricao. */
function horasPassadas(horas: number[], w: ValidityWindow, desde: Date): number[] {
  return horas.filter((h) => windowHourToDate(w, h).getTime() < desde.getTime());
}

function horariosDasHoras(horas: number[], w: ValidityWindow, desde: Date): Date[] {
  return [...new Set(horas)]
    .map((h) => windowHourToDate(w, h))
    .filter((d) => d.getTime() >= desde.getTime() && d.getTime() < w.end.getTime())
    .sort((a, b) => a.getTime() - b.getTime());
}

// ─── Regra das 12h no fim do fluxo (15/12/2026) ──────────────────────────────

const HORA_PROJETADA = 12;
const posFluxo = (h: number) => (h - 13 + 24) % 24;

/**
 * Aplica a regra das 12h aos horarios de uma grade/lista de horas: tira as 12h
 * do inicio da vigencia (salvo excecao) e acrescenta as 12h do dia seguinte
 * (fim da vigencia) como ultima dose. Sem 12h nas horas, nada muda.
 */
function aplicarMeioDia(horarios: Date[], horas: number[], w: ValidityWindow, manter12Hoje: boolean): Date[] {
  if (!horas.includes(HORA_PROJETADA)) return horarios;
  const ini = w.start.getTime();
  const fim = w.end.getTime();
  const tinha = horarios.some((d) => d.getTime() === ini);
  const base = horarios.filter((d) => d.getTime() !== fim && d.getTime() !== ini);
  // Excecao: as 12h de hoje continuam se ja estavam (ATB novo, mesma vigencia conferida).
  if (manter12Hoje && tinha) base.push(new Date(ini));
  return [...base, new Date(fim)].sort((a, b) => a.getTime() - b.getTime());
}

/** 1a fase da hidratacao nova: na validacao; antes das 13h, as 14h do inicio da vigencia. */
function inicioHidratacaoNova(agora: Date, w: ValidityWindow): Date {
  return agora.getTime() < w.start.getTime() + HOUR_MS ? new Date(w.start.getTime() + 2 * HOUR_MS) : agora;
}

/** Proximas sem as 12h: com a regra, as 12h do dia seguinte ja estao na prescricao. */
function semMeioDia(horas: number[], gradeHoras: number[]): number[] {
  return gradeHoras.includes(HORA_PROJETADA) ? horas.filter((h) => h !== HORA_PROJETADA) : horas;
}

function avisoAtb(horarios: Date[], ih: number | null): string | null {
  if (horarios.length < 2 || !ih) return null;
  const gap = horarios[1].getTime() - horarios[0].getTime();
  if (gap >= ih * HOUR_MS - 60_000) return null;
  return `1ª → 2ª dose: ${fmtDuracao(gap)} (regra HMDM: seguintes na grade)`;
}

/**
 * Monta o plano para os itens ATIVOS e validados. `historico` vem de
 * historicoDosItens. `agora` = momento da validacao.
 */
export function planejarAprazamentoMedico(itens: unknown, historico: EntradaHistorico[], agora: Date): PlanoAprazamento {
  const w = janelaDaValidacao(agora);
  const desde = agora.getTime() > w.start.getTime() ? agora : w.start;
  const brutos = Array.isArray(itens) ? itens : [];
  const porId = new Map<string, ItemBase & { validated?: unknown }>();
  brutos.forEach((r, idx) => {
    const it = (r ?? {}) as ItemBase & { id?: unknown; validated?: unknown };
    porId.set(typeof it.id === "string" && it.id ? it.id : `idx-${idx}`, it);
  });
  // Catalogo legado ignorado: recomendacao vazia sempre.
  const aprazaveis = itensAprazaveis(brutos, agora, { incluirNutricao: true, janela: w })
    .filter((i) => porId.get(i.itemId)?.validated !== false)
    .map((i) => ({ ...i, recomendacao: [] as number[] }));

  const histPorChave = new Map(historico.map((e) => [e.chave, e]));
  const inicio = w.start.getTime();
  /**
   * Mantem as 12h de hoje so quando a MESMA vigencia ja foi conferida com elas
   * (reabrir "Aprazar"). Transicao nao mantem mais (17/12/2026).
   */
  const manter12 = (h: EntradaHistorico, _farmaco: string) =>
    h.janelaInicio.getTime() === inicio && h.doses.some((d) => d.getTime() === inicio);
  /** Horas do historico a repetir: todas na mesma vigencia; nas seguintes, sem a 1a dose imediata. */
  const horasDe = (h: EntradaHistorico) => (h.janelaInicio.getTime() === inicio ? h.horas : h.horasFixas);
  const histPorFarmaco = new Map<string, EntradaHistorico>();
  for (const e of historico) {
    const atual = histPorFarmaco.get(e.farmaco);
    if (!atual || e.janelaInicio > atual.janelaInicio) histPorFarmaco.set(e.farmaco, e);
  }

  const ocupados = new Map<number, ClasseFarmaco[]>();
  const ocupar = (d: Date, c: ClasseFarmaco) => {
    const h = horaLocal(d);
    ocupados.set(h, [...(ocupados.get(h) ?? []), c]);
  };

  const linhas = new Map<string, LinhaAprazamento>();
  const base = (i: ItemAprazavel): Omit<LinhaAprazamento, "origem" | "opcoes" | "opcaoKey" | "horarios" | "proximas" | "semHorario" | "nota" | "aviso"> => ({
    itemId: i.itemId, nome: i.nome, resumo: i.resumo, mav: i.mav, tipo: i.tipo, intervaloH: intervaloHoras(i.frequencia),
    classe: i.classe,
    ...(i.categoria === "nutrition" && i.volumeBase ? { nutricao: { base: i.volumeBase, modo: "horario" as const, volumes: {}, ajustado: false, aviso: null } } : {}),
  });
  /** Dieta/agua com historico: modo e volumes da conferencia anterior voltam (se os horarios forem os mesmos). */
  const nutDoHistorico = (l: LinhaAprazamento, h: EntradaHistorico | undefined): LinhaAprazamento => {
    if (!l.nutricao) return l;
    if (!h) return comVolumes(l);
    const vols = h.volumePorHora && Object.keys(h.volumePorHora).length ? h.volumePorHora : null;
    return comVolumes(l, { ...l.nutricao, modo: h.modo ?? "horario", volumes: vols ?? {}, ajustado: !!vols });
  };
  /** Grade da linha: a propria da dieta/agua em etapas, senao a da frequencia. */
  const opcoesDe = (i: ItemAprazavel): GradeOption[] => (i.opcoesProprias?.length ? i.opcoesProprias : gradeOptions(i.frequencia));

  // 1) Sem horario fixo. Se o mesmo item recebeu horarios avulsos do medico
  // numa prescricao anterior, volta com eles ("Como na anterior").
  for (const i of aprazaveis) {
    if (i.tipo === "grade") continue;
    const semHorarioLinha: LinhaAprazamento = {
      ...base(i), origem: "sem_horario", opcoes: [], opcaoKey: null, horarios: [], proximas: [],
      semHorario: textoSemHorario(i), nota: null, aviso: null,
    };
    const h = histPorChave.get(chaveItem(porId.get(i.itemId)));
    const manter = h ? manter12(h, chaveFarmaco(porId.get(i.itemId))) : false;
    const horarios = h ? aplicarMeioDia(horariosDasHoras(h.horas, w, desde), h.horas, w, manter) : [];
    if (!h || !horarios.length) { linhas.set(i.itemId, nutDoHistorico(semHorarioLinha, undefined)); continue; }
    horarios.forEach((d) => ocupar(d, i.classe));
    const mesmaVigencia = h.janelaInicio.getTime() === w.start.getTime();
    linhas.set(i.itemId, nutDoHistorico({
      ...base(i), origem: "anterior",
      opcoes: [{ key: "anterior", label: mesmaVigencia ? "Como conferido" : "Como na anterior", hours: [...h.horas] }],
      opcaoKey: "anterior", horarios, proximas: semMeioDia(horasPassadas(h.horas, w, desde), h.horas), semHorario: null,
      nota: mesmaVigencia ? "horários já conferidos nesta vigência" : "horários avulsos da prescrição anterior",
      aviso: avisoHorasAvulsas(h.horas, i.tipo, intervaloHoras(i.frequencia)),
      manter12Hoje: manter,
    }, h));
  }

  const grade = aprazaveis.filter((i) => i.tipo === "grade");

  // 2) Historico identico: mesmos horarios (ocupam a grade antes dos demais).
  const restantes: ItemAprazavel[] = [];
  for (const i of grade) {
    const h = histPorChave.get(chaveItem(porId.get(i.itemId)));
    // ATB iniciado hoje com historico de vigencia ANTERIOR e um reinicio: segue a regra do ATB novo.
    const reinicioAtb = i.novoAntibiotico && h && h.janelaInicio.getTime() < w.start.getTime();
    // Historico so com a 1a dose imediata (ex.: ATB 24/24h) nao tem horario fixo a repetir.
    if (!h || reinicioAtb || !horasDe(h).length) { restantes.push(i); continue; }
    const manter = manter12(h, chaveFarmaco(porId.get(i.itemId)));
    const hs = horasDe(h);
    const horarios = aplicarMeioDia(horariosDasHoras(hs, w, desde), hs, w, manter);
    horarios.forEach((d) => ocupar(d, i.classe));
    const mesmaVigencia = h.janelaInicio.getTime() === w.start.getTime();
    linhas.set(i.itemId, nutDoHistorico({
      ...base(i), origem: "anterior",
      opcoes: [{ key: "anterior", label: mesmaVigencia ? "Como conferido" : "Como na anterior", hours: [...hs] }, ...opcoesDe(i)],
      opcaoKey: "anterior", horarios, proximas: semMeioDia(horasPassadas(hs, w, desde), hs),
      semHorario: null,
      nota: mesmaVigencia ? "horários já conferidos nesta vigência" : "mesmo item e posologia: horários da prescrição anterior",
      aviso: null,
      manter12Hoje: manter,
    }, h));
  }

  // 3) Demais: ATB primeiro, depois a ordem da prescricao (mesma regra da enfermagem).
  const ordem = [...restantes.filter((i) => i.classe === "antibiotico"), ...restantes.filter((i) => i.classe !== "antibiotico")];
  for (const i of ordem) {
    // Hidratacao nova (sem historico do mesmo soro): 1a fase na hora da validacao, como o ATB novo.
    const hidratacaoNova = i.categoria === "hydration" && !histPorFarmaco.has(chaveFarmaco(porId.get(i.itemId)));
    const imediata = i.novoAntibiotico || hidratacaoNova;
    // Hidratacao nova validada antes das 13h: 1a fase as 14h, nao de manha (17/12/2026).
    const primeiraDose = hidratacaoNova && !i.novoAntibiotico ? inicioHidratacaoNova(agora, w) : agora;
    const s = suggestSchedule(
      { frequencia: i.posologia, classe: i.classe, novoAntibiotico: imediata, recomendacaoPrescricao: [], agora: desde, primeiraDose: imediata ? primeiraDose : undefined, meioDiaNoFim: true, opcoes: i.opcoesProprias ?? undefined },
      w,
      ocupados,
    );
    const opcoes = opcoesDe(i);
    const ih = intervaloHoras(i.frequencia);
    const prev = histPorFarmaco.get(chaveFarmaco(porId.get(i.itemId)));
    // Mesmo item (so a 1a dose imediata no historico, ex.: ATB 24/24h de ontem) nao e "posologia mudou".
    const mesmoItem = !!prev && prev.chave === chaveItem(porId.get(i.itemId));
    const mudou = !!prev && !mesmoItem && prev.janelaInicio.getTime() <= w.start.getTime();
    // Regra das 12h. So o ATB novo mantem as 12h de hoje (1a dose imediata e
    // seguintes na grade). Posologia mudou nao mantem mais (17/12/2026).
    const horasOpcao = s.option?.hours ?? [];
    const manter = imediata;
    s.horarios = aplicarMeioDia(s.horarios, horasOpcao, w, manter);
    s.horarios.forEach((d) => ocupar(d, i.classe));
    let nota: string | null = s.motivo;
    let aviso: string | null = null;
    let origem: OrigemAprazamento = i.novoAntibiotico ? "atb_novo" : hidratacaoNova ? "hidratacao_nova" : "grade";
    if (mudou && !imediata) {
      origem = "recalculado";
      const primeira = s.horarios[0];
      if (prev.ultimaDose && primeira && prev.ultimaDose.getTime() < primeira.getTime()) {
        const gap = primeira.getTime() - prev.ultimaDose.getTime();
        nota = `posologia mudou: ${fmtDuracao(gap)} desde a última dose aprazada (${fmtHora(prev.ultimaDose)})`;
        if (ih && gap < (ih - 1) * HOUR_MS) aviso = `intervalo desde a última dose (${fmtDuracao(gap)}) menor que ${ih}h`;
      } else {
        nota = "posologia mudou: recalculado pela grade";
      }
    }
    if (mesmoItem && !imediata && prev.ultimaDose && s.horarios[0] && prev.ultimaDose.getTime() < s.horarios[0].getTime()) {
      const gap = s.horarios[0].getTime() - prev.ultimaDose.getTime();
      nota = `seguintes na grade: ${fmtDuracao(gap)} desde a 1ª dose (${fmtHora(prev.ultimaDose)})`;
      if (ih && gap < (ih * HOUR_MS) / 2) aviso = `intervalo desde a 1ª dose (${fmtDuracao(gap)}) menor que metade de ${ih}h`;
    }
    if (imediata) aviso = avisoAtb(s.horarios, ih);
    linhas.set(i.itemId, nutDoHistorico({
      ...base(i), origem, opcoes, opcaoKey: s.option?.key ?? null,
      horarios: s.horarios,
      proximas: imediata || !s.option ? [] : semMeioDia(horasPassadas(s.option.hours, w, desde), s.option.hours),
      semHorario: s.horarios.length ? null : s.motivo, nota, aviso,
      manter12Hoje: manter,
    }, undefined));
  }

  // Ordem da prescricao.
  return { janela: w, agora, linhas: aprazaveis.map((i) => linhas.get(i.itemId)).filter((l): l is LinhaAprazamento => !!l) };
}

/** Troca a opcao de grade de uma linha (escolha do medico no seletor). */
export function trocarOpcao(plano: PlanoAprazamento, itemId: string, opcaoKey: string): PlanoAprazamento {
  const w = plano.janela;
  const desde = plano.agora.getTime() > w.start.getTime() ? plano.agora : w.start;
  return {
    ...plano,
    linhas: plano.linhas.map((atual) => {
      if (atual.itemId !== itemId) return atual;
      // Linha ajustada a mao: a opcao de grade volta a origem da sugestao.
      const l = atual.origem === "medico" && atual.sugestao ? atual.sugestao : atual;
      const o = l.opcoes.find((x) => x.key === opcaoKey);
      if (!o) return l;
      let horarios = aplicarMeioDia(horariosDasHoras(o.hours, w, desde), o.hours, w, !!l.manter12Hoje);
      let aviso: string | null = null;
      if (iniciaNaValidacao(l.origem)) {
        const ih = l.intervaloH;
        const primeira = l.origem === "hidratacao_nova" ? inicioHidratacaoNova(plano.agora, w) : plano.agora;
        horarios = [primeira, ...horarios.filter((d) => ih == null || d.getTime() - primeira.getTime() >= (ih * HOUR_MS) / 2)];
        aviso = avisoAtb(horarios, ih);
      }
      const nova: LinhaAprazamento = {
        ...l, opcaoKey, horarios, aviso,
        proximas: iniciaNaValidacao(l.origem) ? [] : semMeioDia(horasPassadas(o.hours, w, desde), o.hours),
        nota: opcaoKey === "anterior" ? l.nota : `${o.label} escolhida na conferência`,
      };
      // Dieta/agua: mantem o modo escolhido; volumes acompanham os novos horarios.
      return atual.nutricao ? comVolumes(nova, { ...atual.nutricao, ajustado: opcaoKey === "anterior" && !!l.nutricao?.ajustado, volumes: opcaoKey === "anterior" ? (l.nutricao?.volumes ?? {}) : {} }) : nova;
    }),
  };
}

/** Ordem do fluxo: 13h primeiro, 12h por ultimo (regra das 12h). */
const posNaJanela = posFluxo;

/** Horas (0-23) que a linha ocupa hoje: doses da vigencia + as que ficaram para a proxima. */
export function horasDaLinha(l: LinhaAprazamento): number[] {
  return [...new Set([...l.horarios.map(horaLocal), ...l.proximas])].sort((a, b) => posNaJanela(a) - posNaJanela(b));
}

/**
 * Avisos (nao bloqueiam) de horarios avulsos contra a posologia: intervalo
 * menor que o prescrito (ciclico em 24h) e numero de doses diferente do
 * esperado para item de horario fixo.
 */
export function avisoHorasAvulsas(horas: number[], tipo: TipoAprazamento, intervaloH: number | null): string | null {
  const hs = [...new Set(horas)].sort((a, b) => posNaJanela(a) - posNaJanela(b));
  if (!hs.length || !intervaloH) return null;
  const avisos: string[] = [];
  if (tipo === "grade" && 24 % intervaloH === 0 && hs.length !== 24 / intervaloH) {
    avisos.push(`${hs.length} ${hs.length === 1 ? "horário" : "horários"} para ${intervaloH}/${intervaloH}h (esperado ${24 / intervaloH})`);
  }
  if (hs.length > 1) {
    let menor = 24; let de = hs[0]; let ate = hs[1];
    hs.forEach((h, idx) => {
      const prox = hs[(idx + 1) % hs.length];
      const gap = (posNaJanela(prox) - posNaJanela(h) + 24) % 24 || 24;
      if (gap < menor) { menor = gap; de = h; ate = prox; }
    });
    if (menor < intervaloH) {
      const hh = (h: number) => `${String(h).padStart(2, "0")}h`;
      avisos.push(`${hh(de)} → ${hh(ate)}: ${menor}h, menor que o intervalo prescrito (${intervaloH}h)`);
    }
  }
  return avisos.length ? avisos.join(" · ") : null;
}

/**
 * Horarios AVULSOS escolhidos pelo medico (hora cheia), em qualquer item.
 * A hora em curso na validacao (ex.: 12h validando as 12:25) vale como dose
 * AGORA, nao como "proxima" — senao a 1a dose de um ATB sumiria ao ajustar.
 * Horas que ja passaram vao para a proxima prescricao, como na grade.
 * Lista vazia: item fica sem horario (enfermagem apraza).
 */
export function definirHorasAvulsas(plano: PlanoAprazamento, itemId: string, horas: number[]): PlanoAprazamento {
  const w = plano.janela;
  const desde = plano.agora.getTime() > w.start.getTime() ? plano.agora : w.start;
  const hs = [...new Set(horas.filter((h) => Number.isInteger(h) && h >= 0 && h < 24))].sort((a, b) => posNaJanela(a) - posNaJanela(b));
  return {
    ...plano,
    linhas: plano.linhas.map((l) => {
      if (l.itemId !== itemId) return l;
      // Sugestao = a linha planejada (grade, anterior...), mesmo apos varios ajustes.
      const sugestao = l.origem === "medico" ? (l.sugestao ?? null) : l;
      const manter = !!(sugestao ?? l).manter12Hoje;
      const horarios: Date[] = [];
      const proximas: number[] = [];
      for (const h of hs) {
        const d = windowHourToDate(w, h);
        if (h === HORA_PROJETADA && d.getTime() <= desde.getTime() - HOUR_MS) {
          // 12h ja passou (hora em curso fica de fora): so as 12h do dia seguinte.
          horarios.push(new Date(w.end.getTime()));
          continue;
        }
        if (h === HORA_PROJETADA && d.getTime() >= desde.getTime()) {
          // Regra das 12h: dose das 12h do dia seguinte; a de hoje so na excecao.
          if (manter) horarios.push(d);
          horarios.push(new Date(w.end.getTime()));
          continue;
        }
        if (d.getTime() >= desde.getTime()) { if (d.getTime() < w.end.getTime()) horarios.push(d); }
        else if (desde.getTime() - d.getTime() < HOUR_MS) horarios.push(new Date(desde.getTime()));
        else proximas.push(h);
      }
      horarios.sort((a, b) => a.getTime() - b.getTime());
      const nova: LinhaAprazamento = {
        ...l,
        origem: "medico" as const,
        opcaoKey: null,
        horarios,
        proximas,
        semHorario: horarios.length ? null : proximas.length ? "horários só na próxima vigência" : "sem horário · enfermagem apraza",
        nota: "horários avulsos definidos pelo médico",
        aviso: avisoHorasAvulsas(hs, l.tipo, l.intervaloH),
        sugestao,
      };
      return l.nutricao ? comVolumes(nova, { ...l.nutricao, ajustado: false }) : nova;
    }),
  };
}

// ─── Alternancia entre os horarios padrao (botoes do dialogo, 15/12/2026) ────

/** Opcoes do seletor da linha (as da sugestao, se a linha foi ajustada a mao). */
function opcoesDoSeletor(l: LinhaAprazamento): GradeOption[] {
  return l.origem === "medico" && l.sugestao ? l.sugestao.opcoes : l.opcoes;
}

/**
 * Proxima opcao do seletor, em ciclo (Padrao -> Alt 1 -> ... -> Padrao). Linha
 * com horario avulso vai para a primeira opcao. null: nada para alternar.
 */
export function proximaOpcao(l: LinhaAprazamento): string | null {
  const ops = opcoesDoSeletor(l);
  if (!ops.length) return null;
  const idx = l.origem === "medico" ? -1 : ops.findIndex((o) => o.key === l.opcaoKey);
  const prox = ops[(idx + 1) % ops.length];
  return prox.key === l.opcaoKey && l.origem !== "medico" ? null : prox.key;
}

/**
 * Linha que entra na alternancia em lote: esta numa opcao da GRADE (nao na
 * "anterior", que preserva a continuidade de ontem, nem em horario avulso) e
 * tem mais de uma opcao de grade.
 */
function elegivelEmLote(l: LinhaAprazamento): boolean {
  if (l.origem === "medico" || !l.opcaoKey || l.opcaoKey === "anterior" || l.intervaloH == null) return false;
  // Dieta/agua em etapas tem grade propria (9h/21h...): nao entra no lote dos medicamentos.
  if (l.opcoes.some((o) => o.key.startsWith("etapas"))) return false;
  return l.opcoes.filter((o) => o.key !== "anterior").length > 1;
}

export interface GrupoFrequencia {
  intervaloH: number;
  /** "6/6h" */
  rotulo: string;
  /** Opcao comum aos itens do grupo; null quando estao em opcoes diferentes. */
  opcaoKey: string | null;
  opcaoLabel: string;
  itens: number;
}

/** Frequencias com itens na grade, para o botao "alternar todos". */
export function gruposDeFrequencia(plano: PlanoAprazamento): GrupoFrequencia[] {
  const porIh = new Map<number, LinhaAprazamento[]>();
  for (const l of plano.linhas) {
    if (!elegivelEmLote(l)) continue;
    porIh.set(l.intervaloH as number, [...(porIh.get(l.intervaloH as number) ?? []), l]);
  }
  return [...porIh.entries()].sort((a, b) => a[0] - b[0]).map(([ih, ls]) => {
    const keys = new Set(ls.map((l) => l.opcaoKey));
    const key = keys.size === 1 ? ls[0].opcaoKey : null;
    const label = key ? (ls[0].opcoes.find((o) => o.key === key)?.label ?? key) : "misto";
    return { intervaloH: ih, rotulo: `${ih}/${ih}h`, opcaoKey: key, opcaoLabel: label, itens: ls.length };
  });
}

/**
 * Passa TODOS os itens elegiveis da frequencia para a proxima opcao da grade,
 * em ciclo. Grupo misto vai para a opcao seguinte a do primeiro item.
 * Itens "como na anterior" e avulsos ficam como estao.
 */
export function alternarFrequencia(plano: PlanoAprazamento, intervaloH: number): PlanoAprazamento {
  const ls = plano.linhas.filter((l) => l.intervaloH === intervaloH && elegivelEmLote(l));
  if (!ls.length) return plano;
  const ops = ls[0].opcoes.filter((o) => o.key !== "anterior");
  const grupo = gruposDeFrequencia(plano).find((g) => g.intervaloH === intervaloH);
  const atual = grupo?.opcaoKey ?? ls[0].opcaoKey;
  const prox = ops[(ops.findIndex((o) => o.key === atual) + 1) % ops.length];
  let out = plano;
  for (const l of ls) if (l.opcoes.some((o) => o.key === prox.key)) out = trocarOpcao(out, l.itemId, prox.key);
  return out;
}

/**
 * Choque de horario entre itens que se intercalam (antitermico, analgesico,
 * antibiotico, antiemetico), por item: "18h com Dipirona". A 1a dose imediata
 * do ATB novo nao conta (mesma regra da grade). Serve de aviso depois de
 * alternar opcoes; nao bloqueia.
 */
export function choquesDeHorario(plano: PlanoAprazamento): Map<string, string> {
  const INTERCALA = new Set<ClasseFarmaco>(["antitermico", "analgesico", "antibiotico", "antiemetico"]);
  const porHora = new Map<number, LinhaAprazamento[]>();
  for (const l of plano.linhas) {
    if (!l.classe || !INTERCALA.has(l.classe)) continue;
    const horas = new Set(l.horarios.filter((_, i) => !(i === 0 && iniciaNaValidacao(l.origem))).map(horaLocal));
    for (const h of horas) porHora.set(h, [...(porHora.get(h) ?? []), l]);
  }
  const out = new Map<string, string[]>();
  for (const [h, ls] of [...porHora.entries()].sort((a, b) => posFluxo(a[0]) - posFluxo(b[0]))) {
    if (ls.length < 2) continue;
    for (const l of ls) {
      const outros = ls.filter((x) => x.itemId !== l.itemId).map((x) => x.nome).join(", ");
      out.set(l.itemId, [...(out.get(l.itemId) ?? []), `${String(h).padStart(2, "0")}h com ${outros}`]);
    }
  }
  return new Map([...out.entries()].map(([k, v]) => [k, v.join(" · ")]));
}

/** Desfaz o ajuste manual da linha. */
export function restaurarSugestao(plano: PlanoAprazamento, itemId: string): PlanoAprazamento {
  return {
    ...plano,
    linhas: plano.linhas.map((l) => {
      if (l.itemId !== itemId || l.origem !== "medico" || !l.sugestao) return l;
      const s = l.sugestao;
      return s.nutricao && l.nutricao ? { ...s, nutricao: { ...s.nutricao, modo: l.nutricao.modo } } : s;
    }),
  };
}

// ─── Dieta e agua: modo de checagem e volume por horario (25/12/2026) ────────

const naLinha = (plano: PlanoAprazamento, itemId: string, f: (l: LinhaAprazamento, n: NutricaoDaLinha) => LinhaAprazamento): PlanoAprazamento => ({
  ...plano,
  linhas: plano.linhas.map((l) => (l.itemId === itemId && l.nutricao ? f(l, l.nutricao) : l)),
});

/** Horario (hora em negrito, volume embaixo) ou so o volume para a equipe checar. */
export function definirModoChecagem(plano: PlanoAprazamento, itemId: string, modo: ModoChecagem): PlanoAprazamento {
  return naLinha(plano, itemId, (l, n) => ({ ...l, nutricao: { ...n, modo } }));
}

/** Volume de uma etapa editado pelo medico (mL inteiro, 1 a 5000). Fora disso, nada muda. */
export function definirVolumeEtapa(plano: PlanoAprazamento, itemId: string, hora: number, ml: number): PlanoAprazamento {
  if (!Number.isFinite(ml) || ml < 1 || ml > 5000) return plano;
  return naLinha(plano, itemId, (l, n) => {
    const horas = horasDaLinha(l);
    if (!horas.includes(hora)) return l;
    const volumes = { ...n.volumes, [hora]: Math.round(ml) };
    return { ...l, nutricao: { ...n, volumes, ajustado: true, aviso: avisoVolumes(n.base, horas, volumes) } };
  });
}

/** Volta a divisao igual (resto na ultima etapa). */
export function redistribuirVolumes(plano: PlanoAprazamento, itemId: string): PlanoAprazamento {
  return naLinha(plano, itemId, (l, n) => comVolumes(l, { ...n, ajustado: false }));
}

/**
 * Campo a gravar no item. Linha sem horario grava um registro "sem_horario"
 * (nao sai no impresso): sobrescreve uma conferencia anterior da MESMA
 * vigencia e impede que o historico ressuscite horarios mais antigos.
 */
export function aprazamentoParaGravar(
  linha: LinhaAprazamento,
  item: ItemBase,
  plano: PlanoAprazamento,
  quem: { nome: string; crm: string },
  confirmadoEm: Date,
): AprazamentoMedico {
  const temHora = linha.horarios.length > 0 || linha.proximas.length > 0;
  return {
    versao: 1,
    janelaInicio: plano.janela.start.toISOString(),
    horarios: linha.horarios.map((d) => d.toISOString()),
    proximas: [...linha.proximas],
    origem: temHora ? linha.origem : "sem_horario",
    opcao: linha.opcaoKey,
    assinatura: chaveItem(item),
    confirmadoPor: quem.nome,
    confirmadoPorCrm: quem.crm,
    confirmadoEm: confirmadoEm.toISOString(),
    ...(temHora && linha.nutricao ? {
      modo: linha.nutricao.modo,
      volumePorHora: Object.fromEntries(horasDaLinha(linha).filter((h) => linha.nutricao!.volumes[h] > 0).map((h) => [String(h), linha.nutricao!.volumes[h]])),
    } : {}),
  };
}

/**
 * Aprazamento que pode sair no IMPRESSO deste item, ou null (coluna em branco).
 * Exige: item nao editado desde a conferencia e conferencia da MESMA vigencia
 * da validacao do item (a renovacao das 05h copia o campo; sem nova
 * conferencia, o de ontem nao sai no papel de hoje).
 */
export function aprazamentoParaImpressao(item: (ItemBase & { aprazamentoMedico?: unknown; validatedAt?: unknown; status?: unknown }) | null | undefined): AprazamentoMedico | null {
  if (!item || item.status === "suspended") return null;
  const a = lerAprazamento(item.aprazamentoMedico);
  // So doses da proxima prescricao (ex.: 24/24h validado depois das 16h) tambem
  // sai: antes a coluna ficava em branco e o item parecia nao aprazado.
  if (!a || a.origem === "sem_horario" || (!a.horarios.length && !(a.proximas ?? []).length)) return null;
  if (!assinaturaConfere(a, item)) return null;
  const v = typeof item.validatedAt === "string" ? new Date(item.validatedAt) : null;
  if (!v || Number.isNaN(v.getTime())) return null;
  if (janelaDaValidacao(v).start.toISOString() !== a.janelaInicio) return null;
  return a;
}

export interface CaixaHorario {
  rotulo: string; primeira: boolean; proxima: boolean; diaSeguinte?: boolean;
  /** Dieta/agua: volume (mL) gravado para esta hora; ausente = usar o volume do item. */
  volume?: number;
}

/** Dieta/agua conferida no modo "checar por volume": o impresso mostra so os volumes. */
export function checarPorVolume(a: AprazamentoMedico): boolean {
  return a.modo === "volume" && Object.keys(lerVolumes(a.volumePorHora)).length > 0;
}

/** Caixinhas do impresso, na ordem: doses aprazadas e, tracejadas, as da proxima prescricao. */
export function caixasDoImpresso(a: AprazamentoMedico): CaixaHorario[] {
  const ds = a.horarios.map((s) => new Date(s));
  // Regra das 12h: a dose no fim da vigencia (12h do dia seguinte) sai marcada.
  const fim = new Date(a.janelaInicio).getTime() + 24 * HOUR_MS;
  const vols = lerVolumes(a.volumePorHora);
  const comVol = (c: CaixaHorario, h: number): CaixaHorario => (vols[h] ? { ...c, volume: vols[h] } : c);
  const caixas: CaixaHorario[] = ds.map((d, idx) => {
    const diaSeguinte = d.getTime() === fim;
    return comVol({ rotulo: diaSeguinte ? `${fmtHora(d)} D+1` : fmtHora(d), primeira: idx === 0 && iniciaNaValidacao(a.origem), proxima: false, diaSeguinte }, horaLocal(d));
  });
  for (const h of a.proximas ?? []) caixas.push(comVol({ rotulo: `${String(h).padStart(2, "0")}h`, primeira: false, proxima: true }, h));
  return caixas;
}

/** Linha de rodape do impresso com quem conferiu (a mais recente entre os itens). */
export function rodapeAprazamento(itens: Array<{ aprazamentoMedico?: unknown } & ItemBase & { validatedAt?: unknown; status?: unknown }>): string | null {
  let ultimo: AprazamentoMedico | null = null;
  for (const it of itens) {
    const a = aprazamentoParaImpressao(it);
    if (a && (!ultimo || a.confirmadoEm > ultimo.confirmadoEm)) ultimo = a;
  }
  if (!ultimo) return null;
  const d = new Date(ultimo.confirmadoEm);
  const p = fortalezaParts(d);
  const quando = `${String(p.day).padStart(2, "0")}/${String(p.month).padStart(2, "0")}/${p.year} ${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
  const quem = [ultimo.confirmadoPor?.toUpperCase(), ultimo.confirmadoPorCrm ? `CRM ${ultimo.confirmadoPorCrm}` : ""].filter(Boolean).join(" · ") || "médico prescritor";
  const ajustado = itens.some((it) => aprazamentoParaImpressao(it)?.origem === "medico");
  return `Aprazamento sugerido pelo sistema (grade HMDM)${ajustado ? ", com horários ajustados pelo médico," : ""} e conferido por ${quem} em ${quando}.`;
}

export { fmtHora as formatarHoraAprazamento };
