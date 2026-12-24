import React, { useState, useEffect, useMemo, useRef } from "react";
import { createRoot } from "react-dom/client";
import { useLocation, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ClinicalHeader } from "@/components/ClinicalHeader";
import { PatientIdentityBar } from "@/components/PatientIdentityBar";
import { SapsPendingAlert } from "@/components/SapsPendingAlert";
import { Switch } from "@/components/ui/switch";
import {
  supportsContraste, isContrasteInerente, comContraste, procedureDisplayName,
  observationsWithContraste, contrasteObservation, cleanDiagnosisText,
  expandApacBilling, contrasteLineFor,
} from "@/lib/apacContraste";

import { PatientCockpit } from "@/components/PatientCockpit";
import { useCockpitPatient } from "@/hooks/useCockpitPatient";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  TestTubes, ScanLine, UserCheck, Plus, Search, Clock, CheckCircle2,
  Heart, Activity, Navigation2,
  XCircle, FileText, AlertTriangle, Loader2, Send, Trash2,
  ChevronDown, ChevronUp, Eye, ClipboardList, Package, TrendingUp,
  CalendarIcon, Printer, RotateCcw, FileCheck, Microscope, Droplet, Syringe,
  ShieldAlert, ChevronRight, User as UserIcon,
} from "lucide-react";
import { HemocomponentRequestDialog } from "@/components/HemocomponentRequestDialog";
import { printHemocomponentRequest, type HemocomponentRequestData } from "@/components/PrintableHemocomponentRequest";
import {
  SatRequestDialog, printSatRequest, PRODUCT_LABEL,
  type SatPrintData, type Product, type WoundClass, type VaccinationStatus,
} from "@/components/SatRequestDialog";
import { CultureRequestDialog } from "@/components/CultureRequestDialog";
import { printCultureRequest, type CultureRequestData } from "@/components/PrintableCultureRequest";
import { categoriasDaAba } from "@/lib/culturaSolicitacao";
import { RegulacaoEtapaChip } from "@/components/regulacao/RegulacaoEtapaChip";
import { RegulacaoExternaWizard } from "@/components/regulacao/RegulacaoExternaWizard";
import { printRegulacaoExterna } from "@/lib/printRegulacaoExterna";
import type { RegulacaoExternaData } from "@/lib/regulacaoExterna";
import { AihFormDialog } from "@/components/AihFormDialog";
import { printAihSegundaVia } from "@/lib/aihLaudoHtml";
import { OPMEDialog } from "@/components/OPMEDialog";

import ExamResultInput, { ResultFile } from "@/components/ExamResultInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { RichTextEditor, richHtmlToPlainText, sanitizeRichHtml } from "@/components/ui/rich-text-editor";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { ImportPreviewDialog } from "@/components/ImportPreviewDialog";
import { decidirObservacoes, decidirDiagnostico, textoObservacoes, podeDesfazer, type OpcaoObservacoes, type OpcaoDiagnostico } from "@/lib/importPreview";
import { cn, asUuidOrNull } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { fetchInternacaoComPaciente } from "@/lib/internacaoComPaciente";
import { resolveCurrentBedSector } from "@/lib/resolvePatientHeader";
import { useSigtapSearch } from "@/hooks/useSigtapSearch";
import { fromSolicitacaoStatusDb } from "@/lib/solicitacaoStatus";
import { normalizeSolicitacao, applyAuthor, type ProfissionalLite, type SolicitacaoContext } from "@/lib/solicitacaoNormalize";
import { canonizarEspecialidade, especialidadesDoTipo } from "@/lib/especialidades";
import { respostasDoPedido, autoriaResposta } from "@/lib/parecerResposta";
import { toSectorCode } from "@/lib/requisitionSector";
import { resolveSectorCode } from "@/config/sectorCoverage";
import {
  exigeJustificativaPrincipal,
  itensForaDaRotina,
  justificativaForaDaRotinaValida,
} from "@/lib/labJustification";
import { useAuth } from "@/contexts/AuthContext";
import { useCurrentDoctor } from "@/hooks/useCurrentDoctor";
import { PrintableRequisitionGuide, printRequisitionGuide, buildRequisitionGuideHtml } from "@/components/PrintableRequisitionGuide";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { printRequisitionGuideWithGasometriaPrompt } from "@/lib/printRequisitionWithGasometriaPrompt";
import { openPrintWindow } from "@/lib/printNormaZero";
// MIGRAÇÃO: registrarSolicitacao/solicitacaoPayload ainda gravam na tabela morta
// exam_requests (arquivos fora do escopo desta migração). Este módulo passou a
// inserir direto em solicitacoes_exame, então o helper não é mais usado aqui.
import { PostValidationPrintDialog } from "@/components/PostValidationPrintDialog";
import { PasswordConfirmDialog } from "@/components/PasswordConfirmDialog";
import { LabReorderWarningDialog } from "@/components/LabReorderWarningDialog";
import { useHospital } from "@/contexts/HospitalContext";
import { getSectorDisplayLabel } from "@/utils/bedNaming";

const getSectorLabel = getSectorDisplayLabel;

// MIGRAÇÃO: resolve profissionais.id a partir do auth user id, para os campos
// *_por do schema novo (solicitado_por/concluido_por são FK de profissionais).
async function resolveProfissionalId(userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  try {
    const { data } = await supabase.from("profissionais").select("id").eq("user_id", userId).maybeSingle();
    return (data as { id?: string } | null)?.id ?? null;
  } catch { return null; }
}

// ── UTI Exam Combos ──
type ComboCategory = "laboratorio" | "imagem";
interface UtiCombo {
  id: string;
  label: string;
  description: string;
  icon: typeof Clock;
  color: string;
  bg: string;
  border: string;
  scope: "uti" | "enfermaria" | "all";
  categories: Partial<Record<ComboCategory, string[]>>;
}

const UTI_COMBOS: UtiCombo[] = [
  {
    id: "admissao-uti",
    label: "Admissão UTI",
    description: "Painel completo de admissão — inclui sorologias e coagulograma",
    icon: Clock,
    scope: "uti",
    color: "text-critical-on-soft",
    bg: "bg-critical/10",
    border: "border-critical-border",
    categories: {
      laboratorio: [
        "Hemograma Completo",
        "TAP/INR", "TTPA", "Fibrinogênio",
        "Ureia", "Creatinina", "Sódio", "Potássio", "Cálcio", "Magnésio", "PCR",
        "Fósforo", "Bilirrubina Total e Frações",
        "Gasometria Arterial",
        "Sífilis (VDRL)", "HBsAg", "Anti-HBc", "Anti-HBs", "Anti-HCV", "Anti-HIV",
      ],
    },
  },
  {
    id: "rotina-uti-sem-vm",
    label: "Rotina UTI s/ VM",
    description: "Rotina diária — paciente crítico sem ventilação mecânica",
    icon: Clock,
    scope: "uti",
    color: "text-foreground",
    bg: "bg-primary/10",
    border: "border-border",
    categories: {
      laboratorio: [
        "Hemograma Completo",
        "TAP/INR", "TTPA", "Fibrinogênio",
        "Ureia", "Creatinina", "Sódio", "Potássio", "Cálcio", "Magnésio", "PCR",
      ],
    },
  },
  {
    id: "rotina-uti-vm",
    label: "Rotina UTI VM",
    description: "Rotina diária — paciente em ventilação mecânica (+gasometria)",
    icon: Clock,
    scope: "uti",
    color: "text-foreground",
    bg: "bg-primary/10",
    border: "border-border",
    categories: {
      laboratorio: [
        "Hemograma Completo",
        "TAP/INR", "TTPA", "Fibrinogênio",
        "Ureia", "Creatinina", "Sódio", "Potássio", "Cálcio", "Magnésio", "PCR",
        "Gasometria Arterial",
      ],
    },
  },
  {
    id: "rotina-enfermaria",
    label: "Rotina Enfermaria",
    description: "Controle laboratorial diário — hemograma, função renal, eletrólitos, PCR",
    icon: Clock,
    scope: "enfermaria",
    color: "text-released-on-soft",
    bg: "bg-released/10",
    border: "border-released-border",
    categories: {
      laboratorio: [
        "Hemograma Completo", "Ureia", "Creatinina", "Sódio", "Potássio", "PCR",
      ],
    },
  },
  {
    id: "enfermaria-transicao",
    label: "Transição de Cuidados",
    description: "Rotina Enfermaria + eletrólitos adicionais (cálcio e magnésio)",
    icon: Clock,
    scope: "enfermaria",
    color: "text-released-on-soft",
    bg: "bg-released/10",
    border: "border-released-border",
    categories: {
      laboratorio: [
        "Hemograma Completo", "Ureia", "Creatinina", "Sódio", "Potássio", "PCR",
        "Cálcio", "Magnésio",
      ],
    },
  },
  {
    id: "regulacao-dialitica",
    label: "Regulação Dialítica",
    description: "Painel para regulação de paciente dialítico — sorologias, eletrólitos e tipagem sanguínea",
    icon: Droplet,
    scope: "all",
    color: "text-foreground",
    bg: "bg-primary/10",
    border: "border-border",
    categories: {
      laboratorio: [
        "Saturação de Transferrina",
        "Anti-HBs",
        "Hemograma Completo",
        "Sódio",
        "Potássio",
        "Fósforo",
        "Cálcio",
        "HBsAg",
        "Ferritina",
        "Anti-HCV",
        "Tipagem Sanguínea (ABO/Rh)",
      ],
    },
  },
];

// Setores classificados como UTI para filtro de combos
const UTI_SECTOR_KEYS = new Set(["red", "yellow", "blue", "outside", "ucc"]);
const isUtiSector = (sector: string) => UTI_SECTOR_KEYS.has(sector);

// ── Category config ──
const CATEGORIES = {
  laboratorio: {
    label: "Exames Laboratoriais",
    shortLabel: "Laboratório",
    icon: TestTubes,
    color: "text-foreground",
    bg: "bg-primary/10",
    presets: [
      { group: "Hemograma", items: ["Hemograma Completo", "Hemoglobina", "Hematócrito", "Plaquetas", "Leucograma", "Reticulócitos", "VHS", "Ferritina", "Ferro Sérico", "Transferrina", "Saturação de Transferrina", "Vitamina B12", "Ácido Fólico", "Eletroforese de Hemoglobina", "Coombs Direto", "Coombs Indireto", "Tipagem Sanguínea (ABO/Rh)"] },
      { group: "Bioquímica", items: ["Glicemia", "Glicemia Pós-prandial", "Hemoglobina Glicada (HbA1c)", "Ureia", "Creatinina", "Sódio", "Potássio", "Cloro", "Cálcio", "Cálcio Iônico", "Magnésio", "Fósforo", "TGO", "TGP", "Gama-GT", "Fosfatase Alcalina", "Bilirrubina Total e Frações", "Albumina", "Proteínas Totais e Frações", "PCR", "Amilase", "Lipase", "DHL", "CPK", "CK-MB", "Ácido Úrico", "Colesterol Total", "HDL", "LDL", "Triglicerídeos", "Osmolaridade Sérica"] },
      { group: "Coagulação", items: ["TAP/INR", "TTPA", "Fibrinogênio", "D-Dímero", "Tempo de Trombina", "Antitrombina III", "Atividade de Protrombina"] },
      { group: "Gasometria", items: ["Gasometria Arterial", "Gasometria Venosa", "Lactato", "Saturação Venosa Central (SvcO2)"] },
      { group: "Marcadores", items: ["Troponina", "BNP/NT-proBNP", "Procalcitonina", "DHL", "CK-MB", "Mioglobina", "Dímero-D"] },
      { group: "Marcadores Tumorais", items: ["PSA Total", "PSA Livre", "CEA", "CA 125", "CA 19-9", "CA 15-3", "Alfafetoproteína (AFP)", "Beta-HCG", "CA 72-4"] },
      { group: "Função Tireoidiana / Hormônios", items: ["TSH", "T4 Livre", "T4 Total", "T3", "T3 Livre", "Anti-TPO", "Anti-Tireoglobulina", "Cortisol", "Cortisol Salivar", "ACTH", "Prolactina", "FSH", "LH", "Estradiol", "Testosterona Total", "Testosterona Livre", "Progesterona", "PTH", "Vitamina D (25-OH)", "Insulina", "Peptídeo C"] },
      { group: "Urina", items: ["EAS/Urina Tipo I", "Creatinina Urinária", "Ureia Urinária", "Sódio Urinário", "Potássio Urinário", "Proteinúria 24h", "Microalbuminúria", "Clearance de Creatinina", "Urocultura", "Relação Proteína/Creatinina Urinária", "Osmolaridade Urinária"] },
      { group: "Sorologias", items: ["Sífilis (VDRL)", "HBsAg", "Anti-HBc", "Anti-HBs", "Anti-HCV", "Anti-HIV", "Anti-HAV IgM", "Anti-HAV IgG"] },
      { group: "Imunologia / Reumatologia", items: ["FAN", "Fator Reumatoide", "Anti-DNA", "Complemento C3", "Complemento C4", "Anti-CCP", "ANCA", "Imunoglobulinas (IgG/IgA/IgM)"] },
      { group: "Microbiologia / Culturas", items: ["Hemocultura (2 amostras)", "Urocultura", "Cultura de Secreção Traqueal", "Cultura de Ponta de Cateter", "Cultura de Líquor", "Coprocultura", "Pesquisa de BAAR (escarro)", "Antibiograma", "Painel Molecular Respiratório (PCR)", "Pesquisa de Fungos", "Antígeno Urinário (Legionella/Pneumococo)"] },
      { group: "Líquor (LCR)", items: ["Citologia e Celularidade do Líquor", "Bioquímica do Líquor (glicose/proteína)", "Gram do Líquor", "Pesquisa de Antígenos no Líquor", "ADA no Líquor"] },
      { group: "Toxicologia / Nível Sérico", items: ["Vancocinemia (nível de vancomicina)", "Nível de Digoxina", "Nível de Fenitoína", "Nível de Ácido Valproico", "Nível de Lítio", "Dosagem de Paracetamol", "Carboxiemoglobina"] },
    ],
  },
  imagem: {
    label: "Exames de Imagem",
    shortLabel: "Imagem",
    icon: ScanLine,
    color: "text-foreground",
    bg: "bg-primary/10",
    presets: [
      { group: "Radiografia", items: ["RX Tórax PA", "RX Tórax AP (leito)", "RX Tórax Perfil", "RX Abdome Agudo (3 incidências)", "RX Abdome Simples", "RX Coluna Cervical", "RX Coluna Lombossacra", "RX Bacia", "RX Seios da Face", "RX de Extremidade"] },
      { group: "Tomografia", items: ["TC Crânio s/ contraste", "TC Crânio c/ contraste", "TC Tórax s/ contraste", "TC Tórax c/ contraste", "TC Abdome Total s/ contraste", "TC Abdome Total c/ contraste", "TC Pelve c/ contraste", "TC Pescoço c/ contraste", "TC Coluna", "TC Seios da Face", "Angio-TC Tórax (TEP)", "Angio-TC Crânio e Pescoço (AVC)", "Angio-TC de Aorta", "Angio-TC de MMII", "Uro-TC", "Entero-TC"] },
      { group: "Ultrassonografia", items: ["USG Abdome Total", "USG Abdome Superior", "USG Rins e Vias Urinárias", "USG Pélvica / Transvaginal", "USG Partes Moles", "USG Tireoide", "USG de Tórax", "USG Point-of-Care (POCUS)"] },
      { group: "Doppler / Duplex (alta complexidade)", items: ["USG Doppler Venoso MMII", "USG Doppler Arterial MMII", "Doppler Duplex de Carótidas e Vertebrais", "Doppler Transcraniano", "USG Doppler Renal", "USG Doppler de Aorta e Artérias Renais", "Ecodoppler de Fístula Arteriovenosa"] },
      { group: "Ressonância", items: ["RM Crânio s/ contraste", "RM Crânio c/ contraste (gadolínio)", "RM Coluna (cervical/torácica/lombar)", "RM Abdome Superior", "RM Pelve", "Angio-RM", "Colangio-RM (CPRM)", "RM de Articulação", "RM Mama"] },
      { group: "Hemodinâmica / Cateterismo (alta complexidade)", items: ["Cineangiocoronariografia (cateterismo cardíaco)", "Cateterismo cardíaco direito", "Angioplastia coronária (ATC)", "Angiografia cerebral (arteriografia)", "Angiografia / Arteriografia periférica", "Embolização endovascular"] },
      { group: "Cardiologia", items: ["Ecocardiograma Transtorácico (TT)", "Ecocardiograma Transesofágico (TE)", "ECG 12 derivações", "Holter 24h", "MAPA 24h", "Teste Ergométrico"] },
      { group: "Neurofisiologia", items: ["Eletroencefalograma (EEG)", "Vídeo-EEG prolongado", "Eletroneuromiografia (ENMG)", "Potencial Evocado"] },
      { group: "Medicina Nuclear (alta complexidade)", items: ["Cintilografia Miocárdica", "Cintilografia Óssea", "Cintilografia Renal (DMSA/DTPA)", "PET-CT"] },
    ],
  },
  parecer: {
    label: "Pareceres",
    shortLabel: "Pareceres",
    icon: UserCheck,
    color: "text-released-on-soft",
    bg: "bg-released/10",
    presets: [
      // Lista unica (src/lib/especialidades.ts): a mesma do cadastro do
      // especialista pelo admin, para o pedido cair na fila certa.
      { group: "Especialidades Médicas", items: especialidadesDoTipo("medica") },
      { group: "Apoio", items: especialidadesDoTipo("apoio") },
    ],
  },
  procedimento: {
    label: "Procedimentos",
    shortLabel: "Procedimento",
    icon: FileCheck,
    color: "text-warning-on-soft",
    bg: "bg-warning/10",
    presets: [
      { group: "Endoscópicos", items: ["Endoscopia Digestiva Alta (EDA)", "Colonoscopia", "Retossigmoidoscopia", "Broncoscopia", "CPRE (colangiopancreatografia)", "Gastrostomia endoscópica (GTT)", "Passagem de SNE pós-pilórica (endoscópica)"] },
      { group: "Beira-leito / UTI", items: ["Paracentese", "Toracocentese", "Punção Lombar", "Passagem de Cateter Venoso Central (CVC)", "Pressão Arterial Invasiva (PAI)", "Intubação Orotraqueal", "Traqueostomia", "Drenagem Torácica", "Cardioversão Elétrica"] },
      { group: "Diálise / Nefrologia", items: ["Hemodiálise", "Diálise Peritoneal", "Implante de Cateter de Hemodiálise"] },
      { group: "Nutrição / Acessos", items: ["Gastrostomia (GTT)", "Sonda Nasoenteral (SNE)", "Cateter Central de Inserção Periférica (PICC)"] },
      { group: "Biópsias", items: ["Biópsia Guiada por Imagem", "Biópsia Hepática", "Biópsia Renal", "Biópsia de Medula Óssea"] },
    ],
  },
  terapeutico: {
    label: "Terapêutico",
    shortLabel: "Terapêutico",
    icon: Heart,
    color: "text-critical-on-soft",
    bg: "bg-critical/10",
    presets: [],
  },
  regulacao: {
    label: "Regulação",
    shortLabel: "Regulação",
    icon: Navigation2,
    color: "text-warning-on-soft",
    bg: "bg-warning/10",
    presets: [],
  },
} as const;

// Categorias clínicas (internas) vs Regulação (externa)
const CLINICAL_CATEGORIES: CategoryKey[] = ["laboratorio", "imagem", "parecer", "procedimento", "terapeutico"];

// Retrocompatibilidade: category='apac' legado mapeia para 'procedimento'
const LEGACY_CATEGORY_MAP: Record<string, string> = { apac: "procedimento" };

type CategoryKey = keyof typeof CATEGORIES;

// ──────────────────────────────────────────────────────────────────────────
// ETAPA 1 — Classificação de instrumento de faturamento (alta complexidade)
//
// Regra absoluta da direção clínica do Socorrão I:
//   TODA tomografia, ressonância e ecocardiograma → fluxo APAC.
// O reconhecimento usa DUAS camadas, nesta ordem:
//   1) Regra por tipo (nome do exame)  → garante cobertura mesmo sem código
//   2) Código SIGTAP (quando houver)    → confirma e enriquece
// Assim, exames de alta complexidade ainda sem código SIGTAP cadastrado
// NÃO escapam — a regra de tipo já os reconhece.
// ──────────────────────────────────────────────────────────────────────────

// Instrumento de faturamento derivado do exame.
//   "apac"   → alta complexidade, exige fluxo de Procedimento (APAC)
//   "comum"  → requisição comum (Norma Zero)
type ExamInstrument = "apac" | "comum";

// Camada 1 — regra por tipo: padrões no nome que SEMPRE são APAC.
// Mantida em minúsculas e sem acento para casar de forma robusta.
//
// IMPORTANTE — distinção clínica do ultrassom:
//   • Ultrassom COMUM (abdome, vias urinárias, partes moles) → requisição comum
//   • Ultrassom com DOPPLER / DUPLEX (carótidas, MMII, arterial/venoso) → APAC
// Por isso o padrão captura "doppler"/"duplex", não "ultrassom" genérico.
const HIGH_COMPLEXITY_NAME_PATTERNS: { pattern: RegExp; label: string }[] = [
  { pattern: /\b(tc|tomografia|angio-?tc)\b/i, label: "Tomografia" },
  { pattern: /\b(rm|rnm|ressonancia)\b/i, label: "Ressonância" },
  { pattern: /\becocardiograma\b/i, label: "Ecocardiograma" },
  { pattern: /\b(doppler|duplex|duplo-?scan)\b/i, label: "Doppler / Duplex" },
  { pattern: /\bcintilografia\b/i, label: "Medicina Nuclear" },
  { pattern: /\b(angiografia|arteriografia|cateterismo)\b/i, label: "Angiografia / Hemodinâmica" },
  { pattern: /\bmamografia\b/i, label: "Mamografia" },
  { pattern: /\bdensitometria\b/i, label: "Densitometria óssea" },
  { pattern: /\b(endoscopia|colonoscopia|broncoscopia|endoscópica)\b/i, label: "Endoscopia" },
];

// Camada 2 — códigos SIGTAP conhecidos de alta complexidade (enriquecível).
// Esta lista é um REFORÇO de precisão; pode crescer conforme o cadastro.
// Prefixos do grupo 02.06 (diagnóstico em alta complexidade) do SIGTAP.
const HIGH_COMPLEXITY_SIGTAP_PREFIXES: string[] = [
  "0206",   // Diagnóstico por tomografia, ressonância, medicina nuclear
];

// Normaliza para comparação (sem acento, minúsculo, espaços colapsados).
const normalizeExam = (s: string): string =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

/**
 * Classifica um exame quanto ao instrumento de faturamento.
 * Retorna o instrumento e, quando alta complexidade, o rótulo do tipo.
 */
function classifyExamInstrument(
  examName: string,
  sigtapCode?: string
): { instrument: ExamInstrument; highComplexityLabel?: string } {
  // Camada 1 — regra por tipo (prioritária, cobre itens sem código)
  const normalized = normalizeExam(examName);
  for (const { pattern, label } of HIGH_COMPLEXITY_NAME_PATTERNS) {
    if (pattern.test(normalized)) {
      return { instrument: "apac", highComplexityLabel: label };
    }
  }
  // Camada 2 — código SIGTAP (reforço)
  if (sigtapCode) {
    const clean = sigtapCode.replace(/\D/g, "");
    if (HIGH_COMPLEXITY_SIGTAP_PREFIXES.some(p => clean.startsWith(p))) {
      return { instrument: "apac", highComplexityLabel: "Alta complexidade" };
    }
  }
  return { instrument: "comum" };
}

// Atalho booleano de conveniência.
const isHighComplexityExam = (examName: string, sigtapCode?: string): boolean =>
  classifyExamInstrument(examName, sigtapCode).instrument === "apac";

// Motivos pré-definidos para a saída de exceção do popup de bloqueio.
// (usados na Etapa 3 — "continuar mesmo assim" exige justificativa)
const APAC_OVERRIDE_REASONS = [
  "Urgência clínica — sem tempo para o fluxo APAC",
  "Indisponibilidade momentânea do fluxo de Procedimento",
  "Orientação do faturamento para este caso",
  "Exame sem código APAC aplicável nesta situação",
  "Outro motivo (descrever abaixo)",
];

const PRIORITY_OPTIONS = [
  { value: "programado", label: "Programado", color: "text-foreground" },
  { value: "rotina", label: "Rotina", color: "text-foreground" },
  { value: "urgente", label: "Urgente", color: "text-critical-on-soft" },
];

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: typeof Clock; dotColor: string; pulsing: boolean }> = {
  pending: { label: "Pendente", color: "bg-warning/15 text-warning-on-soft border-warning-border", icon: Clock, dotColor: "bg-warning", pulsing: true },
  acknowledged: { label: "Ciência", color: "bg-primary/15 text-foreground border-border", icon: Eye, dotColor: "bg-primary", pulsing: true },
  in_progress: { label: "Em Andamento", color: "bg-primary/15 text-foreground border-border", icon: Loader2, dotColor: "bg-primary", pulsing: true },
  completed: { label: "Concluído", color: "bg-released/15 text-released-on-soft border-released-border", icon: CheckCircle2, dotColor: "bg-released", pulsing: false },
  cancelled: { label: "Cancelado", color: "bg-muted text-muted-foreground border-border", icon: XCircle, dotColor: "bg-muted-foreground", pulsing: false },
};

const RequisicaoUnificadaPage = () => {
  const { user } = useAuth();
  const doctor = useCurrentDoctor();
  const { currentHospital, currentState } = useHospital();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const unitId = currentHospital?.id;
  const stateId = currentState?.id;

  // Initial category from URL: ?categoria=laboratorio|imagem|parecer|procedimento|terapeutico
  const initialCategory: CategoryKey = (() => {
    const cat = searchParams.get("categoria");
    const esp = searchParams.get("especial");
    // Retrocompatibilidade: ?especial=apac → procedimento
    if (esp === "apac" || cat === "apac") return "procedimento";
    if (esp === "cultura") return "laboratorio";
    if (cat === "laboratorio" || cat === "imagem" || cat === "parecer" || cat === "procedimento" || cat === "terapeutico") return cat as CategoryKey;
    // Rotas dedicadas sem ?categoria= (antes /requisicao/parecer abria no laboratorio).
    if (location.pathname.startsWith("/requisicao/parecer")) return "parecer";
    if (location.pathname.startsWith("/requisicao/imagens")) return "imagem";
    return "laboratorio";
  })();
  const [activeCategory, setActiveCategory] = useState<CategoryKey>(initialCategory);
  const [activeSubTab, setActiveSubTab] = useState("solicitar");
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");

  // Cockpit (right rail) — same pattern as Evolução / Prescrição
  const cockpitPatient = useCockpitPatient();

  // ── New request form ──
  const [showNewRequest, setShowNewRequest] = useState(false);
  const [formPatientId, setFormPatientId] = useState<string | null>(null);
  const [formPatientName, setFormPatientName] = useState("");
  const [formPatientBed, setFormPatientBed] = useState("");
  const [formPatientSector, setFormPatientSector] = useState("");
  const [formPriority, setFormPriority] = useState("rotina");
  const [formScheduledDate, setFormScheduledDate] = useState("");
  const [formScheduledTime, setFormScheduledTime] = useState("");
  const [formIndication, setFormIndication] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formSelectedItems, setFormSelectedItems] = useState<string[]>([]);

  // HTML da pré-visualização — mesmo documento do impresso real
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Abre o dialog "Ver Detalhes" carregando o HTML exato do documento impresso
  const openRequestViewer = React.useCallback(async (req: typeof requests[number]) => {
    setViewingRequest(req);
    setResultText(req.results || "");
    setResultFiles(req.result_data?.files || []);
    setPreviewHtml(null);
    setPreviewLoading(true);
    try {
      const html = await buildRequisitionGuideHtml(req as any, (s) => getSectorLabel(s));
      setPreviewHtml(html);
    } catch (err) {
      console.error('[openRequestViewer] buildRequisitionGuideHtml falhou:', err);
      setPreviewHtml(null);
    } finally {
      setPreviewLoading(false);
    }
  }, [requests]);

  // ── Validação obrigatória para TC ────────────────────────────────────────
  // Qualquer solicitação de Tomografia Computadorizada requer confirmação de
  // senha antes de enviar. Reseta ao mudar os itens selecionados.
  const TC_PATTERN = /\b(tc|tomografia|angio-?tc)\b/i;
  const isTcSelected = formSelectedItems.some(item => TC_PATTERN.test(item));
  const [tcValidationOpen, setTcValidationOpen] = useState(false);
  const [reqValidationOpen, setReqValidationOpen] = useState(false);
  // Gate suave (sem banco): aviso intermediario de laboratorio reiterado < 48h.
  const [labReorderWarningOpen, setLabReorderWarningOpen] = useState(false);
  const [formCustomItem, setFormCustomItem] = useState("");
  // Etapa 2 — busca de exame dentro da categoria (Imagem e demais)
  const [examSearch, setExamSearch] = useState("");
  // Etapa 3 — popup de bloqueio de alta complexidade (APAC)
  const [apacBlock, setApacBlock] = useState<{
    open: boolean;
    examName: string;
    label: string;
  }>({ open: false, examName: "", label: "" });
  // Saída de exceção: justificativa (motivo pré-definido + complemento livre)
  const [apacOverrideReason, setApacOverrideReason] = useState("");
  const [apacOverrideNote, setApacOverrideNote] = useState("");
  // Itens solicitados como comum por exceção (rastreio interno p/ gestão)
  const [apacOverrides, setApacOverrides] = useState<{ item: string; reason: string; note: string; at: string }[]>([]);
  // Exame pré-selecionado ao redirecionar da Imagem para o fluxo APAC
  const [apacPreselect, setApacPreselect] = useState<string>("");
  const [formExtraJustification, setFormExtraJustification] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [expandedCombo, setExpandedCombo] = useState<string | null>(null);
  const [hemoDialogOpen, setHemoDialogOpen] = useState(false);
  const [satDialogOpen, setSatDialogOpen] = useState(false);
  const [cultureDialogOpen, setCultureDialogOpen] = useState(false);
  const [aihRegulacaoOpen, setAihRegulacaoOpen] = useState(false);
  const [opmeOpen, setOpmeOpen] = useState(false);
  const [regulacaoType, setRegulacaoType] = useState<"transferencia" | "vaga" | "externo" | null>(null);
  const [regExterna, setRegExterna] = useState<"transferencia" | "vaga" | null>(null);

  // ── Result dialog ──
  const [viewingRequest, setViewingRequest] = useState<any | null>(null);
  const [resultText, setResultText] = useState("");
  const [resultFiles, setResultFiles] = useState<ResultFile[]>([]);
  const [savingResult, setSavingResult] = useState(false);

  // ── Sync patient from URL params (reactive to header patient switcher) ──
  useEffect(() => {
    const state = location.state as any;
    const patientId = state?.patientId || searchParams.get("patientId");
    const patientName = state?.patientName || searchParams.get("patientName");
    const patientBed = state?.patientBed || searchParams.get("patientBed");
    const patientSector = state?.patientSector || searchParams.get("patientSector");
    setFormPatientId(patientId || null);
    setFormPatientName(patientName || "");
    setFormPatientBed(patientBed || "");
    // Pode chegar como nome do setor ("UTI 2"): traduz para o codigo ("yellow") para a
    // tela escolher as rotinas certas (UTI x Enfermaria).
    setFormPatientSector(toSectorCode(patientSector));
    if (patientId || patientName) setActiveSubTab("solicitar");

    // Chegou só com o id (ex.: volta do SAPS/Admissão para /paciente?patientId=…
    // sem patientName): resolve nome/leito/setor da internação no banco. Sem isso
    // o envio bloqueava com "identificar o paciente" mesmo com paciente válido.
    let cancelled = false;
    if (patientId && !patientName) {
      (async () => {
        const [{ paciente }, bedSector] = await Promise.all([
          fetchInternacaoComPaciente(patientId).catch(() => ({ paciente: null })),
          resolveCurrentBedSector(patientId),
        ]);
        if (cancelled) return;
        const nome = paciente?.nome_social || paciente?.nome_completo || "";
        if (nome) setFormPatientName(nome);
        if (!patientBed && bedSector.bed) setFormPatientBed(bedSector.bed);
        if (!patientSector && bedSector.sector) setFormPatientSector(toSectorCode(bedSector.sector));
      })();
    }
    return () => { cancelled = true; };
  }, [searchParams.get("patientId"), searchParams.get("patientName")]);

  // ── Sync category from URL (?categoria=, ?especial=) — sem escopo ──
  useEffect(() => {
    const cat = searchParams.get("categoria");
    const esp = searchParams.get("especial");
    // Retrocompatibilidade: ?especial=apac ou ?categoria=apac → procedimento
    if (esp === "apac" || cat === "apac") {
      setActiveCategory("procedimento");
    } else if (esp === "cultura") {
      setActiveCategory("laboratorio");
      setCultureDialogOpen(true);
    } else if (cat === "laboratorio" || cat === "imagem" || cat === "parecer" || cat === "procedimento" || cat === "terapeutico") {
      setActiveCategory(cat as CategoryKey);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.get("categoria"), searchParams.get("especial")]);

  useEffect(() => {
    if (unitId && stateId) {
      fetchRequests();
    }
  }, [unitId, stateId, activeCategory, formPatientId]);

  const fetchRequests = async () => {
    // MIGRAÇÃO: solicitacoes_exame pendura em internacao_id e não tem colunas de
    // unidade/estado nem de nome de paciente. A listagem só é possível com uma
    // internação (paciente) em contexto; sem UUID real, nada a buscar.
    const internacaoId = asUuidOrNull(formPatientId);
    if (!internacaoId) { setRequests([]); return; }
    setLoading(true);
    try {
      // Algumas categorias agregam sub-fluxos que persistem com categoria própria
      // (laboratorio → + cultura; terapeutico → + hemocomponente, sat; regulacao →
      // + transferencia, vaga, externo). Fonte única: categoriasDaAba (ARS-01 — a
      // cultura gravava com categoria "cultura" e a aba Laboratório não a buscava).
      const categoriesToFetch = categoriasDaAba(activeCategory);

      const { data, error } = await supabase
        .from("solicitacoes_exame")
        .select("*")
        .eq("internacao_id", internacaoId)
        .in("categoria", categoriesToFetch)
        .order("criado_em", { ascending: false })
        .limit(200);
      if (error) throw error;
      const ctx = { patientName: formPatientName, patientBed: formPatientBed, patientSector: formPatientSector };
      setRequests((data || []).map((r) => normalizeSolicitacao(r, ctx)));
    } catch {
      toast.error("Não foi possível carregar requisições");
    } finally {
      setLoading(false);
    }
  };

  // A aba "Solicitados/Laudos" de Procedimento usa o MESMO pipeline das demais
  // categorias (fetchRequests -> requests -> scopedRequests), escopado pelo
  // paciente em contexto. A tentativa anterior de listar "todos os procedimentos
  // da unidade" era impossivel no schema novo (solicitacoes_exame so pendura em
  // internacao_id, sem coluna de unidade) e ficou stub-ada em lista vazia — o que
  // fazia o historico de procedimentos nunca persistir na aba Solicitados.

  // ── AUTORIA: resolve o solicitante (nome + CRM) a partir de solicitado_por ──
  // Coleta os ids presentes nas requisicoes carregadas, dedup/sem nulos, e
  // resolve em lote em profissionais(id, nome, numero_conselho). So leitura.
  const solicitanteIds = useMemo(() => {
    const s = new Set<string>();
    requests.forEach((r) => { if (r.solicitado_por) s.add(r.solicitado_por as string); });
    return [...s];
  }, [requests]);

  const { data: solicitantesMap = new Map<string, ProfissionalLite>() } = useQuery({
    queryKey: ["requisicao-solicitantes", solicitanteIds],
    enabled: solicitanteIds.length > 0,
    queryFn: async (): Promise<Map<string, ProfissionalLite>> => {
      const { data } = await supabase
        .from("profissionais")
        .select("id, nome, crm:numero_conselho, cpf")
        .in("id", solicitanteIds);
      const m = new Map<string, ProfissionalLite>();
      ((data ?? []) as unknown as ProfissionalLite[]).forEach((r) => m.set(r.id, r));
      return m;
    },
  });

  // Injeta requested_by_name/_crm resolvidos (so quando houver nome) sem mudar o
  // restante do shape que RequestCard/impressao consomem.
  const requestsWithAuthor = useMemo(() => {
    if (solicitantesMap.size === 0) return requests;
    return requests.map((r) => {
      const prof = r.solicitado_por ? solicitantesMap.get(r.solicitado_por as string) : undefined;
      return applyAuthor(r, prof);
    });
  }, [requests, solicitantesMap]);

  // ── Filtered lists ──
  // Defesa em profundidade: mesmo após o filtro server-side, garante que
  // só apareçam itens do paciente atualmente aberto quando há contexto.
  const validPatientIdMemo = useMemo(() => asUuidOrNull(formPatientId), [formPatientId]);
  const scopedRequests = useMemo(() => {
    if (validPatientIdMemo) {
      return requestsWithAuthor.filter(r => r.patient_id === validPatientIdMemo);
    }
    if (formPatientName) {
      return requestsWithAuthor.filter(r => (r.patient_name || "").trim().toLowerCase() === formPatientName.trim().toLowerCase());
    }
    // Sem contexto de paciente: parecer não exibe nada (evita vazar entre pacientes)
    if (activeCategory === "parecer") return [];
    return requestsWithAuthor;
  }, [requestsWithAuthor, validPatientIdMemo, formPatientName, activeCategory]);

  const pendingRequests = useMemo(() =>
    scopedRequests.filter(r => (r.status === "pending" || r.status === "in_progress") &&
      (!search || r.patient_name?.toLowerCase().includes(search.toLowerCase()))),
    [scopedRequests, search]
  );
  const completedRequests = useMemo(() =>
    scopedRequests.filter(r => r.status === "completed" &&
      (!search || r.patient_name?.toLowerCase().includes(search.toLowerCase()))),
    [scopedRequests, search]
  );

  // Derivadas do pipeline paciente-escopado (ver nota em fetchRequests): para
  // Procedimento, requests ja vem filtrado por categoria="procedimento".
  const allPendingProcedures = pendingRequests;
  const allCompletedProcedures = completedRequests;

  // ── Gate suave: aviso de laboratorio reiterado em < 48h ──────────────────
  // Pedido do setor de laboratorio. NAO persiste nada (nenhuma coluna/tabela):
  // so avisa quando o medico vai concluir uma solicitacao de LABORATORIO e ja
  // existe pedido de laboratorio do MESMO paciente ha < 48h, em setor
  // NAO-critico. Em UTI/UCI (red/yellow/blue/outside) o aviso NAO aparece.
  const LAB_REORDER_WINDOW_MS = 48 * 60 * 60 * 1000;
  const CRITICAL_SECTOR_CODES = useMemo(() => new Set(["red", "yellow", "blue", "outside"]), []);

  // Setor comprovadamente NAO-critico? So entao o aviso PODE aparecer.
  // formPatientSector ja passa por toSectorCode, mas normalizamos de novo com
  // resolveSectorCode por robustez (aceita tanto o codigo "yellow" quanto o
  // nome "UTI 2"); resolveSectorCode tambem devolve o proprio valor quando ele
  // ja e um codigo valido (red/yellow/blue/outside).
  // SEGURANCA: setor ausente OU desconhecido => false (nao avisa). Na duvida,
  // erra para o lado de NAO atrapalhar o fluxo clinico (soft, menos invasivo).
  const labSectorAllowsWarning = useMemo(() => {
    const raw = (formPatientSector || "").trim();
    if (!raw) return false;
    const code = resolveSectorCode(raw);
    if (!code) return false;
    return !CRITICAL_SECTOR_CODES.has(code);
  }, [formPatientSector, CRITICAL_SECTOR_CODES]);

  // Solicitacoes de laboratorio do paciente atual criadas ha < 48h. Reaproveita
  // scopedRequests (ja escopado por paciente e, na aba lab, filtrado por
  // categoria=laboratorio em fetchRequests) — sem nova query. Cancelados NAO
  // contam: pedido cancelado nao e uma solicitacao vigente a ser reiterada.
  const recentLabRequests = useMemo(() => {
    const cutoff = Date.now() - LAB_REORDER_WINDOW_MS;
    return scopedRequests.filter((r) => {
      if (r.category !== "laboratorio") return false;
      if (r.status === "cancelled") return false;
      const t = r.created_at ? new Date(r.created_at).getTime() : NaN;
      return Number.isFinite(t) && t >= cutoff;
    });
  }, [scopedRequests, LAB_REORDER_WINDOW_MS]);

  const lastRecentLabAt = useMemo(() => {
    let max = 0;
    for (const r of recentLabRequests) {
      const t = r.created_at ? new Date(r.created_at).getTime() : NaN;
      if (Number.isFinite(t) && t > max) max = t;
    }
    return max > 0 ? new Date(max).toISOString() : null;
  }, [recentLabRequests]);

  // Clique do botao "Solicitar": intercepta SO para laboratorio em setor
  // nao-critico com lab recente; nos demais casos segue DIRETO para a
  // assinatura (reqValidationOpen), sem mudar o comportamento de hoje.
  const handleSolicitarClick = () => {
    if (
      activeCategory === "laboratorio" &&
      labSectorAllowsWarning &&
      recentLabRequests.length > 0
    ) {
      setLabReorderWarningOpen(true);
    } else {
      setReqValidationOpen(true);
    }
  };

  const toggleItem = (item: string) => {
    // Etapa 3 — bloqueio educativo: na categoria Imagem, exame de alta
    // complexidade não pode ser solicitado como comum. Intercepta a SELEÇÃO
    // (não a remoção) e abre o popup de redirecionamento.
    const alreadySelected = formSelectedItems.includes(item);
    if (!alreadySelected && activeCategory === "imagem") {
      const { instrument, highComplexityLabel } = classifyExamInstrument(item);
      if (instrument === "apac") {
        setApacBlock({ open: true, examName: item, label: highComplexityLabel || "Alta complexidade" });
        setApacOverrideReason("");
        setApacOverrideNote("");
        return; // não adiciona ainda — aguarda decisão no popup
      }
    }
    setFormSelectedItems(prev =>
      prev.includes(item) ? prev.filter(i => i !== item) : [...prev, item]
    );
  };

  // Etapa 3 — botão primário do popup: ir para o fluxo correto (Procedimento/APAC)
  // já com o exame pré-selecionado.
  const goToApacFlow = () => {
    const exam = apacBlock.examName;
    setApacBlock({ open: false, examName: "", label: "" });
    // Leva para o fluxo APAC carregando o exame pré-selecionado via querystring.
    setActiveCategory("procedimento");
    setActiveSubTab("solicitar");
    setApacPreselect(exam);
  };

  // Etapa 3 — saída de exceção: continuar como comum, exige justificativa.
  const confirmApacOverride = () => {
    if (!apacOverrideReason) { toast.error("Selecione um motivo para continuar"); return; }
    if (apacOverrideReason === APAC_OVERRIDE_REASONS[APAC_OVERRIDE_REASONS.length - 1] && !apacOverrideNote.trim()) {
      toast.error("Descreva o motivo no campo complementar"); return;
    }
    const exam = apacBlock.examName;
    // Registra a exceção para rastreio interno da gestão.
    setApacOverrides(prev => [...prev, {
      item: exam,
      reason: apacOverrideReason,
      note: apacOverrideNote.trim(),
      at: new Date().toISOString(),
    }]);
    // Agora sim adiciona o item como comum.
    setFormSelectedItems(prev => prev.includes(exam) ? prev : [...prev, exam]);
    setApacBlock({ open: false, examName: "", label: "" });
    toast.warning(`"${exam}" incluído como requisição comum (exceção registrada)`);
  };

  const addCustomItem = () => {
    let item = formCustomItem.trim();
    if (!item) return;
    // Parecer: grafia livre conhecida vira o nome canonico (cai na fila do
    // especialista). Desconhecida segue valendo so no papel — avisa.
    if (activeCategory === "parecer") {
      const canonica = canonizarEspecialidade(item);
      if (canonica) item = canonica;
      else toast.warning(`"${item}" não corresponde a uma especialidade cadastrada: não aparecerá em nenhuma fila de pareceres, só na guia impressa.`);
    }
    if (!formSelectedItems.includes(item)) {
      setFormSelectedItems(prev => [...prev, item]);
    }
    setFormCustomItem("");
  };

  const applyCombo = (combo: UtiCombo) => {
    const currentCatItems = combo.categories[activeCategory as ComboCategory] || [];
    const otherCatItems = Object.entries(combo.categories)
      .filter(([cat]) => cat !== activeCategory)
      .flatMap(([, items]) => items || []);
    const allComboItems = [...currentCatItems, ...otherCatItems];
    setFormSelectedItems(prev => {
      const merged = new Set([...prev, ...allComboItems]);
      return Array.from(merged);
    });
  };

  const removeCombo = (combo: UtiCombo) => {
    const allComboItems = Object.values(combo.categories).flat();
    setFormSelectedItems(prev => prev.filter(item => !allComboItems.includes(item)));
  };

  const isComboFullySelected = (combo: UtiCombo) => {
    const allItems = Object.values(combo.categories).flat();
    return allItems.every(item => formSelectedItems.includes(item));
  };

  const isComboPartiallySelected = (combo: UtiCombo) => {
    const allItems = Object.values(combo.categories).flat();
    return allItems.some(item => formSelectedItems.includes(item)) && !isComboFullySelected(combo);
  };

  // Conjunto de exames laboratoriais cobertos pelos combos rápidos (Rotina UTI / Enfermaria).
  // Itens fora deste set, quando solicitados na categoria laboratório, exigem justificativa
  // específica (liberação condicionada).
  const QUICK_LAB_SET = useMemo(() => {
    const s = new Set<string>();
    UTI_COMBOS.forEach(c => (c.categories.laboratorio || []).forEach(i => s.add(i)));
    return s;
  }, []);

  // Filter combos by sector: UTI sectors see UTI combos, others see enfermaria combo
  const visibleCombos = useMemo(() => {
    const sectorIsUti = isUtiSector(formPatientSector || "");
    return UTI_COMBOS.filter(c => c.scope === "all" || (sectorIsUti ? c.scope === "uti" : c.scope === "enfermaria"));
  }, [formPatientSector]);

  const offQuickLabItems = useMemo(
    () => itensForaDaRotina(activeCategory, formSelectedItems, QUICK_LAB_SET),
    [formSelectedItems, activeCategory, QUICK_LAB_SET],
  );

  const requiresExtraJustification = offQuickLabItems.length > 0;

  // Justificativa clínica geral: exigida em toda categoria EXCETO laboratório. No laboratório
  // a única justificativa é a da liberação condicionada (exame fora da rotina).
  const requiresMainJustification = exigeJustificativaPrincipal(activeCategory);

  // Limpa SOMENTE os campos da requisição — preserva paciente selecionado para encadear
  // múltiplas solicitações sem perder identificação. (Bug: após submit a identificação sumia.)
  const resetRequestFields = () => {
    setFormPriority("rotina");
    setFormScheduledDate("");
    setFormScheduledTime("");
    setFormIndication("");
    setFormNotes("");
    setFormSelectedItems([]);
    setFormCustomItem("");
    setFormExtraJustification("");
    setExpandedCombo(null);
  };

  // Limpa TUDO (paciente + campos) — usado pelo botão "Limpar" explícito.
  const resetForm = () => {
    setFormPatientId(null);
    setFormPatientName("");
    setFormPatientBed("");
    setFormPatientSector("");
    resetRequestFields();
  };

  const handleSubmitRequest = async () => {
    if (!formPatientName.trim()) { toast.error("Informe o nome do paciente"); return; }
    if (formSelectedItems.length === 0) { toast.error("Selecione ao menos um item"); return; }
    if (requiresMainJustification && !richHtmlToPlainText(formIndication).trim()) { toast.error("Informe a justificativa clínica"); return; }
    if (requiresExtraJustification && !justificativaForaDaRotinaValida(formExtraJustification)) {
      toast.error("Itens fora dos pacotes de rotina exigem justificativa específica (mín. 10 caracteres) para liberação da guia");
      return;
    }
    if (formPriority === "programado" && !formScheduledDate) { toast.error("Informe a data programada"); return; }

    // Validações de contexto com mensagens claras (antes só fazia return silencioso)
    if (!user) { toast.error("Sessão inválida — refaça login"); return; }
    // MIGRAÇÃO: solicitacoes_exame exige internacao_id (uuid real). Sem paciente
    // vinculado ao mapa (internação) não há como gravar — o schema novo não tem
    // mais colunas de paciente/unidade avulsos.
    const internacaoId = asUuidOrNull(formPatientId);
    if (!internacaoId) {
      toast.error("Paciente sem internação vinculada — selecione um paciente do mapa para solicitar");
      return;
    }

    setSubmitting(true);
    try {
      // Build notes with scheduled info if programado
      let notesContent = formNotes.trim() || "";
      if (formPriority === "programado" && formScheduledDate) {
        const scheduledInfo = `[PROGRAMADO: ${formScheduledDate}${formScheduledTime ? " às " + formScheduledTime : ""}]`;
        notesContent = scheduledInfo + (notesContent ? "\n" + notesContent : "");
      }
      if (requiresExtraJustification) {
        const extraBlock = `[JUSTIFICATIVA — EXAMES FORA DA ROTINA]\nItens: ${offQuickLabItems.join(", ")}\nMotivo: ${formExtraJustification.trim()}`;
        notesContent = (notesContent ? notesContent + "\n\n" : "") + extraBlock;
      }

      // MIGRAÇÃO: grava direto em solicitacoes_exame (o helper registrarSolicitacao
      // ainda mira a tabela morta exam_requests). Degradados por falta de coluna:
      // nome/leito/setor do paciente, unidade/estado, requested_by_name e
      // document_payload. O solicitante vira FK profissional (solicitado_por).
      const solicitadoPor = await resolveProfissionalId(user.id);
      const { data: createdRow, error: insertError } = await supabase
        .from("solicitacoes_exame")
        .insert({
          internacao_id: internacaoId,
          categoria: activeCategory,
          itens: formSelectedItems.map(name => ({ name })),
          prioridade: formPriority,
          status: "pendente",
          indicacao_clinica: activeCategory === "parecer" ? sanitizeRichHtml(formIndication) : formIndication,
          observacoes: notesContent || null,
          solicitado_por: solicitadoPor,
        })
        .select("*")
        .single();
      if (insertError) throw insertError;
      toast.success(`${CATEGORIES[activeCategory].shortLabel}: ${formSelectedItems.length} item(ns) solicitado(s)`);
      // Guia recém-criada: imprime direto pelo MESMO caminho do botão Imprimir da lista
      // (sem popup intermediário). Captura o paciente antes de limpar o formulário.
      const printCtx: SolicitacaoContext = { patientName: formPatientName, patientBed: formPatientBed, patientSector: formPatientSector };
      // Preserva paciente selecionado para encadear novas solicitações sem reabrir o picker.
      resetRequestFields();
      setActiveSubTab("solicitados");
      fetchRequests();
      // Abre o MESMO pop-up de opções da lista "Solicitados", mas so DEPOIS que o
      // PasswordConfirmDialog fechar de fato. Sem o atraso, o modal de opcoes
      // (injetado no DOM) aparecia enquanto o dialogo de senha ainda estava na tela
      // (overlay + focus-trap do Radix em animacao de saida) e saia parcial/atras —
      // era preciso fechar e reabrir pela lista. O atraso cobre a animacao de saida.
      if (createdRow) {
        const row = createdRow;
        setTimeout(() => { void printSavedRequisition(row, printCtx); }, 280);
      }
    } catch (err: any) {
      console.error("[Requisicoes] handleSubmitRequest falhou:", err);
      const msg = err?.message || err?.error_description || err?.details || "Erro desconhecido";
      toast.error(`Não foi possível criar requisição: ${msg}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveResult = async () => {
    if (!viewingRequest) return;
    setSavingResult(true);
    try {
      // MIGRAÇÃO: colunas renomeadas em solicitacoes_exame
      //   results→resultado_texto, result_data→resultado_dados,
      //   completed_at→concluido_em, completed_by→concluido_por (FK profissional).
      const concluidoPor = await resolveProfissionalId(user?.id);
      const updateData: any = {
        status: "concluido",
        resultado_texto: resultText.trim() || null,
        concluido_em: new Date().toISOString(),
        concluido_por: concluidoPor,
      };
      if (resultFiles.length > 0) {
        // Merge para NAO apagar o snapshot clinico do laudo APAC (chave "apac"
        // em resultado_dados), que a 2a via le para reconstruir diagnostico/CID
        // editados. Sobrescrever direto perderia o snapshot ao anexar resultado.
        const prev = (viewingRequest.result_data as Record<string, unknown> | null) || {};
        updateData.resultado_dados = { ...prev, files: resultFiles };
      }
      const { error } = await supabase
        .from("solicitacoes_exame")
        .update(updateData)
        .eq("id", viewingRequest.id);
      if (error) throw error;
      toast.success("Resultado registrado");
      setViewingRequest(null);
      setResultText("");
      setResultFiles([]);
      fetchRequests();
    } catch {
      toast.error("Não foi possível salvar resultado");
    } finally {
      setSavingResult(false);
    }
  };

  const handleCancelRequest = async (id: string) => {
    try {
      const { error } = await supabase
        .from("solicitacoes_exame")
        .update({ status: "cancelado" })
        .eq("id", id);
      if (error) throw error;
      toast.success("Requisição cancelada");
      fetchRequests();
    } catch {
      toast.error("Não foi possível cancelar");
    }
  };

  // Bloco reutilizável de rastreabilidade (Solicitar | Solicitados | <3ª aba>).
  // Usado por Procedimento, Terapêutico e Regulação para listar o que foi solicitado
  // e permitir reimprimir/visualizar. O rótulo da 3ª aba varia por categoria.
  const renderTrackingTabs = (
    thirdLabel: string,
    emptyIcon: typeof Clock,
    emptyMsg: string,
    opts?: {
      header?: string;
      pending?: any[];
      completed?: any[];
      isLoading?: boolean;
      tabValue?: string;
      onTabChange?: (v: string) => void;
    }
  ) => {
    const activePending   = opts?.pending    ?? pendingRequests;
    const activeCompleted = opts?.completed  ?? completedRequests;
    const activeLoading   = opts?.isLoading  ?? loading;
    const trackTab        = opts?.tabValue   ?? (activeSubTab === "resultados" ? "resultados" : "solicitados");
    const setTrackTab     = opts?.onTabChange ?? setActiveSubTab;
    const sectionHeader   = opts?.header     ?? "Histórico de solicitações";
    return (
    <div className="mt-2 pt-3 border-t border-border/60">
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 px-1">
        {sectionHeader}
      </p>
      <Tabs value={trackTab} onValueChange={setTrackTab}>
      <TabsList className="bg-muted/50">
        <TabsTrigger value="solicitados" className="gap-2 text-xs">
          <Clock className="h-3.5 w-3.5" /> Solicitados
          {activePending.length > 0 && (
            <Badge variant="secondary" className="ml-1 h-5 min-w-5 px-2 text-xs">{activePending.length}</Badge>
          )}
        </TabsTrigger>
        <TabsTrigger value="resultados" className="gap-2 text-xs">
          <CheckCircle2 className="h-3.5 w-3.5" /> {thirdLabel}
          {activeCompleted.length > 0 && (
            <Badge variant="secondary" className="ml-1 h-5 min-w-5 px-2 text-xs">{activeCompleted.length}</Badge>
          )}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="solicitados" className="mt-4 space-y-3">
        {activeLoading ? (
          <SectionLoader message="Carregando solicitações" subMessage="" size="sm" />
        ) : activePending.length === 0 ? (
          <EmptyState icon={emptyIcon} message={emptyMsg} />
        ) : (
          activePending.map(req => (
            <RequestCard key={req.id} request={req} category={activeCategory}
              onViewResult={() => openRequestViewer(req)}
              onCancel={() => handleCancelRequest(req.id)}
              onReprintAih={imprimirSegundaViaAih} />
          ))
        )}
      </TabsContent>
      <TabsContent value="resultados" className="mt-4 space-y-3">
        {activeLoading ? (
          <SectionLoader message="Carregando" subMessage="" size="sm" />
        ) : activeCompleted.length === 0 ? (
          <EmptyState icon={CheckCircle2} message={`Nenhum item em "${thirdLabel}"`} />
        ) : (
          activeCompleted.map(req => (
            <RequestCard key={req.id} request={req} category={activeCategory}
              onViewResult={() => openRequestViewer(req)}
              onReprintAih={imprimirSegundaViaAih}
              showResult />
          ))
        )}
      </TabsContent>
      </Tabs>
    </div>
    );
  };

  const catConfig = CATEGORIES[activeCategory];
  if (!catConfig) console.error("[Requisicoes] catConfig undefined; activeCategory =", activeCategory);
  const CatIcon = catConfig?.icon ?? ClipboardList;

  return (
    <div>
      {/* ARS-04: sem div envolvendo — o sticky so gruda dentro do pai; o
          AppHeader ja e print:hidden. */}
      <ClinicalHeader moduleLabel="Requisições" sticky />
      <div className="flex print:block">
        <div className="flex-1 min-w-0 p-4 md:p-6 space-y-4 print:p-0 print:m-0">
          <SapsPendingAlert
            patientId={formPatientId}
            patientName={formPatientName}
            patientBed={formPatientBed}
            patientSector={formPatientSector}
          />
        {/* SAPS pending alert removed */}
      {/* Sub-cabecalho padrao de identidade (setor resolvido via usePatientLive —
          deixa de sair como codigo cru e ganha idade/nascimento/prontuario). */}
      <PatientIdentityBar
        patientId={formPatientId}
        className="print:hidden rounded-lg border border-border bg-card/60 px-3 py-3"
        rightSlot={
          <>
            <p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground leading-tight">REQUISIÇÕES</p>
            <p className="text-xs text-muted-foreground mt-1">Exames e pareceres</p>
          </>
        }
      />

      {/* Identificação do paciente fica integralmente no cockpit à direita
          (com Prontuário, Atendimento e botão "Ver dados do prontuário"). */}

      {/* ── Category Selector — clínicas + divisória + Regulação (Fase 1+2) ── */}
      <div className="flex gap-2 overflow-x-auto pb-1 print:hidden items-center">
        {(Object.keys(CATEGORIES) as CategoryKey[]).map(key => {
          const cat = CATEGORIES[key];
          const Icon = cat.icon;
          const isActive = activeCategory === key;
          const isRegulacao = key === "regulacao";
          return (
            <React.Fragment key={key}>
              {/* Divisória visual antes de Regulação */}
              {isRegulacao && (
                <div className="flex items-center gap-2 shrink-0 mx-1">
                  <div className="w-px h-8 bg-border" />
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider rotate-0 whitespace-nowrap">externo</span>
                  <div className="w-px h-8 bg-border" />
                </div>
              )}
              <button
                onClick={() => { setActiveCategory(key); setActiveSubTab("solicitar"); setSearch(""); setRegulacaoType(null); }}
                className={cn(
                  "flex items-center gap-3 px-4 py-3 rounded-lg border transition-all duration-200 min-w-fit",
                  isActive
                    ? isRegulacao
                      ? "border-warning bg-warning-soft/60 shadow-sm ring-1 ring-warning/30"
                      : "border-primary bg-primary/5 shadow-sm ring-1 ring-primary/20"
                    : "border-border hover:bg-muted/50 hover:border-border"
                )}
              >
                <div className={cn("p-2 rounded-lg", isActive ? cat.bg : "bg-muted")}>
                  <Icon className={cn("h-4 w-4", isActive ? cat.color : "text-muted-foreground")} />
                </div>
                <div className="text-left">
                  <p className={cn("text-xs font-medium", isActive ? "text-foreground" : "text-muted-foreground")}>
                    {cat.shortLabel}
                  </p>
                </div>
              </button>
            </React.Fragment>
          );
        })}
      </div>

      {/* ── Procedimento: abas Solicitar | Solicitados | Laudos — igual ao padrão de Lab/Imagem ── */}
      {activeCategory === "procedimento" ? (
        <Tabs
          value={["solicitados", "resultados"].includes(activeSubTab) ? activeSubTab : "solicitar"}
          onValueChange={setActiveSubTab}
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <TabsList className="bg-muted/50">
              <TabsTrigger value="solicitar" className="gap-2 text-xs">
                <Plus className="h-3.5 w-3.5" /> Solicitar
              </TabsTrigger>
              <TabsTrigger value="solicitados" className="gap-2 text-xs">
                <Clock className="h-3.5 w-3.5" /> Solicitados
                {allPendingProcedures.length > 0 && (
                  <Badge variant="secondary" className="ml-1 h-5 min-w-5 px-2 text-xs">{allPendingProcedures.length}</Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="resultados" className="gap-2 text-xs">
                <FileText className="h-3.5 w-3.5" /> Laudos
                {allCompletedProcedures.length > 0 && (
                  <Badge variant="secondary" className="ml-1 h-5 min-w-5 px-2 text-xs">{allCompletedProcedures.length}</Badge>
                )}
              </TabsTrigger>
            </TabsList>
          </div>

          {/* ── Aba: Solicitar ── */}
          <TabsContent value="solicitar" className="mt-4 space-y-4">
            <ApacEmbeddedForm
              patientName={formPatientName}
              patientBed={formPatientBed}
              patientSector={formPatientSector}
              patientId={formPatientId}
              preselectProcedure={apacPreselect}
              onPreselectConsumed={() => setApacPreselect("")}
              onSelectPatient={(p) => {
                setFormPatientId(p.id);
                setFormPatientName(p.name || "");
                setFormPatientBed(p.bed_number || "");
                setFormPatientSector(toSectorCode(p.sector));
              }}
              onProcedureRegistered={() => { fetchRequests(); setActiveSubTab("solicitados"); }}
            />
            {/* OPME — complementar ao laudo */}
            <div className="border rounded-lg p-3 bg-muted/20">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-warning" />
                  <div>
                    <p className="text-sm font-medium">Registro de OPME</p>
                    <p className="text-xs text-muted-foreground">Órtese, Prótese e Material Especial — complementar ao laudo</p>
                  </div>
                </div>
                <Button size="sm" variant="outline" className="gap-2 text-xs" onClick={() => setOpmeOpen(true)}>
                  <Package className="h-3.5 w-3.5" /> Registrar OPME
                </Button>
              </div>
            </div>
          </TabsContent>

          {/* ── Aba: Solicitados (procedimentos do paciente em contexto) ── */}
          <TabsContent value="solicitados" className="mt-4 space-y-3">
            {loading ? (
              <SectionLoader message="Carregando solicitações" subMessage="" size="sm" />
            ) : allPendingProcedures.length === 0 ? (
              <EmptyState icon={FileText} message="Nenhum procedimento solicitado" />
            ) : (
              allPendingProcedures.map(req => (
                <RequestCard key={req.id} request={req} category="procedimento"
                  onViewResult={() => openRequestViewer(req)}
                  onCancel={() => handleCancelRequest(req.id)} />
              ))
            )}
          </TabsContent>

          {/* ── Aba: Laudos (procedimentos concluidos do paciente em contexto) ── */}
          <TabsContent value="resultados" className="mt-4 space-y-3">
            {loading ? (
              <SectionLoader message="Carregando" subMessage="" size="sm" />
            ) : allCompletedProcedures.length === 0 ? (
              <EmptyState icon={CheckCircle2} message="Nenhum item em &quot;Laudos&quot;" />
            ) : (
              allCompletedProcedures.map(req => (
                <RequestCard key={req.id} request={req} category="procedimento"
                  onViewResult={() => openRequestViewer(req)}
                  showResult />
              ))
            )}
          </TabsContent>
        </Tabs>
      ) : activeCategory === "terapeutico" ? (
        /* ── Terapêutico: Hemocomponentes + SAT ── */
        <div className="space-y-3">
          {/* Rastreabilidade — terapêuticos solicitados (logo abaixo, antes das guias) */}
          {renderTrackingTabs("Executados", Droplet, "Nenhum terapêutico solicitado")}
          <p className="text-xs text-muted-foreground font-medium px-1">
            Selecione o formulário terapêutico para o paciente:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setHemoDialogOpen(true)}
              className="flex items-center gap-4 p-4 rounded-lg border-2 border-border bg-muted/60 hover:border-border hover:bg-muted/60 transition-all text-left"
            >
              <div className="p-3 rounded-lg bg-primary/15 shrink-0">
                <Droplet className="h-6 w-6 text-foreground" />
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">Hemocomponentes</p>
                <p className="text-xs text-muted-foreground mt-1">Solicitação de sangue e derivados — Socorrão I</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setSatDialogOpen(true)}
              className="flex items-center gap-4 p-4 rounded-lg border-2 border-border bg-muted/60 hover:border-border hover:bg-muted/60 transition-all text-left"
            >
              <div className="p-3 rounded-lg bg-primary/15 shrink-0">
                <Syringe className="h-6 w-6 text-foreground" />
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">SAT / IGHAT</p>
                <p className="text-xs text-muted-foreground mt-1">Soro antitetânico e imunoglobulina</p>
              </div>
            </button>
          </div>
        </div>
      ) : activeCategory === "regulacao" ? (
        /* ── Regulação: Transferência | Vaga | Externo ── */
        <div className="space-y-4">
          {/* Seletor de tipo */}
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3 px-1">
              Tipo de solicitação
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {([
                { key: "transferencia", label: "Transferência", desc: "Encaminhamento para outro serviço de saúde", color: "amber", icon: Navigation2 },
                { key: "vaga", label: "Vaga de Maior Complexidade", desc: "Solicitação de vaga em UTI ou serviço especializado", color: "orange", icon: Activity },
                { key: "externo", label: "Procedimento / Exame Externo", desc: "Procedimento ou exame a ser realizado em outra unidade", color: "yellow", icon: FileCheck },
              ] as const).map(({ key, label, desc, color, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setRegulacaoType(key);
                    // C1b/ARS-05: transferencia externa e vaga de maior complexidade
                    // abrem o fluxo guiado (pacote CRLM + AIH + Ficha HMDM);
                    // procedimento/exame externo segue so com o Laudo AIH.
                    if (key === "externo") setAihRegulacaoOpen(true);
                    else setRegExterna(key);
                  }}
                  className={cn(
                    "flex flex-col gap-3 p-4 rounded-lg border-2 text-left transition-all",
                    regulacaoType === key
                      ? `border-${color}-400 bg-${color}-50/60${color}-500/10 ring-1 ring-${color}-400/40`
                      : "border-border hover:border-warning-border hover:bg-warning-soft/30"
                  )}
                >
                  <div className={`p-3 rounded-lg bg-${color}-500/15 w-fit`}>
                    <Icon className={`h-5 w-5 text-${color}-600${color}-400`} />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground">{label}</p>
                    <p className="text-xs text-muted-foreground mt-1 leading-snug">{desc}</p>
                  </div>
                  <span className="text-xs font-medium text-warning-on-soft mt-auto">
                    {key === "externo" ? "Abre formulário AIH →" : "Abre pacote CRLM + AIH + Ficha HMDM →"}
                  </span>
                </button>
              ))}
            </div>
          </div>
          {/* Rastreabilidade — regulações solicitadas (logo abaixo dos subtópicos) */}
          {renderTrackingTabs("Laudos", Navigation2, "Nenhuma solicitação de regulação pendente")}
        </div>
      ) : (
      <>
      {/* ── Sub Tabs: Solicitar | Solicitados | Resultados ── */}
      <Tabs value={activeSubTab} onValueChange={setActiveSubTab}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <TabsList className="bg-muted/50">
            <TabsTrigger value="solicitar" className="gap-2 text-xs">
              <Plus className="h-3.5 w-3.5" /> Solicitar
            </TabsTrigger>
            <TabsTrigger value="solicitados" className="gap-2 text-xs">
              <Clock className="h-3.5 w-3.5" /> Solicitados
              {pendingRequests.length > 0 && (
                <Badge variant="secondary" className="ml-1 h-5 min-w-5 px-2 text-xs">{pendingRequests.length}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="resultados" className="gap-2 text-xs">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {/* Terapêutico/Regulação não geram laudo: o desfecho é "Executados". */}
              {(activeCategory as string) === "terapeutico" || (activeCategory as string) === "regulacao" ? "Executados" : "Resultados"}
              {completedRequests.length > 0 && (
                <Badge variant="secondary" className="ml-1 h-5 min-w-5 px-2 text-xs">{completedRequests.length}</Badge>
              )}
            </TabsTrigger>
            {activeCategory === "laboratorio" && (
              <TabsTrigger value="comparativo" className="gap-2 text-xs">
                <TrendingUp className="h-3.5 w-3.5" /> Comparativo
              </TabsTrigger>
            )}
          </TabsList>
          {activeSubTab !== "solicitar" && (
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Buscar paciente..." value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-9" />
            </div>
          )}
        </div>

        {/* ════════════════════════════════════════════ */}
        {/* TAB: SOLICITAR                              */}
        {/* ════════════════════════════════════════════ */}
        <TabsContent value="solicitar" className="mt-4 space-y-4">

          {/* Priority Selection */}
          <div className="space-y-3">
            <Label className="text-xs font-medium">Classificação da Requisição</Label>
            <div className="flex gap-3">
              <Button
                type="button"
                variant={formPriority === "urgente" ? "default" : "outline"}
                className={cn(
                  "flex-1 gap-2 h-12 text-sm font-medium transition-all",
                  formPriority === "urgente"
                    ? "bg-critical hover:bg-critical text-white border-critical shadow-md shadow-md"
                    : "border-critical-border text-critical-on-soft hover:bg-critical-soft"
                )}
                onClick={() => setFormPriority("urgente")}
              >
                <AlertTriangle className="h-4.5 w-4.5" />
                Urgente
              </Button>
              <Button
                type="button"
                variant={formPriority === "rotina" ? "default" : "outline"}
                className={cn(
                  "flex-1 gap-2 h-12 text-sm font-medium transition-all",
                  formPriority === "rotina"
                    ? "bg-primary hover:bg-primary text-white border-border shadow-md shadow-cyan-500/20"
                    : "border-border text-foreground hover:bg-muted"
                )}
                onClick={() => setFormPriority("rotina")}
              >
                <Clock className="h-4.5 w-4.5" />
                Rotina
              </Button>
              <Button
                type="button"
                variant={formPriority === "programado" ? "default" : "outline"}
                className={cn(
                  "flex-1 gap-2 h-12 text-sm font-medium transition-all",
                  formPriority === "programado"
                    ? "bg-primary hover:bg-primary text-white border-border shadow-md shadow-md"
                    : "border-border text-foreground hover:bg-muted"
                )}
                onClick={() => setFormPriority("programado")}
              >
                <CalendarIcon className="h-4.5 w-4.5" />
                Programado
              </Button>
            </div>

            {/* Scheduled date/time for programado */}
            {formPriority === "programado" && (
              <div className="grid grid-cols-2 gap-3 p-3 rounded-lg border border-border bg-muted/50">
                <div className="space-y-2">
                  <Label className="text-xs text-foreground">Data Programada *</Label>
                  <Input
                    type="date"
                    value={formScheduledDate}
                    onChange={e => setFormScheduledDate(e.target.value)}
                    className="text-sm"
                    min={format(new Date(), "yyyy-MM-dd")}
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs text-foreground">Horário (opcional)</Label>
                  <Input
                    type="time"
                    value={formScheduledTime}
                    onChange={e => setFormScheduledTime(e.target.value)}
                    className="text-sm"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Clinical Justification */}
          {activeCategory === "parecer" ? (
            (() => {
              const PARECER_HARD = 2200; // limite fixo p/ caber em 1 página A4 junto da resposta manual
              const plain = richHtmlToPlainText(formIndication);
              const used = plain.length;
              const overHard = used >= PARECER_HARD;
              const nearLimit = used >= PARECER_HARD * 0.85;
              return (
                <Card className="border-l-[4px] border-l-primary border-primary/20 bg-card shadow-sm">
                  <CardHeader className="pb-2 pt-3">
                    <CardTitle className="text-sm font-medium flex items-center gap-2 text-foreground">
                      <ClipboardList className="h-4 w-4 text-primary" />
                      Justificativa Clínica para o Parecerista
                      <span className="text-destructive">*</span>
                      <Badge variant="outline" className="ml-auto text-xs font-normal border-primary/30 text-primary">
                        Imprime no laudo
                      </Badge>
                    </CardTitle>
                    <p className="text-xs text-muted-foreground mt-1 leading-snug">
                      Descreva história resumida, hipótese diagnóstica, exames relevantes e a pergunta objetiva ao especialista. Use <strong>negrito</strong>, <em>itálico</em>, <u>sublinhado</u> e listas para organizar tópicos. <strong>Enter</strong> cria parágrafo · <strong>Shift+Enter</strong> quebra de linha.
                    </p>
                  </CardHeader>
                  <CardContent className="pt-0 space-y-2">
                    <RichTextEditor
                      value={formIndication}
                      onChange={(html) => {
                        setFormIndication(html);
                      }}
                      placeholder="Ex.: Paciente 54a, sepse de foco abdominal D3, em uso de meropenem. Lactato em queda, mas mantém disfunção renal (Cr 2,8). Solicito avaliação da Nefrologia quanto à indicação de TRS."
                      minHeight={170}
                      className="bg-background border-primary/20"
                    />

                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className={cn(
                          "h-full transition-all duration-200",
                          overHard ? "bg-destructive" : nearLimit ? "bg-warning" : "bg-primary"
                        )}
                        style={{ width: `${Math.min(100, (used / PARECER_HARD) * 100)}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-muted-foreground">
                        Limite fixo para garantir resposta do parecerista em <strong>1 página A4</strong>.
                      </span>
                      <span className={cn(
                        "font-mono tabular-nums",
                        overHard ? "text-destructive font-semibold" : nearLimit ? "text-warning-on-soft font-medium" : "text-muted-foreground"
                      )}>
                        {PARECER_HARD - used} restantes
                      </span>
                    </div>

                    {overHard && (
                      <p className="text-xs leading-snug text-destructive bg-destructive/10 border border-destructive/30 rounded-md px-2 py-2">
                        <strong>Limite máximo atingido ({PARECER_HARD}).</strong> Conteúdo adicional bloqueado para preservar o bloco-resposta do parecerista. Anexe detalhes na evolução clínica.
                      </p>
                    )}
                  </CardContent>
                </Card>
              );
            })()
          ) : requiresMainJustification ? (
            <div className="space-y-2">
              <Label className="text-xs font-medium">
                Justificativa Clínica <span className="text-critical">*</span>
              </Label>
              <Textarea
                placeholder="Descreva a justificativa clínica para esta requisição..."
                value={formIndication}
                onChange={e => setFormIndication(e.target.value)}
                rows={3}
                className="resize-none text-sm"
              />
            </div>
          ) : null}

          {/* ── Cultura: atalho rápido dentro de Laboratório ── */}
          {activeCategory === "laboratorio" && (
            <button
              type="button"
              onClick={() => setCultureDialogOpen(true)}
              className="w-full flex items-center gap-4 p-3 rounded-lg border-2 border-border bg-muted/50 hover:border-border hover:bg-muted/50 transition-all text-left"
            >
              <div className="p-3 rounded-lg bg-primary/15 shrink-0">
                <Microscope className="h-5 w-5 text-foreground" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground">Cultura Microbiológica</p>
                <p className="text-xs text-muted-foreground">Hemocultura · Urinocultura · Secreção · LCR — formulário próprio</p>
              </div>
              <Badge variant="outline" className="text-xs shrink-0 border-border text-foreground">Formulário específico</Badge>
            </button>
          )}

          {/* ── Pacotes rápidos de rotina (UTI / Enfermaria) ── */}
          {activeCategory === "laboratorio" && (
            <Card className="border-border/50 bg-muted/30">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium flex items-center gap-2 flex-wrap">
                  <Package className="h-4 w-4 text-primary" />
                  Pacotes de Rotina
                  <Badge variant="outline" className="text-xs font-normal">Clique para aplicar</Badge>
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Combos filtrados pelo setor do paciente. Culturas e exames de imagem devem ser solicitados pelo fluxo próprio (aba <em>Imagem</em> e <em>Cultura</em>).
                </p>
              </CardHeader>
              <CardContent className="space-y-2">
                {visibleCombos.map(combo => {
                  const ComboIcon = combo.icon;
                  const fullySelected = isComboFullySelected(combo);
                  const partiallySelected = isComboPartiallySelected(combo);
                  const isExpanded = expandedCombo === combo.id;
                  const allItems = Object.entries(combo.categories).flatMap(([cat, items]) =>
                    (items || []).map(item => ({ item, category: cat }))
                  );

                  return (
                    <div key={combo.id} className={cn(
                      "rounded-lg border transition-all",
                      fullySelected ? `${combo.border} ${combo.bg}` : "border-border bg-background",
                    )}>
                      <div className="flex items-center gap-3 p-3">
                        <div className={cn("p-2 rounded-lg", combo.bg)}>
                          <ComboIcon className={cn("h-4 w-4", combo.color)} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-foreground">{combo.label}</p>
                          <p className="text-xs text-muted-foreground truncate">{combo.description}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {partiallySelected && (
                            <Badge variant="outline" className="text-xs h-5 border-warning-border text-warning-on-soft">Parcial</Badge>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs"
                            onClick={() => setExpandedCombo(isExpanded ? null : combo.id)}
                          >
                            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", isExpanded && "rotate-180")} />
                          </Button>
                          {fullySelected ? (
                            <Button size="sm" variant="outline" className="h-7 px-3 text-xs border-destructive/30 text-destructive hover:bg-destructive/10" onClick={() => removeCombo(combo)}>
                              Remover
                            </Button>
                          ) : (
                            <Button size="sm" className="h-7 px-3 text-xs" onClick={() => applyCombo(combo)}>
                              Aplicar
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Expanded: show all items with individual toggles */}
                      {isExpanded && (
                        <div className="px-3 pb-3 border-t border-border/50 pt-2 space-y-2">
                          {Object.entries(combo.categories).map(([cat, items]) => (
                            <div key={cat}>
                              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                                {CATEGORIES[cat as CategoryKey]?.shortLabel || cat}
                                {cat !== activeCategory && (
                                  <span className="ml-1 text-xs normal-case font-normal">(outra categoria)</span>
                                )}
                              </p>
                              <div className="flex flex-wrap gap-1">
                                {(items || []).map(item => {
                                  const idx = formSelectedItems.indexOf(item);
                                  const selected = idx >= 0;
                                  return (
                                    <button
                                      key={item}
                                      onClick={() => toggleItem(item)}
                                      className={cn(
                                        "inline-flex items-center gap-2 px-3 py-1 rounded-md text-xs border transition-all duration-150",
                                        selected
                                          ? "border-primary bg-primary/10 text-primary font-medium"
                                          : "border-border/60 bg-background text-muted-foreground hover:bg-muted/50"
                                      )}
                                    >
                                      {selected && (
                                        <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-md bg-primary text-primary-foreground text-xs font-semibold tabular-nums">
                                          {idx + 1}
                                        </span>
                                      )}
                                      {item}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {/* Item selection */}
          <Card className="border-border/50">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <CatIcon className={cn("h-4 w-4", catConfig.color)} />
                Selecionar {catConfig.label}
                {formSelectedItems.length > 0 && (
                  <Badge variant="default" className="text-xs">{formSelectedItems.length} {formSelectedItems.length === 1 ? "selecionado" : "selecionados"}</Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Etapa 2 — campo de busca de exame (facilita reconhecimento) */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder={`Buscar ${activeCategory === "parecer" ? "especialidade" : "exame"}...`}
                  value={examSearch}
                  onChange={e => setExamSearch(e.target.value)}
                  className="pl-8 h-9"
                />
              </div>
              {catConfig.presets.map(group => {
                const q = normalizeExam(examSearch);
                const visibleItems = q
                  ? group.items.filter(it => normalizeExam(it).includes(q))
                  : group.items;
                if (visibleItems.length === 0) return null;
                return (
                <div key={group.group}>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">{group.group}</p>
                  <div className="flex flex-wrap gap-2">
                    {visibleItems.map(item => {
                      const idx = formSelectedItems.indexOf(item);
                      const selected = idx >= 0;
                      // Etapa 2 — etiqueta de instrumento (igual a Procedimento)
                      const isApac = activeCategory === "imagem" && isHighComplexityExam(item);
                      return (
                        <button
                          key={item}
                          onClick={() => toggleItem(item)}
                          className={cn(
                            "inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs border transition-all duration-150",
                            selected
                              ? "border-primary bg-primary/10 text-primary font-medium shadow-sm"
                              : isApac
                                ? "border-warning-border/70 bg-warning-soft/60 text-foreground hover:bg-warning-soft/60"
                                : "border-border bg-background text-foreground hover:bg-muted/50"
                          )}
                        >
                          {selected && (
                            <span className="inline-flex items-center justify-center min-w-[18px] h-4 px-1 rounded-md bg-primary text-primary-foreground text-xs font-semibold tabular-nums">
                              {idx + 1}
                            </span>
                          )}
                          {item}
                          {isApac && (
                            <span className="inline-flex items-center px-2 py-1 rounded-md bg-warning text-white text-xs font-semibold tracking-wide">
                              APAC
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
                );
              })}

              {/* Custom item */}
              <div className="flex gap-2 pt-2 border-t border-border/50">
                <Input
                  placeholder={`Adicionar ${activeCategory === "parecer" ? "especialidade" : "exame"} personalizado...`}
                  value={formCustomItem}
                  onChange={e => setFormCustomItem(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && addCustomItem()}
                  className="h-9"
                />
                <Button size="sm" variant="outline" onClick={addCustomItem} disabled={!formCustomItem.trim()}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>

              {/* Selected items summary */}
              {formSelectedItems.length > 0 && (
                <div className="bg-primary/5 rounded-lg p-3 border border-primary/20">
                  <p className="text-xs font-medium text-primary mb-2">
                    Itens solicitados ({formSelectedItems.length}) — a numeração reflete a ordem que sairá impressa
                  </p>
                  <ol className="flex flex-wrap gap-2 list-none">
                    {formSelectedItems.map((item, idx) => (
                      <li key={item}>
                        <Badge
                          variant="outline"
                          className="text-xs cursor-pointer hover:bg-destructive/10 hover:border-destructive/30 hover:text-destructive transition-colors gap-2 pl-1"
                          onClick={() => toggleItem(item)}
                          title="Clique para remover"
                        >
                          <span className="inline-flex items-center justify-center min-w-[18px] h-4 px-1 rounded-md bg-primary text-primary-foreground text-xs font-semibold tabular-nums">
                            {idx + 1}
                          </span>
                          {item} ×
                        </Badge>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Liberação condicionada: exame de laboratório fora dos pacotes de rotina */}
          {requiresExtraJustification && (
            <div className="rounded-md border border-warning-border bg-warning-soft/60 px-3 py-2 space-y-1.5">
              <p className="flex items-start gap-1.5 text-xs text-warning-on-soft">
                <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                <span>
                  <strong>Fora da rotina:</strong> {offQuickLabItems.join(", ")} — justifique para liberar a guia{" "}
                  <span className="text-critical-on-soft">*</span>
                </span>
              </p>
              <Textarea
                aria-label="Justificativa dos exames fora da rotina"
                placeholder="Motivo clínico (mín. 10 caracteres) — registrado para auditoria"
                value={formExtraJustification}
                onChange={e => setFormExtraJustification(e.target.value)}
                rows={2}
                className="resize-none text-sm bg-background"
              />
            </div>
          )}

          {/* Campo "Observações" removido — a Justificativa Clínica acima já cobre.
              `formNotes` permanece no state para concatenar [PROGRAMADO] e [JUSTIFICATIVA EXTRA]. */}


          {/* Submit */}
          {(() => {
            const missing: string[] = [];
            if (!formPatientName.trim()) missing.push("identificar o paciente");
            if (formSelectedItems.length === 0) missing.push(`selecionar pelo menos 1 ${activeCategory === "parecer" ? "especialidade" : "exame"}`);
            if (requiresMainJustification && !richHtmlToPlainText(formIndication).trim()) missing.push("preencher a justificativa clínica");
            if (requiresExtraJustification && !justificativaForaDaRotinaValida(formExtraJustification)) missing.push("justificar exames fora da rotina (mín. 10 caracteres)");
            const blocked = missing.length > 0;
            return (
              <div className="flex flex-col items-end gap-2 pt-2">
                {blocked && (
                  <div className="w-full rounded-md border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-on-soft flex items-start gap-2">
                    <AlertTriangle className="h-3.5 w-3.5 mt-1 shrink-0" />
                    <span>
                      Para enviar, falta: <strong>{missing.join(" · ")}</strong>.
                    </span>
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={resetForm} disabled={submitting}>Limpar</Button>
                  <Button
                    onClick={handleSolicitarClick}
                    disabled={submitting || blocked}
                    className="gap-2"
                    title={blocked ? `Falta: ${missing.join(" · ")}` : undefined}
                  >
                    {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Solicitar
                  </Button>
                </div>
              </div>
            );
          })()}
        </TabsContent>

        {/* ════════════════════════════════════════════ */}
        {/* TAB: SOLICITADOS                            */}
        {/* ════════════════════════════════════════════ */}
        <TabsContent value="solicitados" className="mt-4 space-y-3">
          {loading ? (
            <SectionLoader message="Carregando requisições" subMessage="Buscando dados do paciente" size="sm" />
          ) : pendingRequests.length === 0 ? (
            <EmptyState icon={CatIcon} message={`Nenhuma requisição pendente de ${catConfig.shortLabel.toLowerCase()}`} />
          ) : (
            pendingRequests.map(req => (
              <RequestCard
                key={req.id}
                request={req}
                category={activeCategory}
                onViewResult={() => openRequestViewer(req)}
                onCancel={() => handleCancelRequest(req.id)}
              />
            ))
          )}
        </TabsContent>

        {/* ════════════════════════════════════════════ */}
        {/* TAB: RESULTADOS                             */}
        {/* ════════════════════════════════════════════ */}
        <TabsContent value="resultados" className="mt-4 space-y-3">
          {loading ? (
            <SectionLoader message="Carregando requisições" subMessage="Buscando dados do paciente" size="sm" />
          ) : completedRequests.length === 0 ? (
            <EmptyState icon={CheckCircle2} message="Nenhum resultado disponível" />
          ) : (
            completedRequests.map(req => (
              <RequestCard
                key={req.id}
                request={req}
                category={activeCategory}
                onViewResult={() => openRequestViewer(req)}
                showResult
              />
            ))
          )}
        </TabsContent>

        {/* ════════════════════════════════════════════ */}
        {/* TAB: COMPARATIVO (somente laboratório)      */}
        {/* ════════════════════════════════════════════ */}
        {activeCategory === "laboratorio" && (
          <TabsContent value="comparativo" className="mt-4">
            <LabComparativeView
              requests={completedRequests}
              patientName={formPatientName}
              patientId={formPatientId}
              allRequests={requests.filter(r => r.status === "completed" && r.category === "laboratorio")}
            />
          </TabsContent>
        )}
      </Tabs>
      </>
      )}

      {/* ── Result Dialog (read-only for physicians) ── */}
      <Dialog open={!!viewingRequest} onOpenChange={() => { setViewingRequest(null); setResultText(""); setResultFiles([]); setPreviewHtml(null); }}>
        <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              {viewingRequest?.status === "completed" ? "Visualizar Resultado" : "Requisição Solicitada"}
            </DialogTitle>
            <DialogDescription>
              {viewingRequest?.patient_name} — {CATEGORIES[activeCategory].shortLabel}
            </DialogDescription>
          </DialogHeader>
          {viewingRequest && (
            <div className="space-y-4">
              {/* Pré-visualização — mesmo HTML do documento impresso (fonte única) */}
              {previewLoading ? (
                <div className="flex items-center justify-center py-8 text-muted-foreground gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="text-sm">Carregando documento...</span>
                </div>
              ) : previewHtml ? (
                <iframe
                  srcDoc={previewHtml}
                  title="Pré-visualização da requisição"
                  className="w-full rounded-md border border-border/50"
                  style={{ height: "600px", background: "#fff" }}
                  sandbox="allow-same-origin"
                />
              ) : (
                <PrintableRequisitionGuide
                  request={viewingRequest as any}
                  sectorLabel={(s) => getSectorLabel(s)}
                />
              )}

              {/* Parecer: respostas dadas no sistema (uma por especialidade). A
                  resposta escrita a mao na guia continua valendo. */}
              {viewingRequest.category === "parecer" ? (() => {
                const respostas = Object.values(respostasDoPedido(viewingRequest.result_data));
                return respostas.length > 0 ? (
                  <div className="space-y-2">
                    {respostas.map((r) => (
                      <div key={r.especialidade + r.em} className="p-3 rounded-lg border border-border/50">
                        <div className="text-xs text-muted-foreground">{r.especialidade} — {autoriaResposta(r)}</div>
                        <div className="text-sm whitespace-pre-wrap mt-1">{r.texto}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 rounded-lg border border-border/50 bg-muted/20 text-center">
                    <Clock className="h-8 w-8 mx-auto mb-2 text-muted-foreground/50" />
                    <p className="text-sm text-muted-foreground">Sem resposta no sistema ainda</p>
                    <p className="text-xs text-muted-foreground/60 mt-1">O especialista responde pela fila de pareceres ou à mão na guia impressa.</p>
                  </div>
                );
              })() : viewingRequest.status === "completed" ? (
                <ExamResultInput
                  resultText={resultText}
                  onResultTextChange={() => {}}
                  resultFiles={resultFiles}
                  onResultFilesChange={() => {}}
                  readOnly={true}
                  requestId={viewingRequest.id}
                  hospitalUnitId={unitId}
                />
              ) : (
                <div className="p-4 rounded-lg border border-border/50 bg-muted/20 text-center">
                  <Clock className="h-8 w-8 mx-auto mb-2 text-muted-foreground/50" />
                  <p className="text-sm text-muted-foreground">Aguardando resultado do setor responsável</p>
                  <p className="text-xs text-muted-foreground/60 mt-1">O resultado será importado pelo setor de {activeCategory === "laboratorio" ? "laboratório" : activeCategory === "imagem" ? "imagem" : "parecer"}</p>
                </div>
              )}

              {viewingRequest.completed_at && (
                <p className="text-xs text-muted-foreground">
                  Concluído em {format(new Date(viewingRequest.completed_at), "dd/MM/yyyy HH:mm", { locale: ptBR })} por {viewingRequest.completed_by || "—"}
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              className="gap-2 text-xs mr-auto"
              onClick={() => printRequisitionGuideWithGasometriaPrompt(viewingRequest, (s) => getSectorLabel(s))}
            >
              <Printer className="h-3.5 w-3.5" /> Imprimir Guia
            </Button>
            {(() => {
              // 2a via direta do documento gravado no envio (sem reabrir o formulario).
              const snap = (viewingRequest as { document_payload?: { kind?: string; data?: Record<string, unknown> } } | null)?.document_payload;
              if (snap?.kind === "aih" && snap.data) {
                return (
                  <Button size="sm" className="gap-2 text-xs" onClick={() => imprimirSegundaViaAih(snap.data as Record<string, unknown>)}>
                    <Printer className="h-3.5 w-3.5" /> Imprimir 2ª via da AIH
                  </Button>
                );
              }
              if (snap?.kind === "regulacao_externa" && snap.data) {
                const dados = snap.data as unknown as RegulacaoExternaData & { docCode?: string; emissao?: string };
                return (
                  <Button size="sm" className="gap-2 text-xs" onClick={() => { void printRegulacaoExterna(dados, { docCode: dados.docCode || "REQ-REG", emissao: dados.emissao || "" }); }}>
                    <Printer className="h-3.5 w-3.5" /> Imprimir 2ª via do pacote
                  </Button>
                );
              }
              return null;
            })()}
            <Button variant="outline" onClick={() => setViewingRequest(null)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Hemocomponentes — diálogo padrão Socorrão I */}
      <HemocomponentRequestDialog
        open={hemoDialogOpen}
        onOpenChange={(v) => { setHemoDialogOpen(v); if (!v) fetchRequests(); }}
        patientId={asUuidOrNull(formPatientId)}
        patientName={formPatientName}
        patientBed={formPatientBed}
        patientSector={formPatientSector}
      />

      {/* Cultura — diálogo otimizado microbiológico */}
      <CultureRequestDialog
        open={cultureDialogOpen}
        onOpenChange={setCultureDialogOpen}
        patientId={asUuidOrNull(formPatientId)}
        patientName={formPatientName}
        patientBed={formPatientBed}
        patientSector={formPatientSector}
        onSaved={() => { void fetchRequests(); }}
      />

      {/* SAT — Soro Antitetânico / IGHAT */}
      <SatRequestDialog
        open={satDialogOpen}
        onOpenChange={setSatDialogOpen}
        patientId={formPatientId}
        patientName={formPatientName}
        patientBed={formPatientBed}
        patientSector={formPatientSector}
      />

      {/* AIH de Regulação — distinto da AIH de internação */}
      <AihFormDialog
        open={aihRegulacaoOpen}
        onOpenChange={(o) => { setAihRegulacaoOpen(o); if (!o) setRegulacaoType(null); }}
        patientId={formPatientId || ""}
        patientName={formPatientName}
        origin="regulacao"
        regulacaoType={regulacaoType ?? undefined}
        onSaved={() => { void fetchRequests(); }}
      />

      {/* C1b/ARS-05: regulacao externa — fluxo guiado de 8 etapas */}
      {regExterna && (
        <RegulacaoExternaWizard
          open={regExterna != null}
          onOpenChange={(o) => { if (!o) { setRegExterna(null); setRegulacaoType(null); } }}
          tipo={regExterna}
          patientId={asUuidOrNull(formPatientId)}
          patientName={formPatientName}
          onSaved={() => { void fetchRequests(); }}
        />
      )}

      {/* OPME — Registro de Órtese, Prótese e Material Especial */}
      <OPMEDialog
        open={opmeOpen}
        onOpenChange={setOpmeOpen}
        patientId={formPatientId}
        patientName={formPatientName}
        patientBed={formPatientBed}
        patientSector={formPatientSector}
      />
      {/* ── Etapa 3 — Popup de bloqueio: exame de alta complexidade (APAC) ── */}
      <Dialog open={apacBlock.open} onOpenChange={(o) => !o && setApacBlock({ open: false, examName: "", label: "" })}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-warning-soft">
              <ShieldAlert className="h-6 w-6 text-warning-on-soft" />
            </div>
            <DialogTitle className="text-center text-base">
              Exame de alta complexidade
            </DialogTitle>
            <DialogDescription className="text-center">
              <span className="font-medium text-foreground">{apacBlock.examName}</span>
              {" "}é um exame de <span className="font-medium text-warning-on-soft">{apacBlock.label}</span> e deve ser solicitado pelo <span className="font-medium text-foreground">fluxo de Procedimento (APAC)</span>, não como requisição comum.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-lg bg-muted/50 border border-border/60 p-3 text-xs text-muted-foreground leading-relaxed">
            O preenchimento correto garante o faturamento adequado pelo SUS. Recomendamos seguir pelo fluxo APAC, onde este exame já estará pré-selecionado para você.
          </div>

          {/* Saída de exceção — exige justificativa */}
          <details className="group">
            <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground transition-colors list-none flex items-center gap-2">
              <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" />
              Preciso continuar como requisição comum (exceção)
            </summary>
            <div className="mt-3 space-y-3 pl-1">
              <div>
                <Label className="text-xs text-muted-foreground">Motivo da exceção</Label>
                <Select value={apacOverrideReason} onValueChange={setApacOverrideReason}>
                  <SelectTrigger className="h-9 mt-1 text-xs">
                    <SelectValue placeholder="Selecione um motivo..." />
                  </SelectTrigger>
                  <SelectContent>
                    {APAC_OVERRIDE_REASONS.map(r => (
                      <SelectItem key={r} value={r} className="text-xs">{r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Textarea
                placeholder="Complemento (opcional, mas recomendado para análise da gestão)..."
                value={apacOverrideNote}
                onChange={e => setApacOverrideNote(e.target.value)}
                className="text-xs min-h-[60px]"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={confirmApacOverride}
                className="w-full border-warning-border text-warning-on-soft hover:bg-warning-soft"
              >
                Continuar como comum (registrar exceção)
              </Button>
            </div>
          </details>

          <DialogFooter className="sm:flex-col sm:space-x-0 gap-2">
            <Button onClick={goToApacFlow} className="w-full">
              Ir para o fluxo correto (APAC)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

        </div>
        {/* Patient Cockpit — fixed right sidebar */}
        <PatientCockpit patient={cockpitPatient} className="print:hidden" />
      </div>

      {/* Validacao obrigatoria para TC. Precisa ficar DENTRO deste componente:
          tcValidationOpen, setTcValidationOpen e handleSubmitRequest sao
          declarados aqui. Ja esteve no ApacEmbeddedForm e depois no
          LabComparativeView — em ambos os nomes nao resolviam, o que deixava
          o botao "Validar e Solicitar" sem efeito e quebrava a aba Comparativo. */}
      <PasswordConfirmDialog
        open={tcValidationOpen}
        onOpenChange={setTcValidationOpen}
        title="Validar e Solicitar — TC"
        description="Solicitações de TC requerem confirmação de identidade. Após confirmar, a solicitação será enviada automaticamente."
        actionLabel="Confirmar e Solicitar"
        onConfirmed={async () => {
          setTcValidationOpen(false);
          await handleSubmitRequest();
        }}
      />

      {/* Assinatura digital para todas as requisições */}
      <PasswordConfirmDialog
        open={reqValidationOpen}
        onOpenChange={setReqValidationOpen}
        title="Confirmar Solicitação"
        description="Confirme sua identidade para enviar a requisição."
        actionLabel="Confirmar e Solicitar"
        onConfirmed={async () => {
          setReqValidationOpen(false);
          await handleSubmitRequest();
        }}
      />

      {/* Gate suave de laboratorio reiterado (< 48h, setor nao-critico). Ao
          prosseguir, cai no MESMO fluxo de assinatura (reqValidationOpen) que o
          botao Solicitar ja usava. Nada e persistido. */}
      <LabReorderWarningDialog
        open={labReorderWarningOpen}
        onOpenChange={setLabReorderWarningOpen}
        count={recentLabRequests.length}
        lastRequestedAt={lastRecentLabAt}
        onConfirm={() => setReqValidationOpen(true)}
      />

    </div>
  );
};

// ── APAC Embedded Form ──
// Codigos e nomes CONFERIDOS contra o SIGTAP competencia 202609 (tabela
// sigtap_procedimentos, 11/12/2026), grafados exatamente como no SIGTAP.
// A lista anterior tinha codigos de outra competencia ou inexistentes e varios
// apontavam para o procedimento ERRADO (ex.: "pneumonia" com o codigo de IAM,
// "TC torax" com o de TC abdome superior) — risco de glosa e de laudo errado.
// Itens sem equivalente direto no SIGTAP (sepse, ITU, IRA, celulite, erisipela,
// epilepsia, abdome agudo) sairam da lista: a escolha do codigo nesses casos e
// decisao do medico/faturamento e continua possivel pela busca no catalogo.
const APAC_PROCEDURES: Array<{ code: string; name: string; category: string; instrumento: "APAC" | "AIH" }> = [
  { code: "02.06.01.007-9", name: "TOMOGRAFIA COMPUTADORIZADA DO CRANIO", category: "TC", instrumento: "APAC" },
  { code: "02.06.01.004-4", name: "TOMOGRAFIA COMPUTADORIZADA DE FACE / SEIOS DA FACE / ARTICULACOES TEMPORO-MANDIBULARES", category: "TC", instrumento: "APAC" },
  { code: "02.06.01.006-0", name: "TOMOGRAFIA COMPUTADORIZADA DE SELA TURCICA", category: "TC", instrumento: "APAC" },
  { code: "02.06.01.005-2", name: "TOMOGRAFIA COMPUTADORIZADA DO PESCOCO", category: "TC", instrumento: "APAC" },
  { code: "02.06.02.003-1", name: "TOMOGRAFIA COMPUTADORIZADA DE TORAX", category: "TC", instrumento: "APAC" },
  { code: "02.06.03.001-0", name: "TOMOGRAFIA COMPUTADORIZADA DE ABDOMEN SUPERIOR", category: "TC", instrumento: "APAC" },
  { code: "02.06.03.003-7", name: "TOMOGRAFIA COMPUTADORIZADA DE PELVE / BACIA / ABDOMEN INFERIOR", category: "TC", instrumento: "APAC" },
  { code: "02.06.01.001-0", name: "TOMOGRAFIA COMPUTADORIZADA DE COLUNA CERVICAL C/ OU S/ CONTRASTE", category: "TC", instrumento: "APAC" },
  { code: "02.06.01.003-6", name: "TOMOGRAFIA COMPUTADORIZADA DE COLUNA TORACICA C/ OU S/ CONTRASTE", category: "TC", instrumento: "APAC" },
  { code: "02.06.01.002-8", name: "TOMOGRAFIA COMPUTADORIZADA DE COLUNA LOMBO-SACRA C/ OU S/ CONTRASTE", category: "TC", instrumento: "APAC" },
  { code: "02.06.02.001-5", name: "TOMOGRAFIA COMPUTADORIZADA DE ARTICULACOES DE MEMBRO SUPERIOR", category: "TC", instrumento: "APAC" },
  { code: "02.06.03.002-9", name: "TOMOGRAFIA COMPUTADORIZADA DE ARTICULACOES DE MEMBRO INFERIOR", category: "TC", instrumento: "APAC" },
  { code: "02.06.02.002-3", name: "TOMOGRAFIA COMPUTADORIZADA DE SEGMENTOS APENDICULARES - (BRACO, ANTEBRAÇO, MÃO, COXA, PERNA, PÉ)", category: "TC", instrumento: "APAC" },
  { code: "02.06.03.004-5", name: "CONTRASTE PARA TOMOGRAFIA COMPUTADORIZADA", category: "TC", instrumento: "APAC" },
  { code: "02.07.01.006-4", name: "RESSONANCIA MAGNETICA DE CRANIO", category: "RM", instrumento: "APAC" },
  { code: "02.07.01.001-3", name: "ANGIORESSONANCIA CEREBRAL", category: "RM", instrumento: "APAC" },
  { code: "02.07.01.007-2", name: "RESSONANCIA MAGNETICA DE SELA TURCICA", category: "RM", instrumento: "APAC" },
  { code: "02.07.01.003-0", name: "RESSONANCIA MAGNETICA DE COLUNA CERVICAL/PESCOÇO", category: "RM", instrumento: "APAC" },
  { code: "02.07.01.005-6", name: "RESSONANCIA MAGNETICA DE COLUNA TORACICA", category: "RM", instrumento: "APAC" },
  { code: "02.07.01.004-8", name: "RESSONANCIA MAGNETICA DE COLUNA LOMBO-SACRA", category: "RM", instrumento: "APAC" },
  { code: "02.07.02.003-5", name: "RESSONANCIA MAGNETICA DE TORAX", category: "RM", instrumento: "APAC" },
  { code: "02.07.02.001-9", name: "RESSONANCIA MAGNETICA DE CORACAO / AORTA C/ CINE", category: "RM", instrumento: "APAC" },
  { code: "02.07.03.001-4", name: "RESSONANCIA MAGNETICA DE ABDOMEN SUPERIOR", category: "RM", instrumento: "APAC" },
  { code: "02.07.03.002-2", name: "RESSONANCIA MAGNETICA DE BACIA / PELVE / ABDOMEN INFERIOR", category: "RM", instrumento: "APAC" },
  { code: "02.07.03.004-9", name: "RESSONANCIA MAGNETICA DE VIAS BILIARES/COLANGIORRESSONANCIA", category: "RM", instrumento: "APAC" },
  { code: "02.07.02.002-7", name: "RESSONANCIA MAGNETICA DE MEMBRO SUPERIOR (UNILATERAL)", category: "RM", instrumento: "APAC" },
  { code: "02.07.03.003-0", name: "RESSONANCIA MAGNETICA DE MEMBRO INFERIOR (UNILATERAL)", category: "RM", instrumento: "APAC" },
  { code: "02.06.03.005-3", name: "CONTRASTE PARA RESSONÂNCIA MAGNÉTICA", category: "RM", instrumento: "APAC" },
  { code: "02.05.01.004-0", name: "ULTRASSONOGRAFIA DOPPLER COLORIDO DE VASOS", category: "DOPPLER", instrumento: "APAC" },
  { code: "02.05.01.003-2", name: "ECOCARDIOGRAFIA TRANSTORACICA", category: "USG", instrumento: "APAC" },
  { code: "02.05.02.004-6", name: "ULTRASSONOGRAFIA DE ABDOMEN TOTAL", category: "USG", instrumento: "APAC" },
  { code: "02.05.02.003-8", name: "ULTRASSONOGRAFIA DE ABDÔMEN SUPERIOR", category: "USG", instrumento: "APAC" },
  { code: "02.05.02.005-4", name: "ULTRASSONOGRAFIA DE APARELHO URINÁRIO", category: "USG", instrumento: "APAC" },
  { code: "02.05.02.013-5", name: "ULTRASSONOGRAFIA DE TORAX (EXTRACARDIACA)", category: "USG", instrumento: "APAC" },
  { code: "02.05.02.016-0", name: "ULTRASSONOGRAFIA PELVICA (GINECOLOGICA)", category: "USG", instrumento: "APAC" },
  { code: "02.05.02.012-7", name: "ULTRASSONOGRAFIA DE TIREOIDE", category: "USG", instrumento: "APAC" },
];

// Acesso rapido — codigos e nomes CONFERIDOS contra o SIGTAP competencia 202609
// (tabela sigtap_procedimentos). Antes a lista estava com codigos de uma
// competencia antiga: varios apontavam para o procedimento ERRADO (ex.: "TC
// Torax" usava 02.06.03.001-0, que hoje e "TC Abdome Superior"; "TC Abdome
// Total"/"TC Pelve" usavam os codigos de CONTRASTE PARA TC/RM) — risco de glosa.
// Os atalhos de AngioTC e "Abdome Total" foram removidos: o SIGTAP nao tem
// codigo de angioTC nem de abdome total (entram na Etapa 2 como exame + contraste).
// Nomes grafados exatamente como no SIGTAP para o laudo bater com o faturamento.
const APAC_QUICK_ACCESS: Array<{ code: string; label: string; name: string; category: string }> = [
  { code: "02.06.01.007-9", label: "TC Crânio",         name: "TOMOGRAFIA COMPUTADORIZADA DO CRANIO", category: "TC" },
  { code: "02.06.02.003-1", label: "TC Tórax",          name: "TOMOGRAFIA COMPUTADORIZADA DE TORAX", category: "TC" },
  { code: "02.06.03.001-0", label: "TC Abdome Sup.",    name: "TOMOGRAFIA COMPUTADORIZADA DE ABDOMEN SUPERIOR", category: "TC" },
  { code: "02.06.03.003-7", label: "TC Pelve/Abd Inf.", name: "TOMOGRAFIA COMPUTADORIZADA DE PELVE / BACIA / ABDOMEN INFERIOR", category: "TC" },
  { code: "02.06.01.005-2", label: "TC Pescoço",        name: "TOMOGRAFIA COMPUTADORIZADA DO PESCOCO", category: "TC" },
  { code: "02.06.01.004-4", label: "TC Face/Seios",     name: "TOMOGRAFIA COMPUTADORIZADA DE FACE / SEIOS DA FACE / ARTICULACOES TEMPORO-MANDIBULARES", category: "TC" },
];


// Procedimentos AIH (SIGTAP 03.xx / 04.xx) — instrumento AIH. Mesma conferencia da lista APAC acima.
const AIH_PROCEDURES_SIGTAP: Array<{ code: string; name: string; category: string; instrumento: "APAC" | "AIH" }> = [
  { code: "03.03.14.015-1", name: "TRATAMENTO DE PNEUMONIAS OU INFLUENZA (GRIPE)", category: "CLÍNICA", instrumento: "AIH" },
  { code: "03.03.04.014-9", name: "TRATAMENTO DE ACIDENTE VASCULAR CEREBRAL - AVC (ISQUEMICO OU HEMORRAGICO AGUDO)", category: "CLÍNICA", instrumento: "AIH" },
  { code: "03.03.06.021-2", name: "TRATAMENTO DE INSUFICIENCIA CARDIACA", category: "CLÍNICA", instrumento: "AIH" },
  { code: "03.03.06.019-0", name: "TRATAMENTO DE INFARTO AGUDO DO MIOCÁRDIO", category: "CLÍNICA", instrumento: "AIH" },
  { code: "03.03.06.028-0", name: "TRATAMENTO DE SINDROME CORONARIANA AGUDA", category: "CLÍNICA", instrumento: "AIH" },
  { code: "03.03.06.010-7", name: "TRATAMENTO DE CRISE HIPERTENSIVA", category: "CLÍNICA", instrumento: "AIH" },
  { code: "03.03.06.013-1", name: "TRATAMENTO DE EDEMA AGUDO DE PULMÃO", category: "CLÍNICA", instrumento: "AIH" },
  { code: "03.03.06.014-0", name: "TRATAMENTO DE EMBOLIA PULMONAR", category: "CLÍNICA", instrumento: "AIH" },
  { code: "03.03.03.003-8", name: "TRATAMENTO DE DIABETES MELLITUS", category: "CLÍNICA", instrumento: "AIH" },
  { code: "03.03.14.004-6", name: "TRATAMENTO DAS DOENCAS CRONICAS DAS VIAS AEREAS INFERIORES", category: "CLÍNICA", instrumento: "AIH" },
  { code: "04.07.02.003-9", name: "APENDICECTOMIA", category: "CIRÚRGICA", instrumento: "AIH" },
  { code: "04.07.03.002-6", name: "COLECISTECTOMIA", category: "CIRÚRGICA", instrumento: "AIH" },
  { code: "04.07.03.003-4", name: "COLECISTECTOMIA VIDEOLAPAROSCÓPICA", category: "CIRÚRGICA", instrumento: "AIH" },
  { code: "04.07.04.010-2", name: "HERNIOPLASTIA INGUINAL / CRURAL (UNILATERAL)", category: "CIRÚRGICA", instrumento: "AIH" },
  { code: "04.07.04.016-1", name: "LAPAROTOMIA EXPLORADORA", category: "CIRÚRGICA", instrumento: "AIH" },
  { code: "04.04.01.037-7", name: "TRAQUEOSTOMIA", category: "CIRÚRGICA", instrumento: "AIH" },
  { code: "04.12.04.016-6", name: "TORACOSTOMIA COM DRENAGEM PLEURAL FECHADA", category: "CIRÚRGICA", instrumento: "AIH" },
  { code: "04.08.05.048-9", name: "TRATAMENTO CIRURGICO DE FRATURA / LESAO FISARIA PROXIMAL (COLO) DO FEMUR (SINTESE)", category: "CIRÚRGICA", instrumento: "AIH" },
  { code: "04.08.05.057-8", name: "TRATAMENTO CIRÚRGICO DE FRATURA DO TORNOZELO UNIMALEOLAR", category: "CIRÚRGICA", instrumento: "AIH" },
  { code: "04.08.05.049-7", name: "TRATAMENTO CIRÚRGICO DE FRATURA BIMALEOLAR / TRIMALEOLAR / DA FRATURA-LUXAÇÃO DO TORNOZELO", category: "CIRÚRGICA", instrumento: "AIH" },
];

// Lista unificada SIGTAP (APAC + AIH)
const SIGTAP_PROCEDURES = [...APAC_PROCEDURES, ...AIH_PROCEDURES_SIGTAP];

// Deriva instrumento pelo código SIGTAP ou por campo explícito
function getInstrumento(code: string): "APAC" | "AIH" | null {
  if (!code || !code.trim()) return null;
  const proc = SIGTAP_PROCEDURES.find(p => p.code === code);
  if (proc) return proc.instrumento;
  // Heurística: código começa com 02. → APAC; 03./04. → AIH
  if (code.startsWith("02.")) return "APAC";
  if (code.startsWith("03.") || code.startsWith("04.")) return "AIH";
  return null; // custom sem padrão conhecido → SEM CÓDIGO
}

const APAC_INSTITUTION = {
  name: "HOSPITAL MUNICIPAL DJALMA MARQUES",
  cnes: "2308762",
};

// ── Builder do HTML do Laudo APAC para impressão isolada (janela própria) ──
// Mantém o layout SUS oficial (5 colunas, faixas escuras, página A4 única) e
// é totalmente independente da UI da página — evita que outros painéis
// vazem para o PDF.
/** 2a via do Laudo AIH direto do snapshot (historico e "Ver detalhes"). */
function imprimirSegundaViaAih(snapshotData: Record<string, unknown>) {
  if (!printAihSegundaVia(snapshotData)) {
    toast.error("O navegador bloqueou a janela de impressão", { description: "Permita pop-ups para este site e tente de novo." });
  }
}

function buildApacHtml(input: {
  institution: { name: string; cnes: string };
  patient: {
    name: string; record: string; cpf: string; cns: string; dob: string;
    sex: string; motherName: string; phone: string; address: string;
    city: string; uf: string;
  };
  procedures: Array<{ code: string; name: string; qty: number }>;
  diagnosis: string;
  cidPrimary: string;
  cidSecondary: string;
  cidAssociated: string;
  observations: string;
  doctor: { name: string; cpf: string; crm: string };
  today: string;
}): string {
  const esc = (s: string) =>
    String(s ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const up = (s: string) => esc((s || "").toUpperCase());
  const dobFmt = (() => {
    if (!input.patient.dob) return "";
    try { return format(new Date(input.patient.dob + "T12:00:00"), "dd/MM/yyyy"); }
    catch { return ""; }
  })();
  const sexFmt = input.patient.sex === "M" ? "Masculino" : input.patient.sex === "F" ? "Feminino" : "";
  const main = input.procedures[0];
  const secRows = [1, 2, 3, 4, 5].map((idx) => {
    const proc = input.procedures[idx];
    const fn = 18 + (idx - 1) * 3;
    return `<tr>
      <td><span class="lbl">${fn} — Código</span><div class="val-mono">${esc(proc?.code || "")}</div></td>
      <td colspan="3"><span class="lbl">${fn + 1} — Nome do Procedimento</span><div class="val">${esc(proc?.name || "")}</div></td>
      <td><span class="lbl">${fn + 2} — Qtde.</span><div class="val" style="text-align:center">${esc(String(proc?.qty || ""))}</div></td>
    </tr>`;
  }).join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>Laudo APAC</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  html, body { margin: 0; padding: 0; }
  body { -webkit-print-color-adjust: exact; print-color-adjust: exact; font-family: Arial, Helvetica, sans-serif; color: #000; }
  .apac-root { width: 186mm; height: 273mm; box-sizing: border-box; display: flex; flex-direction: column; margin: 0 auto; }
  .apac-root * { box-sizing: border-box; }
  .apac-doc-header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 3px; }
  .apac-doc-header .apac-sus { font-size: 6.5pt; margin: 0; color: #333; }
  .apac-doc-header .apac-title { font-size: 9pt; font-weight: 700; margin: 2px 0 0 0; letter-spacing: 0.3px; }
  .apac-form { width: 100%; border-collapse: collapse; table-layout: fixed; flex: 1; }
  .apac-form col.c1, .apac-form col.c2, .apac-form col.c3 { width: 22%; }
  .apac-form col.c4, .apac-form col.c5 { width: 17%; }
  .apac-form td, .apac-form th { border: 0.5pt solid #000; padding: 2px 4px; vertical-align: top; font-size: 8pt; line-height: 1.2; }
  .apac-form .sec { background: #1e293b; color: #fff; font-weight: 700; font-size: 7.5pt; padding: 2.5px 4px; text-transform: uppercase; letter-spacing: 0.3px; text-align: center; }
  .apac-form .lbl { font-size: 6.5pt; color: #555; display: block; line-height: 1.1; margin-bottom: 0.5px; white-space: nowrap; }
  .apac-form .val { font-size: 8.5pt; font-weight: 500; min-height: 11px; line-height: 1.2; }
  .apac-form .val-mono { font-family: 'Courier New', monospace; font-size: 8.5pt; font-weight: 600; min-height: 11px; line-height: 1.2; }
  .apac-form .obs-space { min-height: 95px; white-space: pre-wrap; font-size: 8pt; font-weight: 400; line-height: 1.25; }
  .apac-form .sig-space { height: 12px; }
  .apac-form .sig-space-sm { height: 9px; }
</style></head><body>
<div class="apac-root">
  <div class="apac-doc-header">
    <p class="apac-sus">SISTEMA ÚNICO DE SAÚDE — SUS &nbsp;·&nbsp; MINISTÉRIO DA SAÚDE</p>
    <p class="apac-title">LAUDO PARA SOLICITAÇÃO / AUTORIZAÇÃO DE PROCEDIMENTO AMBULATORIAL</p>
  </div>
  <table class="apac-form">
    <colgroup><col class="c1"/><col class="c2"/><col class="c3"/><col class="c4"/><col class="c5"/></colgroup>
    <tbody>
      <tr><td colspan="5" class="sec">Identificação do Estabelecimento de Saúde (Solicitante)</td></tr>
      <tr>
        <td colspan="4"><span class="lbl">1 — Nome do Estabelecimento</span><div class="val">${esc(input.institution.name)}</div></td>
        <td><span class="lbl">2 — CNES</span><div class="val-mono" style="font-size:9pt">${esc(input.institution.cnes)}</div></td>
      </tr>
      <tr><td colspan="5" class="sec">Identificação do Paciente</td></tr>
      <tr>
        <td colspan="3"><span class="lbl">3 — Nome do Paciente</span><div class="val">${up(input.patient.name)}</div></td>
        <td colspan="2"><span class="lbl">4 — Nº do Prontuário</span><div class="val">${esc(input.patient.record)}</div></td>
      </tr>
      <tr>
        <td><span class="lbl">5a — CPF</span><div class="val-mono">${esc(input.patient.cpf)}</div></td>
        <td><span class="lbl">5 — CNS</span><div class="val">${esc(input.patient.cns)}</div></td>
        <td><span class="lbl">6 — Data de Nascimento</span><div class="val">${esc(dobFmt)}</div></td>
        <td colspan="2"><span class="lbl">7 — Sexo</span><div class="val">${esc(sexFmt)}</div></td>
      </tr>
      <tr>
        <td colspan="3"><span class="lbl">8 — Nome da Mãe ou Responsável</span><div class="val">${up(input.patient.motherName)}</div></td>
        <td colspan="2"><span class="lbl">9 — Telefone de Contato</span><div class="val">${esc(input.patient.phone)}</div></td>
      </tr>
      <tr>
        <td colspan="2"><span class="lbl">10 — Endereço (Rua, Nº)</span><div class="val">${up(input.patient.address)}</div></td>
        <td><span class="lbl">11 — Município</span><div class="val">${up(input.patient.city)}</div></td>
        <td><span class="lbl">13 — UF</span><div class="val">${esc(input.patient.uf)}</div></td>
        <td><span class="lbl">14 — CEP</span><div class="val"></div></td>
      </tr>
      <tr><td colspan="5" class="sec">Procedimento(s) Solicitado(s)</td></tr>
      <tr>
        <td><span class="lbl">15 — Cód. Proc. Principal</span><div class="val-mono">${esc(main?.code || "")}</div></td>
        <td colspan="3"><span class="lbl">16 — Nome do Procedimento Principal</span><div class="val">${esc(main?.name || "")}</div></td>
        <td><span class="lbl">17 — Qtde.</span><div class="val" style="text-align:center">${esc(String(main?.qty || ""))}</div></td>
      </tr>
      <tr><td colspan="5" class="sec">Procedimento(s) Secundário(s)</td></tr>
      ${secRows}
      <tr><td colspan="5" class="sec">Justificativa do(s) Procedimento(s) Solicitado(s)</td></tr>
      <tr>
        <td colspan="2"><span class="lbl">33 — Diagnóstico Inicial</span><div class="val">${up(input.diagnosis)}</div></td>
        <td><span class="lbl">34 — CID-10 Principal</span><div class="val-mono">${up(input.cidPrimary)}</div></td>
        <td><span class="lbl">35 — CID-10 Secundário</span><div class="val-mono">${up(input.cidSecondary)}</div></td>
        <td><span class="lbl">36 — CID-10 Causas Assoc.</span><div class="val-mono">${up(input.cidAssociated)}</div></td>
      </tr>
      <tr>
        <td colspan="5"><span class="lbl">37 — Observações</span><div class="obs-space">${esc(input.observations)}</div></td>
      </tr>
      <tr><td colspan="5" class="sec">Solicitação</td></tr>
      <tr>
        <td colspan="2"><span class="lbl">38 — Nome do Profissional Solicitante</span><div class="val">${up(input.doctor.name)}</div></td>
        <td><span class="lbl">39 — Data da Solicitação</span><div class="val">${esc(input.today)}</div></td>
        <td><span class="lbl">40 — Doc. (X) CPF ( ) CNS</span><div class="val-mono">${esc(input.doctor.cpf)}</div></td>
        <td><span class="lbl">42 — Assinatura / Carimbo</span><div class="sig-space"></div></td>
      </tr>
      <tr>
        <td colspan="5"><span class="lbl">41 — Nº do Documento / CRM</span><div class="val-mono">${esc(input.doctor.cpf)} ${input.doctor.crm ? `· CRM: ${esc(input.doctor.crm)}` : ""}</div></td>
      </tr>
      <tr><td colspan="5" class="sec">Autorização (Preenchimento pelo Autorizador)</td></tr>
      <tr>
        <td colspan="2"><span class="lbl">43 — Nome do Profissional Autorizador</span><div class="sig-space-sm"></div></td>
        <td><span class="lbl">44 — Cód. Órgão Emissor</span><div class="sig-space-sm"></div></td>
        <td><span class="lbl">45 — Doc. ( ) CPF ( ) CNS</span><div class="sig-space-sm"></div></td>
        <td><span class="lbl">49 — Nº da Autorização (APAC)</span><div class="sig-space-sm"></div></td>
      </tr>
      <tr>
        <td><span class="lbl">46 — Nº do Documento</span><div class="sig-space-sm"></div></td>
        <td colspan="2"><span class="lbl">47 — Data da Autorização</span><div class="sig-space-sm"></div></td>
        <td colspan="2"><span class="lbl">48 — Assinatura e Carimbo (Autorizador)</span><div class="sig-space"></div></td>
      </tr>
    </tbody>
  </table>
</div>
<script>window.onload = function(){ setTimeout(function(){ window.print(); }, 350); };</script>
</body></html>`;
}

/**
 * Modal "Como deseja imprimir?" — Guia (comum) x documento formal do
 * hospital (APAC, impresso de hemocomponente, impresso de SAT...).
 *
 * Usado no botão de impressão da aba "Solicitados". Sempre pergunta (sem
 * memória de sessão), igual ao padrão já usado para gasometria em Lab.
 */
type ImagingPrintChoice = "guia" | "apac" | "cancel";

function askGuideOrApac(examLabel: string, formalLabel: string = "Imprimir APAC"): Promise<ImagingPrintChoice> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    const cleanup = () => {
      try { root.unmount(); } catch { /* noop */ }
      try { host.remove(); } catch { /* noop */ }
    };
    const finish = (choice: ImagingPrintChoice) => { cleanup(); resolve(choice); };

    const overlayStyle: React.CSSProperties = {
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)",
      display: "flex", alignItems: "center", justifyContent: "center",
      zIndex: 9999, padding: 16,
    };
    const cardStyle: React.CSSProperties = {
      background: "hsl(var(--background, 0 0% 100%))",
      color: "hsl(var(--foreground, 222 47% 11%))",
      borderRadius: 12, maxWidth: 440, width: "100%",
      boxShadow: "0 20px 60px rgba(0,0,0,0.35)",
      padding: "20px 22px 16px",
      fontFamily: "ui-sans-serif, system-ui, -apple-system, sans-serif",
      border: "1px solid hsl(var(--border, 214 32% 91%))",
    };
    const titleStyle: React.CSSProperties = { fontSize: 16, fontWeight: 700, margin: 0, marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.3 };
    const bodyStyle: React.CSSProperties = { fontSize: 13.5, lineHeight: 1.5, color: "hsl(var(--muted-foreground, 215 16% 47%))", marginBottom: 14 };
    const rowStyle: React.CSSProperties = { display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" };
    const btnBase: React.CSSProperties = {
      padding: "8px 14px", borderRadius: 6, fontSize: 13, fontWeight: 600,
      cursor: "pointer", border: "1px solid transparent", textTransform: "uppercase", letterSpacing: 0.3,
    };
    const btnGhost: React.CSSProperties = {
      ...btnBase, background: "transparent",
      color: "hsl(var(--muted-foreground, 215 16% 47%))",
      border: "1px solid hsl(var(--border, 214 32% 91%))",
    };
    const btnSecondary: React.CSSProperties = {
      ...btnBase, background: "hsl(var(--secondary, 210 40% 96%))",
      color: "hsl(var(--secondary-foreground, 222 47% 11%))",
    };
    const btnPrimary: React.CSSProperties = {
      ...btnBase, background: "hsl(var(--primary, 222 47% 11%))",
      color: "hsl(var(--primary-foreground, 210 40% 98%))",
    };

    const Modal = () =>
      React.createElement(
        "div",
        { style: overlayStyle, onClick: () => finish("cancel") },
        React.createElement(
          "div",
          { style: cardStyle, onClick: (e: any) => e.stopPropagation() },
          React.createElement("h2", { style: titleStyle }, "Como imprimir?"),
          React.createElement(
            "p",
            { style: bodyStyle },
            `"${examLabel}" — escolha o documento a imprimir:`,
          ),
          React.createElement(
            "div",
            { style: rowStyle },
            React.createElement("button", { style: btnGhost, onClick: () => finish("cancel") }, "Cancelar"),
            React.createElement("button", { style: btnSecondary, onClick: () => finish("guia") }, "Imprimir Guia"),
            React.createElement("button", { style: btnPrimary, onClick: () => finish("apac") }, formalLabel),
          ),
        ),
      );

    root.render(React.createElement(Modal));
  });
}

/**
 * Busca os dados de identificação do paciente no cadastro central
 * (patient_registry) — CPF, CNS, nascimento, sexo, mãe, endereço — que a
 * ficha de Imagem não pede, mas que já existem no sistema desde o cadastro
 * do paciente. Cai em campos vazios apenas quando não há vínculo
 * (patient_registry_id nulo) ou quando o próprio cadastro está incompleto.
 */
async function fetchImagingApacPatientData(request: any): Promise<{
  record: string; cpf: string; cns: string; dob: string; sex: string;
  motherName: string; phone: string; address: string; city: string; uf: string;
  diagnosis: string; cidPrimary: string; cidSecondary: string;
}> {
  const empty = {
    record: "", cpf: "", cns: "", dob: "", sex: "",
    motherName: "", phone: "", address: "", city: "", uf: "",
    diagnosis: "", cidPrimary: "", cidSecondary: "",
  };
  // REIMPRESSÃO: a linha de solicitacoes_exame carrega `internacao_id` (NOT NULL)
  // — re-hidrata o laudo a partir DELA: cadastro do paciente, diagnóstico
  // (hipotese_diagnostica) e CID (seed nas evoluções). Não há snapshot (sem
  // coluna document_payload no newsb) nem paciente_id na linha; antes isto lia
  // `request.paciente_id` (coluna inexistente) e a reimpressão saía TODA em
  // branco (sem prontuário, CID, diagnóstico). normalizeSolicitacao expõe
  // internacao_id (e patient_id = internacao_id).
  const internacaoId = request?.internacao_id || request?.patient_id || null;
  if (!internacaoId) return empty;
  try {
    const { data: inter } = await supabase
      .from("internacoes")
      .select("paciente_id, hipotese_diagnostica, queixa_principal, paciente:pacientes(prontuario, cpf, cns, data_nascimento, sexo, nome_mae, telefone, endereco)")
      .eq("id", internacaoId)
      .maybeSingle();
    if (!inter) return empty;
    // Fallback: o embed paciente:pacientes(...) pode vir NULO (RLS no aninhado /
    // relationship) mesmo com paciente_id valido -> a reimpressao saia sem
    // prontuario/demografia. Busca direto, igual a hidratacao do formulario.
    type PacRow = { prontuario?: string | null; cpf?: string | null; cns?: string | null; data_nascimento?: string | null; sexo?: string | null; nome_mae?: string | null; telefone?: string | null; endereco?: string | null };
    const interRow = inter as { paciente_id?: string | null; paciente?: PacRow | null };
    let p: PacRow = interRow.paciente ?? {};
    if (!interRow.paciente && interRow.paciente_id) {
      const { data: pac } = await supabase
        .from("pacientes")
        .select("prontuario, cpf, cns, data_nascimento, sexo, nome_mae, telefone, endereco")
        .eq("id", interRow.paciente_id)
        .maybeSingle();
      p = (pac as PacRow | null) ?? {};
    }
    const sexoRaw = String(p.sexo || "").trim().toLowerCase();
    const sex = sexoRaw.startsWith("m") ? "M" : sexoRaw.startsWith("f") ? "F" : "";
    const diagnosis =
      cleanDiagnosisText((inter as any).hipotese_diagnostica) ||
      ((inter as any).queixa_principal || "");
    // CID (seed): evolução/admissão MAIS RECENTE com __cid_primary (só o código,
    // antes do " - descrição") — mesma fonte do formulário ao vivo.
    let cidPrimary = ""; let cidSecondary = "";
    try {
      const { data: evos } = await supabase
        .from("evolucoes").select("soap, data_hora")
        .eq("internacao_id", internacaoId)
        .order("data_hora", { ascending: false });
      const onlyCode = (v: string) => v.split(/\s[-–—]\s/)[0].trim();
      const withCid = ((evos ?? []) as { soap?: Record<string, unknown> }[])
        .map((e) => (e?.soap ?? {}) as { __cid_primary?: unknown; __cid_secondary?: unknown })
        .find((s) => typeof s.__cid_primary === "string" && !!(s.__cid_primary as string));
      if (withCid?.__cid_primary) cidPrimary = onlyCode(String(withCid.__cid_primary));
      if (withCid?.__cid_secondary) {
        const sec = withCid.__cid_secondary;
        const secStr = Array.isArray(sec) ? String((sec as unknown[])[0] ?? "") : String(sec);
        if (secStr) cidSecondary = onlyCode(secStr);
      }
    } catch { /* seed de CID silencioso */ }
    return {
      record: p.prontuario || "",
      cpf: p.cpf || "",
      cns: p.cns || "",
      dob: p.data_nascimento ? String(p.data_nascimento).slice(0, 10) : "",
      sex,
      motherName: p.nome_mae || "",
      phone: p.telefone || "",
      address: p.endereco || "",
      city: "", // MIGRAÇÃO: pacientes.endereco é campo único — sem município/UF estruturados
      uf: "",
      diagnosis,
      cidPrimary,
      cidSecondary,
    };
  } catch {
    return empty;
  }
}

/**
 * Extrai nome e CRM de "Nome — CRM 12345" (formato gravado em
 * requested_by_name pelas fichas do sistema). Sem CRM reconhecível, devolve
 * o texto inteiro como nome e CRM vazio.
 */
function splitDoctorNameCrm(requestedByName: string): { name: string; crm: string } {
  const raw = (requestedByName || "").trim();
  const match = raw.match(/^(.*?)\s*—\s*CRM\s*(.+)$/i);
  if (match) return { name: match[1].trim(), crm: match[2].trim() };
  return { name: raw, crm: "" };
}

/**
 * Monta o laudo APAC a partir de uma requisição de Procedimento.
 *
 * Prioridade 1 — document_payload.kind === "apac": snapshot real, gravado no
 * momento da solicitação (a partir de 10/08/2026). Usa os dados exatamente
 * como foram preenchidos no formulário.
 *
 * Prioridade 2 — sem snapshot (solicitações antigas, de antes deste fluxo):
 * reconstrói o possível a partir do que a linha tem — nome do paciente,
 * itens (que já trazem "Nome (código)" quando o código SIGTAP foi
 * selecionado) e dados de identificação buscados no cadastro central, igual
 * ao fallback já usado em Imagem. CID e diagnóstico ficam em branco — não
 * existe de onde vir, e não é para ser inventado.
 */
async function buildApacHtmlFromProcedimentoRequest(request: any): Promise<string> {
  const snap = (request as { document_payload?: { kind?: string; data?: Record<string, unknown> } })
    .document_payload;
  if (snap?.kind === "apac" && snap.data) {
    return buildApacHtml(snap.data as Parameters<typeof buildApacHtml>[0]);
  }
  const items: any[] = Array.isArray(request?.items) ? request.items : [];
  // Re-hidrata da internação: demografias + diagnóstico + CID (o `document_payload`
  // nunca é gravado no newsb — sem coluna — então sem isto a reimpressão saía
  // sem prontuário/CID/diagnóstico). Diagnóstico/CID vêm separados do bloco de
  // identificação do paciente.
  const { diagnosis: hydDiagnosis, cidPrimary: hydCid, cidSecondary: hydCid2, ...patientData } =
    await fetchImagingApacPatientData(request);
  const doctor = splitDoctorNameCrm(request?.requested_by_name || "");
  // Snapshot clinico gravado em resultado_dados.apac (ver registrarProcedimento):
  // tem PRIORIDADE sobre a re-hidratacao da internacao, para a 2a via reproduzir
  // o diagnostico e o CID EDITADOS pelo medico, nao os valores da internacao.
  // Solicitacoes antigas (sem snapshot) caem no comportamento anterior.
  const apacSnap = (request?.resultado_dados as {
    apac?: { diagnosis?: string; cidPrimary?: string; cidSecondary?: string; cidAssociated?: string };
  } | null | undefined)?.apac;
  return buildApacHtml({
    institution: APAC_INSTITUTION,
    patient: {
      name: request?.patient_name || "",
      ...patientData,
    },
    procedures: items.map((it) => {
      const raw = typeof it === "string" ? it : (it?.name || String(it ?? ""));
      // "Nome do Procedimento (código)" — separa quando o código foi
      // gravado embutido no nome (padrão usado antes do document_payload).
      const match = raw.match(/^(.*)\s\(([^)]+)\)\s*$/);
      return match
        ? { code: match[2], name: match[1], qty: 1 }
        : { code: "", name: raw, qty: 1 };
    }),
    diagnosis: apacSnap?.diagnosis || request?.clinical_indication || hydDiagnosis || "",
    cidPrimary: apacSnap?.cidPrimary || hydCid || "",
    cidSecondary: apacSnap?.cidSecondary || hydCid2 || "",
    cidAssociated: apacSnap?.cidAssociated || "",
    // O nome gravado ja traz "— COM CONTRASTE"; a linha do campo 37 e refeita a partir dele.
    observations: observationsWithContraste(
      request?.notes || "",
      items.map((it) => {
        const raw = typeof it === "string" ? it : (it?.name || String(it ?? ""));
        return raw.replace(/\s\([^)]+\)\s*$/, "");
      }),
    ),
    doctor: { name: doctor.name, cpf: request?.requested_by_cpf || "", crm: doctor.crm },
    today: format(new Date(), "dd/MM/yyyy"),
  });
}

/**
 * Ponto único de impressão para a aba "Solicitados" de Procedimento: mesmo
 * padrão do modal de Imagem — sempre pergunta Guia x APAC.
 */
export async function printProcedimentoRequest(
  request: any,
  sectorLabel?: (s: string | null) => string,
): Promise<void> {
  const items: any[] = Array.isArray(request?.items) ? request.items : [];
  const examLabel = items
    .map((it) => (typeof it === "string" ? it : (it?.name || "")))
    .filter(Boolean)
    .join(", ") || "procedimento";
  const choice = await askGuideOrApac(examLabel);
  if (choice === "cancel") return;
  if (choice === "apac") {
    const html = await buildApacHtmlFromProcedimentoRequest(request);
    openPrintWindow(html, "Preparando Laudo APAC…");
    return;
  }
  return printRequisitionGuideWithGasometriaPrompt(request, sectorLabel);
}

/**
 * Reconstrói os dados de SAT/IGHAT a partir da requisição (linha de
 * exam_requests). Ao contrário de Procedimento/Imagem, a ficha de SAT já
 * grava tudo que o impresso precisa direto na linha (items[0] carrega
 * ferimento, vacinação, produto, dose, via) — não depende de haver
 * document_payload para reconstruir o impresso, funciona igual em
 * solicitações antigas e novas.
 */
function buildSatDataFromRequest(request: any): SatPrintData {
  const item = (Array.isArray(request?.items) ? request.items[0] : null) || {};
  const notes: string = request?.notes || "";
  const doctorMatch = notes.match(/Médico:\s*(.*?)(?:\s*—\s*CRM\s*(.+))?$/m);
  const obsMatch = notes.match(/Obs:\s*(.*)$/ms);
  const productEntry = (Object.entries(PRODUCT_LABEL) as [Product, string][])
    .find(([, label]) => label === item.name);
  const traumaAt: string = item.trauma_at || "";
  const [traumaDate, traumaTime] = traumaAt.includes("T") ? traumaAt.split("T") : ["", ""];
  return {
    patientId: request?.patient_id || null,
    patientName: request?.patient_name || "",
    patientBed: request?.patient_bed || "",
    patientSector: request?.patient_sector || "",
    hospitalName: APAC_INSTITUTION.name,
    wound: (item.wound_class as WoundClass) || "outras",
    vac: (item.vaccination_status as VaccinationStatus) || "incompleta_ou_desconhecida",
    woundLocation: item.wound_location || "",
    traumaDate,
    traumaTime,
    woundDescription: item.wound_description || "",
    allergyHistory: item.allergy_history || "",
    product: productEntry ? productEntry[0] : "sat",
    dose: item.dose || "",
    route: item.route || "",
    doctorName: (doctorMatch?.[1] || request?.requested_by_name || "").trim(),
    doctorCrm: (doctorMatch?.[2] || "").trim(),
    observations: (obsMatch?.[1] || "").trim(),
  };
}

/**
 * Ponto único de impressão para a aba "Solicitados" de Terapêutico
 * (Hemocomponentes + SAT/IGHAT): mesmo padrão do modal de Procedimento —
 * sempre pergunta Guia x impresso interno do hospital.
 *
 * Hemocomponente depende do document_payload (kind "hemocomponente") para
 * reconstruir o impresso — a ficha coleta dados clínicos (histórico
 * transfusional, tipagem, justificativa laboratorial) que não cabem na
 * linha genérica de exam_requests. Sem snapshot (solicitações de antes da
 * fase 3b), cai na guia — não tem de onde reconstruir sem inventar dado
 * assistencial.
 */
export async function printTerapeuticoRequest(
  request: any,
  sectorLabel?: (s: string | null) => string,
): Promise<void> {
  const kind: string = request?.category || "";
  const items: any[] = Array.isArray(request?.items) ? request.items : [];
  const examLabel = items
    .map((it) => (typeof it === "string" ? it : (it?.name || "")))
    .filter(Boolean)
    .join(", ") || "solicitação terapêutica";

  if (kind === "hemocomponente") {
    const choice = await askGuideOrApac(examLabel, "Imprimir Solicitação de Hemocomponentes");
    if (choice === "cancel") return;
    if (choice === "apac") {
      const snap = (request as { document_payload?: { kind?: string; data?: HemocomponentRequestData } })
        .document_payload;
      if (snap?.kind === "hemocomponente" && snap.data) {
        await printHemocomponentRequest(snap.data);
      } else {
        toast.error("Sem impresso salvo para esta solicitação", {
          description: "Registro anterior a este fluxo — imprimindo a guia.",
        });
        return printRequisitionGuideWithGasometriaPrompt(request, sectorLabel);
      }
      return;
    }
    return printRequisitionGuideWithGasometriaPrompt(request, sectorLabel);
  }

  if (kind === "sat") {
    const choice = await askGuideOrApac(examLabel, "Imprimir Solicitação de SAT");
    if (choice === "cancel") return;
    if (choice === "apac") {
      printSatRequest(buildSatDataFromRequest(request));
      return;
    }
    return printRequisitionGuideWithGasometriaPrompt(request, sectorLabel);
  }

  return printRequisitionGuideWithGasometriaPrompt(request, sectorLabel);
}

interface ApacSelectedProcedure {
  code: string;
  name: string;
  qty: number;
  instrumento: "APAC" | "AIH" | null; // derivado do SIGTAP; null = sem código
  /** Com contraste (TC/RM). Padrao: sem. Angio e sempre com (ver apacContraste.ts). */
  contraste?: boolean;
  /** Sedacao para o exame: so registro interno do Arsen — NAO vai para o laudo APAC. */
  sedacaoOn?: boolean;
  sedacao?: string;
}

function CollapsibleInfoCard({ title, summary, badge, children }: { title: string; summary: string; badge?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="bg-muted/10">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted/30 transition-colors rounded-t-lg"
      >
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{title}</p>
          <p className="text-xs text-foreground truncate">{summary}</p>
        </div>
        {badge && <Badge variant="outline" className="shrink-0 text-xs">{badge}</Badge>}
        {open ? <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" /> : <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />}
      </button>
      {open && <CardContent className="pt-3 border-t">{children}</CardContent>}
    </Card>
  );
}

function ApacEmbeddedForm({ patientName: initialPatientName, patientBed, patientSector, patientId, onSelectPatient, preselectProcedure, onPreselectConsumed, onProcedureRegistered }: {
  patientName: string;
  patientBed: string;
  patientSector: string;
  patientId: string | null;
  onSelectPatient?: (p: { id: string; name: string; bed_number: string | null; sector: string | null }) => void;
  preselectProcedure?: string;
  onPreselectConsumed?: () => void;
  onProcedureRegistered?: () => void;
}) {
  const { user } = useAuth();
  const { currentHospital, currentState } = useHospital();
  const printRef = useRef<HTMLDivElement>(null);
  const [importingAdmission, setImportingAdmission] = useState(false);
  const [importingEvolution, setImportingEvolution] = useState(false);
  const [doctorName, setDoctorName] = useState("");
  const [doctorCRM, setDoctorCRM] = useState("");
  const [doctorCPF, setDoctorCPF] = useState("");

  const [apacPatientName, setApacPatientName] = useState(initialPatientName);
  const [patientRecord, setPatientRecord] = useState("");
  const [patientCPF, setPatientCPF] = useState("");
  const [patientCNS, setPatientCNS] = useState("");
  const [patientDOB, setPatientDOB] = useState("");
  const [patientSex, setPatientSex] = useState("");
  const [patientMotherName, setPatientMotherName] = useState("");
  const [patientPhone, setPatientPhone] = useState("");
  const [patientAddress, setPatientAddress] = useState("");
  const [patientCity, setPatientCity] = useState("São Luís");
  const [patientUF, setPatientUF] = useState("MA");
  // UUID permanente do paciente (patients.patient_registry_id) — persiste entre admissões
  const [patientRegistryId, setPatientRegistryId] = useState<string | null>(null);

  // ── Seletor de paciente (apenas quando entrou em /requisicoes sem patientId) ──
  const [unitPatients, setUnitPatients] = useState<Array<{ id: string; name: string; bed_number: string | null; sector: string | null; medical_record: string | null }>>([]);
  const [pickerSearch, setPickerSearch] = useState("");
  const needsPicker = !asUuidOrNull(patientId);
  useEffect(() => {
    // MIGRAÇÃO: não há mais coluna de unidade em internacoes/pacientes para listar
    // "pacientes da unidade" no seletor. Degradado para lista vazia — o paciente
    // deve chegar via ?patientId= (id da internação).
    setUnitPatients([]);
  }, [needsPicker, currentHospital?.id, currentState?.id]);
  const filteredPickerPatients = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (!q) return unitPatients.slice(0, 50);
    return unitPatients.filter(p => {
      const hay = `${p.name || ""} ${p.bed_number || ""} ${p.medical_record || ""}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      return hay.includes(q);
    }).slice(0, 50);
  }, [unitPatients, pickerSearch]);

  const [selectedProcedures, setSelectedProcedures] = useState<ApacSelectedProcedure[]>([]);
  const [procApacValidationOpen, setProcApacValidationOpen] = useState(false);
  const [customProcCode, setCustomProcCode] = useState("");
  const [customProcName, setCustomProcName] = useState("");
  const [searchProcedure, setSearchProcedure] = useState("");

  // Quando vem um exame pré-selecionado do redirecionamento da Imagem,
  // preenche a busca de procedimento para o médico localizar rapidamente.
  useEffect(() => {
    if (preselectProcedure && preselectProcedure.trim()) {
      setSearchProcedure(preselectProcedure.trim());
      onPreselectConsumed?.();
      toast.info(`Busca preenchida com "${preselectProcedure.trim()}" — selecione o procedimento APAC correspondente`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectProcedure]);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [instrumentoFilter, setInstrumentoFilter] = useState<string>("all");
  const [aihRoutingOpen, setAihRoutingOpen] = useState(false); // roteamento AIH por instrumento SIGTAP

  const [diagnosis, setDiagnosis] = useState("");
  const [cidPrimary, setCidPrimary] = useState("");
  // HTML do laudo aguardando a etapa pos-envio. null = nada pendente.
  const [apacPrintHtml, setApacPrintHtml] = useState<string | null>(null);
  // Linha criada da solicitacao de procedimento — permite imprimir a GUIA (alem do
  // Laudo APAC) na etapa pos-validacao, usando o mesmo caminho da lista Solicitados.
  const [apacCreatedRow, setApacCreatedRow] = useState<Record<string, unknown> | null>(null);
  const [cidSecondary, setCidSecondary] = useState("");
  const [cidAssociated, setCidAssociated] = useState("");
  const [observations, setObservations] = useState("");
  // Importacao com previa (Admissao / Evolucao), 24/12/2026.
  // - observationsRef/diagnosisRef: valor ATUAL dos campos, lido depois da
  //   consulta assincrona e no clique de aplicar/desfazer (nunca o do clique).
  // - obsGestos/diagGestos: sobem a cada evento input nativo do campo
  //   (onInput: dispara ate quando o valor final e identico, ex. colar o mesmo
  //   texto). Junto com o valor, dizem se o medico mexeu no campo.
  // - sessaoRef: sobe ao trocar paciente/internacao e ao limpar o formulario;
  //   resultado de consulta, previa e Desfazer de outra sessao sao descartados.
  const observationsRef = useRef(observations);
  const diagnosisRef = useRef(diagnosis);
  const obsGestos = useRef(0);
  const diagGestos = useRef(0);
  const sessaoRef = useRef(0);
  const montadoRef = useRef(true);
  useEffect(() => { observationsRef.current = observations; }, [observations]);
  useEffect(() => { diagnosisRef.current = diagnosis; }, [diagnosis]);
  type PreviaImportacao = {
    id: number; fonte: "admissao" | "evolucao"; contexto: string; editadoNaBusca: boolean;
    obs: { atual: string; bloco: string; gestos: number } | null;
    diag: { atual: string; origem: string; gestos: number } | null;
  };
  const [previa, setPrevia] = useState<PreviaImportacao | null>(null);
  // Botao (Admissao/Evolucao) que abriu a importacao: o foco volta para ele ao fechar a previa.
  const gatilhoImportacao = useRef<HTMLButtonElement | null>(null);
  const previaSeq = useRef(0);
  type RegistroDesfazer = {
    id: number; contexto: string; toastId: string | number | undefined;
    obs: { anterior: string; aplicado: string; gestos: number; seloAnterior: boolean } | null;
    diag: { anterior: string; aplicado: string; gestos: number } | null;
  };
  const desfazerRef = useRef<RegistroDesfazer | null>(null);
  const invalidarDesfazer = () => {
    const d = desfazerRef.current; desfazerRef.current = null;
    if (d && d.toastId !== undefined) toast.dismiss(d.toastId);
  };
  const [observationsAutoFilled, setObservationsAutoFilled] = useState(false);
  // Estado ATUAL do selo "Preenchido automaticamente": o Desfazer restaura o que havia antes da importacao.
  const seloRef = useRef(observationsAutoFilled);
  useEffect(() => { seloRef.current = observationsAutoFilled; }, [observationsAutoFilled]);
  // Trocar paciente/internacao invalida consulta pendente, previa e Desfazer.
  useEffect(() => { sessaoRef.current += 1; setPrevia(null); invalidarDesfazer(); }, [patientId]);
  // Encerrar o formulario (desmontar) idem; em Strict Mode o efeito remonta e religa.
  useEffect(() => { montadoRef.current = true; return () => { montadoRef.current = false; sessaoRef.current += 1; invalidarDesfazer(); }; }, []);
  // Marca se o medico EDITOU manualmente cada campo clinico. A auto-hidratacao
  // nunca sobrescreve um campo editado — o que o medico digita e o que o laudo
  // consome (handlePrint le o state atual). Usamos ref (nao state) porque a
  // hidratacao e assincrona: o ref e lido com o valor ATUAL dentro do efeito,
  // pegando ate a edicao feita durante a janela de carregamento.
  const userEditedFields = useRef({ diagnosis: false, cid: false, obs: false });

  useEffect(() => {
    setApacPatientName(initialPatientName);
    // Novo paciente (o NOME mudou) -> libera a re-hidratacao limpando as marcas
    // de edicao. A propagacao do id real (onSelectPatient) muda patientId mas NAO
    // o nome, entao nao reseta aqui e o que o medico editou e preservado.
    userEditedFields.current = { diagnosis: false, cid: false, obs: false };
  }, [initialPatientName]);

  useEffect(() => {
    if (!user) return;
    const load = async () => {
      // MIGRAÇÃO: profiles → profissionais (full_name→nome, crm→numero_conselho).
      // profissionais TEM coluna cpf; o CPF do profissional e hidratado a partir dela.
      const { data } = await supabase.from("profissionais").select("nome, numero_conselho, cpf").eq("user_id", user.id).maybeSingle();
      if (data) { setDoctorName((data as any).nome || ""); setDoctorCRM((data as any).numero_conselho || ""); setDoctorCPF((data as any).cpf || ""); }
    };
    load();
  }, [user]);

  // Auto-hidratação do prontuário do paciente vinculado (patient_registry via patients.patient_registry_id)
  useEffect(() => {
    setPatientRegistryId(null); // reseta ao trocar de paciente, evita ID obsoleto
    const validPid = asUuidOrNull(patientId);
    const fallbackName = (initialPatientName || "").trim();
    if (!validPid && !fallbackName) return;
    let cancelled = false;
    (async () => {
      try {
        // MIGRAÇÃO: patientId é internacoes.id. Junta internacao → pacientes.
        //   admission_histories → internacoes (queixa/história/hipótese/conduta)
        //   patient_registry → pacientes; patient_registry_id → paciente_id
        const SELECT_INTERN = "id, paciente_id, hipotese_diagnostica, queixa_principal, historia_clinica, conduta_inicial, paciente:pacientes(prontuario, nome_completo, nome_social, cpf, cns, data_nascimento, sexo, nome_mae, telefone, endereco)";
        let internacao: Record<string, unknown> | null = null;
        if (validPid) {
          // `patientId` pode ser internacoes.id (fluxo do cockpit/mapa, onde
          // patient.id = internacao ATIVA) OU pacientes.id (a PESSOA — aberto por
          // Documentos do paciente/busca, que navegam pelo cadastro). Tenta como
          // internacao e, se nao for, resolve a internacao ATIVA da pessoa. Antes
          // so tentava .eq("id") -> abrindo pela pessoa, a APAC saia em branco (o
          // hydrate abortava) e "nao reconhecia o atendimento ativo".
          const { data } = await supabase.from("internacoes").select(SELECT_INTERN).eq("id", validPid).maybeSingle();
          internacao = (data as Record<string, unknown> | null) ?? null;
          if (!internacao) {
            const { data: byPac } = await supabase
              .from("internacoes").select(SELECT_INTERN)
              .eq("paciente_id", validPid).is("data_alta", null)
              .order("data_entrada", { ascending: false }).limit(1).maybeSingle();
            internacao = (byPac as Record<string, unknown> | null) ?? null;
          }
        }
        if (!internacao && fallbackName) {
          // Fallback por NOME: APAC aberta SEM id de internacao nem id de pessoa
          // valido (so o nome, caso do redirect/abertura avulsa). Match UNICO por
          // nome (evita paciente errado) e a internacao ATIVA dele, para puxar
          // prontuario/CID/diagnostico mesmo assim — antes a APAC saia vazia.
          const { data: pacs } = await supabase
            .from("pacientes")
            .select("id")
            .or(`nome_completo.ilike.%${fallbackName}%,nome_social.ilike.%${fallbackName}%`)
            .limit(2);
          if (pacs && pacs.length === 1) {
            const { data } = await supabase
              .from("internacoes")
              .select(SELECT_INTERN)
              .eq("paciente_id", (pacs[0] as { id: string }).id)
              .is("data_alta", null)
              .order("data_entrada", { ascending: false })
              .limit(1)
              .maybeSingle();
            internacao = (data as Record<string, unknown> | null) ?? null;
          }
        }
        if (!internacao || cancelled) return;
        const internId = String(internacao.id ?? validPid ?? "");
        // Propaga o id REAL da internacao ao form sempre que diferir do que veio na
        // URL (id da pessoa, ou abertura so por nome). Sem isso, o salvar gravaria
        // internacao_id errado (a pessoa) e o import de admissao/evolucao falhava.
        if (internId && internId !== validPid && !cancelled) {
          onSelectPatient?.({ id: internId, name: fallbackName, bed_number: null, sector: null });
        }
        const pacienteId = (internacao as any).paciente_id as string | null;
        if (!cancelled) setPatientRegistryId(pacienteId); // guarda paciente_id (antes: registry_id)

        // Diagnóstico e justificativa a partir da própria internação.
        // MIGRAÇÃO: CID (primary_cid10/secondary_cid10) não tem coluna em
        // internacoes → cidPrimary/cidSecondary degradados (ficam em branco).
        if (!userEditedFields.current.diagnosis) {
          setDiagnosis(cleanDiagnosisText((internacao as any).hipotese_diagnostica));
        }
        const admParts: string[] = [];
        if ((internacao as any).queixa_principal)     admParts.push(`QP: ${(internacao as any).queixa_principal}`);
        if ((internacao as any).historia_clinica)     admParts.push(`HDA: ${(internacao as any).historia_clinica}`);
        if ((internacao as any).hipotese_diagnostica) admParts.push(`HD: ${cleanDiagnosisText((internacao as any).hipotese_diagnostica)}`);
        if ((internacao as any).conduta_inicial)      admParts.push(`Conduta: ${(internacao as any).conduta_inicial}`);
        if (admParts.length > 0 && !userEditedFields.current.obs) {
          setObservations(prev => {
            if (prev.trim()) return prev;
            setObservationsAutoFilled(true);
            return admParts.join("\n");
          });
        }

        // CID da admissao: internacoes nao tem coluna de CID; o codigo cadastrado
        // na admissao fica no soap da evolucao de admissao (__cid_primary/
        // __cid_secondary). Puxa de la para pre-selecionar o CID na guia do
        // procedimento — seed sincronizado com a admissao. Nao sobrescreve o que o
        // medico ja tenha digitado.
        try {
          const { data: evos } = await supabase
            .from("evolucoes")
            .select("soap, data_hora")
            .eq("internacao_id", internId)
            .order("data_hora", { ascending: false });
          // Seed do CID: a evolucao/admissao MAIS RECENTE com __cid_primary (o D0 e
          // uma evolucao, entao quando so ha admissao vem dela; ao evoluir, o topo
          // vence). Antes so olhava a evolucao de admissao e perdia o CID posto numa
          // evolucao posterior. So o CODIGO vai pro campo de CID (antes do " - desc").
          const onlyCode = (v: string) => v.split(/\s[-–—]\s/)[0].trim();
          const withCid = ((evos ?? []) as { soap?: Record<string, unknown> }[])
            .map((e) => (e?.soap ?? {}) as { __cid_primary?: unknown; __cid_secondary?: unknown })
            .find((s) => typeof s.__cid_primary === "string" && !!(s.__cid_primary as string));
          if (!cancelled && !userEditedFields.current.cid && withCid?.__cid_primary) {
            setCidPrimary((prev) => (prev.trim() ? prev : onlyCode(String(withCid.__cid_primary))));
          }
          if (!cancelled && withCid?.__cid_secondary) {
            const sec = withCid.__cid_secondary;
            const secStr = Array.isArray(sec) ? String((sec as unknown[])[0] ?? "") : String(sec);
            if (secStr) setCidSecondary((prev) => (prev.trim() ? prev : onlyCode(secStr)));
          }
        } catch { /* seed de CID silencioso */ }

        let r = (internacao as any).paciente || null;
        // Fallback: o embed paciente:pacientes(...) pode vir NULO (RLS no recurso
        // aninhado, ou relationship nao resolvida) mesmo com paciente_id valido e
        // cadastro existente. Sem isto o effect abortava aqui e o laudo saia SEM
        // prontuario/demografia (sintoma do APAC "em branco" apesar do cadastro).
        // Busca direto em pacientes, igual fetchImagingApacPatientData ja faz.
        if (!r && pacienteId && !cancelled) {
          try {
            const { data: pac } = await supabase
              .from("pacientes")
              .select("prontuario, nome_completo, nome_social, cpf, cns, data_nascimento, sexo, nome_mae, telefone, endereco")
              .eq("id", pacienteId)
              .maybeSingle();
            r = (pac as Record<string, unknown> | null) || null;
          } catch { /* fallback silencioso */ }
        }
        if (!r || cancelled) return;
        setPatientRecord(r.prontuario || "");
        setApacPatientName(r.nome_social || r.nome_completo || "");
        setPatientCPF(r.cpf || "");
        setPatientCNS(r.cns || "");
        setPatientDOB(r.data_nascimento ? String(r.data_nascimento).slice(0, 10) : "");
        setPatientSex(r.sexo === "M" || r.sexo === "F" ? r.sexo : "");
        setPatientMotherName(r.nome_mae || "");
        setPatientPhone(r.telefone || "");
        setPatientAddress(r.endereco || "");
        // MIGRAÇÃO: pacientes.endereco é campo único → município/UF sem coluna,
        // mantêm os defaults (São Luís / MA).
      } catch {
        /* hidratação silenciosa */
      }
    })();
    return () => { cancelled = true; };
    // onSelectPatient (inline no pai) fora das deps de proposito — evita re-run a cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientId, initialPatientName]);

  const addProcedure = (proc: { code: string; name: string }) => {
    if (selectedProcedures.find((p) => p.code === proc.code)) { toast.info("Procedimento já adicionado"); return; }
    if (selectedProcedures.length >= 6) { toast.error("Máximo de 6 procedimentos por laudo"); return; }
    const instrumento = getInstrumento(proc.code);
    // Warn when mixing APAC and AIH instruments in the same form
    if (selectedProcedures.length > 0 && instrumento) {
      const existingInstrumento = selectedProcedures[0].instrumento;
      if (existingInstrumento && existingInstrumento !== instrumento) {
        toast.warning(`Misturando ${existingInstrumento} com ${instrumento} — cada instrumento exige formulário separado`, { duration: 5000 });
      }
    }
    setSelectedProcedures((prev) => [...prev, { code: proc.code, name: proc.name, qty: 1, instrumento }]);
    if (instrumento === "AIH") toast.info("Procedimento AIH — será gerado Laudo AIH");
    else if (instrumento === null) toast.warning("Procedimento sem código SIGTAP — será sinalizado internamente");
    else toast.success("Procedimento adicionado");
  };

  const removeProcedure = (code: string) => setSelectedProcedures((prev) => prev.filter((p) => p.code !== code));

  const resetApacForm = () => {
    setApacPatientName(initialPatientName); setPatientRecord(""); setPatientCPF(""); setPatientCNS("");
    setPatientDOB(""); setPatientSex(""); setPatientMotherName("");
    setPatientPhone(""); setPatientAddress("");
    setSelectedProcedures([]); setDiagnosis(""); setCidPrimary(""); setCidSecondary(""); setCidAssociated(""); setObservations("");
    userEditedFields.current = { diagnosis: false, cid: false, obs: false };
    sessaoRef.current += 1; setPrevia(null); invalidarDesfazer();
    toast.info("Formulário limpo");
  };

  // Registra a solicitação de procedimento no histórico do paciente.
  //
  // ANTES era "rastro": chamado com `void` DEPOIS de imprimir, e uma falha só
  // gerava toast. Ou seja, o laudo saía impresso e podia não existir no
  // sistema. Agora BLOQUEIA — gravar é o objetivo do ato, não efeito colateral.
  //
  // document_payload (kind: "apac") vai junto: sem isso, o despachante de
  // impressão da aba Solicitados (RequestCard) nunca teria como oferecer o
  // Laudo APAC — só a guia genérica, mesmo sendo um procedimento com laudo
  // de verdade por trás. `apacData` é o MESMO objeto usado para montar o
  // HTML de impressão logo abaixo — evita registrar um snapshot diferente
  // do que foi de fato impresso.
  const registrarProcedimento = async (
    apacData: Parameters<typeof buildApacHtml>[0],
  ): Promise<Record<string, unknown> | null> => {
    // MIGRAÇÃO: exige internacao_id (uuid real) — solicitacoes_exame pendura nele.
    const internacaoId = asUuidOrNull(patientId);
    if (!internacaoId) {
      toast.error("Não foi possível registrar a solicitação", {
        description: "Paciente sem internação vinculada.",
      });
      return null;
    }
    try {
      // MIGRAÇÃO: grava direto em solicitacoes_exame (helper mira tabela morta).
      // Degradados: nome/leito/setor do paciente, unidade, requested_by_name e
      // document_payload (kind:"apac"). Sem o snapshot, a reimpressão do Laudo
      // APAC pelo histórico (RequestCard) não fica disponível.
      const solicitadoPor = await resolveProfissionalId(user?.id);
      const { data: createdRow, error } = await supabase.from("solicitacoes_exame").insert({
        internacao_id: internacaoId,
        categoria: "procedimento", // taxonomia preservada
        itens: selectedProcedures.flatMap(p => {
          const nome = procedureDisplayName(p); // inclui "— COM CONTRASTE" quando for o caso
          const sedacao = p.sedacaoOn ? (p.sedacao || "").trim() : "";
          // sedacao: registro interno (itens e JSON) — nao entra no laudo APAC.
          const examItem = { name: p.code ? `${nome} (${p.code})` : nome, ...(sedacao ? { sedacao } : {}) };
          // Contraste marcado => linha de codigo faturavel a mais no registro
          // (espelha o laudo). Mantem o registro consistente com o impresso.
          const c = contrasteLineFor(p);
          return c ? [examItem, { name: `${c.name} (${c.code})` }] : [examItem];
        }),
        prioridade: "rotina",
        status: "pendente",
        // Diagnostico Inicial (campo 33) editavel pelo medico: persiste em
        // indicacao_clinica para a 2a via reler o texto EDITADO, em vez de
        // re-derivar da internacao (hipotese_diagnostica). Antes era null e a
        // reimpressao perdia a edicao manual do diagnostico.
        indicacao_clinica: apacData.diagnosis?.trim() || null,
        // Persiste as OBSERVACOES/justificativa reais (campo 37 do laudo), nao um
        // placeholder: a reimpressao le `notes` (= observacoes) e sem isto o campo
        // 37 saia VAZIO na 2a via (o texto so existia no estado do form). O
        // apacData.observations ja vem com a linha de contraste (idempotente na
        // reimpressao, que reaplica observationsWithContraste sem duplicar).
        observacoes: apacData.observations || "[PROCEDIMENTO — Laudo APAC gerado]",
        // Snapshot clinico do laudo (CID 34/35/36 + diagnostico) no unico jsonb
        // disponivel sem migration. Nao existe coluna document_payload nem coluna
        // de CID em solicitacoes_exame; sem isto a 2a via re-derivava o CID da
        // internacao e perdia o CID EDITADO pelo medico. Chave namespaced "apac"
        // para nao colidir com os arquivos de resultado ({ files }); a 2a via le
        // com prioridade e handleSaveResult faz merge para preservar.
        resultado_dados: {
          apac: {
            diagnosis: apacData.diagnosis?.trim() || "",
            cidPrimary: apacData.cidPrimary?.trim() || "",
            cidSecondary: apacData.cidSecondary?.trim() || "",
            cidAssociated: apacData.cidAssociated?.trim() || "",
          },
        },
        solicitado_por: solicitadoPor,
      }).select("*").single();
      if (error) throw error;
      invalidarDesfazer(); // gravado: o Desfazer da importacao deixa de valer
      onProcedureRegistered?.();
      return (createdRow as Record<string, unknown>) ?? null;
    } catch (err) {
      toast.error("Não foi possível registrar a solicitação", {
        description: err instanceof Error ? err.message : "Erro desconhecido. O laudo não foi impresso.",
      });
      return null;
    }
  };

  /*
    Regra do CID obrigatorio, numa funcao so: handlePrint a aplica antes de
    gravar (mesma posicao de antes) e o botao Validar a antecipa, antes de
    pedir a senha, como no SAT e no hemocomponente (24/12/2026). A condicao e
    a mensagem sao as mesmas; nao ha caso novo em que o CID passe a ser
    exigido.
  */
  const cidPresente = (): boolean => {
    if (!cidPrimary.trim()) {
      toast.error("Informe o CID-10 Principal", {
        description: "Obrigatório no laudo — sem ele o documento não é aceito.",
      });
      return false;
    }
    return true;
  };

  const handlePrint = async () => {
    /*
      Obrigatorios do APAC, definidos pelo gestor: nome do paciente, CID e
      procedimento.

      O CID faltava. Sem ele o laudo sai com o campo 34 (CID-10 Principal) em
      branco e o SUS devolve — mas o formulario deixava imprimir, e a partir da
      fase 2 tambem deixava GRAVAR. O registro entrava no historico parecendo
      completo e nunca geraria documento aceito.

      Bloqueio ANTES do roteamento para AIH: o Laudo AIH tem o mesmo campo de
      CID, entao a exigencia vale para os dois caminhos.
    */
    if (selectedProcedures.length === 0) { toast.error("Adicione ao menos um procedimento"); return; }
    if (!apacPatientName.trim()) { toast.error("Informe o nome do paciente"); return; }
    const semSedativo = selectedProcedures.find((p) => p.sedacaoOn && !(p.sedacao || "").trim());
    if (semSedativo) {
      toast.error("Informe a sedação utilizada", { description: semSedativo.name });
      return;
    }
    if (!cidPresente()) return;
    const hasAih = selectedProcedures.some(p => p.instrumento === "AIH");
    if (hasAih) {
      // Roteamento: procedimento AIH → abre Laudo AIH
      setAihRoutingOpen(true);
      return;
    }
    // Contraste marcado vira CODIGO faturavel separado (linha a mais). O laudo
    // APAC comporta 6 linhas (1 principal + 5 secundarias); se os contrastes
    // estourarem esse limite, bloqueia — linha alem da 6a nao caberia no laudo.
    const billingLines = expandApacBilling(selectedProcedures);
    if (billingLines.length > 6) {
      toast.error("Laudo APAC excede 6 linhas", {
        description: `Com os contrastes marcados sao ${billingLines.length} procedimentos (max 6). Remova um exame/contraste ou gere em dois laudos.`,
      });
      return;
    }
    // Gera o HTML do laudo APAC em janela isolada (garante página única
    // sem interferência do restante da UI da página).
    const apacData: Parameters<typeof buildApacHtml>[0] = {
      institution: APAC_INSTITUTION,
      patient: {
        name: apacPatientName,
        record: patientRecord,
        cpf: patientCPF,
        cns: patientCNS,
        dob: patientDOB,
        sex: patientSex,
        motherName: patientMotherName,
        phone: patientPhone,
        address: patientAddress,
        city: patientCity,
        uf: patientUF,
      },
      procedures: billingLines,
      diagnosis,
      cidPrimary,
      cidSecondary,
      cidAssociated,
      observations: observationsWithContraste(observations, selectedProcedures.map(procedureDisplayName)),
      doctor: { name: doctorName, cpf: doctorCPF, crm: doctorCRM },
      today: todayFormatted,
    };
    const html = buildApacHtml(apacData);
    // Grava PRIMEIRO. Se falhar, nada é impresso — laudo no papel sem
    // contrapartida no sistema é o furo de rastreabilidade que este trabalho
    // veio fechar.
    const createdRow = await registrarProcedimento(apacData);
    if (!createdRow) return;
    setApacCreatedRow(createdRow);

    /*
      O ato terminou aqui: a requisicao foi ENVIADA. A impressao vira um passo
      seguinte, oferecido — nao uma consequencia automatica do botao.

      Mesmo desenho da validacao de evolucao e prescricao (34f3a868): o botao
      cumpre o ato, e o documento se oferece depois. O usuario que so queria
      registrar nao leva uma janela de impressao na cara; o que precisa do papel
      esta a um clique.

      O HTML ja foi montado ANTES da gravacao de proposito: se buildApacHtml
      falhasse depois de gravar, existiria solicitacao sem laudo possivel.

      23/12/2026 (pedido do Artur): validar abre o Laudo APAC direto, como o
      laboratorio abre a guia. Se o navegador bloquear a janela, cai no
      dialogo de opcoes acima, que imprime com um clique (APAC e/ou guia).
    */
    const janela = openPrintWindow(html, "Preparando Laudo APAC…");
    if (!janela) setApacPrintHtml(html);
  };


  /*
    Importacao com decisao explicita (24/12/2026). Fluxo comum de Admissao e
    Evolucao:
    1. guarda contexto (paciente/internacao + sessao) e o estado dos campos;
    2. busca; se o contexto mudou ou o formulario foi encerrado, descarta;
    3. decide por campo sobre o valor ATUAL (lib importPreview): so e automatico
       preencher campo vazio e reconhecer conteudo ja presente, e nunca quando o
       campo mudou durante a busca; o resto abre a previa;
    4. aplicar confere de novo contexto e campos; se algo mudou com a previa
       aberta, refaz a previa e nao aplica.
    Os setters recebem valores ja decididos (sem updater): aviso, flag e
    Desfazer ficam fora do React, um por acao, tambem em Strict Mode.
  */
  const contextoAtual = () => `${patientId ?? ""}#${sessaoRef.current}`;
  const NOME_FONTE = { admissao: "admissão", evolucao: "evolução" } as const;

  const aplicarImportacao = (
    fonte: "admissao" | "evolucao",
    contexto: string,
    obs: { anterior: string; novo: string } | null,
    diag: { anterior: string; novo: string } | null,
  ) => {
    const mudaObs = !!obs && obs.novo !== obs.anterior;
    const mudaDiag = !!diag && diag.novo !== diag.anterior;
    if (!mudaObs && !mudaDiag) { toast.info(`Nada foi alterado`, { description: `Os dados da ${NOME_FONTE[fonte]} já estão nos campos.` }); return; }
    invalidarDesfazer();
    const seloAnterior = seloRef.current;
    if (mudaObs) { setObservations(obs!.novo); observationsRef.current = obs!.novo; setObservationsAutoFilled(true); seloRef.current = true; userEditedFields.current.obs = true; }
    if (mudaDiag) { setDiagnosis(diag!.novo); diagnosisRef.current = diag!.novo; userEditedFields.current.diagnosis = true; }
    const campos = [mudaObs && "Observações / Justificativa", mudaDiag && "Diagnóstico Inicial"].filter(Boolean).join(" e ");
    const id = ++previaSeq.current;
    const registro: RegistroDesfazer = {
      id, contexto, toastId: undefined,
      obs: mudaObs ? { anterior: obs!.anterior, aplicado: obs!.novo, gestos: obsGestos.current, seloAnterior } : null,
      diag: mudaDiag ? { anterior: diag!.anterior, aplicado: diag!.novo, gestos: diagGestos.current } : null,
    };
    desfazerRef.current = registro;
    registro.toastId = toast.success(`Dados da ${NOME_FONTE[fonte]} importados`, {
      description: `Alterado: ${campos}. CID-10 e demais campos não mudaram.`,
      duration: 12000,
      action: { label: "Desfazer", onClick: () => desfazerImportacao(id) },
    });
  };

  const desfazerImportacao = (id: number) => {
    const d = desfazerRef.current;
    if (!d || d.id !== id || d.contexto !== contextoAtual()) {
      toast.warning("Desfazer não está mais disponível — nada foi alterado", { description: "O paciente, o formulário ou o campo mudou depois da importação, ou a solicitação já foi gravada." });
      return;
    }
    const okObs = !d.obs || podeDesfazer({ valorAtual: observationsRef.current, valorAplicado: d.obs.aplicado, gestosAtuais: obsGestos.current, gestosNaAplicacao: d.obs.gestos });
    const okDiag = !d.diag || podeDesfazer({ valorAtual: diagnosisRef.current, valorAplicado: d.diag.aplicado, gestosAtuais: diagGestos.current, gestosNaAplicacao: d.diag.gestos });
    desfazerRef.current = null;
    if (!okObs || !okDiag) {
      toast.warning("Desfazer não está mais disponível — nada foi alterado", { description: "O campo foi editado depois da importação; sua edição foi mantida." });
      return;
    }
    if (d.obs) { setObservations(d.obs.anterior); observationsRef.current = d.obs.anterior; setObservationsAutoFilled(d.obs.seloAnterior); seloRef.current = d.obs.seloAnterior; }
    if (d.diag) { setDiagnosis(d.diag.anterior); diagnosisRef.current = d.diag.anterior; }
    const campos = [d.obs && "Observações / Justificativa", d.diag && "Diagnóstico Inicial"].filter(Boolean).join(" e ");
    toast.info("Importação desfeita", { description: `Restaurado: ${campos}.` });
  };

  const importarComPrevia = async (
    fonte: "admissao" | "evolucao",
    buscar: () => Promise<{ erro: boolean; bloco: string; origemDiag: string; vazioMsg: string }>,
  ) => {
    const contexto = contextoAtual();
    const antes = { obs: observationsRef.current, diag: diagnosisRef.current, gObs: obsGestos.current, gDiag: diagGestos.current };
    let r: Awaited<ReturnType<typeof buscar>>;
    try { r = await buscar(); } catch { r = { erro: true, bloco: "", origemDiag: "", vazioMsg: "" }; }
    if (!montadoRef.current) return; // formulario encerrado: descarta em silencio
    if (contextoAtual() !== contexto) {
      toast.warning("Paciente ou formulário mudou durante a busca — nada foi alterado", { description: `Clique em ${fonte === "admissao" ? "Admissão" : "Evolução"} de novo se quiser importar.` });
      return;
    }
    if (r.erro) { toast.error(`Não foi possível importar ${NOME_FONTE[fonte]}`, { description: "Nada foi alterado." }); return; }
    const atualObs = observationsRef.current, atualDiag = diagnosisRef.current;
    const editObs = obsGestos.current !== antes.gObs || atualObs !== antes.obs;
    const editDiag = diagGestos.current !== antes.gDiag || atualDiag !== antes.diag;
    const dObs = decidirObservacoes(atualObs, r.bloco, editObs);
    const dDiag = decidirDiagnostico(atualDiag, r.origemDiag, editDiag);
    if (dObs === "nada_a_importar" && dDiag === "nada_a_importar") { toast.info(r.vazioMsg); return; }
    if (dObs !== "previa" && dDiag !== "previa") {
      aplicarImportacao(fonte, contexto,
        dObs === "preencher" ? { anterior: atualObs, novo: r.bloco } : null,
        dDiag === "preencher" ? { anterior: atualDiag, novo: r.origemDiag.trim() } : null);
      return;
    }
    setPrevia({
      id: ++previaSeq.current, fonte, contexto, editadoNaBusca: (editObs && dObs !== "nada_a_importar") || (editDiag && dDiag !== "nada_a_importar"),
      obs: dObs === "preencher" || dObs === "previa" ? { atual: atualObs, bloco: r.bloco, gestos: obsGestos.current } : null,
      diag: dDiag === "preencher" || dDiag === "previa" ? { atual: atualDiag, origem: r.origemDiag.trim(), gestos: diagGestos.current } : null,
    });
  };

  const aplicarPrevia = (escolha: { obs: OpcaoObservacoes; diag: OpcaoDiagnostico }) => {
    const p = previa; if (!p) return;
    if (p.contexto !== contextoAtual()) {
      setPrevia(null);
      toast.warning("Paciente ou formulário mudou — nada foi alterado", { description: "A prévia foi descartada." });
      return;
    }
    const obsMudou = !!p.obs && (observationsRef.current !== p.obs.atual || obsGestos.current !== p.obs.gestos);
    const diagMudou = !!p.diag && (diagnosisRef.current !== p.diag.atual || diagGestos.current !== p.diag.gestos);
    if (obsMudou || diagMudou) {
      setPrevia({
        ...p, id: ++previaSeq.current, editadoNaBusca: true,
        obs: p.obs ? { ...p.obs, atual: observationsRef.current, gestos: obsGestos.current } : null,
        diag: p.diag ? { ...p.diag, atual: diagnosisRef.current, gestos: diagGestos.current } : null,
      });
      toast.warning("O campo mudou com a prévia aberta — nada foi alterado", { description: "Revise a prévia atualizada e escolha de novo." });
      return;
    }
    setPrevia(null);
    aplicarImportacao(p.fonte, p.contexto,
      p.obs ? { anterior: p.obs.atual, novo: textoObservacoes(p.obs.atual, p.obs.bloco, escolha.obs) } : null,
      p.diag ? { anterior: p.diag.atual, novo: escolha.diag === "usar_origem" ? p.diag.origem : p.diag.atual } : null);
  };

  const cancelarPrevia = () => { setPrevia(null); toast.info("Importação cancelada — nada foi alterado"); };

  const importAdmission = async () => {
    const validPid = asUuidOrNull(patientId);
    if (!validPid) { toast.error("Paciente não vinculado ao mapa (sem ID válido)"); return; }
    setImportingAdmission(true);
    try {
      await importarComPrevia("admissao", async () => {
        // MIGRAÇÃO: admission_histories → internacoes (patientId é internacoes.id).
        const { data, error } = await supabase
          .from("internacoes")
          .select("queixa_principal, historia_clinica, hipotese_diagnostica, conduta_inicial")
          .eq("id", validPid)
          .maybeSingle();
        if (error) return { erro: true, bloco: "", origemDiag: "", vazioMsg: "" };
        if (!data) return { erro: false, bloco: "", origemDiag: "", vazioMsg: "Nenhuma admissão encontrada para este paciente" };
        const parts: string[] = [];
        if ((data as any).queixa_principal) parts.push(`QP: ${(data as any).queixa_principal}`);
        if ((data as any).historia_clinica) parts.push(`HDA: ${(data as any).historia_clinica}`);
        if ((data as any).hipotese_diagnostica) parts.push(`HD: ${cleanDiagnosisText((data as any).hipotese_diagnostica)}`);
        if ((data as any).conduta_inicial) parts.push(`Conduta: ${(data as any).conduta_inicial}`);
        // A Admissao so importa Observacoes (como antes); diagnostico fica com a Evolucao.
        return { erro: false, bloco: parts.join("\n"), origemDiag: "", vazioMsg: "Admissão sem dados preenchidos" };
      });
    } finally { setImportingAdmission(false); }
  };

  const importEvolution = async () => {
    const validPid = asUuidOrNull(patientId);
    if (!validPid) { toast.error("Paciente não vinculado ao mapa (sem ID válido)"); return; }
    setImportingEvolution(true);
    try {
      await importarComPrevia("evolucao", async () => {
        // MIGRAÇÃO: patientId é internacoes.id; evolucoes pendura em internacao_id.
        const { data: evol, error: e1 } = await supabase
          .from("evolucoes")
          .select("soap, data_hora")
          .eq("internacao_id", validPid)
          .order("data_hora", { ascending: false })
          .limit(1)
          .maybeSingle();
        // O diagnóstico vem de internacoes.hipotese_diagnostica (CID não tem coluna em internacoes).
        const { data: internacao, error: e2 } = await supabase
          .from("internacoes")
          .select("hipotese_diagnostica")
          .eq("id", validPid)
          .maybeSingle();
        if (e1 || e2) return { erro: true, bloco: "", origemDiag: "", vazioMsg: "" };
        const origemDiag = cleanDiagnosisText((internacao as any)?.hipotese_diagnostica) || "";
        const parts: string[] = [];
        const soap = (evol as any)?.soap;
        if (soap) {
          const evolDate = (evol as any).data_hora;
          const dateStr = evolDate ? new Date(evolDate).toLocaleDateString("pt-BR") : "";
          const stripHtml = (html: string) => (html || "").replace(/<[^>]+>/g, " ").replace(/\s{2,}/g, " ").trim();
          if (dateStr) parts.push(`Evolução de ${dateStr}:`);
          const subj = stripHtml(soap.subjective || soap.evolucao || "");
          if (subj) parts.push(subj);
          const assess = stripHtml(soap.assessment || "");
          if (assess && assess !== subj) parts.push(`Avaliação: ${assess}`);
          const plan = stripHtml(soap.plan || "");
          if (plan) parts.push(`Conduta: ${plan}`);
        }
        // So a linha de data, sem conteudo, nao conta como texto a importar.
        const bloco = parts.length > 1 || (parts.length === 1 && !parts[0].startsWith("Evolução de ")) ? parts.join("\n").trim() : "";
        return { erro: false, bloco, origemDiag, vazioMsg: "Nenhuma evolução encontrada" };
      });
    } finally { setImportingEvolution(false); }
  };

  const filteredProcedures = SIGTAP_PROCEDURES.filter((p) => {
    const matchSearch = searchProcedure === "" || p.name.toLowerCase().includes(searchProcedure.toLowerCase()) || p.code.includes(searchProcedure);
    const matchCategory = categoryFilter === "all" || p.category === categoryFilter;
    const matchInstrumento = instrumentoFilter === "all" || p.instrumento === instrumentoFilter;
    return matchSearch && matchCategory && matchInstrumento;
  });

  // Busca estendida ao catalogo SIGTAP completo (tabela sigtap_procedimentos),
  // para encontrar QUALQUER procedimento de medio/alto custo, nao so os curados
  // localmente. Aditivo: se a tabela estiver vazia/ausente, nao muda nada.
  type PickerProc = { code: string; name: string; category: string; instrumento: "APAC" | "AIH" | "BPA" | "RAAS" | "APS" | null; valor?: string };
  const sigtapQuery = useSigtapSearch(searchProcedure);
  const sigtapExtra: PickerProc[] = useMemo(() => {
    const rows = sigtapQuery.data ?? [];
    const jaSelecionados = new Set(selectedProcedures.map(p => p.code));
    const out: PickerProc[] = [];
    const vistos = new Set<string>();
    for (const r of rows) {
      const code = r.codigo_formatado;
      // NAO deduplica contra a lista local: o banco (SIGTAP oficial) e a fonte
      // autoritativa de nome/codigo. A lista local tem drift de competencia
      // (codigos com nome antigo) e nao pode sobrepor o nome oficial.
      if (jaSelecionados.has(code) || vistos.has(code)) continue;
      vistos.add(code);
      const n = typeof r.valor_total === "string" ? parseFloat(r.valor_total) : (r.valor_total ?? 0);
      // Instrumento OFICIAL do SIGTAP (coluna instrumento, do registro). Fallback
      // para a heuristica por prefixo so se a coluna vier vazia.
      const instDb = (r.instrumento || "").trim().toUpperCase();
      const instrumento = (instDb || getInstrumento(code) || "APAC") as PickerProc["instrumento"];
      out.push({
        code,
        name: r.nome,
        category: "SIGTAP",
        instrumento,
        valor: Number.isFinite(n) ? n.toFixed(2) : undefined,
      });
    }
    return out
      .filter(p => instrumentoFilter === "all" || p.instrumento === instrumentoFilter)
      .filter(p => categoryFilter === "all"); // resultados do banco so aparecem sem filtro de categoria
  }, [sigtapQuery.data, selectedProcedures, instrumentoFilter, categoryFilter]);

  // Banco autoritativo: sempre que a busca no SIGTAP retorna algo, mostramos o
  // resultado do banco (nome/codigo oficiais). A lista local curada so aparece
  // como fallback quando o banco nao retornou (termo curto, catalogo ainda
  // carregando, ou tabela vazia) — evita nomes desatualizados do drift.
  const mergedProcedures: PickerProc[] = sigtapExtra.length > 0 ? sigtapExtra : filteredProcedures;

  const todayFormatted = format(new Date(), "dd/MM/yyyy");
  // Linhas de faturamento do laudo (exames + linha de contraste quando marcado).
  // Fonte unica tambem da tabela de impressao React abaixo.
  const apacBillingLines = useMemo(() => expandApacBilling(selectedProcedures), [selectedProcedures]);

  return (
    <>
      <div className="space-y-4 print:hidden mt-4">
        {/* Quick access — neutral, soft styling */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Acesso rápido — Tomografias</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {APAC_QUICK_ACCESS.map((qa) => {
                const isSelected = selectedProcedures.some((p) => p.code === qa.code);
                return (
                  <Button
                    key={qa.code}
                    size="sm"
                    variant="outline"
                    className={`h-7 text-xs font-normal ${isSelected ? "bg-primary/10 border-primary/40 text-primary hover:bg-primary/15 hover:text-primary" : "bg-muted/40 text-foreground border-border hover:bg-accent hover:text-accent-foreground hover:border-primary/40"}`}
                    onClick={() => addProcedure({ code: qa.code, name: qa.name })}
                    disabled={isSelected}
                    title={`${qa.code} — ${qa.name}`}
                  >
                    <Plus className="h-3 w-3 mr-1" />{qa.label}
                  </Button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* PRIMARY: Procedure selection + Justification (highlighted) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="border-primary/40 ring-1 ring-primary/10">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-primary uppercase tracking-wider flex items-center gap-2">
                <ScanLine className="h-4 w-4" /> Procedimento
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input value={searchProcedure} onChange={(e) => setSearchProcedure(e.target.value)} placeholder="Buscar por nome ou código SIGTAP..." className="pl-8" />
                </div>
                <Select value={instrumentoFilter} onValueChange={setInstrumentoFilter}>
                  <SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="APAC">APAC</SelectItem>
                    <SelectItem value="AIH">AIH</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="TC">TC</SelectItem>
                    <SelectItem value="RM">RM</SelectItem>
                    <SelectItem value="DOPPLER">Doppler</SelectItem>
                    <SelectItem value="USG">USG</SelectItem>
                    <SelectSeparator />
                    <SelectItem value="CLÍNICA">Clínica</SelectItem>
                    <SelectItem value="CIRÚRGICA">Cirúrgica</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {mergedProcedures.length === 0 && (
                <div className="text-center py-6 text-sm text-muted-foreground border rounded-lg">
                  <Search className="h-6 w-6 mx-auto mb-2 opacity-30" />
                  {sigtapQuery.isFetching ? "Buscando no catalogo SIGTAP..." : "Nenhum procedimento encontrado"}
                </div>
              )}
              <div className="max-h-48 overflow-y-auto border rounded-lg divide-y">
                {mergedProcedures.map((proc) => {
                  const isSelected = selectedProcedures.some((p) => p.code === proc.code);
                  return (
                    <button key={proc.code} className={`w-full text-left px-3 py-2 text-sm hover:bg-accent/50 transition-colors flex items-center justify-between gap-2 ${isSelected ? "bg-primary/5 opacity-60" : ""}`} onClick={() => addProcedure(proc)} disabled={isSelected}>
                      <div className="min-w-0 flex-1">
                        <span className="font-mono text-xs text-muted-foreground mr-2">{proc.code}</span>
                        <span className="text-foreground">{proc.name}</span>
                        {proc.valor && <span className="ml-2 font-mono text-xs text-muted-foreground">R$ {proc.valor}</span>}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Badge variant="outline" className={`text-xs font-semibold ${proc.instrumento === "APAC" ? "border-warning text-warning-on-soft bg-warning-soft" : proc.instrumento === "AIH" ? "border-border text-foreground bg-muted" : "border-border text-muted-foreground bg-muted/50"}`}>{proc.instrumento || "—"}</Badge>
                        <Badge variant="outline" className="text-xs">{proc.category}</Badge>
                      </div>
                    </button>
                  );
                })}
                {sigtapQuery.isFetching && mergedProcedures.length > 0 && (
                  <div className="px-3 py-2 text-xs text-muted-foreground">Buscando mais no SIGTAP...</div>
                )}
              </div>
              <div className="border-t pt-3 space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Procedimento não listado no SIGTAP
                </p>
                <div className="flex gap-2">
                  <Input
                    value={customProcCode}
                    onChange={(e) => setCustomProcCode(e.target.value)}
                    placeholder="Código SIGTAP (opcional)"
                    className="w-40 font-mono text-xs"
                  />
                  <Input
                    value={customProcName}
                    onChange={(e) => setCustomProcName(e.target.value)}
                    placeholder="Nome do procedimento"
                    className="flex-1 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const name = customProcName.trim();
                      if (!name) { toast.error("Informe o nome do procedimento"); return; }
                      const code = customProcCode.trim() || "00.00.00.000-0";
                      if (selectedProcedures.find((p) => p.code === code && p.name === name.toUpperCase())) {
                        toast.info("Procedimento já adicionado"); return;
                      }
                      if (selectedProcedures.length >= 6) {
                        toast.error("Máximo de 6 procedimentos por laudo"); return;
                      }
                      const instrumento = getInstrumento(customProcCode.trim());
                      setSelectedProcedures((prev) => [
                        ...prev,
                        { code, name: name.toUpperCase(), qty: 1, instrumento },
                      ]);
                      if (!instrumento) toast.warning("Procedimento sem código SIGTAP — sinalizará internamente como 'sem código'");
                      setCustomProcCode("");
                      setCustomProcName("");
                      toast.success("Procedimento avulso adicionado");
                    }}
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" /> Adicionar
                  </Button>
                </div>
              </div>
              <div className="border-t pt-3">
                <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                  Selecionados ({selectedProcedures.length}/6)
                </div>
                {selectedProcedures.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-3">Use o acesso rápido ou busque acima</p>
                ) : (
                  <div className="space-y-2">
                    {selectedProcedures.map((proc, idx) => (
                      <div key={proc.code} className="rounded-md border bg-card p-2">
                        <div className="flex items-center gap-2">
                        <Badge variant="secondary" className="shrink-0 font-mono text-xs">{idx === 0 ? "Princ." : `Sec.${idx}`}</Badge>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 mb-1">
                            {proc.instrumento === "AIH" && <Badge className="text-xs h-4 px-2 bg-primary hover:bg-primary">AIH</Badge>}
                            {proc.instrumento === "APAC" && <Badge className="text-xs h-4 px-2 bg-warning hover:bg-warning">APAC</Badge>}
                            {proc.instrumento === null && <Badge variant="outline" className="text-xs h-4 px-2 border-warning text-warning-on-soft">SEM CÓDIGO</Badge>}
                          </div>
                          <p className="text-xs font-medium text-foreground truncate">{proc.name}</p>
                          <p className="text-xs font-mono text-muted-foreground">{proc.code}</p>
                        </div>
                        {supportsContraste(proc.name, proc.code) && (
                          <div className="flex items-center gap-2 border-l border-border pl-3 shrink-0">
                            <Switch
                              checked={comContraste(proc)}
                              disabled={isContrasteInerente(proc.name)}
                              onCheckedChange={(v) => setSelectedProcedures((prev) => prev.map((p) => (p.code === proc.code ? { ...p, contraste: v } : p)))}
                              aria-label={`Contraste — ${proc.name}`}
                            />
                            <span className={cn("text-xs font-medium whitespace-nowrap", comContraste(proc) ? "text-primary" : "text-muted-foreground")}>
                              {comContraste(proc) ? "Com contraste" : "Sem contraste"}
                              {isContrasteInerente(proc.name) && <span className="ml-1 font-normal text-muted-foreground">(inerente ao exame)</span>}
                            </span>
                          </div>
                        )}
                        {supportsContraste(proc.name, proc.code) && (
                          <div className="flex items-center gap-2 border-l border-border pl-3 shrink-0">
                            <Switch
                              checked={!!proc.sedacaoOn}
                              onCheckedChange={(v) => setSelectedProcedures((prev) => prev.map((p) => (p.code === proc.code ? { ...p, sedacaoOn: v } : p)))}
                              aria-label={`Sedação — ${proc.name}`}
                            />
                            <span className={cn("text-xs font-medium whitespace-nowrap", proc.sedacaoOn ? "text-primary" : "text-muted-foreground")}>
                              {proc.sedacaoOn ? "Com sedação" : "Sem sedação"}
                            </span>
                          </div>
                        )}
                        <Input type="number" min={1} max={99} value={proc.qty} onChange={(e) => { const qty = parseInt(e.target.value) || 1; setSelectedProcedures((prev) => prev.map((p) => (p.code === proc.code ? { ...p, qty } : p))); }} className="w-12 h-7 text-center text-xs" />
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => removeProcedure(proc.code)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                        {supportsContraste(proc.name, proc.code) && proc.sedacaoOn && (
                          <div className="flex items-center gap-2 mt-2 pt-2 border-t border-dashed border-border ml-[4.5rem]">
                            <Label className="text-xs font-semibold text-muted-foreground whitespace-nowrap">Sedação utilizada</Label>
                            <Input
                              value={proc.sedacao || ""}
                              onChange={(e) => setSelectedProcedures((prev) => prev.map((p) => (p.code === proc.code ? { ...p, sedacao: e.target.value } : p)))}
                              placeholder="Ex.: midazolam 5 mg EV"
                              className="h-8 text-xs"
                              maxLength={120}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="border-primary/40 ring-1 ring-primary/10">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-primary uppercase tracking-wider flex items-center gap-2">
                <ClipboardList className="h-4 w-4" /> Justificativa Clínica
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div><Label className="text-xs text-muted-foreground">Diagnóstico Inicial</Label><Input value={diagnosis} onInput={() => { diagGestos.current += 1; if (desfazerRef.current?.diag) invalidarDesfazer(); }} onChange={(e) => { setDiagnosis(e.target.value); userEditedFields.current.diagnosis = true; }} placeholder="Descreva o diagnóstico" /></div>
              <div className="grid grid-cols-3 gap-2">
                <div><Label className="text-xs text-muted-foreground">CID-10 Principal *</Label><Input value={cidPrimary} onChange={(e) => { setCidPrimary(e.target.value); userEditedFields.current.cid = true; }} placeholder="I63.9" className="font-mono" /></div>
                <div><Label className="text-xs text-muted-foreground">Secundário</Label><Input value={cidSecondary} onChange={(e) => setCidSecondary(e.target.value)} className="font-mono" /></div>
                <div><Label className="text-xs text-muted-foreground">Associado</Label><Input value={cidAssociated} onChange={(e) => setCidAssociated(e.target.value)} className="font-mono" /></div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <Label className="text-xs text-muted-foreground">Observações / Justificativa</Label>
                    {observationsAutoFilled && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-muted text-foreground border border-border">
                        Preenchido automaticamente · Editável
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="h-6 text-xs px-2 gap-1" onClick={(e) => { gatilhoImportacao.current = e.currentTarget; importAdmission(); }} disabled={!patientId || importingAdmission || !!previa}>
                      <FileText className="h-3 w-3" /> {importingAdmission ? "..." : "Admissão"}
                    </Button>
                    <Button variant="outline" size="sm" className="h-6 text-xs px-2 gap-1" onClick={(e) => { gatilhoImportacao.current = e.currentTarget; importEvolution(); }} disabled={!patientId || importingEvolution || !!previa}>
                      <ClipboardList className="h-3 w-3" /> {importingEvolution ? "..." : "Evolução"}
                    </Button>
                  </div>
                </div>
                <Textarea value={observations} onInput={() => { obsGestos.current += 1; if (desfazerRef.current?.obs) invalidarDesfazer(); }} onChange={(e) => { setObservations(e.target.value); setObservationsAutoFilled(false); userEditedFields.current.obs = true; }} placeholder="Informações clínicas relevantes..." rows={6} />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* SECONDARY: Pre-filled data — collapsed by default */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <CollapsibleInfoCard title="Estabelecimento solicitante" summary={`${APAC_INSTITUTION.name} · CNES ${APAC_INSTITUTION.cnes}`}>
            <div className="flex gap-3">
              <div className="flex-1">
                <Label className="text-xs text-muted-foreground">Nome</Label>
                <Input value={APAC_INSTITUTION.name} readOnly className="bg-muted/50 font-medium text-sm" />
              </div>
              <div className="w-28">
                <Label className="text-xs text-muted-foreground">CNES</Label>
                <Input value={APAC_INSTITUTION.cnes} readOnly className="bg-muted/50 font-mono font-semibold text-sm text-center" />
              </div>
            </div>
          </CollapsibleInfoCard>

          <CollapsibleInfoCard
            title="Identificação do paciente"
            summary={apacPatientName || "—"}
            badge={patientRecord ? `Pront. ${patientRecord}` : undefined}
          >
            <div className="space-y-3">
              {needsPicker && (
                <div className="rounded-md border border-warning-border bg-warning-soft p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-warning-on-soft" />
                    <Label className="text-xs font-medium text-warning-on-soft">Selecione o paciente para sincronizar prontuário, CPF, CNS, mãe e endereço</Label>
                  </div>
                  <Input
                    value={pickerSearch}
                    onChange={(e) => setPickerSearch(e.target.value)}
                    placeholder="Buscar por nome, leito ou prontuário..."
                    className="h-8 text-xs"
                  />
                  <div className="max-h-48 overflow-y-auto rounded-md border border-border bg-background divide-y divide-border">
                    {filteredPickerPatients.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-muted-foreground">Nenhum paciente encontrado nesta unidade.</div>
                    ) : (
                      filteredPickerPatients.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => { onSelectPatient?.({ id: p.id, name: p.name, bed_number: p.bed_number, sector: p.sector }); setPickerSearch(""); }}
                          className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted/60 transition"
                        >
                          <span className="text-xs font-medium truncate">{p.name}</span>
                          <span className="text-xs text-muted-foreground shrink-0 font-mono">
                            {p.bed_number || "—"}{p.medical_record ? ` · ${p.medical_record}` : ""}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <Label className="text-xs text-muted-foreground">Nome do Paciente *</Label>
                  <Input value={apacPatientName} onChange={(e) => setApacPatientName(e.target.value)} placeholder="Nome completo" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Nº Prontuário</Label>
                  <Input value={patientRecord} onChange={(e) => setPatientRecord(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-4 gap-3">
                <div><Label className="text-xs text-muted-foreground">CPF</Label><Input value={patientCPF} onChange={(e) => setPatientCPF(e.target.value)} placeholder="000.000.000-00" /></div>
                <div><Label className="text-xs text-muted-foreground">CNS</Label><Input value={patientCNS} onChange={(e) => setPatientCNS(e.target.value)} /></div>
                <div><Label className="text-xs text-muted-foreground">Data Nasc.</Label><Input type="date" value={patientDOB} onChange={(e) => setPatientDOB(e.target.value)} /></div>
                <div>
                  <Label className="text-xs text-muted-foreground">Sexo</Label>
                  <Select value={patientSex} onValueChange={setPatientSex}>
                    <SelectTrigger><SelectValue placeholder="Sel." /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="M">Masculino</SelectItem>
                      <SelectItem value="F">Feminino</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label className="text-xs text-muted-foreground">Nome da Mãe</Label><Input value={patientMotherName} onChange={(e) => setPatientMotherName(e.target.value)} /></div>
                <div><Label className="text-xs text-muted-foreground">Telefone</Label><Input value={patientPhone} onChange={(e) => setPatientPhone(e.target.value)} /></div>
              </div>
              <div className="grid grid-cols-4 gap-3">
                <div className="col-span-2"><Label className="text-xs text-muted-foreground">Endereço</Label><Input value={patientAddress} onChange={(e) => setPatientAddress(e.target.value)} /></div>
                <div><Label className="text-xs text-muted-foreground">Município</Label><Input value={patientCity} onChange={(e) => setPatientCity(e.target.value)} /></div>
                <div><Label className="text-xs text-muted-foreground">UF</Label><Input value={patientUF} onChange={(e) => setPatientUF(e.target.value)} maxLength={2} /></div>
              </div>
            </div>
          </CollapsibleInfoCard>

          <CollapsibleInfoCard
            title="Profissional solicitante"
            summary={doctorName || "—"}
            badge={doctorCRM ? `CRM ${doctorCRM}` : undefined}
          >
            <div className="space-y-3">
              <div><Label className="text-xs text-muted-foreground">Nome do Profissional</Label><Input value={doctorName} onChange={(e) => setDoctorName(e.target.value)} className="bg-muted/30 font-medium" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label className="text-xs text-muted-foreground">CRM</Label><Input value={doctorCRM} onChange={(e) => setDoctorCRM(e.target.value)} className="bg-muted/30 font-mono" /></div>
                <div><Label className="text-xs text-muted-foreground">CPF</Label><Input value={doctorCPF} onChange={(e) => setDoctorCPF(e.target.value)} placeholder="000.000.000-00" className="font-mono" /></div>
              </div>
              <p className="text-xs text-muted-foreground">Data: <strong>{todayFormatted}</strong></p>
            </div>
          </CollapsibleInfoCard>
        </div>

        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={resetApacForm}><RotateCcw className="h-4 w-4 mr-1" /> Limpar</Button>
          <Button
            className="flex-1 gap-2"
            onClick={() => selectedProcedures.length > 0 ? (cidPresente() && setProcApacValidationOpen(true)) : handlePrint()}
          >
            <Send className="h-4 w-4" />
            {selectedProcedures.some(p => p.instrumento === "AIH") ? "Encaminhar via AIH" : "Validar e Solicitar"}
          </Button>
        </div>

        <PasswordConfirmDialog
          open={procApacValidationOpen}
          onOpenChange={setProcApacValidationOpen}
          title="Validar e Solicitar — APAC"
          description="Procedimentos de alta complexidade requerem confirmação de identidade. Após confirmar, a solicitação será enviada automaticamente."
          actionLabel="Confirmar e Solicitar"
          onConfirmed={async () => {
            setProcApacValidationOpen(false);
            // Deixa o PasswordConfirmDialog terminar a animacao de saida ANTES de
            // handlePrint abrir o PostValidationPrintDialog (pop-up de opcoes). Sem
            // o atraso, os dois modais Radix colidem (overlay/focus-trap em saida) e
            // o pop-up de opcoes saía parcial/atras ou nao aparecia — era preciso
            // reabrir pela lista. Mesmo atraso do fluxo das outras categorias.
            await new Promise((r) => setTimeout(r, 280));
            await handlePrint();
          }}
        />

        {/*
          Etapa pos-envio do APAC — mesmo componente da validacao de evolucao e
          prescricao (34f3a868), entao o usuario reconhece o padrao: acao
          concluida, check animado, e o documento oferecido num botao.

          Fechar sem imprimir NAO perde nada: a solicitacao ja esta gravada com o
          snapshot, e o laudo podera ser reemitido pelo historico.
        */}
        {previa && (
          <ImportPreviewDialog
            key={previa.id}
            titulo={`Importar dados da ${previa.fonte === "admissao" ? "admissão" : "evolução"}`}
            editadoNaBusca={previa.editadoNaBusca}
            obs={previa.obs ? { atual: previa.obs.atual, bloco: previa.obs.bloco } : null}
            diag={previa.diag ? { atual: previa.diag.atual, origem: previa.diag.origem } : null}
            onCancel={cancelarPrevia}
            onApply={aplicarPrevia}
            devolverFocoA={gatilhoImportacao.current}
          />
        )}
        <PostValidationPrintDialog
          open={!!apacPrintHtml}
          onOpenChange={(v) => { if (!v) { setApacPrintHtml(null); setApacCreatedRow(null); } }}
          documentLabel="Requisição"
          validatedAt={new Date()}
          note="Escolha o que imprimir — Laudo APAC e/ou Guia de requisição. Ambos podem ser reemitidos depois pela aba de solicitações."
          options={[
            { id: "apac", label: "Laudo APAC", description: "Documento do procedimento (padrão SUS)", defaultChecked: true },
            { id: "guia", label: "Guia de requisição", description: "Guia interna da solicitação" },
          ]}
          onPrint={(ids) => {
            if (ids.includes("apac") && apacPrintHtml) openPrintWindow(apacPrintHtml, "Preparando Laudo APAC…");
            if (ids.includes("guia") && apacCreatedRow) {
              void printSavedRequisition(
                apacCreatedRow as { solicitado_por?: string | null },
                { patientName: apacPatientName, patientBed, patientSector },
              );
            }
          }}
        />

        {/* Validação obrigatória para TC — executa envio automaticamente após confirmar */}
        {/* NOTA: movido para o componente pai (RequisicaoUnificadaPage) onde tcValidationOpen é declarado */}

      </div>

      {/* ── APAC Print Layout ──
          Só imprime quando a AIH routing NÃO está aberta. Garante que gerar a AIH
          não arraste o laudo APAC junto, e vice-versa — fluxos independentes. */}
      {!aihRoutingOpen && (
      <div ref={printRef} className="hidden print:block">
        <style>{`
          @media print {
            @page { size: A4 portrait; margin: 12mm; }
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; margin: 0; padding: 0; }
            .print\\:block { display: block !important; }
            .print\\:hidden { display: none !important; }
          }
          .apac-root {
            width: 186mm;
            height: 273mm;
            font-family: Arial, Helvetica, sans-serif;
            color: #000;
            box-sizing: border-box;
            display: flex;
            flex-direction: column;
            margin: 0 auto;
          }
          .apac-root * { box-sizing: border-box; }
          /* Header */
          .apac-doc-header {
            text-align: center;
            border-bottom: 2px solid #000;
            padding-bottom: 3px;
            margin-bottom: 0;
          }
          .apac-doc-header .apac-sus { font-size: 6.5pt; margin: 0; color: #333; }
          .apac-doc-header .apac-title { font-size: 9pt; font-weight: 700; margin: 2px 0 0 0; letter-spacing: 0.3px; }
          /* Unified table */
          .apac-form {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            flex: 1;
          }
          .apac-form col.c1 { width: 22%; }
          .apac-form col.c2 { width: 22%; }
          .apac-form col.c3 { width: 22%; }
          .apac-form col.c4 { width: 17%; }
          .apac-form col.c5 { width: 17%; }
          .apac-form td, .apac-form th {
            border: 0.5pt solid #000;
            padding: 2px 4px;
            vertical-align: top;
            font-size: 8pt;
            line-height: 1.2;
          }
          .apac-form .sec {
            background: #1e293b;
            color: #fff;
            font-weight: 700;
            font-size: 7.5pt;
            padding: 2.5px 4px;
            text-transform: uppercase;
            letter-spacing: 0.3px;
            text-align: center;
          }
          .apac-form .lbl {
            font-size: 6.5pt;
            color: #555;
            display: block;
            line-height: 1.1;
            margin-bottom: 0.5px;
            white-space: nowrap;
          }
          .apac-form .val {
            font-size: 8.5pt;
            font-weight: 500;
            min-height: 11px;
            line-height: 1.2;
          }
          .apac-form .val-mono {
            font-family: 'Courier New', monospace;
            font-size: 8.5pt;
            font-weight: 600;
            min-height: 11px;
            line-height: 1.2;
          }
          .apac-form .obs-cell {
            height: auto;
          }
          .apac-form .obs-space {
            min-height: 95px;
            white-space: pre-wrap;
            font-size: 8pt;
            font-weight: 400;
            line-height: 1.25;
          }
          .apac-form .sig-space { height: 12px; }
          .apac-form .sig-space-sm { height: 9px; }
        `}</style>
        <div className="apac-root">
          <div className="apac-doc-header">
            <p className="apac-sus">SISTEMA ÚNICO DE SAÚDE — SUS &nbsp;·&nbsp; MINISTÉRIO DA SAÚDE</p>
            <p className="apac-title">LAUDO PARA SOLICITAÇÃO / AUTORIZAÇÃO DE PROCEDIMENTO AMBULATORIAL</p>
          </div>
          <table className="apac-form">
            <colgroup><col className="c1"/><col className="c2"/><col className="c3"/><col className="c4"/><col className="c5"/></colgroup>
            <tbody>
              {/* ── ESTABELECIMENTO ── */}
              <tr><td colSpan={5} className="sec">Identificação do Estabelecimento de Saúde (Solicitante)</td></tr>
              <tr>
                <td colSpan={4}><span className="lbl">1 — Nome do Estabelecimento</span><div className="val">{APAC_INSTITUTION.name}</div></td>
                <td><span className="lbl">2 — CNES</span><div className="val-mono" style={{ fontSize: "9pt" }}>{APAC_INSTITUTION.cnes}</div></td>
              </tr>

              {/* ── PACIENTE ── */}
              <tr><td colSpan={5} className="sec">Identificação do Paciente</td></tr>
              <tr>
                <td colSpan={3}><span className="lbl">3 — Nome do Paciente</span><div className="val">{apacPatientName.toUpperCase()}</div></td>
                <td colSpan={2}><span className="lbl">4 — Nº do Prontuário</span><div className="val">{patientRecord}</div></td>
              </tr>
              <tr>
                <td><span className="lbl">5a — CPF</span><div className="val-mono">{patientCPF}</div></td>
                <td><span className="lbl">5 — Cartão Nacional de Saúde (CNS)</span><div className="val">{patientCNS}</div></td>
                <td><span className="lbl">6 — Data de Nascimento</span><div className="val">{patientDOB ? format(new Date(patientDOB + "T12:00:00"), "dd/MM/yyyy") : ""}</div></td>
                <td colSpan={2}><span className="lbl">7 — Sexo</span><div className="val">{patientSex === "M" ? "Masculino" : patientSex === "F" ? "Feminino" : ""}</div></td>
              </tr>
              <tr>
                <td colSpan={3}><span className="lbl">8 — Nome da Mãe ou Responsável</span><div className="val">{patientMotherName.toUpperCase()}</div></td>
                <td colSpan={2}><span className="lbl">9 — Telefone de Contato</span><div className="val">{patientPhone}</div></td>
              </tr>
              <tr>
                <td colSpan={2}><span className="lbl">10 — Endereço (Rua, Nº)</span><div className="val">{patientAddress.toUpperCase()}</div></td>
                <td><span className="lbl">11 — Município</span><div className="val">{patientCity.toUpperCase()}</div></td>
                <td><span className="lbl">13 — UF</span><div className="val">{patientUF}</div></td>
                <td><span className="lbl">14 — CEP</span><div className="val"></div></td>
              </tr>

              {/* ── PROCEDIMENTO PRINCIPAL ── */}
              <tr><td colSpan={5} className="sec">Procedimento(s) Solicitado(s)</td></tr>
              <tr>
                <td><span className="lbl">15 — Cód. Proc. Principal</span><div className="val-mono">{apacBillingLines[0]?.code || ""}</div></td>
                <td colSpan={3}><span className="lbl">16 — Nome do Procedimento Principal</span><div className="val">{apacBillingLines[0]?.name || ""}</div></td>
                <td><span className="lbl">17 — Qtde.</span><div className="val" style={{ textAlign: "center" }}>{apacBillingLines[0]?.qty || ""}</div></td>
              </tr>

              {/* ── PROCEDIMENTOS SECUNDÁRIOS (ja inclui a linha de contraste) ── */}
              <tr><td colSpan={5} className="sec">Procedimento(s) Secundário(s)</td></tr>
              {[1, 2, 3, 4, 5].map((idx) => {
                const proc = apacBillingLines[idx];
                const fn = 18 + (idx - 1) * 3;
                return (
                  <tr key={idx}>
                    <td><span className="lbl">{fn} — Código</span><div className="val-mono">{proc?.code || ""}</div></td>
                    <td colSpan={3}><span className="lbl">{fn + 1} — Nome do Procedimento</span><div className="val">{proc?.name || ""}</div></td>
                    <td><span className="lbl">{fn + 2} — Qtde.</span><div className="val" style={{ textAlign: "center" }}>{proc?.qty || ""}</div></td>
                  </tr>
                );
              })}

              {/* ── JUSTIFICATIVA ── */}
              <tr><td colSpan={5} className="sec">Justificativa do(s) Procedimento(s) Solicitado(s)</td></tr>
              <tr>
                <td colSpan={2}><span className="lbl">33 — Diagnóstico Inicial</span><div className="val">{diagnosis.toUpperCase()}</div></td>
                <td><span className="lbl">34 — CID-10 Principal</span><div className="val-mono">{cidPrimary.toUpperCase()}</div></td>
                <td><span className="lbl">35 — CID-10 Secundário</span><div className="val-mono">{cidSecondary.toUpperCase()}</div></td>
                <td><span className="lbl">36 — CID-10 Causas Assoc.</span><div className="val-mono">{cidAssociated.toUpperCase()}</div></td>
              </tr>
              <tr>
                <td colSpan={5} className="obs-cell"><span className="lbl">37 — Observações</span><div className="obs-space">{observationsWithContraste(observations, selectedProcedures.map(procedureDisplayName))}</div></td>
              </tr>

              {/* ── SOLICITAÇÃO ── */}
              <tr><td colSpan={5} className="sec">Solicitação</td></tr>
              <tr>
                <td colSpan={2}><span className="lbl">38 — Nome do Profissional Solicitante</span><div className="val">{doctorName.toUpperCase()}</div></td>
                <td><span className="lbl">39 — Data da Solicitação</span><div className="val">{todayFormatted}</div></td>
                <td><span className="lbl">40 — Doc. (X) CPF ( ) CNS</span><div className="val-mono">{doctorCPF}</div></td>
                <td><span className="lbl">42 — Assinatura / Carimbo</span><div className="sig-space"></div></td>
              </tr>
              <tr>
                <td colSpan={5}><span className="lbl">41 — Nº do Documento / CRM</span><div className="val-mono">{doctorCPF} {doctorCRM ? `· CRM: ${doctorCRM}` : ""}</div></td>
              </tr>

              {/* ── AUTORIZAÇÃO ── */}
              <tr><td colSpan={5} className="sec">Autorização (Preenchimento pelo Autorizador)</td></tr>
              <tr>
                <td colSpan={2}><span className="lbl">43 — Nome do Profissional Autorizador</span><div className="sig-space-sm"></div></td>
                <td><span className="lbl">44 — Cód. Órgão Emissor</span><div className="sig-space-sm"></div></td>
                <td><span className="lbl">45 — Doc. ( ) CPF ( ) CNS</span><div className="sig-space-sm"></div></td>
                <td><span className="lbl">49 — Nº da Autorização (APAC)</span><div className="sig-space-sm"></div></td>
              </tr>
              <tr>
                <td><span className="lbl">46 — Nº do Documento</span><div className="sig-space-sm"></div></td>
                <td colSpan={2}><span className="lbl">47 — Data da Autorização</span><div className="sig-space-sm"></div></td>
                <td colSpan={2}><span className="lbl">48 — Assinatura e Carimbo (Autorizador)</span><div className="sig-space"></div></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* ── AIH routing dialog ── */}
      <AihFormDialog
        open={aihRoutingOpen}
        onOpenChange={setAihRoutingOpen}
        patientId={patientId}
        patientName={apacPatientName}
        origin="regulacao"
        regulacaoType={undefined}
      />
    </>
  );
}

// ── Sub-components ──
function EmptyState({ icon: Icon, message }: { icon: any; message: string }) {
  return (
    <div className="text-center py-8">
      <Icon className="h-10 w-10 mx-auto mb-3 opacity-20" />
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

function RequestCard({ request, category, onViewResult, onCancel, showResult, onReprintAih }: {
  request: any;
  category: CategoryKey;
  onViewResult: () => void;
  onCancel?: () => void;
  showResult?: boolean;
  /** C1a/ARS-05: abre a 2a via do Laudo AIH com o snapshot gravado. */
  onReprintAih?: (snapshotData: Record<string, unknown>) => void;
}) {
  const statusCfg = STATUS_CONFIG[request.status] || STATUS_CONFIG.pending;
  const StatusIcon = statusCfg.icon;
  const items = request.items as any[];
  const priorityCfg = PRIORITY_OPTIONS.find(p => p.value === request.priority);

  return (
    <Card className="border-border/50 hover:shadow-sm transition-shadow-sm">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <h3 className="font-medium text-sm text-foreground">{request.patient_name}</h3>
              <div className="flex items-center gap-2">
                <span className={cn(
                  "inline-block h-2 w-2 rounded-full",
                  statusCfg.dotColor,
                  statusCfg.pulsing && "animate-pulse-soft"
                )} />
                <Badge variant="outline" className={cn("text-xs border", statusCfg.color)}>
                  <StatusIcon className="h-3 w-3 mr-1" />{statusCfg.label}
                </Badge>
              </div>
              <Badge 
                variant={request.priority === "urgente" ? "destructive" : "secondary"} 
                className={cn("text-xs", request.priority === "urgente" && "animate-pulse")}
              >
                {request.priority === "urgente" ? "Urgente" : request.priority === "rotina" ? "Rotina" : "Programado"}
              </Badge>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground mb-2">
              {request.patient_bed && <span>{getSectorLabel(request.patient_sector)} · L{request.patient_bed}</span>}
              <span>{format(new Date(request.created_at), "dd/MM HH:mm", { locale: ptBR })}</span>
              {request.requested_by_name ? (
                <span className="inline-flex items-center gap-1">
                  <UserIcon className="h-3 w-3" />
                  por {request.requested_by_name}
                  {request.requested_by_crm ? ` · CRM ${request.requested_by_crm}` : ""}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-1">
              {items.slice(0, 6).map((item: any, i: number) => (
                <Badge key={i} variant="outline" className="text-xs bg-background">{item.name || item}{item?.sedacao ? ` · sedação: ${item.sedacao}` : ""}</Badge>
              ))}
              {items.length > 6 && <Badge variant="secondary" className="text-xs">+{items.length - 6}</Badge>}
            </div>
            {(request as { document_payload?: { kind?: string } }).document_payload?.kind === "regulacao_externa" && (
              <RegulacaoEtapaChip solicitacaoId={request.id} />
            )}
            {showResult && request.results && (
              <div className="mt-2 p-2 bg-muted/30 rounded-lg text-xs text-foreground whitespace-pre-wrap line-clamp-3">
                {request.results}
              </div>
            )}
          </div>
          <div className="flex gap-2 shrink-0">
            {category === "procedimento" || category === "terapeutico" ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                onClick={(e) => {
                  e.stopPropagation();
                  if (category === "procedimento") {
                    printProcedimentoRequest(request, (s) => getSectorLabel(s));
                  } else {
                    printTerapeuticoRequest(request, (s) => getSectorLabel(s));
                  }
                }}
                title="Imprimir"
              >
                <Printer className="h-3.5 w-3.5" />
              </Button>
            ) : (() => {
              /*
                O botao de impressao passa a oferecer o IMPRESSO PROPRIO da
                solicitacao, quando existe, alem da guia generica.

                Ate aqui ele so sabia imprimir a guia — mesmo numa solicitacao
                de procedimento, cujo documento real e o Laudo APAC. Quem
                precisava do laudo depois do envio tinha que refazer o
                formulario.

                O despacho e pelo `kind` do document_payload, nao pela
                `category`: e o payload que diz qual documento aquela linha
                gerou de fato. Sem payload (registro anterior a este fluxo, ou
                gravado antes da migration), cai na guia generica — que e o
                comportamento atual e nao regride nada.

                Procedimento fica de fora deste despacho de propósito: usa
                sempre o modal Guia x APAC (printProcedimentoRequest, acima),
                mesmo sem document_payload — decisão do usuário em 10/08/2026.
                Imagem foi revertida para o botão simples original nesta
                mesma data.
              */
              const snap = (request as { document_payload?: { kind?: string; data?: Record<string, unknown> } }).document_payload;
              const temLaudoApac = snap?.kind === "apac" && !!snap.data;

              // C1b/ARS-05: pacote de regulacao externa reimprime as 4 paginas com o mesmo codigo.
              if (snap?.kind === "regulacao_externa" && snap.data) {
                const dados = snap.data as unknown as RegulacaoExternaData & { docCode?: string; emissao?: string };
                return (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                    onClick={(e) => { e.stopPropagation(); void printRegulacaoExterna(dados, { docCode: dados.docCode || "REQ-REG", emissao: dados.emissao || "" }); }}
                    title="Reimprimir pacote de regulação (REQ-REG)"
                  >
                    <Printer className="h-3.5 w-3.5" /> Pacote
                  </Button>
                );
              }

              // C1a/ARS-05: regulacao com Laudo AIH gravado reabre o laudo (2a via).
              if (snap?.kind === "aih" && snap.data && onReprintAih) {
                return (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                    onClick={(e) => { e.stopPropagation(); onReprintAih(snap.data as Record<string, unknown>); }}
                    title="Imprimir 2ª via do Laudo AIH (como foi enviado)"
                  >
                    <Printer className="h-3.5 w-3.5" /> 2ª via AIH
                  </Button>
                );
              }

              // ARS-01: cultura com snapshot reimprime a propria guia de microbiologia.
              // Culturas antigas (sem snapshot) seguem pela guia generica abaixo.
              if (snap?.kind === "cultura" && snap.data) {
                return (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                    onClick={(e) => {
                      e.stopPropagation();
                      void printCultureRequest(snap.data as unknown as CultureRequestData);
                    }}
                    title="Imprimir solicitação de cultura"
                  >
                    <Printer className="h-3.5 w-3.5" />
                  </Button>
                );
              }

              const imprimirGuia = (e: React.MouseEvent) => {
                e.stopPropagation();
                printRequisitionGuideWithGasometriaPrompt(request, (s) => getSectorLabel(s));
              };

              if (!temLaudoApac) {
                return (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                    onClick={imprimirGuia}
                    title="Imprimir Guia"
                  >
                    <Printer className="h-3.5 w-3.5" />
                  </Button>
                );
              }

              return (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                      onClick={(e) => e.stopPropagation()}
                      title="Imprimir"
                    >
                      <Printer className="h-3.5 w-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <DropdownMenuItem
                      className="text-xs gap-2"
                      onClick={(e) => {
                        e.stopPropagation();
                        openPrintWindow(
                          buildApacHtml(snap!.data as Parameters<typeof buildApacHtml>[0]),
                          "Preparando Laudo APAC…",
                        );
                      }}
                    >
                      <FileText className="h-3.5 w-3.5" /> Laudo APAC
                    </DropdownMenuItem>
                    <DropdownMenuItem className="text-xs gap-2" onClick={imprimirGuia}>
                      <Printer className="h-3.5 w-3.5" /> Guia de requisição
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              );
            })()}
            <Button size="sm" variant="outline" className="h-8 px-3 text-xs gap-1" onClick={onViewResult}>
              <Eye className="h-3.5 w-3.5" />
              {showResult ? "Ver Resultado" : "Ver Detalhes"}
            </Button>
            {onCancel && request.status === "pending" && (
              <Button size="sm" variant="ghost" className="h-8 px-2 text-xs text-destructive hover:bg-destructive/10" onClick={onCancel}>
                <XCircle className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Lab Comparative View ──
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { SectionLoader } from "@/components/SectionLoader";

const CHART_COLORS = [
  "hsl(var(--primary))",
  "#f59e0b", "#10b981", "#ef4444", "#8b5cf6",
  "#06b6d4", "#ec4899", "#f97316", "#14b8a6",
];

function LabComparativeView({ requests, patientName, patientId, allRequests }: {
  requests: any[];
  patientName: string;
  patientId: string | null;
  allRequests: any[];
}) {
  const [selectedExams, setSelectedExams] = useState<string[]>([]);

  // Get all completed lab requests for this patient, sorted by date
  const patientRequests = useMemo(() => {
    const filtered = patientId
      ? allRequests.filter(r => r.patient_id === patientId)
      : allRequests.filter(r => r.patient_name === patientName);
    return filtered.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  }, [allRequests, patientId, patientName]);

  // Extract unique exam names from all requests
  const availableExams = useMemo(() => {
    const examSet = new Set<string>();
    patientRequests.forEach(req => {
      const items = req.items as any[];
      items.forEach((item: any) => {
        const name = typeof item === "string" ? item : item.name;
        if (name) examSet.add(name);
      });
    });
    return Array.from(examSet).sort();
  }, [patientRequests]);

  // Build chart data: each data point is a request date, with exam names as keys
  // We try to parse numeric values from results text
  const chartData = useMemo(() => {
    return patientRequests.map(req => {
      const dateStr = format(new Date(req.created_at), "dd/MM HH:mm", { locale: ptBR });
      const point: Record<string, any> = { date: dateStr, fullDate: req.created_at };

      // Try to extract values from results text
      if (req.results) {
        const lines = req.results.split("\n");
        lines.forEach((line: string) => {
          // Try common patterns: "Exam Name: 12.5" or "Exam Name = 12.5" or "Exam Name - 12.5"
          const match = line.match(/^(.+?)[\s]*[:=\-–]\s*([\d.,]+)/);
          if (match) {
            const examName = match[1].trim();
            const value = parseFloat(match[2].replace(",", "."));
            if (!isNaN(value)) {
              point[examName] = value;
            }
          }
        });
      }

      // Also check result_data JSON if available
      if (req.result_data && typeof req.result_data === "object") {
        Object.entries(req.result_data).forEach(([key, val]) => {
          if (typeof val === "number") {
            point[key] = val;
          } else if (typeof val === "string") {
            const num = parseFloat(val.replace(",", "."));
            if (!isNaN(num)) point[key] = num;
          }
        });
      }

      return point;
    });
  }, [patientRequests]);

  // Exams that have at least one numeric data point
  const examsWithData = useMemo(() => {
    const exams = new Set<string>();
    chartData.forEach(point => {
      Object.keys(point).forEach(key => {
        if (key !== "date" && key !== "fullDate" && typeof point[key] === "number") {
          exams.add(key);
        }
      });
    });
    return Array.from(exams).sort();
  }, [chartData]);

  const toggleExam = (exam: string) => {
    setSelectedExams(prev =>
      prev.includes(exam) ? prev.filter(e => e !== exam) : [...prev, exam]
    );
  };

  if (!patientId && !patientName) {
    return (
      <div className="text-center py-8">
        <TrendingUp className="h-10 w-10 mx-auto mb-3 opacity-20" />
        <p className="text-sm text-muted-foreground">Selecione um paciente para visualizar o comparativo de exames</p>
      </div>
    );
  }

  if (patientRequests.length === 0) {
    return (
      <div className="text-center py-8">
        <TrendingUp className="h-10 w-10 mx-auto mb-3 opacity-20" />
        <p className="text-sm text-muted-foreground">Nenhum resultado laboratorial encontrado para {patientName || "este paciente"}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Patient header */}
      <Card className="border-primary/20 bg-primary/5">
        <CardContent className="p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10">
              <TrendingUp className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h3 className="font-medium text-sm text-foreground">{patientName || "Paciente"}</h3>
              <p className="text-xs text-muted-foreground">
                {patientRequests.length} coleta{patientRequests.length !== 1 ? "s" : ""} registrada{patientRequests.length !== 1 ? "s" : ""} · 
                {" "}{availableExams.length} tipo{availableExams.length !== 1 ? "s" : ""} de exame
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {examsWithData.length > 0 ? (
        <>
          {/* Exam selector */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Selecione os exames para comparar
              </CardTitle>
            </CardHeader>
            <CardContent className="pb-4">
              <div className="flex flex-wrap gap-2">
                {examsWithData.map((exam, i) => (
                  <button
                    key={exam}
                    onClick={() => toggleExam(exam)}
                    className={cn(
                      "px-3 py-1 rounded-full text-xs font-medium border transition-all",
                      selectedExams.includes(exam)
                        ? "bg-primary/15 border-primary/40 text-primary"
                        : "bg-muted/30 border-border/50 text-muted-foreground hover:bg-muted/60"
                    )}
                  >
                    <span
                      className="inline-block h-2 w-2 rounded-full mr-2"
                      style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }}
                    />
                    {exam}
                  </button>
                ))}
              </div>
              {selectedExams.length === 0 && (
                <p className="text-xs text-muted-foreground mt-2">Clique nos exames acima para visualizar a tendência</p>
              )}
            </CardContent>
          </Card>

          {/* Chart */}
          {selectedExams.length > 0 && (
            <Card>
              <CardContent className="p-4">
                <ResponsiveContainer width="100%" height={320}>
                  <LineChart data={chartData} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 10 }}
                      className="text-muted-foreground"
                    />
                    <YAxis tick={{ fontSize: 10 }} className="text-muted-foreground" />
                    <Tooltip
                      contentStyle={{
                        fontSize: 11,
                        borderRadius: 8,
                        border: "1px solid hsl(var(--border))",
                        backgroundColor: "hsl(var(--background))",
                      }}
                      labelFormatter={(label) => `Data: ${label}`}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    {selectedExams.map((exam, i) => (
                      <Line
                        key={exam}
                        type="monotone"
                        dataKey={exam}
                        stroke={CHART_COLORS[examsWithData.indexOf(exam) % CHART_COLORS.length]}
                        strokeWidth={2}
                        dot={{ r: 4 }}
                        activeDot={{ r: 6 }}
                        connectNulls
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}
        </>
      ) : (
        <Card>
          <CardContent className="p-6">
            <div className="text-center space-y-2">
              <AlertTriangle className="h-8 w-8 mx-auto text-warning/60" />
              <p className="text-sm font-medium text-foreground">Dados numéricos não encontrados</p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Para gerar gráficos comparativos, os resultados devem conter valores numéricos no formato: 
                <span className="font-mono bg-muted/50 px-2 py-1 rounded-md mx-1">Nome do Exame: valor</span>
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Raw results timeline */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Histórico de Resultados
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {patientRequests.map(req => (
            <div key={req.id} className="border border-border/50 rounded-lg p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-xs">
                    {format(new Date(req.created_at), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                  </Badge>
                  <span className="text-xs text-muted-foreground">por {req.requested_by_name || "—"}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {(req.items as any[]).slice(0, 4).map((item: any, i: number) => (
                    <Badge key={i} variant="secondary" className="text-xs">{typeof item === "string" ? item : item.name}{typeof item !== "string" && item?.sedacao ? ` · sedação: ${item.sedacao}` : ""}</Badge>
                  ))}
                  {(req.items as any[]).length > 4 && (
                    <Badge variant="secondary" className="text-xs">+{(req.items as any[]).length - 4}</Badge>
                  )}
                </div>
              </div>
              {req.results && (
                <pre className="text-xs text-foreground/80 whitespace-pre-wrap bg-muted/20 rounded-md p-2 max-h-32 overflow-y-auto font-sans">
                  {req.results}
                </pre>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

// ── Impressão da guia logo após solicitar ───────────────────────────────────
// Sem popup intermediário: monta o pedido como a lista (normalizeSolicitacao com o
// paciente + autor em profissionais) e chama a MESMA função do botão Imprimir da
// lista. Ela decide sozinha: com gasometria + outros exames pergunta como imprimir;
// nos demais casos imprime direto. Falhas não derrubam a solicitação (já gravada).
async function printSavedRequisition(row: { solicitado_por?: string | null }, ctx: SolicitacaoContext) {
  try {
    let prof: ProfissionalLite | null = null;
    if (row.solicitado_por) {
      const { data: p } = await supabase
        .from("profissionais")
        .select("id, nome, crm:numero_conselho, cpf")
        .eq("id", row.solicitado_por)
        .maybeSingle();
      prof = (p as unknown as ProfissionalLite | null) ?? null;
    }
    const req = applyAuthor(normalizeSolicitacao(row, ctx), prof);
    // Mesmo despacho do botao Imprimir da lista "Solicitados" (18/12/2026):
    // procedimento abre o pop-up "Como imprimir?" (Guia x APAC), e
    // hemocomponente/SAT o seu equivalente. Antes, ao validar, toda categoria
    // ia direto para a guia generica e o APAC so saia reabrindo pela lista.
    if (req.category === "procedimento") {
      await printProcedimentoRequest(req, (s) => getSectorLabel(s));
      return;
    }
    if (req.category === "hemocomponente" || req.category === "sat") {
      await printTerapeuticoRequest(req, (s) => getSectorLabel(s));
      return;
    }
    await printRequisitionGuideWithGasometriaPrompt(req, (s) => getSectorLabel(s));
  } catch (err) {
    console.error("[Requisicoes] impressao da guia apos solicitar falhou:", err);
    toast.error("Requisição criada, mas não foi possível preparar a guia. Imprima pela lista.");
  }
}

export default RequisicaoUnificadaPage;