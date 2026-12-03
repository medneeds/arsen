/**
 * Impressao da nutricao — PDF Norma Zero NUT-AVA, A4 retrato. O codigo gravado
 * na avaliacao e o mesmo da reimpressao.
 */
import { buildNormaZeroDocument, buildStandardHeaderHtml, prepareLogo } from "@/lib/printNormaZero";
import { resolveHeaderPatient } from "@/lib/headerPatient";
import { withTimeout } from "@/lib/resolvePatientHeader";
import type { HeaderInput, HeaderPatient } from "@/lib/documentHeaderLayout";
import { DOC_PREFIXES } from "@/lib/docPrefixes";
import { buildAvaliacaoNutricionalBody, buildMonitoramentoSemanalBody, AVALIACAO_NUTRICIONAL_STYLES, type AvaliacaoDoc, type MonitoramentoSemanaRow } from "@/lib/nutricaoDoc";
import type { MonitoramentoRow } from "@/lib/nutricao";

export async function printAvaliacaoNutricional(
  internacaoId: string,
  base: HeaderPatient,
  av: AvaliacaoDoc & { doc_code: string | null },
  monit: MonitoramentoRow[],
  preOpenedWindow?: Window | null,
): Promise<void> {
  const win = preOpenedWindow ?? window.open("", "_blank", "width=794,height=1123");
  if (win && !preOpenedWindow) win.document.write(`<html><body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;color:#475569">Preparando avaliação nutricional…</body></html>`);
  try {
    const logo = await withTimeout(prepareLogo(), 6000, "");
    const patient = await withTimeout(resolveHeaderPatient(internacaoId, base), 7000, base);
    const header: HeaderInput = { model: "assistencial", title: "Avaliação nutricional", emission: "", patient };
    const body = `<table style="width:100%;border-collapse:collapse"><thead style="display:table-header-group"><tr><td style="padding:0;border:none">${buildStandardHeaderHtml(header, logo, "grid")}</td></tr></thead><tbody><tr><td style="padding:0;border:none">${buildAvaliacaoNutricionalBody(av, monit)}</td></tr></tbody></table>`;
    const html = buildNormaZeroDocument({
      title: "Avaliação Nutricional",
      standardHeader: header,
      standardHeaderTopOnly: true,
      sectorLabel: patient.sector || "Nutrição",
      docCodePrefix: DOC_PREFIXES.nutricaoAvaliacao,
      bodyHtml: body,
      logoDataUrl: logo,
      orientation: "portrait",
      signatures: [{ label: av.registrado_por_nome || "Nutricionista", caption: "Nutricionista — CRN e assinatura" }],
      extraStyles: AVALIACAO_NUTRICIONAL_STYLES,
    });
    const finalHtml = av.doc_code ? html.replace(/NUT-AVA-\d{8}-\d{4}/g, av.doc_code) : html;
    if (win) { win.document.open(); win.document.write(finalHtml); win.document.close(); }
  } catch (err) {
    console.error("[printNutricao] NUT-AVA:", err);
    if (win) {
      win.document.open();
      win.document.write(`<html><body style="font-family:sans-serif;padding:24px;color:#991b1b"><h2>Não foi possível gerar a avaliação nutricional</h2><p style="color:#334155">Tente novamente. Detalhe: ${String(err instanceof Error ? err.message : err).replace(/[<>&]/g, "")}</p></body></html>`);
      win.document.close();
    }
  }
}

/** NUT-MON (opcional, semanal): os 7 dias que terminam em `fim` (AAAA-MM-DD). */
export async function printMonitoramentoSemanal(
  internacaoId: string,
  base: HeaderPatient,
  rows: MonitoramentoSemanaRow[],
  fim: string,
  preOpenedWindow?: Window | null,
): Promise<void> {
  const win = preOpenedWindow ?? window.open("", "_blank", "width=794,height=1123");
  if (win && !preOpenedWindow) win.document.write(`<html><body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;color:#475569">Preparando monitoramento nutricional…</body></html>`);
  try {
    const logo = await withTimeout(prepareLogo(), 6000, "");
    const patient = await withTimeout(resolveHeaderPatient(internacaoId, base), 7000, base);
    const header: HeaderInput = { model: "assistencial", title: "Monitoramento nutricional semanal", emission: "", patient };
    const body = `<table style="width:100%;border-collapse:collapse"><thead style="display:table-header-group"><tr><td style="padding:0;border:none">${buildStandardHeaderHtml(header, logo, "grid")}</td></tr></thead><tbody><tr><td style="padding:0;border:none">${buildMonitoramentoSemanalBody(rows, fim)}</td></tr></tbody></table>`;
    const html = buildNormaZeroDocument({
      title: "Monitoramento Nutricional",
      standardHeader: header,
      standardHeaderTopOnly: true,
      sectorLabel: patient.sector || "Nutrição",
      docCodePrefix: DOC_PREFIXES.nutricaoMonitoramento,
      bodyHtml: body,
      logoDataUrl: logo,
      orientation: "portrait",
      signatures: [{ label: "Nutricionista", caption: "Nutricionista — CRN e assinatura" }],
      extraStyles: AVALIACAO_NUTRICIONAL_STYLES,
    });
    if (win) { win.document.open(); win.document.write(html); win.document.close(); }
  } catch (err) {
    console.error("[printNutricao] NUT-MON:", err);
    if (win) {
      win.document.open();
      win.document.write(`<html><body style="font-family:sans-serif;padding:24px;color:#991b1b"><h2>Não foi possível gerar o monitoramento nutricional</h2><p style="color:#334155">Tente novamente. Detalhe: ${String(err instanceof Error ? err.message : err).replace(/[<>&]/g, "")}</p></body></html>`);
      win.document.close();
    }
  }
}
