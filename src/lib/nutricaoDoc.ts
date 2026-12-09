/**
 * Corpo do PDF NUT-AVA (avaliacao nutricional), A4 retrato, Norma Zero.
 * Puro: recebe a MESMA linha gravada em avaliacoes_nutricionais (e os ultimos
 * monitoramentos) e devolve HTML. Campo ausente sai como "—", nunca inventado.
 */
import { NRS_ESTADO, NRS_GRAVIDADE, NIVEIS, curvaEvolutiva, type MonitoramentoRow } from "./nutricao.ts";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
const v = (x: unknown, suf = "") => (x === null || x === undefined || x === "" ? "—" : `${esc(String(x))}${suf}`);
const nf = (x: number | null | undefined, suf = "") => (x === null || x === undefined || !Number.isFinite(Number(x)) ? "—" : `${Number(x).toLocaleString("pt-BR")}${suf}`);
const dmy = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");

export interface AvaliacaoDoc {
  data_hora: string; tipo: string;
  nrs2002: Record<string, unknown> | null; nrs_escore: number | null; nivel_assistencia: string | null; proxima_reavaliacao: string | null;
  antropometria: Record<string, unknown> | null; exame_fisico: Record<string, unknown> | null; peso_usado_kg: number | null;
  meta_kcal_kg: number | null; meta_ptn_g_kg: number | null; get_kcal: number | null; meta_kcal: number | null; meta_ptn_g: number | null;
  via: string | null; dieta_prescrita: string | null; diagnostico_nutricional: string | null; conduta: string | null;
  registrado_por_nome: string | null; anulado_em?: string | null; motivo_anulacao?: string | null;
}

export function buildAvaliacaoNutricionalBody(a: AvaliacaoDoc, monit: MonitoramentoRow[] = []): string {
  const n = (a.nrs2002 ?? {}) as { estado?: number; gravidade?: number; idade?: number | null; idade70?: boolean };
  const an = (a.antropometria ?? {}) as { peso_kg?: number; peso_origem?: string; altura_cm?: number; imc?: number; classificacao?: string; peso_ideal?: number; cb_cm?: number; cp_cm?: number };
  const ex = (a.exame_fisico ?? {}) as { deplecao?: string; edema?: string; lpp?: string; distensao?: string; observacao?: string };
  const nivel = NIVEIS.find((x) => x.key === a.nivel_assistencia)?.label ?? null;
  const linha = (k: string, val: string) => `<tr><th>${esc(k)}</th><td>${val}</td></tr>`;
  const sec = (t: string, corpo: string) => `<section class="na-sec"><h4>${esc(t)}</h4>${corpo}</section>`;

  const anx = an as typeof an & { inicio_tn?: string | null };
  const exx = ex as typeof ex & { ascite?: string | null; ictericia?: string | null };
  const risco = a.nrs_escore === null ? "—" : a.nrs_escore >= 3 ? "Com risco nutricional" : "Sem risco (retriar em 7 dias)";

  // 1. NRS 2002 — mesma disposicao do modelo: componentes, escore, resultado
  const s1 = `<table class="na-grid"><thead><tr><th>Estado nutricional</th><th>Gravidade da doença</th><th>Idade ≥ 70</th><th>Escore</th><th>Resultado</th></tr></thead><tbody><tr>
    <td>${typeof n.estado === "number" ? `<b>${n.estado}</b> · ${esc(NRS_ESTADO[n.estado] ?? "")}` : "—"}</td>
    <td>${typeof n.gravidade === "number" ? `<b>${n.gravidade}</b> · ${esc(NRS_GRAVIDADE[n.gravidade] ?? "")}` : "—"}</td>
    <td><b>${n.idade70 ? 1 : 0}</b>${typeof n.idade === "number" ? ` · ${n.idade} anos` : ""}</td>
    <td><b>${a.nrs_escore ?? "—"}</b></td><td><b>${esc(risco)}</b></td></tr></tbody></table>`;

  // 2. Nivel de assistencia e antropometria
  const s2 = `<table class="na-kv">${[
    linha("Nível de assistência", nivel ? `${esc(nivel)}${a.proxima_reavaliacao ? ` · reavaliar até ${dmy(a.proxima_reavaliacao).slice(0, 5)}` : ""}` : "—"),
    linha("Peso", an.peso_kg ? `${nf(an.peso_kg, " kg")}${an.peso_origem ? ` (${esc(an.peso_origem)})` : ""}` : "—"),
    linha("Altura", an.altura_cm ? `${(Number(an.altura_cm) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m` : "—"),
    linha("IMC · Peso ideal", `${nf(an.imc ?? null, " kg/m²")}${an.classificacao ? ` (${esc(an.classificacao)})` : ""} · ${nf(an.peso_ideal ?? null, " kg")}`),
    linha("CB · CP", `${nf(an.cb_cm ?? null, " cm")} · ${nf(an.cp_cm ?? null, " cm")}`),
    linha("Início da TN", dmy(anx.inicio_tn ?? null)),
  ].join("")}</table>`;

  // 3. Exame fisico
  const s3 = `<table class="na-kv">${[
    linha("Depleção de gordura e massa muscular", v(ex.deplecao)), linha("Edema", v(ex.edema)), linha("LPP sacral", v(ex.lpp)),
    linha("Ascite · Icterícia", `${v(exx.ascite)} · ${v(exx.ictericia)}`), linha("Distensão abdominal", v(ex.distensao)), linha("Outros", v(ex.observacao)),
  ].join("")}</table>`;

  // 4. Diagnostico e necessidades
  const s4 = `<table class="na-kv">${[
    linha("Diagnóstico", `<b>${v(a.diagnostico_nutricional)}</b>`),
    linha("GET", a.get_kcal ? `<b>${nf(a.get_kcal, " kcal")}</b> (${nf(a.meta_kcal_kg)} kcal/kg)` : "—"),
    linha("Necessidade proteica", a.meta_ptn_g ? `<b>${nf(a.meta_ptn_g, " g")}</b> (${a.meta_ptn_g_kg === null ? "—" : Number(a.meta_ptn_g_kg).toLocaleString("pt-BR", { minimumFractionDigits: 1 })} g/kg/dia)` : "—"),
    linha("Peso de referência", a.peso_usado_kg ? `${nf(a.peso_usado_kg, " kg")}${an.peso_origem ? ` · ${esc(an.peso_origem)}` : ""}` : "—"),
    linha("Via · dieta prescrita", `${v(a.via)} · ${v(a.dieta_prescrita)}`),
  ].join("")}</table>`;

  // 5. Monitoramento em TN: linhas = itens, colunas = ultimos 7 dias
  const curva = curvaEvolutiva(monit, 7);
  const cel = (f: (p: (typeof curva)[number]) => string) => curva.map((p) => `<td>${f(p)}</td>`).join("");
  const s5 = curva.length
    ? `<table class="na-grid"><thead><tr><th class="na-item">Item</th>${curva.map((p) => `<th>${dmy(p.data).slice(0, 5)}</th>`).join("")}</tr></thead><tbody>
      <tr><th class="na-item">Enteral prescrito (mL)</th>${cel((p) => nf(p.prescritoMl))}</tr>
      <tr><th class="na-item">Enteral infundido (mL)</th>${cel((p) => (p.jejum ? "Zero" : nf(p.infundidoMl)))}</tr>
      <tr><th class="na-item">Gotejamento (mL/h)</th>${cel((p) => nf(p.vazaoMlH))}</tr>
      <tr><th class="na-item">Resíduo gástrico (mL)</th>${cel((p) => nf(p.residuoMl))}</tr>
      <tr><th class="na-item">Zero / pausas (motivo · tempo)</th>${cel((p) => (p.pausasH > 0 ? `${esc(p.motivosPausa.join(", ") || "Pausa")} · ${nf(p.pausasH)}h` : p.jejum ? "Jejum" : "—"))}</tr>
      <tr><th class="na-item">Meta kcal / ptn (%)</th>${cel((p) => `${nf(p.kcalPct)} / ${nf(p.ptnPct)}`)}</tr>
      <tr><th class="na-item">Glicemia máx.</th>${cel((p) => nf(p.glicemiaMax))}</tr>
      <tr><th class="na-item">Situação</th>${cel((p) => (p.confirmado ? "Conf." : "Rasc."))}</tr>
    </tbody></table>`
    : `<p class="na-p">Sem monitoramento registrado.</p>`;

  const anul = a.anulado_em ? `<div class="na-anulada">AVALIAÇÃO ANULADA — ${v(a.motivo_anulacao)}</div>` : "";
  const quando = new Date(a.data_hora);
  const meta = `<div class="na-meta">${a.tipo === "reavaliacao" ? "Reavaliação" : "Avaliação inicial"} em ${isNaN(quando.getTime()) ? "—" : esc(quando.toLocaleString("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }))} · ${v(a.registrado_por_nome)}</div>`;

  return `${anul}${meta}
    ${sec("1. Triagem de risco nutricional · NRS 2002", s1)}
    <div class="na-cols">${sec("2. Nível de assistência e antropometria", s2)}${sec("3. Exame físico", s3)}</div>
    ${sec("4. Diagnóstico nutricional e necessidades", s4)}
    ${sec("5. Monitoramento em terapia nutricional", s5)}
    ${sec("6. Conduta", `<p class="na-p">${v(a.conduta)}</p>`)}`;
}

export const AVALIACAO_NUTRICIONAL_STYLES = `
  .na-meta { font-size: 7.5pt; color: #475569; margin: 3pt 0 5pt; }
  .na-anulada { border: 1pt solid #dc2626; color: #991b1b; font-weight: 700; font-size: 9pt; padding: 3pt 6pt; margin-bottom: 4pt; text-align: center; }
  .na-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 4pt; }
  .na-sec { border: .75pt solid #cbd5e1; border-radius: 3pt; padding: 3pt 6pt; margin-bottom: 4pt; break-inside: avoid; }
  .na-sec h4 { margin: 0 0 2pt; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .3pt; color: #334155; }
  .na-p { margin: 0; font-size: 8.5pt; line-height: 1.35; white-space: pre-wrap; }
  .na-kv { width: 100%; border-collapse: collapse; font-size: 8pt; }
  .na-kv th { text-align: left; font-weight: 600; color: #475569; width: 42%; padding: 1pt 4pt 1pt 0; vertical-align: top; }
  .na-kv td { padding: 1pt 0; }
  .na-grid { width: 100%; border-collapse: collapse; font-size: 8pt; }
  .na-grid th, .na-grid td { border: .5pt solid #cbd5e1; padding: 1.5pt 3pt; text-align: center; }
  .na-grid th { background: #f1f5f9; }
  .na-grid th.na-item { text-align: left; width: 26%; }
`;

// ── NUT-MON: monitoramento nutricional semanal (opcional) ────────────────────

/** Linha gravada em monitoramentos_nutricionais (o que o NUT-MON le). */
export interface MonitoramentoSemanaRow {
  data: string; status: string;
  dieta: Record<string, unknown> | null; tgi: Record<string, unknown> | null; glicemias: Record<string, unknown> | null; pausas: unknown;
  volume_infundido_ml: number | string | null; kcal_ofertada: number | null; ptn_ofertada_g: number | null;
  meta_kcal: number | null; meta_ptn_g: number | null; adequacao_pct: number | null; adequacao_ptn_pct: number | null;
  conduta: string | null; registrado_por_nome: string | null;
}

/** Os 7 dias (AAAA-MM-DD) que terminam em `fim`, do mais antigo ao mais recente. */
export function diasDaSemana(fim: string): string[] {
  const [y, m, d] = fim.split("-").map(Number);
  return Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(y, m - 1, d - 6 + i)).toISOString().slice(0, 10));
}

export interface ResumoSemana {
  diasComRegistro: number; diasConfirmados: number;
  /** medias SO dos dias confirmados com valor (rascunho nao entra) */
  mediaKcalPct: number | null; mediaPtnPct: number | null;
  diasMetaKcal: number; diasJejum: number; horasPausa: number;
}

export function resumoSemana(rows: MonitoramentoSemanaRow[], dias: string[]): ResumoSemana {
  const daSemana = rows.filter((r) => dias.includes(r.data));
  const pts = curvaEvolutiva(daSemana as unknown as MonitoramentoRow[], 7);
  const conf = pts.filter((p) => p.confirmado);
  const media = (xs: (number | null)[]) => {
    const v = xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
    return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null;
  };
  return {
    diasComRegistro: pts.length,
    diasConfirmados: conf.length,
    mediaKcalPct: media(conf.map((p) => p.kcalPct)),
    mediaPtnPct: media(conf.map((p) => p.ptnPct)),
    diasMetaKcal: conf.filter((p) => typeof p.kcalPct === "number" && p.kcalPct >= 80).length,
    diasJejum: pts.filter((p) => p.jejum).length,
    horasPausa: Math.round(pts.reduce((s, p) => s + p.pausasH, 0) * 10) / 10,
  };
}

const MODALIDADE: Record<string, string> = { enteral: "Enteral", oral: "Oral", parenteral: "Parenteral", zero: "Zero", outra: "Outra" };

export function buildMonitoramentoSemanalBody(rows: MonitoramentoSemanaRow[], fim: string): string {
  const dias = diasDaSemana(fim);
  const porDia = new Map(rows.filter((r) => dias.includes(r.data)).map((r) => [r.data, r]));
  const pontos = new Map(curvaEvolutiva([...porDia.values()] as unknown as MonitoramentoRow[], 7).map((p) => [p.data, p]));
  const r = resumoSemana(rows, dias);
  const sec = (t: string, corpo: string) => `<section class="na-sec"><h4>${esc(t)}</h4>${corpo}</section>`;
  const linhaDia = (rotulo: string, f: (row: MonitoramentoSemanaRow, p: NonNullable<ReturnType<typeof pontos.get>>) => string) =>
    `<tr><th class="na-item">${esc(rotulo)}</th>${dias.map((d) => { const row = porDia.get(d); const p = pontos.get(d); return `<td>${row && p ? f(row, p) : "—"}</td>`; }).join("")}</tr>`;
  const sim = (x: unknown) => (x === true ? "Sim" : x === false ? "Não" : "—");

  const tabela = `<table class="na-grid"><thead><tr><th class="na-item">Item</th>${dias.map((d) => `<th>${dmy(d).slice(0, 5)}</th>`).join("")}</tr></thead><tbody>
    ${linhaDia("Via da dieta", (row) => v(MODALIDADE[String((row.dieta ?? {}).modalidade ?? "")] ?? null))}
    ${linhaDia("Enteral prescrito (mL)", (_, p) => nf(p.prescritoMl))}
    ${linhaDia("Enteral infundido (mL)", (_, p) => (p.jejum ? "Zero" : nf(p.infundidoMl)))}
    ${linhaDia("Kcal ofertadas", (row) => nf(row.kcal_ofertada))}
    ${linhaDia("Proteína ofertada (g)", (row) => nf(row.ptn_ofertada_g))}
    ${linhaDia("Meta kcal / ptn (g)", (row) => `${nf(row.meta_kcal)} / ${nf(row.meta_ptn_g)}`)}
    ${linhaDia("% da meta kcal / ptn", (_, p) => `${nf(p.kcalPct)} / ${nf(p.ptnPct)}`)}
    ${linhaDia("Resíduo gástrico (mL)", (_, p) => nf(p.residuoMl))}
    ${linhaDia("Distensão · diarreia", (row) => `${sim((row.tgi ?? {}).distensao)} · ${sim((row.tgi ?? {}).diarreia)}`)}
    ${linhaDia("Constipação · Bristol", (row) => `${sim((row.tgi ?? {}).constipacao)} · ${nf((row.tgi ?? {}).bristol as number | null)}`)}
    ${linhaDia("Glicemia mín. / máx.", (row) => `${nf((row.glicemias ?? {}).min as number | null)} / ${nf((row.glicemias ?? {}).max as number | null)}`)}
    ${linhaDia("Pausas (motivo · tempo)", (_, p) => (p.pausasH > 0 ? `${esc(p.motivosPausa.join(", ") || "Pausa")} · ${nf(p.pausasH)}h` : "—"))}
    ${linhaDia("Situação", (_, p) => (p.confirmado ? "Conf." : "Rasc."))}
  </tbody></table>`;

  const resumo = `<table class="na-kv">${[
    ["Dias com registro", `${r.diasComRegistro} de 7 (${r.diasConfirmados} confirmado${r.diasConfirmados === 1 ? "" : "s"})`],
    ["Média da meta kcal / ptn", r.diasConfirmados ? `<b>${nf(r.mediaKcalPct, "%")}</b> / <b>${nf(r.mediaPtnPct, "%")}</b> (só dias confirmados)` : "— (nenhum dia confirmado)"],
    ["Dias com ≥ 80% da meta calórica", r.diasConfirmados ? `${r.diasMetaKcal} de ${r.diasConfirmados} confirmados` : "—"],
    ["Dias em dieta zero", String(r.diasJejum)],
    ["Tempo total de pausa", r.horasPausa > 0 ? `${nf(r.horasPausa)} h` : "—"],
  ].map(([k, val]) => `<tr><th>${esc(k)}</th><td>${val}</td></tr>`).join("")}</table>`;

  const condutas = dias.map((d) => porDia.get(d)).filter((x): x is MonitoramentoSemanaRow => !!x && !!x.conduta?.trim());
  const condutaHtml = condutas.length
    ? `<table class="na-kv">${condutas.map((c) => `<tr><th>${dmy(c.data).slice(0, 5)} · ${v(c.registrado_por_nome)}</th><td>${v(c.conduta)}</td></tr>`).join("")}</table>`
    : `<p class="na-p">Nenhuma conduta registrada no monitoramento da semana.</p>`;

  return `<div class="na-meta">Semana de ${dmy(dias[0])} a ${dmy(dias[6])} · dia de monitoramento das 07h às 07h</div>
    ${sec("1. Monitoramento diário em terapia nutricional", tabela)}
    ${sec("2. Resumo da semana", resumo)}
    ${sec("3. Condutas registradas", condutaHtml)}`;
}
