/**
 * Corpo do PDF FIS-EVO (evolucao de fisioterapia), A4 retrato, Norma Zero,
 * no layout do modelo (secoes 1 a 6). Puro: recebe a MESMA linha gravada em
 * evolucoes_fisioterapia e o bundle PAV do turno. Campo ausente sai "—".
 */
import { BUNDLE_PAV, PARAMETROS_VM, formatarSigtap, mecanicaVentilatoria, nomeSigtap, relacaoPF, rassTexto, rotuloTurno, type ItensPav, type ParametrosVM } from "./fisioterapia.ts";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
const v = (x: unknown, suf = "") => (x === null || x === undefined || x === "" ? "—" : `${esc(String(x))}${suf}`);
const nf = (x: unknown, suf = "") => (typeof x === "number" && Number.isFinite(x) ? `${x.toLocaleString("pt-BR")}${suf}` : "—");
const lista = (x: unknown) => (Array.isArray(x) && x.length ? esc(x.join(" · ")) : "—");

export interface EvolucaoFisioDoc {
  data_hora: string; turno: string;
  avaliacao: Record<string, unknown> | null; ventilacao: Record<string, unknown> | null; condutas: Record<string, unknown> | null;
  procedimentos_sigtap: string[]; texto_gerado: string | null; registrado_por_nome: string | null;
  anulado_em?: string | null; motivo_anulacao?: string | null;
}

export function buildEvolucaoFisioBody(e: EvolucaoFisioDoc, bundle: ItensPav | null): string {
  const a = (e.avaliacao ?? {}) as Record<string, unknown>;
  const ve = (e.ventilacao ?? {}) as Record<string, unknown>;
  const c = (e.condutas ?? {}) as Record<string, unknown>;
  const vm = (ve.parametros ?? {}) as ParametrosVM;
  const gaso = (a.gasometria ?? {}) as Record<string, number | string | null>;
  const alvo = (a.rassAlvo ?? { min: -2, max: 0 }) as { min: number; max: number };
  const kv = (k: string, val: string) => `<tr><th>${esc(k)}</th><td>${val}</td></tr>`;
  const sec = (t: string, corpo: string) => `<section class="fe-sec"><h4>${esc(t)}</h4>${corpo}</section>`;

  const s1 = `<table class="fe-kv">${[
    kv("FC · PA", `${nf(a.fc, " bpm")} · ${a.pas ? `${nf(a.pas)}x${nf(a.pad)} mmHg` : "—"}`),
    kv("FR · SpO₂", `${nf(a.fr, " irpm")} · ${nf(a.spo2, "%")}`),
    kv("DVA", lista(a.dva)), kv("Sedativo", lista(a.sedativos)),
    kv("Suporte", v(ve.suporte === "VM" ? "Ventilação mecânica invasiva" : ve.suporte)),
    kv("Padrão ventilatório", v(a.padrao)), kv("Dispneia", v(a.dispneia)), kv("Ausculta", v(a.ausculta)),
    kv("Secreção", a.secrecao ? `${esc(String(a.secrecao))}${a.aspecto ? `, ${esc(String(a.aspecto).toLowerCase())}` : ""}` : "—"),
    kv("RX", v(a.rx)),
  ].join("")}</table>`;

  const mec = mecanicaVentilatoria(vm);
  const via = ve.viaTipo ? `${ve.viaTipo === "IOT" ? "TOT" : "TQT"}${ve.viaDetalhe ? ` ${esc(String(ve.viaDetalhe))}` : ""}${typeof vm.rima === "number" ? ` · ${nf(vm.rima)} cm` : ""}` : "—";
  const s2 = ve.suporte === "VM"
    ? `<table class="fe-grid"><thead><tr><th>Via aérea</th><th>Dias VAA/VM</th><th>Modo</th>${PARAMETROS_VM.filter((p) => p.key !== "rima").map((p) => `<th>${esc(p.label)}</th>`).join("")}</tr></thead>
      <tbody><tr><td>${via}</td><td>${nf(ve.diasVaa)} / ${nf(ve.diasVm)}</td><td>${v(ve.modo)}</td>${PARAMETROS_VM.filter((p) => p.key !== "rima").map((p) => `<td>${nf(vm[p.key], p.key === "fio2" ? "%" : "")}</td>`).join("")}</tr></tbody></table>
      <p class="fe-p">Driving pressure <b>${nf(mec.drivingPressure, " cmH₂O")}</b> · Complacência estática <b>${nf(mec.complacencia, " mL/cmH₂O")}</b>${ve.inicioVm ? ` · início da VM ${esc(String(ve.inicioVm))}` : ""}</p>`
    : `<p class="fe-p">${ve.suporte ? `Sem ventilação mecânica invasiva (${esc(String(ve.suporte))}${typeof vm.fio2 === "number" ? `, FiO₂ ${nf(vm.fio2)}%` : ""}).` : "—"}</p>`;

  const pf = relacaoPF(typeof gaso.pao2 === "number" ? gaso.pao2 : null, vm.fio2);
  const s3 = `<table class="fe-kv">${[
    kv("Glasgow · RASS", `${v(a.glasgow)} · ${rassTexto(a.rass as number | null)} (alvo ${rassTexto(alvo.min)} a ${rassTexto(alvo.max)})`),
    kv("MRC · IMS", `${v(a.mrc)} · ${typeof a.ims === "number" ? `${a.ims}/10` : "—"}`),
    kv(`Gasometria${gaso.hora ? ` ${esc(String(gaso.hora))}` : ""}`, `pH ${nf(gaso.ph)} · PaO₂ ${nf(gaso.pao2)} · PaCO₂ ${nf(gaso.paco2)} · HCO₃ ${nf(gaso.hco3)}`),
    kv("BE · Lactato · Hb", `${nf(gaso.be)} · ${nf(gaso.lactato)} · ${nf(gaso.hb)}`),
    kv("P/F", pf === null ? "—" : `<b>${pf}</b>`),
  ].join("")}</table>`;

  const sig = e.procedimentos_sigtap.length
    ? e.procedimentos_sigtap.map((s) => `<b>${esc(formatarSigtap(s))}</b> ${esc(nomeSigtap(s) ? `Atend. fisioterapêutico — ${nomeSigtap(s)}` : "")}`).join("<br>")
    : "—";
  const s4 = `<table class="fe-kv">${[
    kv("Via aérea e circuito", lista(c.viaAerea)), kv("Desmame", lista(c.desmame)), kv("Cinesioterapia", lista(c.cinesio)), kv("SIGTAP", sig),
  ].join("")}</table>`;

  const s6 = bundle
    ? `<table class="fe-grid"><thead><tr>${BUNDLE_PAV.map((b) => `<th>${esc(b.label)}</th>`).join("")}</tr></thead><tbody><tr>${BUNDLE_PAV.map((b) => `<td class="${bundle[b.key] === "N" ? "fe-n" : ""}">${bundle[b.key] ?? "—"}</td>`).join("")}</tr></tbody></table>`
    : `<p class="fe-p">Bundle PAV do turno não registrado.</p>`;

  const anul = e.anulado_em ? `<div class="fe-anulada">EVOLUÇÃO ANULADA — ${v(e.motivo_anulacao)}</div>` : "";
  const q = new Date(e.data_hora);
  const meta = `<div class="fe-meta">${isNaN(q.getTime()) ? "—" : esc(q.toLocaleString("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }))} · Turno ${esc(rotuloTurno(e.turno).toLowerCase())} · ${v(e.registrado_por_nome)}</div>`;

  return `${anul}${meta}
    ${sec("1. Monitorização cardiorrespiratória e drogas", s1)}
    ${sec("2. Ventilação mecânica", s2)}
    ${sec("3. Neurológico, funcional e gasometria", s3)}
    ${sec("4. Conduta e procedimento", s4)}
    ${sec("5. Evolução", `<p class="fe-p">${v(e.texto_gerado)}</p>`)}
    ${sec("6. Bundle PAV do turno", s6)}`;
}

export const EVOLUCAO_FISIO_STYLES = `
  .fe-meta { font-size: 7.5pt; color: #475569; margin: 3pt 0 5pt; }
  .fe-anulada { border: 1pt solid #dc2626; color: #991b1b; font-weight: 700; font-size: 9pt; padding: 3pt 6pt; margin-bottom: 4pt; text-align: center; }
  .fe-sec { border: .75pt solid #cbd5e1; border-radius: 3pt; padding: 3pt 6pt; margin-bottom: 4pt; break-inside: avoid; }
  .fe-sec h4 { margin: 0 0 2pt; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .3pt; color: #334155; }
  .fe-p { margin: 2pt 0 0; font-size: 8.5pt; line-height: 1.35; white-space: pre-wrap; }
  .fe-kv { width: 100%; border-collapse: collapse; font-size: 8pt; }
  .fe-kv th { text-align: left; font-weight: 600; color: #475569; width: 30%; padding: 1pt 4pt 1pt 0; vertical-align: top; }
  .fe-kv td { padding: 1pt 0; }
  .fe-grid { width: 100%; border-collapse: collapse; font-size: 7.5pt; }
  .fe-grid th, .fe-grid td { border: .5pt solid #cbd5e1; padding: 1.5pt 2pt; text-align: center; }
  .fe-grid th { background: #f1f5f9; }
  .fe-grid td.fe-n { color: #991b1b; font-weight: 700; }
`;
