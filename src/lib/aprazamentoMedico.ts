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
 * O horario legado do catalogo (item.schedule) e IGNORADO aqui.
 *
 * Vigencia: sempre a que comeca as 12h. Validacao antes das 12h apraza a
 * vigencia que comeca as 12h do mesmo dia.
 *
 * Gravacao: campo `aprazamentoMedico` dentro do proprio item em
 * prescricoes.itens (sem tabela nova). A tabela `aprazamentos` continua
 * exclusiva do enfermeiro e nao e tocada.
 */
import {
  gradeOptions, intervaloHoras, suggestSchedule,
  type ClasseFarmaco, type GradeOption,
} from "./aprazamentoHmdm.ts";
import { itensAprazaveis, type ItemAprazavel, type TipoAprazamento } from "./aprazamentoItens.ts";
import { nextWindow, prescriptionValidityWindow, windowHourToDate, type ValidityWindow } from "./prescriptionValidity.ts";
import { fortalezaParts } from "./docPrefixes.ts";

const HOUR_MS = 3_600_000;

export type OrigemAprazamento = "anterior" | "recalculado" | "grade" | "atb_novo" | "sem_horario";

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
  /** Nome+dose+via+posologia no momento da conferencia: item editado depois sai em branco. */
  assinatura: string;
  confirmadoPor: string;
  confirmadoPorCrm: string;
  confirmadoEm: string;
}

const norm = (v: unknown) =>
  (typeof v === "string" ? v : typeof v === "number" ? String(v) : "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

interface ItemBase { name?: unknown; dose?: unknown; route?: unknown; posology?: unknown }

/** Identidade do item para o historico: mesmo farmaco, dose, via e posologia. */
export function chaveItem(it: ItemBase | null | undefined): string {
  if (!it) return "";
  return [norm(it.name), norm(it.dose), norm(it.route), norm(it.posology)].join("|");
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
      if (!a || a.origem === "sem_horario") continue;
      // So vale se o item nao foi editado depois da conferencia.
      if (a.assinatura !== chaveItem(it)) continue;
      const ds = a.horarios.map((s) => new Date(s)).filter((d) => !Number.isNaN(d.getTime()));
      const horas = [...new Set([...ds.map(horaLocal), ...(a.proximas ?? [])])];
      if (!horas.length) continue;
      const e: EntradaHistorico = {
        chave: a.assinatura,
        farmaco: chaveFarmaco(it),
        posologia: norm(it.posology),
        janelaInicio: new Date(a.janelaInicio),
        horas,
        ultimaDose: ds.length ? ds.reduce((x, y) => (y > x ? y : x)) : null,
      };
      const atual = porChave.get(e.chave);
      if (!atual || e.janelaInicio > atual.janelaInicio) porChave.set(e.chave, e);
    }
  }
  return [...porChave.values()];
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
  if (item.tipo === "continuo") return "contínuo · sem aprazamento";
  if (item.tipo === "manual") return "frequência não reconhecida · aprazar à mão";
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
  const [i] = itensAprazaveis([raw], agora);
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
  const aprazaveis = itensAprazaveis(brutos, agora)
    .filter((i) => porId.get(i.itemId)?.validated !== false)
    .map((i) => ({ ...i, recomendacao: [] as number[] }));

  const histPorChave = new Map(historico.map((e) => [e.chave, e]));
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
  });

  // 1) Sem horario fixo.
  for (const i of aprazaveis) {
    if (i.tipo === "grade") continue;
    linhas.set(i.itemId, {
      ...base(i), origem: "sem_horario", opcoes: [], opcaoKey: null, horarios: [], proximas: [],
      semHorario: textoSemHorario(i), nota: null, aviso: null,
    });
  }

  const grade = aprazaveis.filter((i) => i.tipo === "grade");

  // 2) Historico identico: mesmos horarios (ocupam a grade antes dos demais).
  const restantes: ItemAprazavel[] = [];
  for (const i of grade) {
    const h = histPorChave.get(chaveItem(porId.get(i.itemId)));
    // ATB iniciado hoje com historico de vigencia ANTERIOR e um reinicio: segue a regra do ATB novo.
    const reinicioAtb = i.novoAntibiotico && h && h.janelaInicio.getTime() < w.start.getTime();
    if (!h || reinicioAtb) { restantes.push(i); continue; }
    const horarios = horariosDasHoras(h.horas, w, desde);
    horarios.forEach((d) => ocupar(d, i.classe));
    const mesmaVigencia = h.janelaInicio.getTime() === w.start.getTime();
    linhas.set(i.itemId, {
      ...base(i), origem: "anterior",
      opcoes: [{ key: "anterior", label: mesmaVigencia ? "Como conferido" : "Como na anterior", hours: [...h.horas] }, ...gradeOptions(i.frequencia)],
      opcaoKey: "anterior", horarios, proximas: horasPassadas(h.horas, w, desde),
      semHorario: null,
      nota: mesmaVigencia ? "horários já conferidos nesta vigência" : "mesmo item e posologia: horários da prescrição anterior",
      aviso: null,
    });
  }

  // 3) Demais: ATB primeiro, depois a ordem da prescricao (mesma regra da enfermagem).
  const ordem = [...restantes.filter((i) => i.classe === "antibiotico"), ...restantes.filter((i) => i.classe !== "antibiotico")];
  for (const i of ordem) {
    const s = suggestSchedule(
      { frequencia: i.posologia, classe: i.classe, novoAntibiotico: i.novoAntibiotico, recomendacaoPrescricao: [], agora: desde, primeiraDose: i.novoAntibiotico ? agora : undefined },
      w,
      ocupados,
    );
    s.horarios.forEach((d) => ocupar(d, i.classe));
    const opcoes = gradeOptions(i.frequencia);
    const ih = intervaloHoras(i.frequencia);
    const prev = histPorFarmaco.get(chaveFarmaco(porId.get(i.itemId)));
    const mudou = !!prev && prev.janelaInicio.getTime() <= w.start.getTime();
    let nota: string | null = s.motivo;
    let aviso: string | null = null;
    let origem: OrigemAprazamento = i.novoAntibiotico ? "atb_novo" : "grade";
    if (mudou && !i.novoAntibiotico) {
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
    if (i.novoAntibiotico) aviso = avisoAtb(s.horarios, ih);
    linhas.set(i.itemId, {
      ...base(i), origem, opcoes, opcaoKey: s.option?.key ?? null,
      horarios: s.horarios,
      proximas: i.novoAntibiotico || !s.option ? [] : horasPassadas(s.option.hours, w, desde),
      semHorario: s.horarios.length ? null : s.motivo, nota, aviso,
    });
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
    linhas: plano.linhas.map((l) => {
      if (l.itemId !== itemId) return l;
      const o = l.opcoes.find((x) => x.key === opcaoKey);
      if (!o) return l;
      let horarios = horariosDasHoras(o.hours, w, desde);
      let aviso: string | null = null;
      if (l.origem === "atb_novo") {
        const ih = l.intervaloH;
        const primeira = plano.agora;
        horarios = [primeira, ...horarios.filter((d) => ih == null || d.getTime() - primeira.getTime() >= (ih * HOUR_MS) / 2)];
        aviso = avisoAtb(horarios, ih);
      }
      return {
        ...l, opcaoKey, horarios, aviso,
        proximas: l.origem === "atb_novo" ? [] : horasPassadas(o.hours, w, desde),
        nota: opcaoKey === "anterior" ? l.nota : `${o.label} escolhida na conferência`,
      };
    }),
  };
}

/** Campo a gravar no item; null quando a linha nao tem horario. */
export function aprazamentoParaGravar(
  linha: LinhaAprazamento,
  item: ItemBase,
  plano: PlanoAprazamento,
  quem: { nome: string; crm: string },
  confirmadoEm: Date,
): AprazamentoMedico | null {
  if (!linha.horarios.length) return null;
  return {
    versao: 1,
    janelaInicio: plano.janela.start.toISOString(),
    horarios: linha.horarios.map((d) => d.toISOString()),
    proximas: [...linha.proximas],
    origem: linha.origem,
    opcao: linha.opcaoKey,
    assinatura: chaveItem(item),
    confirmadoPor: quem.nome,
    confirmadoPorCrm: quem.crm,
    confirmadoEm: confirmadoEm.toISOString(),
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
  if (!a || a.origem === "sem_horario" || !a.horarios.length) return null;
  if (a.assinatura !== chaveItem(item)) return null;
  const v = typeof item.validatedAt === "string" ? new Date(item.validatedAt) : null;
  if (!v || Number.isNaN(v.getTime())) return null;
  if (janelaDaValidacao(v).start.toISOString() !== a.janelaInicio) return null;
  return a;
}

export interface CaixaHorario { rotulo: string; primeira: boolean; proxima: boolean }

/** Caixinhas do impresso, na ordem: doses aprazadas e, tracejadas, as da proxima prescricao. */
export function caixasDoImpresso(a: AprazamentoMedico): CaixaHorario[] {
  const ds = a.horarios.map((s) => new Date(s));
  const caixas: CaixaHorario[] = ds.map((d, idx) => ({ rotulo: fmtHora(d), primeira: idx === 0 && a.origem === "atb_novo", proxima: false }));
  for (const h of a.proximas ?? []) caixas.push({ rotulo: `${String(h).padStart(2, "0")}h`, primeira: false, proxima: true });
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
  return `Aprazamento sugerido pelo sistema (grade HMDM) e conferido por ${quem} em ${quando}.`;
}

export { fmtHora as formatarHoraAprazamento };
