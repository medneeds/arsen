/**
 * Impressao do pacote REQ-REG (C1b/ARS-05): 4 paginas A4 com o logo do
 * Socorrao do repositorio (prepareLogo). O codigo e o gravado no envio — a
 * reimpressao pelo historico sai com o mesmo codigo.
 */
import { prepareLogo } from "@/lib/printNormaZero";
import { withTimeout } from "@/lib/resolvePatientHeader";
import { buildPacoteRegulacaoHtml } from "@/lib/regulacaoExternaDoc";
import type { RegulacaoExternaData } from "@/lib/regulacaoExterna";

export async function printRegulacaoExterna(
  data: RegulacaoExternaData,
  meta: { docCode: string; emissao: string },
  preOpenedWindow?: Window | null,
): Promise<void> {
  const win = preOpenedWindow ?? window.open("", "_blank", "width=820,height=1123");
  if (win && !preOpenedWindow) {
    win.document.write(`<html><body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;color:#475569">Preparando pacote de regulação…</body></html>`);
  }
  try {
    const logo = await withTimeout(prepareLogo(), 6000, "");
    const html = buildPacoteRegulacaoHtml(data, { ...meta, logoDataUrl: logo || null, hospitalNome: data.unidadeSolicitante || data.aih.estabelecimento || "Hospital Municipal Djalma Marques – Socorrão I" });
    if (win) { win.document.open(); win.document.write(html); win.document.close(); setTimeout(() => { try { win.focus(); win.print(); } catch { /* usuario imprime pelo navegador */ } }, 600); }
  } catch (err) {
    console.error("[printRegulacaoExterna] falha ao gerar:", err);
    if (win) {
      win.document.open();
      win.document.write(`<html><body style="font-family:sans-serif;padding:24px;color:#991b1b"><h2>Não foi possível gerar o pacote de regulação</h2><p style="color:#334155">Tente novamente. Detalhe: ${String(err instanceof Error ? err.message : err).replace(/[<>&]/g, "")}</p></body></html>`);
      win.document.close();
    }
  }
}
