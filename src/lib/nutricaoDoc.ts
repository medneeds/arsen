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

  const nrs = `<table class="na-kv">${[
    linha("Estado nutricional", typeof n.estado === "number" ? `${n.estado} — ${esc(NRS_ESTADO[n.estado] ?? "")}` : "—"),
    linha("Gravidade da doença", typeof n.gravidade === "number" ? `${n.gravidade} — ${esc(NRS_GRAVIDADE[n.gravidade] ?? "")}` : "—"),
    linha("Idade ≥ 70 anos", n.idade70 ? `Sim (+1) · ${nf(n.idade ?? null)} anos` : `Não${typeof n.idade === "number" ? ` · ${n.idade} anos` : ""}`),
    linha("Escore NRS-2002", a.nrs_escore === null ? "—" : `<b>${a.nrs_escore}</b> — ${a.nrs_escore >= 3 ? "com risco nutricional" : "sem risco (retriar em 7 dias)"}`),
    linha("Nível de assistência", v(nivel)),
    linha("Próxima reavaliação", dmy(a.proxima_reavaliacao)),
  ].join("")}</table>`;

  const antro = `<table class="na-kv">${[
    linha("Peso", an.peso_kg ? `${nf(an.peso_kg, " kg")}${an.peso_origem ? ` (${esc(an.peso_origem)})` : ""}` : "—"),
    linha("Altura", nf(an.altura_cm ?? null, " cm")),
    linha("IMC", an.imc ? `${nf(an.imc, " kg/m²")}${an.classificacao ? ` · ${esc(an.classificacao)}` : ""}` : "—"),
    linha("Peso ideal (IMC 22)", nf(an.peso_ideal ?? null, " kg")),
    linha("Circunferência do braço", nf(an.cb_cm ?? null, " cm")),
    linha("Circunferência da panturrilha", nf(an.cp_cm ?? null, " cm")),
  ].join("")}</table>`;

  const exame = `<table class="na-kv">${[
    linha("Depleção muscular", v(ex.deplecao)), linha("Edema", v(ex.edema)), linha("LPP sacral", v(ex.lpp)), linha("Distensão abdominal", v(ex.distensao)),
    ...(ex.observacao ? [linha("Observação", v(ex.observacao))] : []),
  ].join("")}</table>`;

  const nec = `<table class="na-kv">${[
    linha("Peso usado no cálculo", nf(a.peso_usado_kg, " kg")),
    linha("Energia", a.meta_kcal_kg ? `${nf(a.meta_kcal_kg)} kcal/kg/dia · GET <b>${nf(a.get_kcal, " kcal")}</b>` : "—"),
    linha("Proteína", a.meta_ptn_g_kg ? `${nf(a.meta_ptn_g_kg)} g/kg/dia · <b>${nf(a.meta_ptn_g, " g")}</b>` : "—"),
    linha("Via", v(a.via)),
    linha("Dieta prescrita (prescrição médica)", v(a.dieta_prescrita)),
  ].join("")}</table>`;

  const curva = curvaEvolutiva(monit, 7);
  const tab = curva.length
    ? `<table class="na-grid"><thead><tr><th>Dia</th><th>Infundido</th><th>% kcal</th><th>% proteína</th><th>Resíduo</th><th>Glicemia máx.</th><th>Situação</th></tr></thead><tbody>${
        curva.map((p) => `<tr><td>${dmy(p.data).slice(0, 5)}</td><td>${p.jejum ? "Jejum" : nf(p.infundidoMl, " mL")}</td><td>${nf(p.kcalPct, "%")}</td><td>${nf(p.ptnPct, "%")}</td><td>${nf(p.residuoMl, " mL")}</td><td>${nf(p.glicemiaMax)}</td><td>${p.confirmado ? "Confirmado" : "Rascunho"}</td></tr>`).join("")
      }</tbody></table>`
    : `<p class="na-p">Sem monitoramento registrado.</p>`;

  const anul = a.anulado_em ? `<div class="na-anulada">AVALIAÇÃO ANULADA — ${v(a.motivo_anulacao)}</div>` : "";
  const quando = new Date(a.data_hora);
  const meta = `<div class="na-meta">${a.tipo === "reavaliacao" ? "Reavaliação" : "Avaliação inicial"} em ${isNaN(quando.getTime()) ? "—" : esc(quando.toLocaleString("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }))} · ${v(a.registrado_por_nome)}</div>`;

  return `${anul}${meta}
    <div class="na-cols">${sec("Triagem de risco nutricional (NRS-2002)", nrs)}${sec("Antropometria", antro)}</div>
    <div class="na-cols">${sec("Exame físico", exame)}${sec("Necessidades e terapia", nec)}</div>
    ${sec("Diagnóstico nutricional", `<p class="na-p"><b>${v(a.diagnostico_nutricional)}</b></p>`)}
    ${sec("Conduta", `<p class="na-p">${v(a.conduta)}</p>`)}
    ${sec("Monitoramento dos últimos dias (% da meta)", tab)}`;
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
`;
