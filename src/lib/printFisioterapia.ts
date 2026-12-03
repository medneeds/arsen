/**
 * Impressao da fisioterapia — PDF Norma Zero FIS-EVO, A4 retrato. O codigo
 * gravado na evolucao e o mesmo da reimpressao.
 */
import { buildNormaZeroDocument, buildStandardHeaderHtml, prepareLogo } from "@/lib/printNormaZero";
import { resolveHeaderPatient } from "@/lib/headerPatient";
import { withTimeout } from "@/lib/resolvePatientHeader";
import type { HeaderInput, HeaderPatient } from "@/lib/documentHeaderLayout";
import { DOC_PREFIXES } from "@/lib/docPrefixes";
import { buildEvolucaoFisioBody, EVOLUCAO_FISIO_STYLES, type EvolucaoFisioDoc } from "@/lib/fisioDoc";
import type { ItensPav } from "@/lib/fisioterapia";

export async function printEvolucaoFisio(
  internacaoId: string,
  base: HeaderPatient,
  ev: EvolucaoFisioDoc & { doc_code: string | null },
  bundle: ItensPav | null,
  preOpenedWindow?: Window | null,
): Promise<void> {
  const win = preOpenedWindow ?? window.open("", "_blank", "width=794,height=1123");
  if (win && !preOpenedWindow) win.document.write(`<html><body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;color:#475569">Preparando evolução de fisioterapia…</body></html>`);
  try {
    const logo = await withTimeout(prepareLogo(), 6000, "");
    const patient = await withTimeout(resolveHeaderPatient(internacaoId, base), 7000, base);
    const header: HeaderInput = { model: "assistencial", title: "Evolução de fisioterapia", emission: "", patient };
    const body = `<table style="width:100%;border-collapse:collapse"><thead style="display:table-header-group"><tr><td style="padding:0;border:none">${buildStandardHeaderHtml(header, logo, "grid")}</td></tr></thead><tbody><tr><td style="padding:0;border:none">${buildEvolucaoFisioBody(ev, bundle)}</td></tr></tbody></table>`;
    const html = buildNormaZeroDocument({
      title: "Evolução de Fisioterapia",
      standardHeader: header,
      standardHeaderTopOnly: true,
      sectorLabel: patient.sector || "Fisioterapia",
      docCodePrefix: DOC_PREFIXES.fisioEvolucao,
      bodyHtml: body,
      logoDataUrl: logo,
      orientation: "portrait",
      signatures: [{ label: ev.registrado_por_nome || "Fisioterapeuta", caption: "Fisioterapeuta — CREFITO e assinatura" }],
      extraStyles: EVOLUCAO_FISIO_STYLES,
    });
    const finalHtml = ev.doc_code ? html.replace(/FIS-EVO-\d{8}-\d{4}/g, ev.doc_code) : html;
    if (win) { win.document.open(); win.document.write(finalHtml); win.document.close(); }
  } catch (err) {
    console.error("[printFisioterapia] FIS-EVO:", err);
    if (win) {
      win.document.open();
      win.document.write(`<html><body style="font-family:sans-serif;padding:24px;color:#991b1b"><h2>Não foi possível gerar a evolução de fisioterapia</h2><p style="color:#334155">Tente novamente. Detalhe: ${String(err instanceof Error ? err.message : err).replace(/[<>&]/g, "")}</p></body></html>`);
      win.document.close();
    }
  }
}
