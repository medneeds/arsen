/**
 * Padrão Norma Zero (MAN.05-001) — Timbrado institucional unificado
 * para todos os relatórios e documentos impressos da plataforma Arsen.
 *
 * Uso:
 *   const html = buildNormaZeroDocument({
 *     title: "Relatório Operacional — NIR",
 *     subtitle: "Indicadores em tempo real",
 *     sectorLabel: "Núcleo Interno de Regulação",
 *     hospitalName: "...",
 *     bodyHtml: "<h2>...</h2><table>...</table>",
 *     signatures: [{ label: "Coordenação NIR" }, { label: "Direção Técnica" }],
 *     logoDataUrl,
 *   });
 *   openPrintWindow(html);
 */

import { whitelabel } from "@/config/whitelabel";
import { buildHeaderLayout, type HeaderInput } from "@/lib/documentHeaderLayout";
import { renderHeaderHtml, type HeaderPart } from "@/lib/documentHeaderHtml";
import socorraoCrossLogo from "@/assets/socorrao-cross-logo.png";

export interface NormaZeroSignature {
  label: string;
  caption?: string;
}

export interface NormaZeroDocOptions {
  /** Título principal (será renderizado em caixa-alta) */
  title: string;
  /** Subtítulo opcional sob o título */
  subtitle?: string;
  /** Setor/área emitente para a barra de identificação do documento */
  sectorLabel: string;
  /** Nome do hospital (exibido no subtítulo) */
  hospitalName?: string;
  /** Prefixo do código do documento (ex: "NIR", "PRESC", "APAC") */
  docCodePrefix?: string;
  /** Conteúdo HTML do corpo (entre o cabeçalho e as assinaturas) */
  bodyHtml: string;
  /** Blocos de assinatura ao final (até 3) */
  signatures?: NormaZeroSignature[];
  /**
   * Fecho inseparavel (24/12/2026): assinaturas + identificacao + rodape nunca
   * se dividem entre paginas; se nao couber, o fecho inteiro vai para a pagina
   * seguinte (nada e encolhido nem cortado). Desligado por padrao: so a guia de
   * requisicao liga, onde a linha de assinatura ficava na pagina 1 e o rotulo
   * (Medico Solicitante / CRM), a identificacao e o rodape sozinhos na 2.
   * Desligado, o HTML gerado e identico ao anterior.
   */
  fechoInseparavel?: boolean;
  /** Logo institucional pré-convertido em base64 (use prepareLogo()) */
  logoDataUrl?: string;
  /** Orientação da página */
  orientation?: "portrait" | "landscape";
  /** Estilos CSS adicionais específicos do documento */
  extraStyles?: string;
  /** Identificação discreta do paciente repetida no rodapé (rastreabilidade por folha).
   *  Usado em prescrições. Quando ausente, o rodapé permanece como nos demais documentos. */
  patientFooterInfo?: {
    name?: string;
    age?: string;
    birthDate?: string;
    bed?: string;
    record?: string;
  };
  /**
   * Cabecalho PADRONIZADO (modelos assistencial/documental). Quando presente,
   * substitui o timbrado grande, a faixa Documento/Setor/Emissao, o titulo e o
   * subtitulo por: timbrado compacto + EMISSAO + faixa azul com o nome do
   * documento + grade de identificacao. O codigo do documento e a linha do
   * paciente passam para o rodape. O corpo e as assinaturas nao mudam.
   */
  standardHeader?: HeaderInput;
  /** Nao renderiza o cabecalho padronizado no topo (o corpo traz um por via). */
  suppressTopHeader?: boolean;
  /** Renderiza so timbrado + faixa no topo; a grade do paciente vai no corpo (ex.: thead repetido por pagina). */
  standardHeaderTopOnly?: boolean;
}

/** Converte um asset de imagem (importado) em data URL para uso em janelas pop-up */
export const prepareLogo = async (
  src: string = socorraoCrossLogo,
): Promise<string> => {
  try {
    const res = await fetch(src);
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return "";
  }
};

/** Gera o código do documento no padrão {PREFIX}-YYYYMMDD-HHMM */
export const generateDocCode = (prefix: string = "DOC"): string => {
  const now = new Date();
  const d = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const t = `${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
  return `${prefix}-${d}-${t}`;
};

/** Dados de identificacao do paciente para o cabecalho padrao. Todos opcionais. */
export interface PatientHeaderInfo {
  name?: string | null;
  socialName?: string | null;
  bed?: string | null;
  sector?: string | null;
  record?: string | null;
  atendimento?: string | null;
  /** Data de nascimento: ISO (yyyy-mm-dd) ou ja em dd/mm/aaaa. */
  birthDate?: string | null;
  age?: string | null;
  sex?: string | null;
  cpf?: string | null;
  cns?: string | null;
  motherName?: string | null;
  address?: string | null;
  phone?: string | null;
  doctorName?: string | null;
  cid?: string | null;
  allergies?: string | null;
}

const hdrEsc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const hdrBirth = (d?: string | null) => {
  if (!d) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d).trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(d);
};

/**
 * Cabecalho de identificacao do paciente PADRAO Norma Zero — grade compacta
 * multi-coluna, UNICA para todos os documentos (admissao, evolucao, atestado,
 * relatorio, termo, alta, ATM, SAPS, CVC). Renderiza SO os campos informados
 * (4 pares por linha); Paciente em destaque, Endereco em linha propria e
 * Alergias em faixa destacada. Centraliza a diagramacao antes dispersa (cada
 * gerador montava o proprio cabecalho com layout e campos diferentes).
 */
export function buildPatientHeaderNZ(p: PatientHeaderInfo): string {
  const cellS = "border:0.5px solid #94a3b8;padding:3px 6px;font-size:7.5pt;line-height:1.3;vertical-align:top";
  const labelS = `${cellS};font-weight:700;font-size:6.5pt;background:#f1f5f9;color:#334155;text-transform:uppercase;letter-spacing:0.3px`;
  const name = p.socialName ? `${p.name || ""} (NOME SOCIAL: ${p.socialName})` : (p.name || "—");

  const pairs: [string, string][] = [];
  const add = (k: string, v?: string | null) => {
    const t = (v ?? "").toString().trim();
    if (t) pairs.push([k, t]);
  };
  add("Leito", p.bed);
  add("Setor", p.sector);
  add("Prontuario", p.record);
  add("No Atendimento", p.atendimento ? "#" + String(p.atendimento).trim() : "");
  add("Nascimento", hdrBirth(p.birthDate));
  add("Idade / Sexo", [p.age, p.sex].map((x) => (x ?? "").toString().trim()).filter(Boolean).join(" • "));
  add("CPF", p.cpf);
  add("CNS", p.cns);
  add("CID-10", p.cid);
  add("Medico", p.doctorName);
  add("Mae", p.motherName);
  add("Telefone", p.phone);

  let rows = "";
  for (let i = 0; i < pairs.length; i += 4) {
    rows += "<tr>" + pairs.slice(i, i + 4)
      .map(([k, v]) => `<td style="${labelS}">${hdrEsc(k)}</td><td style="${cellS}">${hdrEsc(v)}</td>`)
      .join("") + "</tr>";
  }
  const addr = (p.address ?? "").toString().trim();
  const addrRow = addr ? `<tr><td style="${labelS}">Endereco</td><td style="${cellS}" colspan="7">${hdrEsc(addr)}</td></tr>` : "";
  const alg = (p.allergies ?? "").toString().trim();
  const algRow = alg
    ? `<tr><td style="${labelS};color:#991b1b">ALERGIAS</td><td style="${cellS};font-weight:700;color:#991b1b;background:#fef2f2" colspan="7">${hdrEsc(alg)}</td></tr>`
    : "";

  return `
    <table style="width:100%;border-collapse:collapse;margin-bottom:6pt;page-break-inside:avoid">
      <tbody>
        <tr>
          <td style="${labelS}">Paciente</td>
          <td style="${cellS};font-weight:800;font-size:9pt;letter-spacing:-0.01em" colspan="7">${hdrEsc(name)}</td>
        </tr>
        ${rows}
        ${addrRow}
        ${algRow}
      </tbody>
    </table>`;
}

/** CSS base do timbrado Norma Zero — compartilhado por todos os documentos */
export const normaZeroBaseStyles = (orientation: "portrait" | "landscape" = "portrait") => `
  @page {
    size: A4 ${orientation};
    margin: ${orientation === "landscape" ? "10mm 12mm" : "12mm 14mm"};
    @bottom-right { content: "Pág. " counter(page) "/" counter(pages); font-size: 6pt; color: #94a3b8; }
  }
  @media print {
    body { margin: 0; }
    .nz-header { page-break-after: avoid; }
    .nz-footer { page-break-before: avoid; }
    h2.nz-section { page-break-after: avoid; }
    table.nz { page-break-inside: auto; }
    table.nz tr { page-break-inside: avoid; }
  }

  :root { color-scheme: light only; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { font-family: -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; color: #0f172a; background: #ffffff; margin: 0; font-size: 9.5pt; line-height: 1.35; }

  /* === TIMBRADO INSTITUCIONAL (Norma Zero MAN.05-001) === */
  .nz-header { background: #fff; border-bottom: 2.5pt solid #0054A6; padding: 8pt 0 6pt; margin-bottom: 8pt; }
  .nz-header-inner { display: grid; grid-template-columns: 68px 1fr 68px; align-items: center; gap: 14pt; }
  .nz-logo-wrap { display: flex; align-items: center; justify-content: center; }
  .nz-logo { height: 62px; width: 62px; object-fit: contain; }
  .nz-h-text { text-align: center; }
  .nz-h-line1, .nz-h-line2 { font-size: 8.5pt; font-weight: 600; color: #475569; letter-spacing: 0.5pt; text-transform: uppercase; }
  .nz-h-line3 { font-size: 11.5pt; font-weight: 700; color: #0a1628; margin-top: 3pt; letter-spacing: 0.3pt; }
  .nz-h-tag { font-size: 7.5pt; color: #64748b; font-style: italic; margin-top: 3pt; }
  .nz-cruz-bar { display: flex; height: 4pt; margin-top: 6pt; border-radius: 2pt; overflow: hidden; }
  .nz-cruz-bar > div { flex: 1; }

  /* === MARCAÇÃO DOCUMENTO === */
  .nz-doc-bar { display: flex; justify-content: space-between; align-items: center; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 4pt 8pt; font-size: 8pt; margin-bottom: 8pt; border-radius: 3pt; }
  .nz-doc-bar b { color: #0a1628; }

  /* === TÍTULO PADRÃO === */
  h1.nz-title { font-size: 14pt; margin: 4pt 0 2pt; color: #0a1628; text-align: center; letter-spacing: 0.4pt; text-transform: uppercase; }
  .nz-subtitle { text-align: center; color: #64748b; font-size: 8.5pt; margin-bottom: 10pt; }

  /* === SEÇÕES PADRÃO === */
  h2.nz-section { font-size: 10pt; margin: 12pt 0 4pt; padding: 3pt 6pt; background: #0054A6; color: #fff; border-radius: 3pt 3pt 0 0; letter-spacing: 0.5pt; text-transform: uppercase; }

  /* === TABELAS PADRÃO === */
  table.nz { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
  table.nz th { background: #f1f5f9; font-weight: 700; font-size: 7.5pt; text-transform: uppercase; letter-spacing: 0.4pt; padding: 4pt 6pt; text-align: left; border-bottom: 1.5pt solid #cbd5e1; color: #334155; }
  table.nz td { padding: 3.5pt 6pt; border-bottom: 0.5pt solid #e2e8f0; }
  table.nz tr:nth-child(even) td { background: #fafbfc; }
  .nz-c { text-align: center; }
  .nz-r { text-align: right; }

  /* === ASSINATURAS === */
  .nz-signature-area { margin-top: 24pt; padding-top: 12pt; border-top: 1pt dashed #94a3b8; display: grid; gap: 30pt; }
  .nz-sig { text-align: center; font-size: 8pt; }
  .nz-sig .nz-line { border-top: 1pt solid #475569; margin-bottom: 3pt; height: 30pt; }
  .nz-sig b { display: block; color: #0a1628; }
  .nz-sig span { color: #64748b; font-size: 7pt; }

  /* === RODAPÉ === */
  .nz-footer { border-top: 1pt solid #cbd5e1; padding-top: 4pt; margin-top: 14pt; font-size: 7pt; color: #64748b; display: flex; justify-content: space-between; align-items: center; }
  .nz-empty { text-align: center; color: #94a3b8; font-style: italic; padding: 12pt; }
`;

/** Cabecalho padronizado em HTML, para quem precisa repeti-lo no corpo (ex.: uma vez por via). */
export function buildStandardHeaderHtml(input: HeaderInput, logoDataUrl?: string, part: HeaderPart = "all", opts: { compact?: boolean } = {}): string {
  const inst = whitelabel.print.institutionalHeader;
  const c = whitelabel.theme.institutionalColors;
  const now = new Date();
  const stamp = `${now.toLocaleDateString("pt-BR")} ${now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
  return renderHeaderHtml(buildHeaderLayout({ ...input, emission: input.emission || stamp }), {
    logoSrc: logoDataUrl,
    abbr: whitelabel.institution.hospitalAbbreviation,
    line1: inst.line1,
    line2: inst.line2,
    line3: inst.line3,
    colors: { red: c.red, orange: c.orange, yellow: c.yellow, green: c.green, blue: c.blue },
  }, part, opts);
}

/** Constrói o HTML completo do documento Norma Zero */
export function buildNormaZeroDocument(opts: NormaZeroDocOptions): string {
  const {
    title,
    subtitle,
    sectorLabel,
    hospitalName,
    docCodePrefix = "DOC",
    bodyHtml,
    signatures = [],
    fechoInseparavel = false,
    logoDataUrl,
    orientation = "portrait",
    extraStyles = "",
    patientFooterInfo,
    standardHeader,
    suppressTopHeader,
    standardHeaderTopOnly,
  } = opts;

  // Linha de identificação do paciente (rastreabilidade por folha)
  const sh = standardHeader?.patient;
  const footerInfo = patientFooterInfo ?? (sh
    ? { name: sh.name ?? undefined, age: sh.age ?? undefined, birthDate: sh.birthDate ?? undefined, bed: sh.bed ?? undefined, record: sh.record ?? undefined }
    : undefined);
  const patientFooterLine = footerInfo
    ? [
        footerInfo.name,
        footerInfo.age,
        footerInfo.birthDate,
        footerInfo.bed ? `Leito ${footerInfo.bed}` : null,
        footerInfo.record ? `Pront. ${footerInfo.record}` : null,
      ].filter(Boolean).join(" · ")
    : "";

  const inst = whitelabel.print.institutionalHeader;
  const colors = whitelabel.theme.institutionalColors;
  const docNo = generateDocCode(docCodePrefix);
  const now = new Date();
  const dateStr = now.toLocaleDateString("pt-BR");
  const timeStr = now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const hospital = hospitalName || whitelabel.institution.hospitalFullName;

  const logoBlock = logoDataUrl
    ? `<img src="${logoDataUrl}" class="nz-logo" alt="${whitelabel.institution.hospitalAbbreviation}"/>`
    : `<div class="nz-logo" style="background:#0054A6;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;border-radius:8pt">${whitelabel.institution.hospitalAbbreviation}</div>`;

  const signatureCols = signatures.length || 0;
  const sigGridTemplate = signatureCols > 0 ? `repeat(${signatureCols}, 1fr)` : "1fr";
  const signaturesHtml =
    signatures.length > 0
      ? `<div class="nz-signature-area" style="grid-template-columns:${sigGridTemplate}">${signatures
          .map(
            (s) =>
              `<div class="nz-sig"><div class="nz-line"></div><b>${s.label}</b><span>${s.caption || "Carimbo e assinatura"}</span></div>`,
          )
          .join("")}</div>`
      : "";

  const legacyTop = `<div class="nz-header">
  <div class="nz-header-inner">
    <div class="nz-logo-wrap">${logoBlock}</div>
    <div class="nz-h-text">
      <div class="nz-h-line1">${inst.line1}</div>
      <div class="nz-h-line2">${inst.line2}</div>
      <div class="nz-h-line3">${inst.line3}</div>
      <div class="nz-h-tag">${whitelabel.institution.address}</div>
    </div>
    <div></div>
  </div>
  <div class="nz-cruz-bar">
    <div style="background:${colors.red}"></div>
    <div style="background:${colors.orange}"></div>
    <div style="background:${colors.yellow}"></div>
    <div style="background:${colors.green}"></div>
    <div style="background:${colors.blue}"></div>
  </div>
</div>

<div class="nz-doc-bar">
  <span><b>Documento:</b> ${docNo}</span>
  <span><b>Setor:</b> ${sectorLabel}</span>
  <span><b>Emissão:</b> ${dateStr} às ${timeStr}</span>
</div>

<h1 class="nz-title">${title}</h1>
${subtitle ? `<div class="nz-subtitle">${hospital} • ${subtitle}</div>` : `<div class="nz-subtitle">${hospital}</div>`}`;
  const brand = {
    logoSrc: logoDataUrl,
    abbr: whitelabel.institution.hospitalAbbreviation,
    line1: inst.line1,
    line2: inst.line2,
    line3: inst.line3,
    colors: { red: colors.red, orange: colors.orange, yellow: colors.yellow, green: colors.green, blue: colors.blue },
  };
  const topHtml = standardHeader
    ? suppressTopHeader
      ? ""
      : renderHeaderHtml(buildHeaderLayout({ ...standardHeader, emission: standardHeader.emission || `${dateStr} ${timeStr}` }), brand, standardHeaderTopOnly ? "top" : "all")
    : legacyTop;

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>${title} — ${docNo}</title>
<style>${normaZeroBaseStyles(orientation)}${extraStyles}</style>
</head><body>
${topHtml}

<div class="nz-body-content">
${bodyHtml}
</div>


${fechoInseparavel ? `<div class="nz-fecho" style="break-inside:avoid;page-break-inside:avoid">\n` : ""}${signaturesHtml}

${patientFooterLine ? `<div style="font-size:6pt;font-weight:600;color:#64748b;padding-bottom:2pt;margin-bottom:2pt;border-bottom:0.5px dotted #cbd5e1;letter-spacing:0.2px;">${patientFooterLine}</div>` : ""}
${standardHeader ? `<div style="font-size:6pt;color:#94a3b8;margin-bottom:2pt">Documento: ${docNo}</div>` : ""}
<div class="nz-footer">
  <div><b>${whitelabel.institution.hospitalAbbreviation}</b> — ${whitelabel.platform.fullName}</div>
  <div>${whitelabel.compliance.normaZeroCode} v${whitelabel.compliance.normaZeroVersion} • ${whitelabel.compliance.legalReferences}</div>
  <div>${dateStr} ${timeStr}</div>
</div>
${fechoInseparavel ? "</div>\n" : ""}
<script>window.onload = () => { setTimeout(() => window.print(), 350); };</script>
</body></html>`;
}

/** Abre o documento HTML em uma nova janela e dispara a impressão */
export function openPrintWindow(html: string, splash = "Preparando documento…") {
  const w = window.open("", "_blank", "width=1024,height=768");
  if (!w) return null;
  w.document.write(
    `<html><body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;color:#475569">${splash}</body></html>`,
  );
  w.document.open();
  w.document.write(html);
  w.document.close();
  return w;
}
