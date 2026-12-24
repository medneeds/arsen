/**
 * Guia de Requisição de Exames — padronizada no timbrado Norma Zero (MAN.05-001).
 *
 * - `printRequisitionGuide(...)` abre janela popup com `buildNormaZeroDocument`
 *   para impressão real.
 * - `<PrintableRequisitionGuide />` renderiza, na própria interface (dialog),
 *   uma pré-visualização que espelha exatamente as seções/tabela do documento
 *   impresso (cabeçalho institucional, doc-bar, identificação, justificativa,
 *   itens em grid 2 colunas com checkbox, observações, assinaturas e rodapé).
 */

import React from "react";
import DOMPurify from "dompurify";
import { supabase } from "@/integrations/supabase/client";
import { whitelabel } from "@/config/whitelabel";
import { getSectorDisplayLabel } from "@/utils/bedNaming";
import { marcarSetoresNaoResolvidos } from "@/lib/setoresObservacao";
import { fetchNumerosAtendimento } from "@/lib/internacaoComPaciente";
import { DUO_FIT_SCRIPT, duoObsBoxHtml, duoRegistroHtml, DUO_PAGE_STYLES } from "@/lib/printDuoLayout";
import { anexarAoDocumento, htmlAnexosDoPedido } from "@/lib/printFormulariosExame";

const PARECER_ALLOWED_TAGS = ["p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li", "span", "div"];
function sanitizeRichHtmlPrint(html: string): string {
  if (!html) return "";
  return DOMPurify.sanitize(html, { ALLOWED_TAGS: PARECER_ALLOWED_TAGS, ALLOWED_ATTR: [] });
}

/** Calcula idade aproximada em anos a partir de ISO date (YYYY-MM-DD). */
function ageInYears(iso?: string | null): number | null {
  if (!iso) return null;
  const d = new Date(iso.length === 10 ? iso + "T12:00:00" : iso);
  if (isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age >= 0 ? age : null;
}

function fmtBirthDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? iso + "T12:00:00" : iso);
  if (isNaN(d.getTime())) return "—";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

/**
 * Busca data de nascimento e nº de prontuário do paciente.
 *
 * MIGRAÇÃO (Wave3): patients/patient_registry/patient_encounters (mortos) →
 * internacoes(+pacientes). O `patient_id` passado pelas telas agora é o
 * `internacao_id` (a solicitação pendura na internação). Identidade resolvida
 * via internacoes.id → pacientes. DEGRADADOS:
 *   - patient_registry_id → param mantido por compatibilidade, sem uso.
 * O nº de atendimento vem de internacoes.numero_atendimento (consulta isolada e
 * tolerante — se a coluna não existir, só ele fica "—").
 */
async function fetchPatientIdentifiers(req: {
  patient_registry_id?: string | null;
  patient_id?: string | null;
}): Promise<{ birth_date: string | null; medical_record: string | null; encounter_code: string | null }> {
  let birth_date: string | null = null;
  let medical_record: string | null = null;
  let encounter_code: string | null = null;
  if (req.patient_id) {
    const numeros = await fetchNumerosAtendimento([req.patient_id]);
    encounter_code = numeros[req.patient_id] || null;
  }
  try {
    const internacaoId = req.patient_id || null;
    if (internacaoId) {
      const { data } = await supabase
        .from("internacoes")
        .select("paciente:pacientes(data_nascimento, prontuario)")
        .eq("id", internacaoId)
        .maybeSingle();
      const pac = (data as any)?.paciente;
      if (pac?.data_nascimento) birth_date = pac.data_nascimento;
      if (pac?.prontuario) medical_record = pac.prontuario;
    }
  } catch {
    /* silencioso */
  }
  return { birth_date, medical_record, encounter_code };
}
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  buildNormaZeroDocument,
  openPrintWindow,
  prepareLogo,
  generateDocCode,
  buildStandardHeaderHtml,
} from "@/lib/printNormaZero";
import { resolveHeaderPatient } from "@/lib/headerPatient";
import { useHeaderPatient } from "@/hooks/useHeaderPatient";
import { DocumentHeader } from "@/components/DocumentHeader";
import {
  NormaZeroPrintHeader,
  NormaZeroPrintFooter,
  getNormaZeroMissingFields,
  NormaZeroBlockedDocument,
} from "@/components/NormaZeroPrintHeader";
import {
  PrintableCultureRequest,
  printCultureRequest,
  type CultureRequestData,
} from "@/components/PrintableCultureRequest";
import { respostasDoPedido, especialidadesDoPedido, autoriaResposta } from "@/lib/parecerResposta";

/** Verifica se a requisição é predominantemente de cultura microbiológica. */
const CULTURE_KEYWORDS = ["cultura", "hemocultura", "urocultura", "antibiograma", "swab", "secre"];
function isCultureRequest(items: any[]): boolean {
  if (!Array.isArray(items) || items.length === 0) return false;
  const cultureCount = items.filter((it) => {
    const name = (typeof it === "string" ? it : it?.name || "").toLowerCase();
    return CULTURE_KEYWORDS.some((kw) => name.includes(kw));
  }).length;
  return cultureCount / items.length >= 0.6; // ≥60% culturas → usar layout dedicado
}

interface PrintableRequisitionGuideProps {
  request: {
    patient_name: string;
    patient_bed?: string | null;
    patient_sector?: string | null;
    patient_id?: string | null;
    patient_registry_id?: string | null;
    patient_birth_date?: string | null; // ISO YYYY-MM-DD (opcional, busca automática se ausente)
    category: string;
    items: any[];
    priority: string;
    clinical_indication?: string | null;
    notes?: string | null;
    requested_by_name?: string | null;
    created_at: string;
  };
  sectorLabel?: (s: string | null) => string;
}

const CATEGORY_LABELS: Record<string, string> = {
  laboratorio: "Exames Laboratoriais",
  imagem: "Exames de Imagem",
  parecer: "Parecer Especializado",
  apac: "APAC — Alta Complexidade",
};

const CATEGORY_PREFIX: Record<string, string> = {
  laboratorio: "REQ-LAB",
  imagem: "REQ-IMG",
  parecer: "REQ-PAR",
  apac: "REQ-APAC",
};

const PRIORITY_LABELS: Record<string, string> = {
  urgente: "URGENTE",
  rotina: "ROTINA",
  programado: "PROGRAMADO",
};

const PRIORITY_BADGE_STYLE: Record<string, React.CSSProperties> = {
  urgente: { background: "#fee2e2", color: "#b91c1c", border: "1px solid #b91c1c" },
  rotina: { background: "#dbeafe", color: "#1d4ed8", border: "1px solid #1d4ed8" },
  programado: { background: "#e0f2fe", color: "#0369a1", border: "1px solid #0369a1" },
};

const PRIORITY_BADGE_CSS: Record<string, string> = {
  urgente: "background:#fee2e2;color:#b91c1c;border:1pt solid #b91c1c;",
  rotina: "background:#dbeafe;color:#1d4ed8;border:1pt solid #1d4ed8;",
  programado: "background:#e0f2fe;color:#0369a1;border:1pt solid #0369a1;",
};

const escapeHtml = (s: unknown): string =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// ─────────────────────────────────────────────────────────────────────────────
// Pré-visualização React (mesmas seções e tabelas do documento impresso)
// ─────────────────────────────────────────────────────────────────────────────

const ink = "#0a1628";
const inkSoft = "#475569";
const lineSoft = "#cbd5e1";
const sectionBg = "#0054A6";
const tableHeadBg = "#f1f5f9";
const tableZebra = "#fafbfc";

const sectionStyle: React.CSSProperties = {
  background: sectionBg,
  color: "#fff",
  fontSize: "9pt",
  fontWeight: 700,
  letterSpacing: "0.3px",
  textTransform: "uppercase",
  padding: "4px 8px",
  margin: "10px 0 4px",
  borderRadius: "2px",
};

const tableStyle: React.CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: "9pt",
  border: `1px solid ${lineSoft}`,
};

const thStyle: React.CSSProperties = {
  background: tableHeadBg,
  color: ink,
  fontWeight: 600,
  textAlign: "left",
  padding: "5px 8px",
  border: `1px solid ${lineSoft}`,
  fontSize: "8.5pt",
};

const tdStyle: React.CSSProperties = {
  padding: "5px 8px",
  border: `1px solid ${lineSoft}`,
  color: ink,
  fontSize: "9pt",
  verticalAlign: "top",
};

export function PrintableRequisitionGuide({
  request,
  sectorLabel,
}: PrintableRequisitionGuideProps) {
  const items = Array.isArray(request.items) ? request.items : [];
  const docPrefix = CATEGORY_PREFIX[request.category] || "REQ";
  const docCode = React.useMemo(() => generateDocCode(docPrefix), [docPrefix]);

  // Hidrata data de nascimento e nº de prontuário a partir do cadastro do paciente.
  const [resolvedBirth, setResolvedBirth] = React.useState<string | null>(
    request.patient_birth_date || null,
  );
  const [resolvedRecord, setResolvedRecord] = React.useState<string | null>(
    (request as any).patient_medical_record || null,
  );
  const [resolvedEncounter, setResolvedEncounter] = React.useState<string | null>(
    (request as any).patient_encounter_code || null,
  );
  // BUGFIX (07/08/2026): mesma investigação de PrescricaoPage/EvolucaoPage —
  // enquanto o fetch abaixo não resolve, os campos ficam null e a tela
  // mostra "—" como se o dado não existisse, quando na verdade só ainda não
  // chegou. A impressão REAL (printRequisitionGuide, mais abaixo) já é
  // segura — ela faz `await fetchPatientIdentifiers` antes de montar
  // qualquer HTML, então nunca imprime com esses campos em branco por
  // corrida. O risco era só na pré-visualização em tela.
  const [identifiersResolving, setIdentifiersResolving] = React.useState(
    !(request.patient_birth_date && (request as any).patient_medical_record && (request as any).patient_encounter_code),
  );
  React.useEffect(() => {
    let alive = true;
    setIdentifiersResolving(
      !(request.patient_birth_date && (request as any).patient_medical_record && (request as any).patient_encounter_code),
    );
    fetchPatientIdentifiers({
      patient_registry_id: request.patient_registry_id,
      patient_id: request.patient_id,
    }).then((d) => {
      if (!alive) return;
      if (!request.patient_birth_date) setResolvedBirth(d.birth_date);
      if (!(request as any).patient_medical_record) setResolvedRecord(d.medical_record);
      if (!(request as any).patient_encounter_code) setResolvedEncounter(d.encounter_code);
      setIdentifiersResolving(false);
    });
    if (request.patient_birth_date) setResolvedBirth(request.patient_birth_date);
    if ((request as any).patient_medical_record) setResolvedRecord((request as any).patient_medical_record);
    if ((request as any).patient_encounter_code) setResolvedEncounter((request as any).patient_encounter_code);
    return () => { alive = false; };
  }, [request.patient_birth_date, (request as any).patient_medical_record, (request as any).patient_encounter_code, request.patient_registry_id, request.patient_id]);

  // Cabecalho padronizado (modelo documental): o que a tela ja tem, completado
  // pelo cadastro (sexo, CPF, CNS...) — mesma fonte da impressao.
  const previewAge = ageInYears(resolvedBirth);
  const headerPatient = useHeaderPatient(request.patient_id, {
    name: request.patient_name,
    bed: request.patient_bed,
    sector: sectorLabel
      ? sectorLabel(request.patient_sector || null)
      : getSectorDisplayLabel(request.patient_sector) || request.patient_sector || "",
    record: resolvedRecord || (identifiersResolving ? "carregando…" : ""),
    atendimento: resolvedEncounter || (identifiersResolving ? "carregando…" : ""),
    birthDate: resolvedBirth ? fmtBirthDate(resolvedBirth) : (identifiersResolving ? "carregando…" : ""),
    age: previewAge !== null ? `${previewAge} anos` : (identifiersResolving ? "carregando…" : ""),
  });

  // Roteamento: se a requisição é predominantemente de cultura microbiológica,
  // usa o layout hospitalar dedicado (estrutura tabular tipo formulário).
  if (isCultureRequest(items)) {
    const cultureData: CultureRequestData = {
      patient_id: request.patient_id,
      patient_name: request.patient_name,
      patient_sector: request.patient_sector,
      patient_bed: request.patient_bed,
      patient_birth_date: resolvedBirth,
      items,
      clinical_indication: request.clinical_indication,
      notes: request.notes,
      requested_by_name: request.requested_by_name,
      created_at: request.created_at,
    };
    return <PrintableCultureRequest request={cultureData} sectorLabel={sectorLabel} />;
  }

  const categoryLabel = CATEGORY_LABELS[request.category] || request.category;
  const priorityLabel =
    PRIORITY_LABELS[request.priority] || (request.priority || "").toUpperCase();
  const priorityStyle =
    PRIORITY_BADGE_STYLE[request.priority] || PRIORITY_BADGE_STYLE.rotina;

  const scheduledMatch = request.notes?.match(/\[PROGRAMADO: ([^\]]+)\]/);
  const scheduledInfo = scheduledMatch?.[1] || null;
  const cleanNotes =
    marcarSetoresNaoResolvidos(request.notes?.replace(/\[PROGRAMADO: [^\]]+\]\n?/, "").trim()) || null;

  const sectorName = sectorLabel
    ? sectorLabel(request.patient_sector || null)
    : getSectorDisplayLabel(request.patient_sector) || request.patient_sector || "";

  const createdAt = new Date(request.created_at);
  const createdStr = format(createdAt, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR });

  // 🔒 Norma Zero — bloqueia a geração do documento se identificação estiver
  // incompleta. Este layout não exibe "sexo" no cabeçalho, então esse campo
  // é excluído da checagem (a validação de sexo fica a cargo dos documentos
  // que de fato o exibem, como a Prescrição).
  const missingFields = getNormaZeroMissingFields({
    name: request.patient_name,
    birthDate: resolvedBirth,
    sex: "N/A", // não exibido neste layout — não bloqueia por esse campo
    record: resolvedRecord,
  });
  if (missingFields.length > 0) {
    return <NormaZeroBlockedDocument missingFields={missingFields} />;
  }

  return (
    <div
      style={{
        background: "#fff",
        color: ink,
        fontFamily:
          "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        padding: "16px 18px",
        borderRadius: "6px",
        border: `1px solid ${lineSoft}`,
      }}
      className="text-foreground"
    >
      <DocumentHeader
        model="documental"
        title={`Guia de requisição — ${categoryLabel}`}
        emission={format(new Date(), "dd/MM/yyyy HH:mm:ss")}
        width="100%"
        patient={headerPatient}
      />

      {/* Solicitação */}
      <div style={sectionStyle}>Solicitação</div>
      <table style={tableStyle}>
        <tbody>
          <tr>
            <th style={thStyle}>Solicitante</th>
            <td style={tdStyle}>{request.requested_by_name || "—"}</td>
            <th style={thStyle}>Solicitação</th>
            <td style={tdStyle}>{createdStr}</td>
          </tr>
          <tr style={{ background: tableZebra }}>
            <th style={thStyle}>Categoria</th>
            <td style={tdStyle}>{categoryLabel}</td>
            <th style={thStyle}>Prioridade</th>
            <td style={tdStyle}>
              <span
                style={{
                  ...priorityStyle,
                  display: "inline-block",
                  padding: "1px 8px",
                  borderRadius: "3px",
                  fontWeight: 700,
                  fontSize: "8pt",
                }}
              >
                {priorityLabel}
              </span>
            </td>
          </tr>
          {scheduledInfo && (
            <tr>
              <th style={thStyle}>Agendamento</th>
              <td style={tdStyle} colSpan={3}>
                {scheduledInfo}
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {/* Justificativa Clínica */}
      {request.clinical_indication && (
        <>
          <div style={sectionStyle}>Justificativa Clínica</div>
          <table style={tableStyle}>
            <tbody>
              <tr>
                <td style={{ ...tdStyle, minHeight: 40 }}>
                  {/<\/?(p|br|strong|em|u|ul|ol|li|b|i|span|div)[\s>/]/i.test(request.clinical_indication) ? (
                    <div dangerouslySetInnerHTML={{ __html: sanitizeRichHtmlPrint(request.clinical_indication) }} />
                  ) : (
                    request.clinical_indication
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      {/* Itens Solicitados */}
      <div style={sectionStyle}>Itens Solicitados ({items.length})</div>
      {items.length === 0 ? (
        <div
          style={{
            border: `1px dashed ${lineSoft}`,
            borderRadius: "3px",
            padding: "10px",
            textAlign: "center",
            color: inkSoft,
            fontSize: "8.5pt",
          }}
        >
          Nenhum item registrado.
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            border: `1px solid ${lineSoft}`,
            borderRadius: "3px",
            overflow: "hidden",
          }}
        >
          {items.map((it, i) => {
            const name =
              typeof it === "string" ? it : (it as any)?.name || String(it ?? "");
            const isLastCol = (i + 1) % 2 === 0;
            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "5px 8px",
                  fontSize: "8.5pt",
                  borderBottom: `1px solid #e2e8f0`,
                  borderRight: isLastCol ? "none" : `1px solid #e2e8f0`,
                  color: ink,
                }}
              >
                <span
                  style={{
                    minWidth: 16,
                    fontSize: "8.5pt",
                    fontWeight: 600,
                    color: ink,
                    flexShrink: 0,
                    textAlign: "right",
                  }}
                >
                  {i + 1}.
                </span>
                <span>{name}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Observações */}
      {cleanNotes && (
        <>
          <div style={sectionStyle}>Observações</div>
          <table style={tableStyle}>
            <tbody>
              <tr>
                <td style={tdStyle}>
                  {cleanNotes.split("\n").map((line, i) => (
                    <React.Fragment key={i}>
                      {line}
                      <br />
                    </React.Fragment>
                  ))}
                </td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      {/* Assinatura do médico solicitante — apenas para Parecer,
          aparece entre o motivo/observações e a área de resposta */}
      {request.category === "parecer" && (
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            margin: "16px 0 8px 0",
          }}
        >
          <div style={{ width: "45%", textAlign: "center", paddingTop: "20px" }}>
            <div
              style={{
                borderBottom: `0.8px solid ${ink}`,
                marginBottom: "4px",
              }}
            />
            <div
              style={{
                fontSize: "6.5pt",
                fontWeight: 700,
                letterSpacing: "0.4px",
                color: "#334155",
                textTransform: "uppercase",
              }}
            >
              Assinatura e Carimbo do Médico Solicitante
            </div>
          </div>
        </div>
      )}

      {/* Assinaturas */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "30px",
          marginTop: "26px",
        }}
      >
        {[
          { label: "Médico Solicitante", caption: "CRM · Carimbo e assinatura" },
          { label: "Setor Executor", caption: "Recebimento e execução" },
        ].map((sig) => (
          <div key={sig.label} style={{ textAlign: "center" }}>
            <div
              style={{
                borderTop: `1px solid ${ink}`,
                paddingTop: "4px",
                fontSize: "8.5pt",
                fontWeight: 700,
                color: ink,
              }}
            >
              {sig.label}
            </div>
            <div style={{ fontSize: "7pt", color: inkSoft, marginTop: "2px" }}>
              {sig.caption}
            </div>
          </div>
        ))}
      </div>

      <NormaZeroPrintFooter width="100%" />
    </div>
  );
}

/**
 * Bloco "Resposta do Parecer" da guia (os dois builders usam este).
 * Respostas dadas no sistema saem impressas com autoria; o quadro pautado em
 * branco continua para as especialidades ainda sem resposta (resposta a mao).
 * Com tudo respondido no sistema, o quadro em branco nao e impresso.
 */
function htmlRespostaParecer(request: { result_data?: unknown; items?: unknown } | null | undefined, respHeightMm: number): string {
  const respostas = respostasDoPedido(request?.result_data);
  const pedidas = especialidadesDoPedido(request?.items);
  const respondidas = pedidas.filter((e) => respostas[e.chave]);
  const pendentes = pedidas.filter((e) => !respostas[e.chave]);
  const blocosSistema = respondidas
    .map((e) => {
      const r = respostas[e.chave];
      return `<div class="parecer-response" style="margin-bottom:4pt">
         <div style="font-size:7pt;font-weight:700;text-transform:uppercase;letter-spacing:0.3pt;color:#334155">
           ${escapeHtml(r.especialidade)} — resposta registrada no sistema
         </div>
         <div style="font-size:9pt;line-height:1.38;white-space:pre-wrap;margin:3pt 0">${escapeHtml(r.texto)}</div>
         <div style="font-size:7pt;color:#475569">${escapeHtml(autoriaResposta(r))}</div>
       </div>`;
    })
    .join("");
  const precisaQuadro = pendentes.length > 0 || pedidas.length === 0;
  const tituloQuadro = respondidas.length > 0
    ? `Resposta à mão — ${escapeHtml(pendentes.map((e) => e.canonica ?? e.original).join(" • "))}`
    : "";
  const quadro = precisaQuadro
    ? `<div class="parecer-response">
         ${tituloQuadro ? `<div style="font-size:7pt;font-weight:700;text-transform:uppercase;color:#334155;margin-bottom:2pt">${tituloQuadro}</div>` : ""}
         <div class="parecer-response-lines" style="height:${respondidas.length > 0 ? Math.round(respHeightMm * 0.6) : respHeightMm}mm"></div>
         <table class="parecer-sign">
           <tbody>
             <tr>
               <td class="psl"><span>Parecerista:</span><div class="psf"></div></td>
               <td class="psl" style="width:22%"><span>CRM:</span><div class="psf"></div></td>
               <td class="psl" style="width:18%"><span>Data:</span><div class="psf"></div></td>
               <td class="psl" style="width:14%"><span>Hora:</span><div class="psf"></div></td>
             </tr>
             <tr>
               <td class="psl" colspan="4" style="height:24pt"><span>Assinatura e carimbo:</span></td>
             </tr>
           </tbody>
         </table>
       </div>`
    : "";
  return `<h2 class="nz-section">Resposta do Parecer</h2>${blocosSistema}${quadro}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Impressão real (Norma Zero via popup) — inalterada
// ─────────────────────────────────────────────────────────────────────────────

/**
 * buildRequisitionGuideHtml — fonte única de verdade para o documento de requisição.
 *
 * Tanto printRequisitionGuide (impressão real) quanto o dialog "Ver Detalhes"
 * (pré-visualização) usam esta função — garante que o que o médico vê na tela
 * é pixel-perfect com o que sai no papel, sem duplicação de código.
 *
 * @returns HTML completo do documento, ou null para casos especiais (cultura,
 *          compactDuo) que têm seu próprio layout.
 */
export async function buildRequisitionGuideHtml(
  request: any,
  sectorLabel?: (s: string | null) => string,
): Promise<string | null> {
  const items = Array.isArray(request.items) ? request.items : [];

  // Mapa de categorias legadas para canônicas
  const LEGACY_CATEGORY_MAP: Record<string, string> = { apac: "procedimento" };

  // Cultura microbiológica tem layout próprio — não usa este fluxo
  if (isCultureRequest(items)) return null;

  const resolvedIds = await fetchPatientIdentifiers({
    patient_registry_id: request.patient_registry_id,
    patient_id: request.patient_id,
  });
  const birthDate: string | null = request.patient_birth_date || resolvedIds.birth_date;
  const medicalRecord: string | null =
    (request as any).patient_medical_record || resolvedIds.medical_record;
  const encounterCode: string | null =
    (request as any).patient_encounter_code || resolvedIds.encounter_code;
  const ageY = ageInYears(birthDate);

  const logoDataUrl = await prepareLogo().catch(() => "");
  const cat: string = request.category || "laboratorio";
  const legacyCat = LEGACY_CATEGORY_MAP[cat] ?? cat;
  const categoryLabel = CATEGORY_LABELS[legacyCat] ?? cat;
  const docPrefix = CATEGORY_PREFIX[legacyCat] ?? "REQ";
  const sectorName = sectorLabel
    ? sectorLabel(request.patient_sector ?? null)
    : (request.patient_sector ?? "");
  const createdStr = request.created_at
    ? format(new Date(request.created_at), "dd/MM/yyyy HH:mm", { locale: ptBR })
    : "—";
  const isParecer = cat === "parecer";

  // Identificação
  const esc = (s: unknown) =>
    String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const priorityColors: Record<string, string> = {
    urgente: "background:#fee2e2;color:#b91c1c;border:1px solid #b91c1c",
    rotina: "background:#dbeafe;color:#1d4ed8;border:1px solid #1d4ed8",
    programado: "background:#dcfce7;color:#15803d;border:1px solid #15803d",
  };
  const prio = (request.priority || "rotina").toLowerCase();
  const prioLabel = PRIORITY_LABELS[prio] ?? prio.toUpperCase();
  const prioStyle = priorityColors[prio] ?? priorityColors.rotina;

  const scheduledAt = (request as any).scheduled_at;
  const scheduledInfo = scheduledAt
    ? `Agendado para ${format(new Date(scheduledAt), "dd/MM/yyyy", { locale: ptBR })}`
    : null;

  // Todas as especialidades do pedido (antes so a primeira saia no papel).
  const parecerSpecialtyLabel = isParecer
    ? items
        .map((it: any) => (typeof it === "string" ? it : it?.name || ""))
        .filter(Boolean)
        .join(" • ")
    : "";

  // Paciente (nome, leito, prontuario, nascimento...) vive no cabecalho padronizado;
  // aqui ficam so os dados proprios do pedido.
  const identificationRows = isParecer
    ? `<tr><th>Solicitante</th><td>${esc(request.requested_by_name || "—")}</td><th>Solicitação</th><td>${esc(createdStr)}</td></tr>
       <tr><th>Especialidade</th><td colspan="3">${esc(parecerSpecialtyLabel || "—")}</td></tr>`
    : `<tr><th>Solicitante</th><td>${esc(request.requested_by_name || "—")}</td><th>Solicitação</th><td>${esc(createdStr)}</td></tr>
       <tr><th>Categoria</th><td>${esc(categoryLabel)}</td><th>Prioridade</th><td><span class="prio-badge" style="${prioStyle}">${esc(prioLabel)}</span></td></tr>
       ${scheduledInfo ? `<tr><th>Agendamento</th><td colspan="3">${esc(scheduledInfo)}</td></tr>` : ""}`;

  // Justificativa / Motivo
  const indication = request.clinical_indication ?? "";
  const isHtmlIndication = /<\/?(p|br|strong|em|u|ul|ol|li|b|i|span|div)[\s>/]/i.test(indication);
  const indicationHtml = isHtmlIndication
    ? sanitizeRichHtmlPrint(indication)
    : esc(indication).replace(/\n/g, "<br>");
  const justificationBlock = indication
    ? `<h2 class="nz-section">${isParecer ? "Motivo da Solicitação de Parecer" : "Justificativa Clínica"}</h2>
       <table class="nz"><tbody><tr><td class="${isParecer ? "parecer-just" : ""}">${indicationHtml}</td></tr></tbody></table>`
    : "";

  // Assinatura do médico solicitante (só parecer)
  const solicitanteSignBlock = isParecer
    ? `<div style="display:flex;justify-content:flex-end;margin:8pt 0 2pt 0;page-break-inside:avoid;">
         <div style="width:45%;text-align:center;padding-top:18pt;">
           <div style="border-bottom:0.8pt solid #0a1628;margin-bottom:4pt;"></div>
           <div style="font-size:6.5pt;font-weight:700;letter-spacing:0.4pt;color:#334155;text-transform:uppercase;">
             Assinatura e Carimbo do Médico Solicitante
           </div>
         </div>
       </div>`
    : "";

  // Itens solicitados (exceto parecer — especialidade já está na identificação)
  const itemsBlock = isParecer
    ? ""
    : items.length > 0
    ? `<h2 class="nz-section">Itens Solicitados (${items.length})</h2>
       <div class="req-grid">
         ${items.map((it: any, i: number) => {
           const name = typeof it === "string" ? it : (it?.name ?? String(it ?? ""));
           return `<div class="req-item"><span class="req-num">${i + 1}.</span><span>${esc(name)}</span></div>`;
         }).join("")}
       </div>`
    : "";

  // Observações
  const cleanNotes = (marcarSetoresNaoResolvidos(request.notes ?? "") ?? "")
    .replace(/\[JUSTIFICATIVA[^\]]*\][\s\S]*?(?=\n\n|\n\[|$)/g, "")
    .trim();
  const notesBlock = cleanNotes
    ? `<h2 class="nz-section">Observações</h2>
       <table class="nz"><tbody><tr><td>${esc(cleanNotes).replace(/\n/g, "<br>")}</td></tr></tbody></table>`
    : "";

  // Área de resposta do parecer
  const justMaxMm = 60;
  const respHeightMm = 70;
  const parecerResponseBlock = isParecer
    ? htmlRespostaParecer(request, respHeightMm)
    : "";

  const bodyHtml = `
    <h2 class="nz-section">Solicitação</h2>
    <table class="nz"><tbody>${identificationRows}</tbody></table>
    ${justificationBlock}
    ${solicitanteSignBlock}
    ${itemsBlock}
    ${notesBlock}
    ${parecerResponseBlock}
  `;

  const extraStyles = `
    .prio-badge { display:inline-block; padding:1.5pt 8pt; border-radius:3pt; font-weight:700; font-size:8pt; letter-spacing:0.4pt; }
    .parecer-just { max-height: ${justMaxMm}mm; overflow: hidden; font-size: 9pt; line-height: 1.38; }
    .parecer-response { border: 1pt solid #0a1628; border-radius: 3pt; margin-top: 4pt; padding: 4pt 6pt 6pt; background: #fff; page-break-inside: avoid; }
    .parecer-response-lines { background: repeating-linear-gradient(to bottom, transparent 0, transparent 17pt, #cbd5e1 17pt, #cbd5e1 17.5pt); }
    .parecer-sign { width: 100%; border-collapse: collapse; margin-top: 6pt; }
    .psl { padding: 3pt 5pt; border-top: 0.5pt solid #94a3b8; font-size: 7pt; color: #64748b; vertical-align: bottom; }
    .psl span { display: block; margin-bottom: 2pt; }
    .psf { border-bottom: 0.5pt solid #94a3b8; min-height: 14pt; }
    .req-grid { display:grid; grid-template-columns: 1fr 1fr; gap:0; border:0.5pt solid #cbd5e1; border-radius:3pt; overflow:hidden; }
    .req-item { display:flex; align-items:center; gap:5pt; padding:4pt 7pt; font-size:8.5pt; border-bottom:0.5pt solid #e2e8f0; border-right:0.5pt solid #e2e8f0; }
    .req-item:nth-child(2n) { border-right:none; }
    .req-num { min-width:14pt; font-size:8.5pt; font-weight:600; color:#0a1628; text-align:right; flex-shrink:0; }
  `;

  // Identificacao do paciente no cabecalho padronizado (modelo documental).
  const headerPatient = await resolveHeaderPatient(request.patient_id, {
    name: request.patient_name,
    bed: request.patient_bed,
    sector: sectorName,
    record: medicalRecord,
    atendimento: encounterCode,
    birthDate: birthDate ? fmtBirthDate(birthDate) : "",
    age: ageY !== null ? `${ageY} anos` : "",
  });

  return buildNormaZeroDocument({
    title: `Guia de Requisição — ${categoryLabel}`,
    standardHeader: {
      model: "documental",
      title: `Guia de requisição — ${categoryLabel}`,
      emission: "",
      patient: headerPatient,
    },
    subtitle: `Solicitada em ${createdStr}`,
    sectorLabel: sectorName || "Assistência Hospitalar",
    docCodePrefix: docPrefix,
    bodyHtml,
    // Parecer: assinatura do solicitante está no solicitanteSignBlock (corpo)
    // e a assinatura do parecerista está no parecerResponseBlock (corpo).
    // Nenhuma signature adicional no rodapé para evitar duplicação.
    signatures: isParecer
      ? []
      : [
          { label: "Médico Solicitante", caption: "CRM · Carimbo e assinatura" },
          { label: "Setor Executor", caption: "Recebimento e execução" },
        ],
    // Assinaturas + identificacao + rodape juntos: se nao couberem, vao inteiros
    // para a pagina seguinte (antes a linha ficava na pagina 1 e o rotulo na 2).
    fechoInseparavel: true,
    logoDataUrl,
    extraStyles,
  });
}

export async function printRequisitionGuide(
  request: any,
  sectorLabel?: (s: string | null) => string,
  opts?: {
    compactDuo?: {
      otherItems: any[];
      otherLabel?: string;
      gasoLabel?: string;
    };
  },
) {
  const items = Array.isArray(request.items) ? request.items : [];

  // Resolve data de nascimento e nº de prontuário (fallback registry/patients)
  const resolvedIds = await fetchPatientIdentifiers({
    patient_registry_id: request.patient_registry_id,
    patient_id: request.patient_id,
  });
  const birthDate: string | null = request.patient_birth_date || resolvedIds.birth_date;
  const medicalRecord: string | null =
    (request as any).patient_medical_record || resolvedIds.medical_record;
  const encounterCode: string | null =
    (request as any).patient_encounter_code || resolvedIds.encounter_code;
  const ageY = ageInYears(birthDate);

  // Roteamento para layout dedicado de cultura microbiológica (padrão hospitalar)
  if (isCultureRequest(items)) {
    return printCultureRequest(
      {
        patient_id: request.patient_id,
        patient_name: request.patient_name,
        patient_sector: request.patient_sector,
        patient_bed: request.patient_bed,
        patient_birth_date: birthDate,
        items,
        clinical_indication: request.clinical_indication,
        notes: request.notes,
        requested_by_name: request.requested_by_name,
        created_at: request.created_at,
      },
      sectorLabel,
    );
  }

  const categoryLabel = CATEGORY_LABELS[request.category] || request.category;
  const priorityLabel = PRIORITY_LABELS[request.priority] || (request.priority || "").toUpperCase();
  const priorityCss = PRIORITY_BADGE_CSS[request.priority] || PRIORITY_BADGE_CSS.rotina;
  const docPrefix = CATEGORY_PREFIX[request.category] || "REQ";

  const scheduledMatch = request.notes?.match(/\[PROGRAMADO: ([^\]]+)\]/);
  const scheduledInfo: string | null = scheduledMatch?.[1] || null;
  const cleanNotes: string | null =
    marcarSetoresNaoResolvidos(request.notes?.replace(/\[PROGRAMADO: [^\]]+\]\n?/, "").trim()) || null;

  const sectorName = sectorLabel
    ? sectorLabel(request.patient_sector || null)
    : getSectorDisplayLabel(request.patient_sector) || request.patient_sector || "";

  const createdAt = new Date(request.created_at);
  const createdStr = format(createdAt, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR });

  const isParecer = request.category === "parecer";

  // Para parecer, a especialidade vai em destaque dentro da identificação
  const parecerSpecialtyLabel = isParecer
    ? (items.length > 0
        ? items
            .map((it: any) => (typeof it === "string" ? it : it?.name || String(it ?? "")))
            .filter(Boolean)
            .join(" • ")
        : "—")
    : "";

  const identificationRows = isParecer
    ? `
    <table class="nz parecer-id" style="margin-bottom:5pt;table-layout:fixed;width:100%">
      <colgroup>
        <col style="width:11%"/><col/><col style="width:13%"/><col style="width:17%"/><col style="width:13%"/><col style="width:18%"/>
      </colgroup>
      <tbody>
        <tr>
          <th>Paciente</th>
          <td class="pid-strong" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(request.patient_name)}</td>
          <th>Nº Pront.</th>
          <td class="pid-mono" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(medicalRecord || "—")}</td>
          <th>Nº Atend.</th>
          <td class="pid-mono" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(encounterCode || "—")}</td>
        </tr>
        <tr>
          <th>Setor</th><td style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(sectorName || "—")}</td>
          <th>Leito</th><td style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(request.patient_bed || "—")}</td>
          <th>Nasc. / Idade</th>
          <td style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(fmtBirthDate(birthDate))}${ageY !== null ? ` <span style="color:#475569">(${ageY}a)</span>` : ""}</td>
        </tr>
        <tr>
          <th>Solicitante</th>
          <td colspan="3" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(request.requested_by_name || "—")}</td>
          <th>Solicitação</th>
          <td style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(createdStr)}</td>
        </tr>
        <tr>
          <th>Especialidade</th>
          <td colspan="3" class="pid-especialidade">${escapeHtml(parecerSpecialtyLabel)}</td>
          <th>Prioridade</th>
          <td style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><span class="prio-badge" style="${priorityCss}">${escapeHtml(priorityLabel)}</span></td>
        </tr>
        ${
          scheduledInfo
            ? `<tr><th style="white-space:nowrap">Agendamento</th><td colspan="5" style="white-space:normal;word-break:break-word">${escapeHtml(scheduledInfo)}</td></tr>`
            : ""
        }
      </tbody>
    </table>
  `
    : `
    <table class="nz" style="margin-bottom:6pt">
      <tbody>
        <tr>
          <th style="width:18%">Paciente</th>
          <td colspan="3" style="font-weight:700;font-size:9.5pt">${escapeHtml(request.patient_name)}</td>
        </tr>
        <tr>
          <th>Setor</th><td>${escapeHtml(sectorName || "—")}</td>
          <th style="width:14%">Leito</th><td style="width:18%">${escapeHtml(request.patient_bed || "—")}</td>
        </tr>
        <tr>
          <th>Nº Prontuário</th>
          <td style="font-family:'JetBrains Mono',ui-monospace,monospace;font-weight:600">${escapeHtml(medicalRecord || "—")}</td>
          <th>Nº Atendimento</th>
          <td style="font-family:'JetBrains Mono',ui-monospace,monospace;font-weight:600">${escapeHtml(encounterCode || "—")}</td>
        </tr>
        <tr>
          <th>Data Nasc.</th><td>${escapeHtml(fmtBirthDate(birthDate))}</td>
          <th>Idade</th><td>${ageY !== null ? ageY + " anos" : "—"}</td>
        </tr>
        <tr>
          <th>Solicitante</th><td>${escapeHtml(request.requested_by_name || "—")}</td>
          <th>Solicitação</th><td>${escapeHtml(createdStr)}</td>
        </tr>
        <tr>
          <th>Categoria</th><td>${escapeHtml(categoryLabel)}</td>
          <th>Prioridade</th>
          <td><span class="prio-badge" style="${priorityCss}">${escapeHtml(priorityLabel)}</span></td>
        </tr>
        ${
          scheduledInfo
            ? `<tr><th>Agendamento</th><td colspan="3">${escapeHtml(scheduledInfo)}</td></tr>`
            : ""
        }
      </tbody>
    </table>
  `;

  // Para parecer aceitamos HTML rico. Limite fixo de 2200 caracteres p/ caber em 1 página A4.
  const PARECER_HARD = 2200;
  const rawIndication = request.clinical_indication || "";
  const isHtmlIndication = /<\/?(p|br|strong|em|u|ul|ol|li|b|i|span|div)[\s>/]/i.test(rawIndication);

  const tmpDiv = typeof document !== "undefined" ? document.createElement("div") : null;
  let indicationHtml = "";
  if (rawIndication) {
    if (isParecer && isHtmlIndication) {
      indicationHtml = sanitizeRichHtmlPrint(rawIndication);
    } else {
      indicationHtml = escapeHtml(rawIndication).replace(/\n/g, "<br/>");
    }
  }

  // Altura fixa da resposta manual (reduzida ~1 linha para garantir 1 página A4 com 2200 chars)
  const respHeightMm = 60;
  const justMaxMm = 78;

  const justificationBlock = rawIndication
    ? `<h2 class="nz-section">${isParecer ? "Motivo da Solicitação de Parecer" : "Justificativa Clínica"}</h2>
       <table class="nz"><tbody><tr><td class="${isParecer ? "parecer-just" : ""}">${indicationHtml}</td></tr></tbody></table>`
    : "";

  const itemsCells =
    items.length > 0
      ? items
          .map((item: any, idx: number) => {
            const name = typeof item === "string" ? item : item?.name || String(item ?? "");
            return `<div class="req-item"><span class="req-num">${idx + 1}.</span><span>${escapeHtml(name)}</span></div>`;
          })
          .join("")
      : `<div class="nz-empty">Nenhum item registrado.</div>`;

  // Em parecer, a especialidade já aparece em destaque na identificação.
  // Só renderizamos um bloco autônomo de especialidades se houver 2+ (lista múltipla).
  const itemsBlock = isParecer
    ? (items.length > 1
        ? `<h2 class="nz-section">Especialidades Solicitadas (${items.length})</h2>
           <div class="req-grid">${itemsCells}</div>`
        : "")
    : `<h2 class="nz-section">Itens Solicitados (${items.length})</h2>
       <div class="req-grid">${itemsCells}</div>`;


  const notesBlock = cleanNotes
    ? `<h2 class="nz-section">Observações</h2>
       <table class="nz"><tbody><tr><td>${escapeHtml(cleanNotes).replace(/\n/g, "<br/>")}</td></tr></tbody></table>`
    : "";

  // Bloco de assinatura do médico solicitante — inserido entre o motivo
  // e a resposta, alinhado à direita, ~45% da largura, sem nome/CRM.
  const solicitanteSignBlock = isParecer
    ? `<div style="display:flex; justify-content:flex-end; margin:8pt 0 2pt 0; page-break-inside:avoid;">
         <div style="width:45%; text-align:center; padding-top:18pt;">
           <div style="border-bottom:0.8pt solid #0a1628; margin-bottom:4pt;"></div>
           <div style="font-size:6.5pt; font-weight:700; letter-spacing:0.4pt; color:#334155; text-transform:uppercase;">
             Assinatura e Carimbo do Médico Solicitante
           </div>
         </div>
       </div>`
    : "";

  // Bloco específico do parecer: área pautada para resposta do parecerista (altura fixa)
  const parecerResponseBlock = isParecer
    ? htmlRespostaParecer(request, respHeightMm)
    : "";

  const bodyHtml = `
    <h2 class="nz-section">Identificação</h2>
    ${identificationRows}
    ${justificationBlock}
    ${solicitanteSignBlock}
    ${itemsBlock}
    ${notesBlock}
    ${parecerResponseBlock}
  `;

  const extraStyles = `
    .prio-badge { display:inline-block; padding:1.5pt 8pt; border-radius:3pt; font-weight:700; font-size:8pt; letter-spacing:0.4pt; }
    .req-grid { display:grid; grid-template-columns: 1fr 1fr; gap:0; border:0.5pt solid #cbd5e1; border-radius:3pt; overflow:hidden; }
    .req-item { display:flex; align-items:center; gap:5pt; padding:4pt 7pt; font-size:8.5pt; border-bottom:0.5pt solid #e2e8f0; border-right:0.5pt solid #e2e8f0; }
    .req-item:nth-child(2n) { border-right:none; }
    .req-num { min-width:14pt; font-size:8.5pt; font-weight:600; color:#0a1628; text-align:right; flex-shrink:0; }

    /* Parecer — caixa de justificativa (altura fixa) + área de resposta */
    .parecer-just { max-height: ${justMaxMm}mm; overflow: hidden; font-size: 9pt; line-height: 1.38; }
    .parecer-just p { margin: 0 0 4pt 0; }
    .parecer-just p:last-child { margin-bottom: 0; }
    .parecer-just ul, .parecer-just ol { margin: 2pt 0 4pt 14pt; padding: 0; }
    .parecer-just li { margin-bottom: 1.5pt; }
    .parecer-just strong, .parecer-just b { font-weight: 700; }
    .parecer-just em, .parecer-just i { font-style: italic; }
    .parecer-just u { text-decoration: underline; }
    .parecer-response { border: 1pt solid #0a1628; border-radius: 3pt; margin-top: 4pt; padding: 4pt 6pt 6pt; background: #fff; page-break-inside: avoid; }
    .parecer-response-lines {
      background-image: repeating-linear-gradient(
        to bottom,
        transparent 0,
        transparent 7.5mm,
        #94a3b8 7.5mm,
        #94a3b8 7.6mm
      );
      border-bottom: 0.5pt solid #cbd5e1;
      margin-bottom: 4pt;
    }
    .parecer-sign { width: 100%; border-collapse: collapse; font-size: 8pt; margin-top: 3pt; }
    .parecer-sign .psl { border: 0.5pt solid #94a3b8; padding: 3pt 5pt; vertical-align: top; }
    .parecer-sign .psl span { font-size: 7pt; color: #475569; text-transform: uppercase; letter-spacing: 0.3pt; font-weight: 600; }
    .parecer-sign .psf { height: 14pt; }
    /* Identificação compacta do parecer */
    .parecer-id { font-size: 7pt; }
    .parecer-id th { font-size: 6.2pt !important; padding: 2pt 4pt !important; letter-spacing: 0.02em; text-transform: uppercase; color: #475569; white-space: nowrap; }
    .parecer-id td { padding: 2pt 4pt !important; font-size: 7.4pt !important; line-height: 1.2 !important; }
    .parecer-id td.pid-strong { font-size: 8pt !important; font-weight: 700; }
    .parecer-id td.pid-mono { font-family: 'JetBrains Mono', ui-monospace, monospace; font-weight: 600; font-size: 6.6pt !important; }
    .parecer-id td.pid-especialidade { background: #eff6ff; font-weight: 700; font-size: 8pt !important; color: #0a1628; word-break: break-word; white-space: normal; line-height: 1.15 !important; }

    ${isParecer ? `
      /* Cabeçalho compacto exclusivo do parecer */
      .nz-h-line1, .nz-h-line2, .nz-h-tag { display: none !important; }
      .nz-h-line3 { font-size: 10.5pt !important; margin-top: 0 !important; }
      .nz-header { padding: 4pt 0 3pt !important; margin-bottom: 5pt !important; border-bottom-width: 2pt !important; }
      .nz-header-inner { grid-template-columns: 44px 1fr 44px !important; gap: 8pt !important; }
      .nz-logo { height: 38px !important; width: 38px !important; }
      .nz-cruz-bar { height: 3pt !important; margin-top: 3pt !important; }
      h1.nz-title { font-size: 12pt !important; margin: 3pt 0 1pt !important; }
      .nz-subtitle { display: none !important; }
      .nz-doc-bar { padding: 3pt 7pt !important; font-size: 7.5pt !important; margin-bottom: 5pt !important; }
      .nz-signature-area { display: none !important; }
      /* Endereço institucional movido para o rodapé */
      .nz-footer { flex-wrap: wrap; row-gap: 2pt; padding-top: 3pt !important; margin-top: 6pt !important; }
      .nz-footer::after {
        content: "${(whitelabel.institution.address || "").replace(/"/g, "\\\"")}";
        flex-basis: 100%;
        text-align: center;
        color: #64748b;
        font-size: 6.5pt;
        font-style: italic;
        margin-top: 1pt;
      }
    ` : ""}
  `;

  const logoDataUrl = await prepareLogo();

  // ── Modo compacto: 2 vias lado a lado (paisagem), inspirado no layout de culturas ──
  if (opts?.compactDuo) {
    const { otherItems, otherLabel = "Exames Laboratoriais", gasoLabel = "Gasometria" } = opts.compactDuo;
    const docNoDuo = generateDocCode("REQ-LAB");

    // Cabecalho padronizado compacto (modelo assistencial), repetido em cada via.
    const duoPatient = await resolveHeaderPatient(request.patient_id, {
      name: request.patient_name,
      bed: request.patient_bed,
      sector: sectorName,
      record: medicalRecord,
      atendimento: encounterCode,
      birthDate: birthDate ? fmtBirthDate(birthDate) : "",
      age: ageY !== null ? `${ageY} anos` : "",
    });
    const miniHeader = buildStandardHeaderHtml(
      { model: "assistencial", title: "Requisição laboratorial", emission: "", patient: duoPatient },
      logoDataUrl,
      "all",
      { compact: true },
    );

    const priorityCssLocal = PRIORITY_BADGE_CSS[request.priority] || PRIORITY_BADGE_CSS.rotina;
    const priorityLabelLocal = PRIORITY_LABELS[request.priority] || (request.priority || "").toUpperCase();

    const idBlock = `
      <table class="mini-id">
        <tbody>
          <tr>
            <th>Solicitante</th>
            <td>${escapeHtml(request.requested_by_name || "—")}</td>
            <th>Prioridade</th>
            <td><span class="prio-badge" style="${priorityCssLocal}">${escapeHtml(priorityLabelLocal)}</span></td>
          </tr>
          ${request.clinical_indication ? `<tr><th>Justificativa</th><td colspan="3" class="just-cell">${escapeHtml(request.clinical_indication)}</td></tr>` : ""}
        </tbody>
      </table>
    `;

    const renderItems = (its: any[], label: string) => {
      const cells = its.map((it, i) => {
        const name = typeof it === "string" ? it : (it?.name || String(it ?? ""));
        return `<div class="req-item-mini"><span class="req-num-mini">${i + 1}.</span><span>${escapeHtml(name)}</span></div>`;
      }).join("");
      return `
        <div class="items-section">
          <div class="items-label">${escapeHtml(label)} (${its.length})</div>
          <div class="items-grid-mini">${cells || '<div class="req-item-mini" style="grid-column:1/-1;color:#64748b">Nenhum item.</div>'}</div>
        </div>
      `;
    };

    const gasoItemsLocal = Array.isArray(request.items) ? request.items : [];

    const oneVia = (viaLabel: string, its: any[], sectionLabel: string, registro: string) => `
      <div class="via">
        <div class="via-tag">${escapeHtml(viaLabel)} · ${docNoDuo}</div>
        ${miniHeader}
        ${idBlock}
        ${renderItems(its, sectionLabel)}
        <div class="via-grow">${duoObsBoxHtml()}</div>
        <div class="via-foot">
          ${duoRegistroHtml(registro)}
          <div class="mini-sig">
            <div class="mini-sig-line">Médico Solicitante — CRM · Assinatura</div>
            ${request.requested_by_name ? `<div class="mini-sig-name">${escapeHtml(request.requested_by_name)}</div>` : ""}
          </div>
        </div>
      </div>
    `;

    const duoBody = `
      <div class="duo">
        ${oneVia("1ª via — Coleta (Gasometria)", gasoItemsLocal, gasoLabel, "Coleta")}
        <div class="cut-line"></div>
        ${oneVia("2ª via — Laboratório", otherItems, otherLabel, "Recebimento")}
      </div>
      ${DUO_FIT_SCRIPT}
    `;

    const duoStyles = `
      ${DUO_PAGE_STYLES}

      table.mini-id { width:100%; border-collapse:collapse; font-size:8.5pt; border:0.75pt solid #1e293b; margin:4pt 0 6pt; }
      table.mini-id th, table.mini-id td { border:0.75pt solid #1e293b; padding:4pt 6pt; color:#0a1628; vertical-align:middle; }
      table.mini-id th { width:18%; font-weight:600; white-space:nowrap; background:#f8fafc; }
      table.mini-id td.just-cell { font-size:8pt; line-height:1.35; }

      .items-section { margin-bottom:2pt; }
      .items-label { font-size:8pt; font-weight:700; text-transform:uppercase; letter-spacing:0.3pt; color:#0054A6; margin-bottom:3pt; }
      .items-grid-mini { display:grid; grid-template-columns: 1fr 1fr; gap:0; border:0.75pt solid #cbd5e1; border-radius:2pt; overflow:hidden; }
      .req-item-mini { display:flex; align-items:center; gap:5pt; padding:4.5pt 7pt; font-size:9pt; border-bottom:0.5pt solid #e2e8f0; border-right:0.5pt solid #e2e8f0; color:#0a1628; }
      .req-item-mini:nth-child(2n) { border-right:none; }
      .req-num-mini { min-width:14pt; font-weight:600; text-align:right; flex-shrink:0; }

      .prio-badge { display:inline-block; padding:1.5pt 7pt; border-radius:2pt; font-weight:700; font-size:7.5pt; }

      .mini-sig { margin-top:22pt; text-align:center; }
      .mini-sig-line { border-top: 0.75pt solid #0a1628; padding-top:3pt; font-size:8pt; font-weight:600; color:#0a1628; }
      .mini-sig-name { font-size:9pt; font-weight:700; margin-top:1pt; }
    `;

    const duoHtml = buildNormaZeroDocument({
      title: "Requisição Laboratorial — Compacta 2 vias",
      subtitle: `Emitida em ${createdStr} · impressão compacta`,
      sectorLabel: sectorName || "Assistência Hospitalar",
      docCodePrefix: "REQ-LAB",
      bodyHtml: duoBody,
      signatures: [],
      logoDataUrl,
      extraStyles: duoStyles,
      orientation: "landscape",
    });

    const finalDuoHtml = duoHtml.replace("<body>", '<body class="duo-mode">');
    const wDuo = openPrintWindow(finalDuoHtml, "Preparando impressão compacta…");
    if (!wDuo) alert("Permita pop-ups para imprimir.");
    return;
  }
  // ── fim do bloco compactDuo ──

  const htmlBase = await buildRequisitionGuideHtml(request, sectorLabel);
  if (!htmlBase) {
    // buildRequisitionGuideHtml retorna null para casos especiais (cultura)
    // que já foram tratados acima — não deveria chegar aqui, mas por segurança:
    return;
  }

  // Formularios anexos (TC com contraste -> questionario de antecedentes alergicos;
  // endoscopia digestiva -> checklist de seguranca): paginas extras na mesma janela.
  // Falha aqui nunca impede a guia de sair.
  let html = htmlBase;
  try {
    const anexos = await htmlAnexosDoPedido(items, request.patient_id, {
      name: request.patient_name,
      bed: request.patient_bed,
      sector: sectorName,
      record: medicalRecord,
      atendimento: encounterCode,
      birthDate: birthDate ? fmtBirthDate(birthDate) : "",
      age: ageY !== null ? `${ageY} anos` : "",
    }, logoDataUrl);
    html = anexarAoDocumento(htmlBase, anexos);
  } catch (err) {
    console.error("[printRequisitionGuide] anexos falharam:", err);
  }

  const w = openPrintWindow(html, "Preparando guia de requisição…");
  if (!w) {
    alert("Permita pop-ups para imprimir a guia.");
  }
}
