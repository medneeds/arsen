// Shared printer for the CCIH Antimicrobial Guide (Norma Zero).
// Used both by AntimicrobialGuideDialog (full form) and by AtmStatusDialog
// (reprint of an already validated antibiotic in course).
import { format } from "date-fns";
import { buildNormaZeroDocument, openPrintWindow, prepareLogo } from "@/lib/printNormaZero";
import { resolveHeaderPatient, fmtIsoDate } from "@/lib/headerPatient";
import { dataBR, dataTermino } from "@/lib/atbCurso";

export interface AtmPrintEntry {
  medication: string;
  presentation?: string;
  dose?: string;
  route?: string;
  posology?: string;
  startDate?: string;          // yyyy-MM-dd
  plannedDuration?: string;    // dias
  justification?: string;
  infectionSite?: string;
  cultureCollected?: "sim" | "nao" | "pendente" | string;
  cultureResult?: string;
  previousAntibiotic?: string;
  ccihApproval?: "pendente" | "aprovado" | "restrito" | "negado" | "livre" | "restrito_24h" | "restrito_ccih" | "profilaxia" | string;
  ccihNotes?: string;
  // Fase 3: setor/unidade específico desta entry (pode diferir de patient.unit em transferências)
  unit?: string;
  // Reconstituição / Diluição — sugestão revisável
  reconSolvent?: string;
  reconVolume?: string;
  reconFinalDiluent?: string;
  reconFinalVolume?: string;
  reconInfusionTime?: string;
  reconSource?: string;
  reconNotes?: string;
  // Atualizacao da guia (28/12/2026): ultima edicao/extensao registrada no item.
  updatedAt?: string;          // ISO
  updateKind?: "edicao" | "extensao" | string;
  updateReason?: string;
  updatedBy?: string;
}

export interface AtmPrintPatient {
  name: string;
  bed: string;
  record: string;
  age: string;
  sex?: string;
  weight: string;
  allergies: string;
  unit: string;
  birthDate?: string;
  /** Id da internacao — completa o cabecalho com cadastro (atendimento, nome social, admissao no setor). */
  patientId?: string | null;
}

const RESTRICTION_LABEL: Record<string, string> = {
  livre: "Livre",
  restrito_24h: "Restrito (liberar em 24h)",
  restrito_ccih: "Restrito CCIH (aguardar)",
  profilaxia: "Profilaxia (máx 24h)",
  pendente: "Pendente",
  aprovado: "Aprovado",
  restrito: "Restrito",
  negado: "Negado",
};

const esc = (s: string | undefined | null) =>
  (s ?? '—').toString().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const fmtAtualizacao = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : format(d, 'dd/MM/yyyy HH:mm');
};

export function buildAtmBodyHtml({
  patient, entries, doctorName, doctorCrm, today, reprint = false, updated = false, manualSignature = false,
}: {
  patient: AtmPrintPatient;
  entries: AtmPrintEntry[];
  doctorName: string;
  doctorCrm: string;
  today: string;
  reprint?: boolean;
  /** Impressao logo apos "Atualizar": carimbo GUIA ATUALIZADA. */
  updated?: boolean;
  /** Via para assinatura manual (impressa ou salva em PDF): aviso no topo. */
  manualSignature?: boolean;
}) {
  const ultima = entries.map(e => e.updatedAt || '').filter(Boolean).sort().pop();
  return `
    ${updated
      ? `<div style="text-align:right;font-size:7pt;color:#b91c1c;font-weight:700;margin-bottom:4px;">GUIA ATUALIZADA${ultima ? ` EM ${esc(fmtAtualizacao(ultima))}` : ''}</div>`
      : reprint ? `<div style="text-align:right;font-size:7pt;color:#b91c1c;font-weight:700;margin-bottom:4px;">2ª VIA / REIMPRESSÃO</div>` : ''}
    ${manualSignature ? `<div style="border:1px solid #b91c1c;color:#b91c1c;font-size:7pt;font-weight:700;padding:3px 6px;margin-bottom:6px;text-align:center;">VIA PARA ASSINATURA MANUAL — imprimir, assinar e carimbar antes de entregar à farmácia / CCIH</div>` : ''}
    <h2 class="nz-section">1. MÉDICO PRESCRITOR</h2>
    <table class="nz">
      <tbody>
        <tr>
          <th style="width:14%">Médico</th><td>${esc(doctorName)}${doctorCrm ? ` — CRM ${esc(doctorCrm)}` : ''}</td>
        </tr>
      </tbody>
    </table>

    <h2 class="nz-section">2. ANTIMICROBIANOS PRESCRITOS</h2>
    ${entries.map((e, idx) => `
      <div class="atm-block">
        <div class="atm-section">ATM ${idx + 1} · ${esc(e.medication)}</div>
        <table class="nz">
          <tbody>
            <tr>
              <th style="width:14%">Apresentação</th><td colspan="5">${esc(e.presentation)}</td>
            </tr>
            <tr>
              <th>Dose</th><td>${esc(e.dose)}</td>
              <th>Via</th><td>${esc(e.route)}</td>
              <th>Posologia</th><td>${esc(e.posology)}</td>
            </tr>
            <tr>
              <th>Início</th><td>${e.startDate ? format(new Date(e.startDate + 'T12:00:00'), 'dd/MM/yyyy') : '—'}</td>
              <th>Duração prev.</th><td>${e.plannedDuration ? esc(e.plannedDuration) + ' dias' : '—'}</td>
              <th>Classe</th><td>${esc(RESTRICTION_LABEL[e.ccihApproval || ''] || 'Pendente')}</td>
            </tr>
            ${(() => {
              const fim = dataTermino(e.startDate, e.plannedDuration);
              return fim ? `<tr><th>Término prev.</th><td colspan="5">${dataBR(fim)} <span style="font-size:7pt;color:#555">(último dia de tratamento)</span></td></tr>` : '';
            })()}
            <tr>
              <th>Sítio Infecção</th><td colspan="3">${esc(e.infectionSite)}</td>
              <th>ATB Prévio</th><td>${esc(e.previousAntibiotic)}</td>
            </tr>
            ${e.unit && e.unit !== patient.unit ? `
            <tr>
              <th>Setor de origem da prescrição</th><td colspan="5">${esc(e.unit)} <em>(diferente do setor atual do paciente — ${esc(patient.unit || '—')})</em></td>
            </tr>` : ''}
            ${(() => {
              const hasRecon = e.reconSolvent || e.reconVolume || e.reconFinalDiluent || e.reconFinalVolume || e.reconInfusionTime;
              if (!hasRecon) return '';
              const parts = [
                (e.reconSolvent && e.reconSolvent !== '—' && e.reconVolume && e.reconVolume !== '—')
                  ? `Reconstituir em ${esc(e.reconVolume)} mL de ${esc(e.reconSolvent)}`
                  : null,
                (e.reconFinalDiluent && e.reconFinalVolume)
                  ? `Diluir em ${esc(e.reconFinalVolume)} mL de ${esc(e.reconFinalDiluent)}`
                  : (e.reconFinalDiluent ? esc(e.reconFinalDiluent) : null),
                e.reconInfusionTime ? `Infundir em ${esc(e.reconInfusionTime)} min` : null,
              ].filter(Boolean).join(' · ');
              const source = e.reconSource ? ` <span style="font-size:7pt;color:#92400e">(fonte: ${esc(e.reconSource)})</span>` : '';
              const notes = e.reconNotes ? `<div style="font-size:7pt;color:#92400e;margin-top:2px">⚠ ${esc(e.reconNotes)}</div>` : '';
              return `<tr><th>Reconstituição</th><td colspan="5">${parts}${source}${notes}</td></tr>`;
            })()}
            <tr>
              <th>Cultura</th>
              <td>${e.cultureCollected === 'sim' ? '✓ Sim' : e.cultureCollected === 'pendente' ? '⏳ Pendente' : '✗ Não'}</td>
              <th>Resultado</th><td colspan="3">${esc(e.cultureResult)}</td>
            </tr>
            <tr>
              <th>Justificativa</th>
              <td colspan="5" style="white-space:pre-wrap">${esc(e.justification)}</td>
            </tr>
            ${e.updatedAt ? `<tr><th>Atualização</th><td colspan="5" style="white-space:pre-wrap">${e.updateKind === 'extensao' ? 'Extensão' : 'Edição'} em ${esc(fmtAtualizacao(e.updatedAt))}${e.updatedBy ? ` por ${esc(e.updatedBy)}` : ''} — ${esc(e.updateReason)}</td></tr>` : ''}
            ${e.ccihNotes ? `<tr><th>Obs CCIH</th><td colspan="5" style="white-space:pre-wrap">${esc(e.ccihNotes)}</td></tr>` : ''}
          </tbody>
        </table>
      </div>
    `).join('')}
  `;
}

export async function printAtmGuide({
  patient, entries, doctorName, doctorCrm, hospitalName, reprint = false, updated = false, manualSignature = false,
}: {
  patient: AtmPrintPatient;
  entries: AtmPrintEntry[];
  doctorName: string;
  doctorCrm: string;
  hospitalName?: string;
  reprint?: boolean;
  /** Impressao apos "Atualizar" (prevalece sobre reprint no titulo e no carimbo). */
  updated?: boolean;
  /**
   * Assinatura manual (28/12/2026): aviso no topo, campo de data na assinatura
   * do medico e bloco de assinaturas preso ao conteudo. A janela abre a caixa
   * de impressao do navegador: imprimir direto ou "Salvar como PDF".
   */
  manualSignature?: boolean;
}) {
  const valid = entries.filter(e => (e.medication || '').trim());
  if (valid.length === 0) return;
  const today = format(new Date(), "dd/MM/yyyy");
  const logoData = await prepareLogo();
  // A identificacao do paciente vive no cabecalho padronizado (modelo assistencial).
  const headerPatient = await resolveHeaderPatient(patient.patientId, {
    name: patient.name,
    bed: patient.bed,
    sector: patient.unit,
    record: patient.record,
    birthDate: fmtIsoDate(patient.birthDate),
    age: patient.age,
    sex: patient.sex,
    weight: patient.weight ? `${patient.weight}kg` : '',
    allergies: patient.allergies,
  });
  const html = buildNormaZeroDocument({
    title: updated ? "GUIA DE USO DE ANTIMICROBIANOS — ATUALIZADA" : reprint ? "GUIA DE USO DE ANTIMICROBIANOS — 2ª VIA" : "GUIA DE USO DE ANTIMICROBIANOS",
    standardHeader: {
      model: "assistencial",
      title: "Guia de uso de antimicrobianos",
      complement: updated ? "Atualizada · CCIH" : reprint ? "2ª via · CCIH" : "CCIH",
      emission: "",
      patient: headerPatient,
    },
    subtitle: hospitalName ? `${hospitalName} — Comissão de Controle de Infecção Hospitalar (CCIH)` : "Comissão de Controle de Infecção Hospitalar (CCIH)",
    sectorLabel: `CCIH · ${patient.unit || 'Unidade'}`,
    hospitalName: hospitalName || '',
    docCodePrefix: "ATM",
    bodyHtml: buildAtmBodyHtml({ patient, entries: valid, doctorName, doctorCrm, today, reprint, updated, manualSignature }),
    fechoInseparavel: manualSignature,
    signatures: [
      {
        label: "Médico Prescritor",
        caption: manualSignature
          ? `${doctorName ? `${doctorName} — CRM ${doctorCrm || '____'} · ` : ''}Assinatura e carimbo · Data: ___/___/______`
          : doctorName ? `${doctorName} — CRM ${doctorCrm || '____'}` : undefined,
      },
      { label: "Farmacêutico Clínico", caption: "CRF: ____________" },
      { label: "CCIH — Aprovação", caption: "Data: ___/___/______" },
    ],
    logoDataUrl: logoData,
    orientation: "portrait",
    extraStyles: `
      .atm-block { margin-bottom: 8px; page-break-inside: avoid; }
      .atm-section { background:#ea580c; color:#fff; font-weight:800; font-size:7.5pt; padding:4px 6px; text-transform:uppercase; letter-spacing:0.5px; }
      .atm-warn { color:#dc2626; font-weight:700; }
    `,
  });
  openPrintWindow(html, manualSignature ? "Gerando Guia ATM para assinatura manual…" : updated ? "Preparando Guia ATM atualizada…" : reprint ? "Preparando 2ª via Guia ATM…" : "Preparando Guia ATM…");
}
