/**
 * Nutricao (C3/ARS-07) — calculos puros da avaliacao, do monitoramento diario,
 * da curva evolutiva e da lista de trabalho. Sem Supabase; testavel via tsx.
 *
 * Fontes (nada e redigitado):
 *  - dieta vigente: itens category "nutrition" da prescricao ativa, texto por
 *    buildNutritionParts (a mesma frase do impresso da prescricao);
 *  - volume infundido: lancamentos "dieta_enteral" do balanco hidrico no
 *    periodo 07h-07h (o mesmo total do ENF-BH);
 *  - vomitos e evacuacoes: lancamentos do balanco; glicemia: sinais_vitais;
 *  - peso e altura: internacoes (fonte unica do peso de referencia).
 * A nutricionista decide: NRS, nivel de assistencia, antropometria, exame
 * fisico, metas, diagnostico, densidade da formula, TGI e conduta.
 */
import { buildNutritionParts, type NutritionPrintFields } from "./nutritionHydration.ts";

const r1 = (n: number) => Math.round(n * 10) / 10;

// ── NRS-2002 ────────────────────────────────────────────────────────────────
export const NRS_ESTADO: readonly string[] = [
  "Estado nutricional normal",
  "Perda de peso > 5% em 3 meses ou ingestão 50–75% da necessidade na última semana",
  "Perda de peso > 5% em 2 meses, ou IMC 18,5–20,5 com estado geral comprometido, ou ingestão 25–60%",
  "Perda de peso > 5% em 1 mês (> 15% em 3 meses), ou IMC < 18,5 com estado geral comprometido, ou ingestão 0–25%",
];
export const NRS_GRAVIDADE: readonly string[] = [
  "Necessidades nutricionais normais",
  "Fratura de quadril, crônico com complicação aguda (cirrose, DPOC), hemodiálise, diabetes, oncologia",
  "Cirurgia abdominal de grande porte, AVC, pneumonia grave, neoplasia hematológica",
  "Trauma craniano, transplante de medula, paciente de terapia intensiva (APACHE > 10)",
];

export interface NrsRespostas { estado: number | null; gravidade: number | null }
export interface NrsResultado { completo: boolean; escore: number | null; idade70: boolean; risco: boolean | null; texto: string }

export function idadeAnos(nascimento: string | null | undefined, ref: Date): number | null {
  if (!nascimento) return null;
  const n = new Date(`${nascimento.slice(0, 10)}T12:00:00Z`);
  if (isNaN(n.getTime())) return null;
  let a = ref.getUTCFullYear() - n.getUTCFullYear();
  const m = ref.getUTCMonth() - n.getUTCMonth();
  if (m < 0 || (m === 0 && ref.getUTCDate() < n.getUTCDate())) a--;
  return a >= 0 && a < 130 ? a : null;
}

export function calcularNrs(r: NrsRespostas, idade: number | null): NrsResultado {
  const idade70 = idade !== null && idade >= 70;
  const ok = (v: number | null) => v !== null && Number.isInteger(v) && v >= 0 && v <= 3;
  if (!ok(r.estado) || !ok(r.gravidade)) {
    return { completo: false, escore: null, idade70, risco: null, texto: "Triagem incompleta" };
  }
  const escore = (r.estado as number) + (r.gravidade as number) + (idade70 ? 1 : 0);
  const risco = escore >= 3;
  return { completo: true, escore, idade70, risco, texto: risco ? "Com risco nutricional (≥ 3)" : "Sem risco · retriar em 7 dias" };
}

// ── Nivel de assistencia e reavaliacao ───────────────────────────────────────
export type NivelAssistencia = "primario" | "secundario" | "terciario";
export const NIVEIS: readonly { key: NivelAssistencia; label: string; dias: number }[] = [
  { key: "primario", label: "Primário", dias: 15 },
  { key: "secundario", label: "Secundário", dias: 10 },
  { key: "terciario", label: "Terciário", dias: 7 },
];

/** Proxima reavaliacao (yyyy-mm-dd) a partir do dia da avaliacao, pelo nivel. */
export function proximaReavaliacao(dataIso: string, nivel: NivelAssistencia | null): string | null {
  const n = NIVEIS.find((x) => x.key === nivel);
  if (!n) return null;
  const d = new Date(`${dataIso.slice(0, 10)}T12:00:00Z`);
  if (isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + n.dias);
  return d.toISOString().slice(0, 10);
}

// ── Antropometria e necessidades ─────────────────────────────────────────────
export interface Antropometria { imc: number | null; pesoIdeal: number | null; classificacaoImc: string | null }

export function calcularAntropometria(pesoKg: number | null, alturaCm: number | null): Antropometria {
  if (!pesoKg || !alturaCm || pesoKg <= 0 || alturaCm < 50 || alturaCm > 250) return { imc: null, pesoIdeal: null, classificacaoImc: null };
  const m = alturaCm / 100;
  const imc = r1(pesoKg / (m * m));
  const pesoIdeal = r1(22 * m * m);
  const classificacaoImc = imc < 18.5 ? "Baixo peso" : imc < 25 ? "Eutrofia" : imc < 30 ? "Sobrepeso" : "Obesidade";
  return { imc, pesoIdeal, classificacaoImc };
}

export const OPCOES_KCAL_KG = [20, 25, 30] as const;
export const OPCOES_PTN_G_KG = [1.2, 1.5, 2.0] as const;

export function necessidades(pesoKg: number | null, kcalKg: number | null, ptnGKg: number | null): { getKcal: number | null; ptnG: number | null } {
  const ok = (v: number | null): v is number => v !== null && Number.isFinite(v) && v > 0;
  return {
    getKcal: ok(pesoKg) && ok(kcalKg) ? Math.round(pesoKg * kcalKg) : null,
    ptnG: ok(pesoKg) && ok(ptnGKg) ? Math.round(pesoKg * ptnGKg) : null,
  };
}

export const DIAGNOSTICOS_NUTRICIONAIS: readonly string[] = [
  "Sem desnutrição",
  "Desnutrição não grave · inanição",
  "Desnutrição não grave · doença aguda",
  "Desnutrição não grave · doença crônica",
  "Desnutrição grave · inanição",
  "Desnutrição grave · doença aguda",
  "Desnutrição grave · doença crônica",
  "Alto risco para desnutrição",
];

export const EXAME_FISICO = {
  depleção: ["Ausente", "Leve", "Moderada", "Grave"],
  edema: ["Ausente", "+", "++", "+++", "++++"],
  lpp: ["Ausente", "+", "++"],
} as const;

export interface AvaliacaoInput {
  dataIso: string;
  nrs: NrsRespostas;
  idade: number | null;
  nivel: NivelAssistencia | null;
  pesoKg: number | null;
  alturaCm: number | null;
  kcalKg: number | null;
  ptnGKg: number | null;
  diagnostico: string;
  conduta: string;
}

export function conferirAvaliacao(a: AvaliacaoInput): string[] {
  const f: string[] = [];
  if (!calcularNrs(a.nrs, a.idade).completo) f.push("triagem NRS-2002");
  if (!a.nivel) f.push("nível de assistência");
  if (!a.pesoKg) f.push("peso");
  if (!a.kcalKg) f.push("meta de kcal/kg");
  if (!a.ptnGKg) f.push("meta de proteína g/kg");
  if (!a.diagnostico.trim()) f.push("diagnóstico nutricional");
  if (a.conduta.trim().length < 3) f.push("conduta");
  return f;
}

// ── Dieta vigente (da prescricao) ────────────────────────────────────────────
export interface DietaVigente {
  texto: string;
  modalidade: "enteral" | "oral" | "parenteral" | "zero" | "outra";
  vazaoMlH: number | null;
  volumeDiaMl: number | null;
}

interface ItemPrescricao extends NutritionPrintFields { name?: string; category?: string; status?: string; [k: string]: unknown }

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};

const ITEM_INATIVO = new Set(["suspended", "suspenso", "cancelled", "cancelado", "inactive"]);

/** Dietas ativas da prescricao. Texto = nome + buildNutritionParts (fonte unica). */
export function dietasDaPrescricao(itens: unknown): DietaVigente[] {
  if (!Array.isArray(itens)) return [];
  return (itens as ItemPrescricao[])
    // agua (flush/oferta hidrica) e hidratacao, nao dieta: fica no BH, fora da oferta calorica
    .filter((i) => i && i.category === "nutrition" && i.nutritionType !== "water" && !ITEM_INATIVO.has(String(i.status ?? "")))
    .map((i) => {
      const t = String(i.nutritionType ?? "");
      const modalidade: DietaVigente["modalidade"] =
        t === "diet_enteral" ? "enteral" : t === "diet_oral" || t === "supplement" ? "oral"
          : t === "diet_parenteral" || t === "npt" ? "parenteral" : t === "zero" ? "zero" : "outra";
      const partes = buildNutritionParts(i);
      const nome = String(i.name ?? "").trim();
      return {
        texto: [nome, ...partes].filter(Boolean).join(" · "),
        modalidade,
        vazaoMlH: modalidade === "enteral" && i.nutRateMode !== "gtt" ? num(i.infusionRate) : null,
        volumeDiaMl: num(i.nutVolDay) ?? (modalidade === "parenteral" ? num(i.volumeTotal) : null),
      };
    })
    .filter((d) => d.texto);
}

// ── Monitoramento do dia ─────────────────────────────────────────────────────
export interface LancamentoBH { data_hora: string; categoria: string; volume_ml: number | string | null; anulado_em?: string | null }
export interface Glicemia { data_hora: string; valor: number }

export function dentro(iso: string, ini: Date, fim: Date): boolean {
  const t = new Date(iso).getTime();
  return t >= ini.getTime() && t < fim.getTime();
}

export interface ResumoBH { infundidoEnteralMl: number; vomitos: number; vomitoMl: number; evacuacoes: number; lancamentosDieta: number }

export function resumoBalanco(lanc: LancamentoBH[], ini: Date, fim: Date): ResumoBH {
  const v = lanc.filter((l) => !l.anulado_em && dentro(l.data_hora, ini, fim));
  const vol = (l: LancamentoBH) => Number(l.volume_ml) || 0;
  const dieta = v.filter((l) => l.categoria === "dieta_enteral");
  const vom = v.filter((l) => l.categoria === "vomito");
  return {
    infundidoEnteralMl: r1(dieta.reduce((s, l) => s + vol(l), 0)),
    lancamentosDieta: dieta.length,
    vomitos: vom.length,
    vomitoMl: r1(vom.reduce((s, l) => s + vol(l), 0)),
    evacuacoes: v.filter((l) => l.categoria === "evacuacao").length,
  };
}

export function resumoGlicemia(g: Glicemia[], ini: Date, fim: Date): { n: number; min: number | null; max: number | null; media: number | null; acima180: number; abaixo70: number } {
  const v = g.filter((x) => Number.isFinite(x.valor) && x.valor > 0 && dentro(x.data_hora, ini, fim)).map((x) => x.valor);
  if (!v.length) return { n: 0, min: null, max: null, media: null, acima180: 0, abaixo70: 0 };
  return {
    n: v.length,
    min: Math.min(...v),
    max: Math.max(...v),
    media: Math.round(v.reduce((s, x) => s + x, 0) / v.length),
    acima180: v.filter((x) => x > 180).length,
    abaixo70: v.filter((x) => x < 70).length,
  };
}

export interface OfertaInput {
  infundidoMl: number;
  /** kcal por mL da formula enteral (ex.: 1,2) — informado pela nutricionista */
  densidadeKcalMl: number | null;
  /** g de proteina por litro da formula enteral */
  ptnGL: number | null;
  /** kcal e proteina de outras vias (oral, NPT, modulos), estimadas pela nutricionista */
  kcalOutras: number | null;
  ptnOutrasG: number | null;
  metaKcal: number | null;
  metaPtnG: number | null;
}

export interface Oferta { kcal: number; ptnG: number; adequacaoKcal: number | null; adequacaoPtn: number | null }

export function calcularOferta(o: OfertaInput): Oferta {
  const kcal = Math.round(o.infundidoMl * (o.densidadeKcalMl ?? 0) + (o.kcalOutras ?? 0));
  const ptnG = Math.round((o.infundidoMl * (o.ptnGL ?? 0)) / 1000 + (o.ptnOutrasG ?? 0));
  const pct = (v: number, meta: number | null) => (meta && meta > 0 ? Math.round((v / meta) * 100) : null);
  return { kcal, ptnG, adequacaoKcal: pct(kcal, o.metaKcal), adequacaoPtn: pct(ptnG, o.metaPtnG) };
}

export const MOTIVOS_PAUSA = ["Banho no leito", "Exame / transporte", "Procedimento", "Jejum para extubação", "Intolerância (resíduo/vômito)", "Outro"] as const;

export interface Pausa { inicio: string; fim: string; motivo: string }

/** Horas pausadas no dia (sobreposicoes contam uma vez). Pausas "HH:MM" no dia do BH. */
export function horasPausadas(pausas: Pausa[]): number {
  const min = (s: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
    if (!m) return null;
    const h = Number(m[1]); const mi = Number(m[2]);
    if (h > 23 || mi > 59) return null;
    // dia do BH comeca as 07h: 00h-06h59 pertencem ao fim do periodo
    return ((h - 7 + 24) % 24) * 60 + mi;
  };
  const iv = pausas
    .map((p) => [min(p.inicio), min(p.fim)] as const)
    .filter((x): x is readonly [number, number] => x[0] !== null && x[1] !== null && x[1] > x[0])
    .sort((a, b) => a[0] - b[0]);
  let total = 0; let s = -1; let e = -1;
  for (const [a, b] of iv) {
    if (a > e) { if (e > s) total += e - s; s = a; e = b; } else e = Math.max(e, b);
  }
  if (e > s) total += e - s;
  return r1(total / 60);
}

export interface Tgi { residuoMl: number | null; distensao: boolean; diarreia: boolean; constipacao: boolean; bristol: number | null }

// ── Curva evolutiva ──────────────────────────────────────────────────────────
export interface MonitoramentoRow {
  data: string;
  status: string;
  volume_infundido_ml: number | string | null;
  kcal_ofertada: number | null;
  ptn_ofertada_g: number | null;
  adequacao_pct: number | null;
  adequacao_ptn_pct: number | null;
  meta_kcal?: number | null;
  glicemias?: unknown;
  tgi?: unknown;
  dieta?: unknown;
  pausas?: unknown;
}

export interface PontoCurva { data: string; kcalPct: number | null; ptnPct: number | null; infundidoMl: number | null; glicemiaMax: number | null; residuoMl: number | null; jejum: boolean; confirmado: boolean;
  prescritoMl: number | null; vazaoMlH: number | null; pausasH: number; motivosPausa: string[] }

export function curvaEvolutiva(rows: MonitoramentoRow[], ultimosDias = 14): PontoCurva[] {
  return [...rows]
    .sort((a, b) => a.data.localeCompare(b.data))
    .slice(-ultimosDias)
    .map((r) => {
      const g = (r.glicemias ?? {}) as { max?: number | null };
      const t = (r.tgi ?? {}) as { residuoMl?: number | null };
      const d = (r.dieta ?? {}) as { modalidade?: string; volumeDiaMl?: number | null; vazaoMlH?: number | null };
      const ps = (Array.isArray(r.pausas) ? r.pausas : []) as Pausa[];
      return {
        data: r.data,
        kcalPct: r.adequacao_pct ?? null,
        ptnPct: r.adequacao_ptn_pct ?? null,
        infundidoMl: r.volume_infundido_ml === null || r.volume_infundido_ml === undefined ? null : Number(r.volume_infundido_ml),
        glicemiaMax: typeof g.max === "number" ? g.max : null,
        residuoMl: typeof t.residuoMl === "number" ? t.residuoMl : null,
        jejum: d.modalidade === "zero",
        confirmado: r.status === "confirmado",
        prescritoMl: typeof d.volumeDiaMl === "number" ? d.volumeDiaMl : null,
        vazaoMlH: typeof d.vazaoMlH === "number" ? d.vazaoMlH : null,
        pausasH: horasPausadas(ps),
        motivosPausa: [...new Set(ps.map((p) => p.motivo).filter(Boolean))],
      };
    });
}

// ── Lista de trabalho ────────────────────────────────────────────────────────
export type SituacaoChave = "avaliacao_pendente" | "jejum" | "abaixo_meta" | "reavaliar" | "na_meta" | "sem_dados";
export interface Situacao { chave: SituacaoChave; texto: string; tom: "vermelho" | "laranja" | "ambar" | "azul" | "verde" | "neutro"; prioridade: number }

export interface SituacaoInput {
  agora: Date;
  entradaIso: string | null;
  ultimaAvaliacao: { data_hora: string; proxima_reavaliacao: string | null } | null;
  ultimoMonitoramento: { data: string; adequacao_pct: number | null } | null;
  dietas: DietaVigente[];
  prazoAvaliacaoH?: number;
}

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** "Ausencia nao alarma": so acende o que tem acao concreta pendente. */
export function situacaoNutricional(s: SituacaoInput): Situacao[] {
  const out: Situacao[] = [];
  const prazo = s.prazoAvaliacaoH ?? 48;
  if (!s.ultimaAvaliacao) {
    const h = s.entradaIso ? Math.floor((s.agora.getTime() - new Date(s.entradaIso).getTime()) / 3_600_000) : null;
    out.push({
      chave: "avaliacao_pendente",
      texto: h === null ? "Avaliação inicial pendente"
        : h > prazo ? `Avaliação inicial atrasada · ${h >= 72 ? `${Math.floor(h / 24)} dias` : `${h}h`}`
        : `Avaliação inicial · ${h}h de ${prazo}h`,
      tom: h !== null && h > prazo - 12 ? "vermelho" : "ambar",
      prioridade: 0,
    });
  }
  if (s.dietas.some((d) => d.modalidade === "zero") && !s.dietas.some((d) => d.modalidade !== "zero" && d.modalidade !== "outra")) {
    out.push({ chave: "jejum", texto: "Em jejum (prescrição)", tom: "laranja", prioridade: 1 });
  }
  const adeq = s.ultimoMonitoramento?.adequacao_pct ?? null;
  if (adeq !== null && adeq < 80) out.push({ chave: "abaixo_meta", texto: `Abaixo da meta · ${adeq}%`, tom: "ambar", prioridade: 2 });
  const prox = s.ultimaAvaliacao?.proxima_reavaliacao ?? null;
  if (prox) {
    const amanha = new Date(s.agora.getTime() + 86_400_000).toISOString().slice(0, 10);
    if (prox <= amanha) out.push({ chave: "reavaliar", texto: `Reavaliar até ${ddmm(prox)}`, tom: "azul", prioridade: 3 });
  }
  if (!out.length && adeq !== null) out.push({ chave: "na_meta", texto: `Na meta · ${adeq}%`, tom: "verde", prioridade: 9 });
  if (!out.length) out.push({ chave: "sem_dados", texto: "—", tom: "neutro", prioridade: 10 });
  return out.sort((a, b) => a.prioridade - b.prioridade);
}
