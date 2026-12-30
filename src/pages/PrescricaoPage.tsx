import { useIsCoordenador } from "@/hooks/useIsCoordenador";
import React, { useState, useRef, useMemo, useCallback, useEffect } from "react";
import { formatPresentation } from "@/lib/formatPresentation";
import { createPortal, flushSync } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { useUnsavedPrescription } from "@/contexts/UnsavedPrescriptionContext";
import { ClinicalHeader } from "@/components/ClinicalHeader";
import { SapsPendingAlert } from "@/components/SapsPendingAlert";
import { PatientIdentityBar } from "@/components/PatientIdentityBar";
import ReactMarkdown from "react-markdown";
import { format, addDays, isAfter, setHours, setMinutes, setSeconds, startOfDay } from "date-fns";
import { ArsenMark } from "@/components/brand/ArsenMark";
import { NormaZeroPrintFooter, generatePrintDocCode } from "@/components/NormaZeroPrintHeader";
import { DocumentHeader } from "@/components/DocumentHeader";
import { ptBR } from "date-fns/locale";
import {
  Pill, Plus, Trash2, Copy, Printer, Save, RefreshCw, CalendarClock,
  Search, AlertTriangle, UtensilsCrossed, Droplets, Syringe, History,
  ClipboardList, X, Check, Shield, Wind, TestTube, FileText, FlaskConical,
  GripVertical, CheckSquare, Square, Pause, MoreHorizontal, CopyPlus, Lock, Eye, EyeOff, ShieldCheck, Fingerprint,
  Zap, Loader2, CalendarDays, Circle, RotateCw, Package, List, AlignJustify, ChevronUp, Wand2, BedDouble, PlusCircle, ChevronDown } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useSidebar } from "@/components/ui/sidebar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { cn, asUuidOrNull } from "@/lib/utils";
import { isSemAlergia } from "@/lib/allergyStatus";
import {
  PRESCRIPTION_INTERVALS,
  intervalToPhases as canonicalIntervalToPhases,
  hasPRN,
  withPRN,
  stripPRN,
  isExclusiveInterval,
  isNowInterval,
  normalizeLegacyIntervalFlags,
  ETAPAS_LIVRES_OPCOES,
  etapasLivresValor,
  etapasLivres,
} from "@/lib/prescriptionIntervals";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { PageLoader } from "@/components/PageLoader";
import { usePageReady } from "@/hooks/usePageReady";
import { PasswordConfirmDialog } from "@/components/PasswordConfirmDialog";
import { ShiftRenewalAlert } from "@/components/ShiftRenewalAlert";
import { PrescriptionDiffDialog } from "@/components/PrescriptionDiffDialog";
import { NewPrescriptionChoiceDialog } from "@/components/NewPrescriptionChoiceDialog";
import { ExtraPrescriptionChooserDialog, type ExtraChooserPick } from "@/components/ExtraPrescriptionChooserDialog";
import { printExtraPrescription } from "@/lib/printExtraPrescription";
import { agruparPorCategoria, rotuloTipoExtra, fluxosAposAdicionar } from "@/lib/extraPrescricaoBusca";
import { PostValidationPrintDialog } from "@/components/PostValidationPrintDialog";
import { AprazamentoMedicoDialog } from "@/components/AprazamentoMedicoDialog";
import { FEATURE_APRAZAMENTO_MEDICO } from "@/config/featureFlags";
import { volumePorHorario } from "@/lib/aprazamentoItens";
import {
  alternarFrequencia, aprazamentoParaGravar, aprazamentoParaImpressao, caixasDoImpresso, checarPorVolume, definirHorasAvulsas, definirModoChecagem, definirVolumeEtapa, historicoDosItens,
  janelaDaValidacao, planejarAprazamentoMedico, redistribuirVolumes, restaurarSugestao, rodapeAprazamento, textoSemHorarioDoItem, trocarOpcao,
  type AprazamentoMedico, type PlanoAprazamento,
} from "@/lib/aprazamentoMedico";
import { buildPrescriptionPrintOptions } from "@/lib/prescriptionPrintOptions";
import { abbrevPresentation, abbrevRoute } from "@/lib/printAbbreviations";
import { useHospital } from "@/contexts/HospitalContext";
import { usePatientIdentifiers } from "@/hooks/usePatientIdentifiers";
import { usePatientLive } from "@/hooks/usePatientLive";
import { useResolvedRegistryId } from "@/hooks/useResolvedRegistryId";
import { useActiveEncounterId } from "@/hooks/useActiveEncounterId";
import { getClinicalDayWindowSP } from "@/lib/clinicalDay";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  CATEGORY_CONFIG,
  PRESCRIPTION_FLAGS,
  ROUTES,
  routeShort,
  routeLabel,
  POSOLOGIES,
  CARE_OPTIONS,
  CARE_PROFILES,
  type CareProfile,
  type MedicationEntry,
  type PrescriptionCategory,
  type PrescriptionFlag,
} from "@/data/medicationsDatabase";
import {
  inferPresentationType,
  showInfusionBlock,
  showDiluentRow,
  showIVOnlyFields,
  getEvidenceSuggestion,
} from "@/lib/prescriptionPresentation";
import { findRegulatoryInfo } from "@/data/mavPort344Catalog";
import { InhalationFields } from "@/components/prescription/InhalationFields";
import { getInhalationDefaults, type InhalationMode, type InhalationInterface } from "@/data/inhalationCatalog";
import { assembleInhalationInstruction } from "@/lib/inhalationInstruction";
import { CompoundedTabletFields } from "@/components/prescription/CompoundedTabletFields";
import { isTabletOrCapsule, isEnteralRoute } from "@/data/notCrushableMedications";
import { getReconstitutionDefault } from "@/lib/ivMedicationFlags";
import { getInfusionProfile, applyInfusionProfileDefaults } from "@/lib/ivInfusionProfiles";
import { MedicationFlagChips } from "@/components/MedicationFlagChips";
import { AntimicrobialGuideDialog } from "@/components/AntimicrobialGuideDialog";
import { AtmStatusDialog, type AtmStatusItem } from "@/components/AtmStatusDialog";
import type { TablesInsert } from "@/integrations/supabase/types";
import type { AtmPrintEntry } from "@/lib/printAtmGuide";
import { useUnifiedMedicationCatalog, invalidateMedicationCatalog } from "@/hooks/useUnifiedMedicationCatalog";
import { PsychotropicFormDialog, isPsychotropicMedication } from "@/components/PsychotropicFormDialog";
import { usePatientCid } from "@/hooks/usePatientCid";
import { DIAGNOSTICO_VAZIO, linhaAntecedentes, linhaHipoteses, linhasCabecalhoDiagnostico, type DiagnosticoCabecalho } from "@/lib/diagnosticoCabecalho";
import { fetchDiagnosticoCabecalho } from "@/lib/diagnosticoCabecalhoFetch";
import { TevProtocolDialog } from "@/components/TevProtocolDialog";
import { hasNewItemIds, isAdditionsGated, shouldExitAddingMode } from "@/lib/prescriptionGate";
import { HighAlertGuideDialog } from "@/components/HighAlertGuideDialog";
import { InsulinTherapyDialog, SlidingEditor } from "@/components/prescription/InsulinTherapyDialog";
import { describeInsulinPlan, isInsulinMedication, type InsulinPlan } from "@/lib/insulinTherapy";
import { fuzzySearch } from "@/lib/fuzzySearch";
import { useMedicationFavorites } from "@/hooks/useMedicationFavorites";
import { ProgramacaoDoseFields } from "@/components/prescricao/ProgramacaoDoseFields";
import { descricaoProgramacao, estadoProgramadoAgora, modoProgramado, programacaoAoTrocarPosologia, rotuloSituacao, type ProgramacaoDose } from "@/lib/doseProgramada";
import { useQuickPrescriptionTemplates, type QuickPrescriptionTemplate, type QuickTemplateItem } from "@/hooks/useQuickPrescriptionTemplates";
import { SaveTemplateDialog } from "@/components/SaveTemplateDialog";
import { CareCatalogDialog } from "@/components/CareCatalogDialog";
import { separarPerfisPorSetor } from "@/lib/careProfilesSetor";
import { CATEGORY_ICONS, TAB_ORDER } from "@/components/prescricao/categoriasPrescricao";
import { GlobalPrescriptionSearch, type GlobalPrescriptionSearchHandle } from "@/components/prescricao/GlobalPrescriptionSearch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DoseCalculatorDialog, type DoseCalculatorResult } from "@/components/DoseCalculatorDialog";
import { PreValidationAlertDialog } from "@/components/PreValidationAlertDialog";
import { runClinicalAlertChecks, type ClinicalAlert } from "@/lib/clinicalAlertChecks";
import { Star, Calculator, Sparkles, Pencil } from "lucide-react";
import { getProtocolsFor, type PosologyProtocol } from "@/lib/posologyProtocols";
import { PosologySuggestionsBar } from "@/components/PosologySuggestionsBar";
import { PharmacySuggestionDialog } from "@/components/PharmacySuggestionDialog";
import type { PharmacySuggestion } from "@/components/PharmacySuggestionDialog";
import { useMedicationProtocols } from "@/hooks/useMedicationProtocols";
import { PatientCockpit } from "@/components/PatientCockpit";
import { AllergiesChipInput } from "@/components/AllergiesChipInput";
import { NutritionWizard } from "@/components/NutritionWizard";
import { HydrationWizard } from "@/components/HydrationWizard";
import { ReplacementWizard } from "@/components/ReplacementWizard";
import { ItemAssistantWizard, type AssistantPatch } from "@/components/ItemAssistantWizard";
import type { Patient } from "@/types/patient";
import { useCurrentDoctor } from "@/hooks/useCurrentDoctor";
import { Switch } from "@/components/ui/switch";

// --- Types ---
/**
 * Estilo unico das caixas de contexto do cabecalho (Peso, Alergias, Calendario,
 * Dose/kg, Templates): mesma altura, contorno, raio, fonte e peso. Cor so quando
 * ha funcao clinica (peso vazio, estado das alergias); o resto e neutro.
 */
const CONTEXT_CHIP =
  "inline-flex items-center gap-1.5 h-7 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground transition-colors";

export interface DigitalSignature {
  doctorName: string;
  crm: string;
  signedAt: string;
  hash: string;
}

export interface PrescriptionItem {
  id: string;
  name: string;
  presentation: string;
  dose: string;
  route: string;
  posology: string;
  schedule: string;
  instructions: string;
  category: PrescriptionCategory;
  flags: PrescriptionFlag[];
  highAlert: boolean;
  status: 'active' | 'suspended';
  /** Aprazamento conferido pelo medico na validacao (temporario — lib/aprazamentoMedico). */
  aprazamentoMedico?: AprazamentoMedico;
  needsShiftRevalidation?: boolean; // Renovado a partir de prescrição validada de plantão anterior (cruzou 05h SP) — flag informativa para tooltip; status permanece 'active'
  suspensionReason?: string;
  suspendedAt?: string;
  validated?: boolean;
  validatedAt?: string;
  isExtra?: boolean;          // Prescrição extra avulsa
  printOnly?: boolean;        // Só imprime — não entra em validação clínica nem em dispensação farmacêutica
  // === Diferenciação regulatória (MAV / Portaria 344) ===
  securityCategory?: 'MAV' | 'PORT_344' | 'MAV_PORT_344';
  controlled?: boolean;        // Portaria 344/98
  controlledList?: 'A1' | 'A2' | 'A3' | 'B1' | 'B2' | 'C1' | null;
  controlledDoc?: 'Receita Amarela' | 'Receita Azul' | 'Receita Especial' | 'Controle Especial 2 vias' | null;
  doubleCheck?: boolean;       // Exige dupla checagem (MAV)
  // Detailed prescription fields
  quantity?: string;          // Quantidade
  quantityUnit?: string;      // Unidade da quantidade (mL, ampola, frasco-ampola, comp, gota, mg, etc.)
  doseValue?: string;         // Dose TOTAL prescrita: valor numerico (separado da grandeza)
  doseUnit?: string;          // Dose TOTAL prescrita: grandeza (mg, g, mcg, mL, UI, mEq, gota)
  action?: string;            // Fazer/Retirar
  diluent?: string;           // Diluente (SF0,9%, SG5%, AD, etc.)
  diluentVolume?: string;     // Volume do diluente (mL)
  enteralDilutionVolume?: string; // Volume de diluição p/ sonda (mL) — comprimido/cápsula triturado
  accessType?: string;        // Acesso (Periférico, Central, etc.)
  infusionTime?: string;      // Correr em (valor numérico)
  infusionTimeUnit?: 'min' | 'h'; // Unidade do tempo de infusão
  infusionMode?: 'BIC' | 'gts'; // mL/h vs gts/min
  infusionRate?: string;      // Vazão editável (mL/h ou gts/min)
  volumeTotal?: string;       // Volume total (mL)
  concentration?: string;     // Concentração calculada ou manual
  ivBolus?: boolean;          // Marca administração EV em bolus (sem tempo de infusão / gotejamento).
  hydrationOpen?: boolean;    // Hidratação em fluxo livre (aberto): suprime vazão/tempo, impresso mostra "correr ABERTO".
  pharmacyFilled?: boolean;  // Indica que campos de preparo foram preenchidos pela sugestão farmacêutica. Só p/ IV intermitente não-antimicrobiano e posologia ≠ Contínuo.
  // Nutrition-specific optional fields
  nutritionType?: 'diet_enteral' | 'diet_oral' | 'diet_parenteral' | 'water' | 'npt' | 'zero' | 'supplement';
  dietType?: string;          // Tipo de dieta (líquida, pastosa, branda, polimérica, etc.)
  dietProfile?: string;       // Perfil do paciente (geral, diabético, cardiopata, etc.)
  dietInterval?: string;      // Intervalo da dieta (6/6h, 8/8h, contínua, etc.)
  nutVolDay?: string;         // Volume total / dia (mL)
  nutMode?: string;           // Contínua BIC / Gravitacional intermitente / Bolus / Bomba ciclada / VO fracionada
  nutFraction?: string;       // Fracionamento / horários
  nutNightPause?: string;     // Pausa noturna / repouso digestivo
  nutProgression?: string;    // Esquema de progressão
  nutBedHead?: string;        // Cabeceira (graus)
  nutResidualCheck?: string;  // Checagem de resíduo gástrico
  // Switches da conduta nutricional (enteral/parenteral)
  nutScheduleMode?: 'interval' | 'steps';  // intervalo (Xh em Xh) ou nº de etapas/dia
  nutSteps?: string;                       // número de etapas (ex: "3" → "3 etapas/dia")
  nutRateMode?: 'mlh' | 'gtt';             // unidade do "Correr em": mL/h ou gts/min
  nutManual?: boolean;                     // item criado via "adição manual" — só texto livre + recomendações
  // Dose programada (48/48h, 72/72h, 1x/semana, semanas alternadas, datas
  // programadas): 1a dose, dias da semana ou datas exatas. Ver doseProgramada.ts.
  programacao?: ProgramacaoDose;
  // Antimicrobial-specific (Guia ATM)
  atbStartDate?: string;      // YYYY-MM-DD
  atbPlannedDays?: string;    // ex: "7"
  atbInfectionSite?: string;
  // Dados que a CCIH exige para autorizar antimicrobiano. O medico preenche na
  // Guia ATM e o AtmStatusDialog ja os consumia, mas o item nunca os declarou e
  // handleAntimicrobialConfirm nunca os copiava — o preenchimento era perdido.
  atbJustification?: string;
  atbCultureCollected?: string;  // "sim" | "nao"
  atbCultureResult?: string;
  /**
   * Snapshot IMUTAVEL da Guia ATM emitida (1a via). A 2a via (reimpressao) usa
   * este snapshot verbatim para sair IDENTICA a 1a, sem reconstruir do estado
   * atual do item (que pode ter sido editado depois). Preenchido em
   * handleAntimicrobialConfirm; atualizado SO por acoes de guia (ex.: extensao de
   * tratamento). Serializa no blob JSON de prescricoes.itens (sem migration).
   */
  atbGuideSnapshot?: AtmPrintEntry;
  /** Historico de atualizacoes da Guia ATM (edicao com senha / extensao), 28/12/2026. */
  atbEdicoes?: EdicaoGuiaAtm[];
  nutConsistency?: string;    // IDDSI / textura (oral)
  nutAccess?: string;         // NPT: CVC / PICC / Periférico
  nutComposition?: string;    // NPT: composição resumida
  nutMonitoring?: string;     // NPT: monitorização
  // Configuração completa do Assistente de Terapia Nutricional. Guardar o plano
  // inteiro (e não apenas a projeção achatada nos campos abaixo) é o que
  // permite reabrir o assistente preenchido e o que impede a familia de bugs em
  // que um campo novo do assistente nunca chega ao item.
  nutritionPlan?: NutritionPlan;
  /**
   * Orientação derivada da configuração do assistente. DIFERENTE de
   * `instructions`, que é a observação do médico: guidance se atualiza quando a
   * configuração muda, instructions nunca é sobrescrito.
   */
  guidance?: string;
  nutWaterVolPerAdmin?: string; // Água: mL por administração
  nutWaterFreq?: string;      // Água: frequência
  nutZeroReason?: string;     // Motivo do jejum
  // Inhalation-specific fields
  inhalationMode?: InhalationMode;
  nebDose?: string;
  nebDoseUnit?: 'mg' | 'gts' | 'mL' | 'mcg';
  oxygenFlow?: string;        // L/min
  stageDuration?: string;     // min por etapa
  continuousDuration?: string; // h (nebulização contínua)
  inhalationInterface?: InhalationInterface;
  puffs?: string;
  spacer?: boolean;
  gargle?: boolean;
  inhalationOrientation?: string;
  /** Marca este item como parte da MESMA nebulização do item de inalação anterior na lista. */
  inhalationConjugatedWithId?: string;
  // Insulin therapy plan (full structured plan generated by InsulinTherapyDialog)
  insulinPlan?: InsulinPlan;
  // Reconstituição (pó liofilizado) — Sprint A
  reconstitutionSolvent?: string;   // Ex.: 'AD', 'SF 0,9%', 'próprio diluente'
  reconstitutionVolume?: string;    // mL adicionados ao frasco-ampola
  // Substâncias combinadas (Hidratação, Reposição, Inalação)
  // Permite prescrever ex: SF 0,9% + KCl 10% ou Ipratrópio + Salbutamol como item único
  combinedItems?: CombinedSubItem[];
}

interface CombinedSubItem {
  id: string;
  name: string;
  presentation?: string;
  dose?: string;
  doseUnit?: string;
  // Inalação
  nebDose?: string;
  nebDoseUnit?: 'mg' | 'gts' | 'mL' | 'mcg';
  // Hidratação/Reposição
  quantity?: string;
  quantityUnit?: string;
}

// Detect nutrition subtype from wizard-generated item name
function detectNutritionType(name: string): PrescriptionItem['nutritionType'] | undefined {
  const n = name.toLowerCase();
  if (n.includes('zero') || n.includes('npo') || n.includes('jejum')) return 'zero';
  if (n.includes('npt') || n.includes('parenteral')) return 'npt';
  if (n.includes('água') || n.includes('agua') || n.includes('flush') || n.includes('hidratação enteral') || n.includes('hidratacao enteral')) return 'water';
  if (n.includes('enteral') || n.includes('sne') || n.includes('sng') || n.includes('gastrostomia') || n.includes('jejunostomia')) return 'diet_enteral';
  if (n.includes('oral') || n.includes(' vo')) return 'diet_oral';
  return undefined;
}

// Normalize text for accent-insensitive search
function normalizeSearch(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// Quantity units for prescription items
const QUANTITY_UNITS = [
  'mL', 'ampola', 'frasco-ampola', 'comprimido', 'gota', 'mg', 'g', 'mcg',
  'UI', 'bolsa', 'unidade', 'cápsula', 'sachê', 'envelope', 'adesivo',
  'supositório', 'óvulo', 'bisnaga', 'frasco',
];

// Grandezas do campo de dose TOTAL (valor separado da grandeza).
const DOSE_UNITS = ['mg', 'g', 'mcg', 'mL', 'UI', 'mEq', 'gota'];

import {
  isNoDiluent,
  ENTERAL_DILUTION_DEFAULT_ML, quantityUnitShort, buildSolutoTokenLabeled, buildSolutoTokenLabeledBare, buildPrepSegments, isContinuousInfusionShared, DRIP_FACTOR_MACRO, roundGtsToHospital, parseDecimalBR, isIVRoute, isOralLikeRoute } from "@/lib/solutoToken";
import { computeUnitsFromDose, splitDose } from "@/lib/doseToUnits";
import { padraoEnoxaparina, padraoDipironaEV, ehDipirona, observacaoPadrao, observacaoAoTrocarVia, padraoAtbInstitucional, diluenteFinalItem, tempoInfusaoItem, ajusteVancomicinaPorDose, qtdEnoxaparinaAoMudarDose } from "@/lib/padroesItemCatalogo";
import { abrirCalendarioNativo } from "@/lib/abrirCalendarioNativo";
import { buildNutritionPrintLines, buildHydrationLine, apresentacaoRepeteNome } from "@/lib/nutritionHydration";
import { buildAtbDayLine, buildAtbLineParts } from "@/lib/atbLine";
import { aplicarEdicaoGuia, guiaAtmEmitida, linhasAuditoriaGuia, type EdicaoGuiaAtm, type NovosValoresGuia } from "@/lib/atbAtualizacao";
import { cursosAtbEmAndamento, dataBR as dataBRAtb, dataCivil as dataCivilAtb, diaClinico, exigeDecisaoEsquema, motivoEncerramentoEsquema, rotuloSituacaoEsquema, situacaoEsquemaAtb } from "@/lib/atbCurso";
import { AtbFimEsquemaDialog, type ItemFimEsquema } from "@/components/AtbFimEsquemaDialog";
import { NUTRITION_STRUCTURED_KEYS } from "@/components/NutritionWizard";
import { ENTERAL_ROUTE_VALUES, SUPPLEMENT_ROUTE_OPTIONS, normalizeEnteralRoute } from "@/lib/enteralRoutes";
import { readNutritionPlan, type NutritionPlan } from "@/lib/nutritionPlan";
import { DEFAULT_WATER_STATE } from "@/components/shared/WaterOfferingFields";
import { opcoesFrequenciaAgua, sincronizarAguaEditada, totalAgua24h } from "@/lib/aguaAssistente";
import { DIET_PROFILE_OPTIONS, readDietProfiles, writeDietProfiles } from "@/lib/dietProfiles";
import { ORAL_DIET_CONSISTENCIES, normalizeConsistency } from "@/lib/oralConsistency";

// Compose dose token combining `dose` (texto livre, geralmente do preset do wizard)
// e `quantity`+`quantityUnit` (campos editados inline pelo médico).
// Garante que edição em quantity/quantityUnit (ex.: "3 ampolas", "30 mL", "2 amp")
// SEMPRE apareça no impresso/cartão, mesmo quando o preset do wizard
// (ex.: "10 mL (≈ 25 mEq)") permanece em `dose`.
// Modo compacto (lista resumida) e Ficha de Dispensação — antes tinham lógica
// PRÓPRIA e duplicada aqui, nunca tocada pelas correções de 16/07/2026
// (buildSolutoToken/buildSolutoTokenLabeled): não escalava dose com
// quantidade > 1, não tinha o rótulo "Qtd.:", ordem invertida
// ("dose (qty)" em vez de "qty (dose)"), e nem o caso "limpo" de mg/g
// funcionava. Delega para a fonte única — mesma correção em todo lugar.
// ── Diluição para sonda ─────────────────────────────────────────────────────
// Comprimido/cápsula administrado por sonda precisa ser triturado e diluído
// (recomendação ISMP). Esta é a regra ÚNICA, usada tanto pela VALIDAÇÃO quanto
// pelo campo na tela — antes a validação exigia um volume que não tinha campo
// nenhum para ser preenchido, e a única saída era escrever nas Observações,
// obrigando o médico a usar um campo que deveria ser livre. (22/07/2026.)

// ── Dose que na verdade é QUANTIDADE ────────────────────────────────────────
// O guia de ATB grava só `dose` (texto livre). Quando esse texto e apenas uma
// contagem de forma farmaceutica ("2 comprimido", "1 FA"), ele e QUANTIDADE, e
// deve ir para quantity+quantityUnit — senao a linha sai "2 comprimido" sem o
// rotulo "Qtd.:", ao contrario dos itens criados pelos fluxos normais.
//
// CONSERVADOR de proposito: exige que a dose INTEIRA seja "<numero> <forma
// contavel>". "500mg", "1 g (2mL)" e "15-30mL" NAO casam — massa e volume sao
// dose, nao quantidade, e rotula-los como Qtd. seria errado. (23/07/2026.)
const COUNTABLE_UNIT_ALIASES: Record<string, string> = {
  comprimido: 'comprimido', comprimidos: 'comprimido', comp: 'comprimido', comps: 'comprimido', cp: 'comprimido', cps: 'comprimido',
  cápsula: 'cápsula', cápsulas: 'cápsula', capsula: 'cápsula', capsulas: 'cápsula', cap: 'cápsula', caps: 'cápsula', 'cáp': 'cápsula', 'cáps': 'cápsula',
  ampola: 'ampola', ampolas: 'ampola', amp: 'ampola', amps: 'ampola',
  'frasco-ampola': 'frasco-ampola', 'frascos-ampola': 'frasco-ampola', fa: 'frasco-ampola',
  frasco: 'frasco', frascos: 'frasco', fr: 'frasco',
  gota: 'gota', gotas: 'gota', gts: 'gota',
  sachê: 'sachê', sachês: 'sachê', sache: 'sachê', saches: 'sachê',
  envelope: 'envelope', envelopes: 'envelope',
  bolsa: 'bolsa', bolsas: 'bolsa',
  adesivo: 'adesivo', adesivos: 'adesivo',
  supositório: 'supositório', supositórios: 'supositório',
  óvulo: 'óvulo', óvulos: 'óvulo',
  bisnaga: 'bisnaga', bisnagas: 'bisnaga',
  unidade: 'unidade', unidades: 'unidade', un: 'unidade',
};

function parseCountableDose(dose?: string): { quantity: string; unit: string } | null {
  const d = (dose || '').trim().replace(/\.$/, '');
  const m = d.match(/^(\d+(?:[.,]\d+)?)\s*([A-Za-zÀ-ÿ-]+)$/);
  if (!m) return null;
  const unit = COUNTABLE_UNIT_ALIASES[m[2].toLowerCase()];
  return unit ? { quantity: m[1], unit } : null;
}

function isOralSolidViaEnteral(item: { presentation?: string; route?: string }): boolean {
  const presentation = (item.presentation || '').toLowerCase();
  const route = (item.route || '').toLowerCase();
  // Acento importa: o catálogo escreve 'cápsula'/'cáps', e o regex antigo só
  // tinha 'capsula' — cápsula NUNCA era detectada, então a regra de segurança
  // não valia para ela. (Correção 23/07/2026.)
  const isOralSolid = /(comprimido|c[áa]psula|c[áa]ps\\b|cap\\.|dr[áa]gea|dragea)/.test(presentation);
  const isEnteralRoute = /(\bsng\b|\bsne\b|enteral|nasoenter|nasogastr|orogastr|gastrostomia|jejunostomia|\bgtt\b|sonda)/.test(route);
  return isOralSolid && isEnteralRoute;
}

function composeDoseLabel(item: { dose?: string; quantity?: string; quantityUnit?: string }): string {
  return buildSolutoTokenLabeled(item);
}

// Auto-detect quantity unit from medication presentation
function detectQuantityUnit(presentation: string, dose: string): string {
  const p = presentation.toLowerCase();
  const d = dose.toLowerCase();
  if (p.includes('ampola') && !p.includes('frasco')) return 'ampola';
  if (p.includes('frasco-ampola') || p.includes('frasco ampola')) return 'frasco-ampola';
  if (p.includes('frasco') && !p.includes('ampola')) {
    // Frasco de LÍQUIDO: a quantidade prescrita é o volume (ou UI), não o
    // número de frascos. Sem isto, a Lactulose (667mg/mL - Frasco, dose
    // 15-30 mL) saía como "Qtd.: 15 FR" — quinze frascos — na tela e no
    // impresso. Risco clínico direto. (Correção 22/07/2026.)
    if (p.includes('ui') || d.includes('ui')) return 'UI';        // insulinas
    if (d.includes('gota') || d.includes('gts')) return 'gota';
    if (/mg\/ml/.test(p) || d.includes('ml')) return 'mL';
    return 'frasco';
  }
  if (p.includes('comprimido') || p.includes('comp')) return 'comprimido';
  if (p.includes('cápsula')) return 'cápsula';
  if (p.includes('bolsa')) return 'bolsa';
  if (d.includes('gota') || d.includes('gts')) return 'gota';
  if (d.includes('ml') || p.includes('ml')) return 'mL';
  if (d.includes('ui') || p.includes('ui')) return 'UI';
  return '';
}

// Deriva campos de dose/Qtd ao ADICIONAR um item do catalogo (dose como total).
// - Pre-preenche doseValue/doseUnit a partir do defaultDose ("1g" -> 1 + g).
// - So AUTO-CORRIGE a Qtd quando o calculo da mais de 1 unidade E o catalogo nao
//   trouxe defaultQuantity curada (nao briga com curadoria). Nesse caso grava a
//   forca por-unidade em `dose`, para o impresso multiplicar pela Qtd e mostrar o
//   total (ex.: Vancomicina 500mg-FA + dose 1g -> Qtd 2 FA, dose "500mg").
function deriveNewItemDoseFields(med: MedicationEntry): Partial<PrescriptionItem> {
  const out: Partial<PrescriptionItem> = {};
  const split = splitDose(med.defaultDose || '');
  if (split) { out.doseValue = split.value; out.doseUnit = split.unit; }
  if (!med.defaultQuantity) {
    const calc = computeUnitsFromDose({ presentation: med.presentation, dose: med.defaultDose });
    if (calc && calc.ok && calc.quantity !== '1') {
      out.quantity = calc.quantity;
      out.quantityUnit = calc.unit;
      out.dose = calc.perUnitDose;
    }
  }
  return out;
}

// Auto-detect default diluent and volume from instructions
function detectDiluentDefaults(instructions: string): { diluent: string; diluentVolume: string; infusionTime: string; infusionTimeUnit: 'min' | 'h' } {
  const result = { diluent: '', diluentVolume: '', infusionTime: '', infusionTimeUnit: 'min' as 'min' | 'h' };
  if (!instructions) return result;
  const inst = instructions.toLowerCase();
  // Detect diluent
  if (inst.includes('sf0,9%') || inst.includes('sf 0,9%') || inst.includes('soro fisiológico')) result.diluent = 'SF0,9%';
  else if (inst.includes('sg5%') || inst.includes('sg 5%') || inst.includes('soro glicosado')) result.diluent = 'SG5%';
  else if (inst.includes('água destilada') || inst.includes(' ad ')) result.diluent = 'AD';
  else if (inst.includes('ringer')) result.diluent = 'RL';
  // Detect volume
  const volMatch = inst.match(/(?:diluir em|em)\s+(\d+)\s*ml/i);
  if (volMatch) result.diluentVolume = volMatch[1];
  // Detect infusion time
  const timeMatch = inst.match(/(?:infundir em|correr em|infusão em)\s+(\d+)\s*(?:min|minutos)/i);
  if (timeMatch) result.infusionTime = timeMatch[1];
  const timeHMatch = inst.match(/(?:infundir em|correr em)\s+(\d+)\s*h/i);
  if (timeHMatch) {
    result.infusionTime = timeHMatch[1]; // preserva o valor original (ex.: "2" para 2h)
    result.infusionTimeUnit = 'h';
  }
  return result;
}

// Rotate schedule: shift the first time to the end
function rotateSchedule(schedule: string): string {
  const parts = schedule.split(/,\s*/).map(s => s.trim()).filter(Boolean);
  if (parts.length <= 1) return schedule;
  const rotated = [...parts.slice(1), parts[0]];
  return rotated.join(', ');
}

// roundGtsToHospital: agora importado de @/lib/solutoToken (fonte única —
// era duplicado aqui e lá; unificado 21/07/2026).

// Calculate infusion rate — timeStr is raw value, timeUnit is 'min' or 'h'
function calcInfusionRate(volumeStr: string, timeStr: string, mode: 'BIC' | 'gts', timeUnit: 'min' | 'h' = 'min'): string {
  const volume = parseDecimalBR(volumeStr);
  const rawTime = parseDecimalBR(timeStr);
  if (!volume || !rawTime || rawTime <= 0) return '';
  const timeInMin = timeUnit === 'h' ? rawTime * 60 : rawTime;
  if (mode === 'BIC') {
    const mlPerHour = (volume / timeInMin) * 60;
    return `${mlPerHour.toFixed(1)} mL/h`;
  } else {
    const rawGts = (volume * DRIP_FACTOR_MACRO) / timeInMin;
    const rounded = roundGtsToHospital(rawGts);
    return `${rounded} gts/min`;
  }
}

// Auto-calculate volume total from quantity (mL) + diluent volume
function calcVolumeTotal(item: PrescriptionItem): string {
  const dilVol = parseFloat(item.diluentVolume?.replace(',', '.') || '');
  // Get the medication volume: use quantity if unit is mL, otherwise try to extract from dose
  let medVol = 0;
  const qtyVal = parseFloat(item.quantity?.replace(',', '.') || '');
  const qtyUnit = (item.quantityUnit || '').toLowerCase();
  if (qtyVal > 0 && qtyUnit === 'ml') {
    medVol = qtyVal;
  } else {
    // Fallback: extrair o PRIMEIRO número que precede "mL" na dose.
    // NUNCA usar replace(/[^\d.,]/g,'') pois concatena todos os dígitos:
    // "10 mL (≈ 25 mEq)" → "1025" → medVol absurdo.
    const mlMatch = item.dose?.match(/^([\d.,]+)\s*mL/i)
                 || item.dose?.match(/([\d.,]+)\s*mL/i);
    if (mlMatch) {
      const parsed = parseFloat(mlMatch[1].replace(',', '.'));
      if (parsed > 0) {
        // BUGFIX (07/08/2026): quando a unidade é contagem (amp, FA, cp, gts),
        // o volume extraído da dose é POR UNIDADE — precisa multiplicar pela
        // quantidade prescrita. Ex: dose='1g (10mL)', qty=2 AMP → medVol = 20mL.
        // Antes ficava em 10mL independente da quantidade, fazendo o Vol. final
        // não escalar ao aumentar ampolas.
        const isCountUnit = qtyVal > 0 && !['ml', 'mg', 'mcg', 'g', 'ui', 'meq'].includes(qtyUnit);
        medVol = isCountUnit ? parsed * qtyVal : parsed;
      }
    }
  }
  // With diluent: medication volume + diluent volume
  if (item.diluent && !isNoDiluent(item.diluent) && dilVol > 0) {
    return String(Math.round(dilVol + medVol));
  }
  // Without diluent: use medication volume directly
  if (medVol > 0) return String(Math.round(medVol));
  return '';
}

// Calc infusion time from rate: time = volume / rate
function calcTimeFromRate(volumeTotal: string, rate: string, mode: 'BIC' | 'gts', timeUnit: 'min' | 'h'): string {
  const vol = parseDecimalBR(volumeTotal);
  const r = parseDecimalBR(rate);
  if (!vol || !r || r <= 0) return '';
  let timeInMin: number;
  if (mode === 'BIC') {
    // rate is mL/h → time in min = (vol / rate) * 60
    timeInMin = (vol / r) * 60;
  } else {
    // rate is gts/min → vol in drops = vol * 20, time = drops / rate
    timeInMin = (vol * DRIP_FACTOR_MACRO) / r;
  }
  if (timeUnit === 'h') {
    const hours = timeInMin / 60;
    return hours % 1 === 0 ? String(hours) : hours.toFixed(1);
  }
  return String(Math.round(timeInMin));
}

// Calc rate value (numeric) from volume and time
function calcRateFromTime(volumeTotal: string, infusionTime: string, mode: 'BIC' | 'gts', timeUnit: 'min' | 'h'): string {
  const vol = parseDecimalBR(volumeTotal);
  const rawTime = parseDecimalBR(infusionTime);
  if (!vol || !rawTime || rawTime <= 0) return '';
  const timeInMin = timeUnit === 'h' ? rawTime * 60 : rawTime;
  if (mode === 'BIC') {
    const mlPerHour = (vol / timeInMin) * 60;
    return mlPerHour % 1 === 0 ? String(mlPerHour) : mlPerHour.toFixed(1);
  } else {
    const rawGts = (vol * DRIP_FACTOR_MACRO) / timeInMin;
    return String(roundGtsToHospital(rawGts));
  }
}

// Auto-calculate concentration from dose and volume total
function calcConcentration(item: PrescriptionItem): string {
  const doseMatch = item.dose?.match(/([\d.,]+)\s*(mg|g|mcg|UI|mEq)/i);
  if (!doseMatch) return '';
  let doseVal = parseFloat(doseMatch[1].replace(',', '.'));
  const doseUnit = doseMatch[2].toLowerCase();
  if (doseUnit === 'g') doseVal *= 1000; // convert to mg
  const volTotal = parseDecimalBR(item.volumeTotal || '');
  if (!doseVal || !volTotal || volTotal <= 0) return '';
  const conc = doseVal / volTotal;
  if (doseUnit === 'meq') return `${conc.toFixed(2)} mEq/mL`;
  if (doseUnit === 'ui') return `${conc.toFixed(1)} UI/mL`;
  if (doseUnit === 'mcg') return `${conc.toFixed(1)} mcg/mL`;
  return `${conc.toFixed(2)} mg/mL`;
}

// isIVRoute: agora importada de @/lib/solutoToken (regex idêntico — mais uma
// duplicação eliminada na auditoria de 21/07/2026).

function posologyToIntervals(posology: string): number {
  // Fase 2: delega à lista canônica compartilhada (inclui 48/48h, 72/72h).
  // O canônico é 'Dose única' (commit 96016c99, que removeu a duplicata do
  // dropdown). O valor legado é 'Única', gravado em prescrições anteriores —
  // ele não está na lista canônica e cai no fallback de intervalToPhases, que
  // devolve 1, o valor correto para dose única.
  // (O comentário anterior aqui dizia o inverso e induzia ao erro.)
  if (posology === 'Dose única') return 1;
  return canonicalIntervalToPhases(posology);
}

// --- Common schedule presets ---
const SCHEDULE_PRESETS: Record<string, { label: string; options: { name: string; times: string }[] }> = {
  '24/24h': {
    label: '24/24h (1x)',
    options: [
      { name: '06h', times: '06h' },
      { name: '08h', times: '08h' },
      { name: '10h', times: '10h' },
      { name: '14h', times: '14h' },
      { name: '22h', times: '22h' },
    ],
  },
  '12/12h': {
    label: '12/12h (2x)',
    options: [
      { name: '06h–18h', times: '06h, 18h' },
      { name: '08h–20h', times: '08h, 20h' },
      { name: '10h–22h', times: '10h, 22h' },
      { name: '00h–12h', times: '00h, 12h' },
    ],
  },
  '8/8h': {
    label: '8/8h (3x)',
    options: [
      { name: '06h–14h–22h', times: '06h, 14h, 22h' },
      { name: '08h–16h–00h', times: '08h, 16h, 00h' },
      { name: '00h–08h–16h', times: '00h, 08h, 16h' },
      { name: '02h–10h–18h', times: '02h, 10h, 18h' },
    ],
  },
  '6/6h': {
    label: '6/6h (4x)',
    options: [
      { name: '06h–12h–18h–00h', times: '06h, 12h, 18h, 00h' },
      { name: '08h–14h–20h–02h', times: '08h, 14h, 20h, 02h' },
      { name: '00h–06h–12h–18h', times: '00h, 06h, 12h, 18h' },
      { name: '02h–08h–14h–20h', times: '02h, 08h, 14h, 20h' },
    ],
  },
  '4/4h': {
    label: '4/4h (6x)',
    options: [
      { name: '06h–10h–14h–18h–22h–02h', times: '06h, 10h, 14h, 18h, 22h, 02h' },
      { name: '00h–04h–08h–12h–16h–20h', times: '00h, 04h, 08h, 12h, 16h, 20h' },
      { name: '02h–06h–10h–14h–18h–22h', times: '02h, 06h, 10h, 14h, 18h, 22h' },
    ],
  },
  '3/3h': {
    label: '3/3h (8x)',
    options: [
      { name: '00–03–06–09–12–15–18–21', times: '00h, 03h, 06h, 09h, 12h, 15h, 18h, 21h' },
      { name: '01–04–07–10–13–16–19–22', times: '01h, 04h, 07h, 10h, 13h, 16h, 19h, 22h' },
    ],
  },
  '2/2h': {
    label: '2/2h (12x)',
    options: [
      { name: 'Padrão pares', times: '00h, 02h, 04h, 06h, 08h, 10h, 12h, 14h, 16h, 18h, 20h, 22h' },
      { name: 'Padrão ímpares', times: '01h, 03h, 05h, 07h, 09h, 11h, 13h, 15h, 17h, 19h, 21h, 23h' },
    ],
  },
};

function getPresetsForPosology(posology: string): typeof SCHEDULE_PRESETS[string] | null {
  return SCHEDULE_PRESETS[posology] || null;
}

// Build synced preparation description from structured fields
// Ordem padronizada (segura p/ enfermagem):
//   SOLUTO > SOLUÇÃO > VIA > TEMPO/VAZÃO > INTERVALO
// Ex.: "Diluir 100 mg (10 mL) em 100 mL de SF 0,9%. EV. Correr em 4h (25 mL/h). Dose única."
// ── Fonte ÚNICA de verdade: quando um item conta como "BIC" (infusão contínua) ──
// Unifica a regra entre o corpo da prescrição (badge) e o PDF (segmentos), que
// antes divergiam: o corpo olhava diluente, o PDF olhava posologia — o mesmo item
// podia mostrar "BIC" num e não no outro (marcação residual/inconsistente).
// Bolus EV é mutuamente exclusivo e tem precedência (tratado em quem chama).
// isContinuousInfusion e buildPrepSegments foram movidas para
// src/lib/solutoToken.ts (isContinuousInfusionShared / buildPrepSegments) em
// 21/07/2026, para que o impresso principal e o da Prescrição Extra usem
// EXATAMENTE a mesma lógica de detalhamento de preparo/infusão. Reexporto
// isContinuousInfusion aqui com o nome antigo para não quebrar chamadas locais.
const isContinuousInfusion = isContinuousInfusionShared;

// Tokens estruturados para Line 2 do novo padrão de prescrição
function buildLine2Tokens(item: PrescriptionItem): Array<{ text: string; isBadge?: boolean }> {
  const tokens: Array<{ text: string; isBadge?: boolean }> = [];

  // Rotas enteral/subcutânea: apenas dose | via | intervalo
  const isEnteralOrSC = /subcutânea|SC|oral|VO|sublingual|intramuscular|IM|retal|tópica|nasal|ocular|ótica/i.test(item.route || '');
  const soluto = buildSolutoTokenLabeled(item);

  if (isEnteralOrSC) {
    if (soluto) tokens.push({ text: soluto });
    if (item.route && item.route !== '-') tokens.push({ text: routeShort(item.route) });
    if (item.posology && item.posology !== '-') tokens.push({ text: item.posology });
    return tokens;
  }

  // Liofilizado — reconstituição antes da diluição
  // Preparo (reconstituição, diluente, volume, tempo, vazão) vem de
  // buildPrepSegments — MESMA função do impresso (unificado 21/07/2026), para
  // tela compacta e papel mostrarem o mesmo detalhamento, incluindo o cálculo
  // de vazão e o "Vol.:" sempre visível. Antes a tela tinha lógica própria que
  // divergia (rótulo "Vol. final", escondia volume==diluente, sem "conforme
  // protocolo"). A dose e a via/intervalo continuam sendo montadas aqui, entre
  // o head e o tail, no estilo de tokens da tela.
  const { head, tail } = buildPrepSegments(item);
  const reconSeg = head.find((h) => h.startsWith('Reconstituir'));
  const headNoRecon = head.filter((h) => !h.startsWith('Reconstituir'));

  // Reconstituição (antes da dose)
  if (reconSeg) tokens.push({ text: reconSeg });

  // Dose
  if (soluto) tokens.push({ text: soluto });

  // Diluente + Volume (restante do head)
  headNoRecon.forEach((h) => tokens.push({ text: h }));

  // Via
  if (item.route && item.route !== '-') tokens.push({ text: routeShort(item.route) });

  // Intervalo
  if (item.posology && item.posology !== '-') tokens.push({ text: item.posology });

  // Modo (BIC/Bolus) + Tempo + Vazão (tail) — "BIC" vira badge na tela.
  tail.forEach((t) => tokens.push(t === 'BIC' ? { text: 'BIC', isBadge: true } : { text: t }));

  return tokens;
}

// ── Controle de ativação da reconstituição automática (Correção C) ──────────────
// LIGADO em 21/07/2026 a pedido do gestor: "reconstituições e sua ligação
// automática ao fluxo, sem depender do campo de recomendações". Fundamentos:
// (1) a lista-fonte (RECONSTITUTION em ivMedicationFlags.ts) é curada e cita a
// fonte por entrada (ANVISA/ASHP/IDSA/Sanford); (2) os valores entram como
// SUGESTÃO EDITÁVEL — só preenchem campos vazios; (3) o feedback à farmácia
// (auditReconstitution.ts) já registra aceite/edição de cada sugestão, então
// sugestões consistentemente editadas viram novos defaults; (4) o Guia ATB já
// aplicava a MESMA lista — ligar aqui elimina a assimetria em que o mesmo
// medicamento entrava COM reconstituição via Guia e SEM via catálogo direto.
const RECONSTITUTION_AUTOFILL_ENABLED = true;

/**
 * Autofills clínicos para itens IV — FONTE ÚNICA dos 4 blocos (perfil de
 * infusão, evidência estrutural, bolsa-pronta, reconstituição). Preenche
 * apenas campos vazios; a ordem importa (bolsa-pronta sobrescreve diluente
 * sugerido; reconstituição respeita o que já foi preenchido). Chamada por
 * createItem E applyQuickTemplate para que todo caminho de entrada produza
 * o mesmo item.
 */
function applyIvClinicalAutofills(baseItem: PrescriptionItem, medName: string, presentation: string | undefined, isIV: boolean): void {
  // 1) Perfil de infusão (Sprint B) — preenche apenas campos vazios
  if (isIV) {
    const profile = getInfusionProfile(medName);
    if (profile) Object.assign(baseItem, applyInfusionProfileDefaults(baseItem, profile));
  }
  // 2) Evidência clínica — campos ESTRUTURAIS (nunca a dose: faixas terapêuticas)
  {
    const ev = getEvidenceSuggestion(medName);
    if (ev) {
      const isEmptyField = (v?: string) => !v || !v.trim() || v.trim() === '-';
      if (ev.defaultRoute && isEmptyField(baseItem.route)) baseItem.route = ev.defaultRoute;
      if (ev.defaultPosology && isEmptyField(baseItem.posology)) baseItem.posology = ev.defaultPosology;
      // BUGFIX (07/08/2026): campos de infusão (diluente, volume, tempo) só fazem
      // sentido em vias EV. Antes eram aplicados incondicionalmente pelo nome do
      // medicamento — ex: Omeprazol VO recebia diluent='SF0,9%', volumeTotal='100',
      // infusionTime='30min' da sugestão IV, e esses valores apareciam no modo
      // compactado e na folha impressa como "diluir em SF0,9% 100mL, correr em 30min",
      // que é clinicamente errado para via oral.
      // A sugestão clínica tem uma única entrada por nome (ex: 'omeprazol' → IV),
      // não por apresentação — então sem esta guarda, ela contaminava qualquer
      // variante oral/IM/SC/tópica do mesmo medicamento.
      if (isIV) {
        if (ev.diluent && isEmptyField(baseItem.diluent)) baseItem.diluent = ev.diluent;
        if (ev.volumeTotal && isEmptyField(baseItem.volumeTotal)) baseItem.volumeTotal = ev.volumeTotal;
        if (ev.infusionTime && isEmptyField(baseItem.infusionTime)) {
          baseItem.infusionTime = ev.infusionTime;
          if (ev.infusionTimeUnit) baseItem.infusionTimeUnit = ev.infusionTimeUnit as 'min' | 'h';
        }
      }
    }
  }
  // 3) Bolsa pronta / pré-misturada — NÃO diluir (sobrescreve sugestão genérica)
  if (isIV && /(\bbolsa\b|\bbag\b|pr[eé].?mistur|solu[çc][aã]o pronta|ready.?to.?use|RTU)/i.test(presentation || '')) {
    baseItem.diluent = 'sem_diluente';
    baseItem.diluentVolume = '';
  }
  // 4) Reconstituição (lista curada com fontes) — sugestão editável, só vazios
  if (RECONSTITUTION_AUTOFILL_ENABLED && isIV && !baseItem.reconstitutionSolvent) {
    const recon = getReconstitutionDefault(medName);
    if (recon.required) {
      baseItem.reconstitutionSolvent = recon.solvent || 'AD';
      baseItem.reconstitutionVolume = recon.volumeMl || '';
    }
    const isEmptyF = (v?: string) => !v || !v.trim() || v.trim() === '-';
    if (recon.finalDiluent && isEmptyF(baseItem.diluent)) baseItem.diluent = recon.finalDiluent;
    if (recon.finalVolumeMl && isEmptyF(baseItem.diluentVolume)) baseItem.diluentVolume = recon.finalVolumeMl;
    if (recon.infusionTimeMin && isEmptyF(baseItem.infusionTime)) {
      baseItem.infusionTime = recon.infusionTimeMin;
      baseItem.infusionTimeUnit = 'min';
    }
  }
}

// buildPrepDescription e buildInlinePrepLine (formatos antigos de preparo em
// prosa/inline) foram REMOVIDAS em 21/07/2026: eram código morto (nenhum call
// site — o único uso restante era um bloco {false && ...} marcado DEPRECATED)
// e tinham lógica de preparo divergente da fonte única (escondiam volume==
// diluente, rótulos diferentes). Toda renderização de preparo usa agora
// buildPrepSegments (src/lib/solutoToken.ts) — tela compacta, impresso e extra.


/**
 * Separa o preparo em duas partes para a NOVA ORDEM do PDF (dose → diluente → … ):
 *   head = [Reconstituir, Dil.: / Sem diluente, Vol.:]  → vem COLADO à dose
 *   tail = [Modo (BIC/Bolus), Correr em, Vazão]         → vem DEPOIS de via/intervalo
 * Preserva integralmente os mesmos campos de buildInlinePrepLine — só reordena.
 */
// buildPrepSegments movida para src/lib/solutoToken.ts (ver nota acima em
// isContinuousInfusion). Importada no topo do arquivo. Mantida a mesma
// assinatura { head, tail } para não alterar os call sites.


export interface PatientHeader {
  name: string;
  birthDate: string;
  age: string;
  sex: string;
  bed: string;
  unit: string;
  record: string;
  admissionDate: string;
  utiAdmissionDate: string;
  weight: string;
  allergies: string;
  motherName: string;
  /** Nome social (cadastro) — só aparece no cabeçalho do impresso quando preenchido. */
  socialName?: string;
  address: string;
  city: string;
  encounterCode?: string;
  chiefComplaint?: string;
  vitalSigns?: string;
  riskClassification?: string;
  /** CID principal (so o codigo) — linha "CID" do cabecalho do impresso, como no round. */
  diagnosisCid?: string;
  /** Hipoteses diagnosticas em uma linha ("a • b") — linha do cabecalho do impresso, como no round. */
  diagnosisHypotheses?: string;
  /** Antecedentes / comorbidades da evolucao em uma linha — divide a linha do CID no impresso. */
  diagnosisAntecedentes?: string;
}


/**
 * CSS de impressao da prescricao oficial: esconde a pagina e mostra so o portal
 * #prescription-print-root. Compartilhado com o Historico do paciente, que
 * reimprime a prescricao no mesmo layout.
 */
export const PRESCRIPTION_PRINT_CSS = `
        @media print {
          /* Margem inferior maior reserva espaço para o rodapé fixo + numeração */
          @page {
            size: A4 portrait;
            margin: 5mm 12mm 16mm 12mm;
          }
          /* Numeração de página nativa do motor de impressão (robusta) */
          @page {
            @bottom-right {
              content: "Pág. " counter(page) "/" counter(pages);
              font-size: 6pt;
              color: #94a3b8;
            }
          }
          html, body { display: block !important; height: auto !important; overflow: visible !important; background: #ffffff !important; }
          body > *:not(#prescription-print-root) { display: none !important; }
          #prescription-print-root {
            display: block !important;
            position: static !important;
            inset: auto !important;
            width: auto !important;
            min-height: auto !important;
            opacity: 1 !important;
            visibility: visible !important;
            pointer-events: auto !important;
            background: #ffffff !important;
          }
          #prescription-print-root * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          /* Rodapé de identificação repetido em todas as páginas */
          #prescription-page-footer {
            display: block !important;
            position: fixed;
            bottom: 0;
            left: 0;
            right: 0;
          }
        }
        #prescription-page-footer { display: none; }
      `;

// TAB_ORDER e CATEGORY_ICONS vivem em components/prescricao/categoriasPrescricao.ts
// (compartilhados com a busca global); reexportado aqui para quem ja importava daqui.
export { TAB_ORDER };

// Container temático harmônico por categoria de prescrição.
// Identidade visual unificada no AZUL INSTITUCIONAL (slate/blue) para todas as
// categorias clínicas, mantendo apenas `high_alert` em vermelho por convenção
// ISMP-Brasil (alta vigilância). Variações sutis apenas em saturação/opacidade
// do border-l para preservar leitura visual das seções.
export function getCategoryContainerClass(category?: string): string {
  const base = "relative rounded-md p-2 border";
  // Azul institucional unificado (mesmo tom da plataforma — slate-50 + border-l blue-700)
  const blue = `${base} bg-muted/70 border-border/70 border-l-[3px] border-l-primary/70`;
  switch (category) {
    case 'high_alert':
      // CONVENÇÃO ISMP — mantém vermelho para sinal cromático de segurança no container
      return `${base} bg-critical-soft/50 border-critical-border/60 border-l-[3px] border-l-red-500/70`;
    case 'nutrition':
    case 'hydration':
    case 'replacement':
    case 'antimicrobial':
    case 'inhalation':
    case 'hemotherapy':
    case 'care':
    case 'nonstandard':
    case 'medication':
    default:
      return blue;
  }
}

// Acento de campo (border + focus ring) — unificado no azul institucional.
// `high_alert` mantém o vermelho coerente com o container.
export function getCategoryFieldAccent(category?: string): { border: string; ring: string; descendantOverrides: string } {
  if (category === 'high_alert') {
    return { border: 'border-critical-border/70 focus-visible:border-critical', ring: 'focus-visible:ring-critical/60', descendantOverrides: '[&_input.bg-card]:border-critical-border/70 [&_input.bg-card]:focus-visible:ring-critical/60 [&_button.bg-card]:border-critical-border/70 [&_button.bg-card]:focus-visible:ring-critical/60' };
  }
  return {
    border: 'border-primary/30 focus-visible:border-primary',
    ring: 'focus-visible:ring-primary/40',
    descendantOverrides: '[&_input.bg-card]:border-primary/20 [&_input.bg-card]:focus-visible:ring-primary/40 [&_button.bg-card]:border-primary/20 [&_button.bg-card]:focus-visible:ring-primary/40',
  };
}


// --- Autocomplete Component ---
function MedicationAutocomplete({
  source,
  onSelect,
  placeholder,
  getFavoriteCount,
  onAssistantClick,
  assistantTooltip,
  category,
  agruparPorTipo = false,
}: {
  source: MedicationEntry[];
  onSelect: (med: MedicationEntry) => void;
  placeholder: string;
  getFavoriteCount?: (id: string) => number;
  onAssistantClick?: () => void;
  assistantTooltip?: string;
  category?: string;
  /** ARS-02: resultados agrupados por tipo (busca unificada da prescricao extra). `category` vira o grupo priorizado. */
  agruparPorTipo?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // Cancela o blur agendado ao re-focar (evita o dropdown sumir com um timer
  // stale — mesmo padrao do GlobalPrescriptionSearch).
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const favCount = getFavoriteCount ?? (() => 0);
  const accent = getCategoryFieldAccent(category);

  const filtered = useMemo(() => {
    return fuzzySearch(query, source, favCount, agruparPorTipo ? 20 : 10);
  }, [query, source, favCount, agruparPorTipo]);

  const handleSelect = (med: MedicationEntry) => {
    onSelect(med);
    setQuery("");
    setFocused(false);
    inputRef.current?.blur();
  };

  return (
    <div className="relative">
      <div className="relative flex items-center gap-1">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => { if (blurTimer.current) { clearTimeout(blurTimer.current); blurTimer.current = null; } setFocused(true); }}
            onBlur={() => { blurTimer.current = setTimeout(() => setFocused(false), 200); }}
            placeholder={placeholder}
            className={cn(
              "pl-8 bg-background/60 h-7 text-xs transition-colors",
              category ? `${accent.border} ${accent.ring}` : "border-border/50 focus:border-primary/50",
              onAssistantClick && "pr-8"
            )}
          />
          {onAssistantClick && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={onAssistantClick}
                  className="absolute right-1 top-1/2 -translate-y-1/2 h-5 w-5 rounded-md flex items-center justify-center bg-primary/15 border border-primary/30 text-primary hover:from-primary/25 hover:to-primary/10 transition-all"
                  aria-label={assistantTooltip || "Abrir assistente"}
                >
                  <Sparkles className="h-3 w-3" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="left" className="text-xs">
                {assistantTooltip || "Abrir assistente"}
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>
      {focused && filtered.length > 0 && (
        <div className="absolute z-50 top-full mt-1 w-full rounded-lg border border-border bg-popover shadow-md max-h-64 overflow-y-auto">
          {(agruparPorTipo
            ? agruparPorCategoria(filtered, category)
            : [{ categoria: "", itens: filtered }]
          ).map((grupo) => (
          <React.Fragment key={grupo.categoria || "todos"}>
          {agruparPorTipo && (
            <div className="sticky top-0 z-10 bg-muted/90 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground backdrop-blur">
              {CATEGORY_CONFIG[grupo.categoria as PrescriptionCategory]?.label ?? grupo.categoria}
            </div>
          )}
          {grupo.itens.map((med) => {
            const fav = favCount(med.id);
            return (
              <button
                key={med.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelect(med)}
                className="w-full px-3 py-3 text-left hover:bg-accent/50 transition-colors flex items-center justify-between gap-2 border-b border-border/30 last:border-0"
              >
                <div className="min-w-0">
                  <span className="text-sm font-medium text-foreground block truncate">
                    {fav > 0 && <Star className="inline h-3 w-3 mr-1 fill-amber-400 text-warning" />}
                    {med.name}
                    {med.highAlert && <AlertTriangle className="inline h-3 w-3 ml-1 text-critical" />}
                  </span>
                  <span className="text-xs text-muted-foreground block truncate">
                    {med.isStandard && (
                      <Badge variant="outline" className="mr-1 text-xs px-1 py-0 h-4 border-released/60 text-released-on-soft bg-released/10">
                        PADRÃO HMDM
                      </Badge>
                    )}
                    <span className="normal-case">{formatPresentation(med.presentation)}</span>
                  </span>
                </div>
                {med.defaultRoute !== '-' && (
                  <Badge variant="outline" className="text-xs shrink-0">{med.defaultRoute}</Badge>
                )}
              </button>
            );
          })}
          </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}


// Compute ATB day text dynamically (D{n} — DD/MM/AAAA (início … previsão …))
// buildAtbDayLine: movida para @/lib/atbLine (fonte única — o impresso extra
// não mostrava a linha ATB; unificado 21/07/2026).


// --- Nutrition fields (specific structured controls per nutrition subtype) ---
// Renderizado no modo expandido para itens da categoria 'nutrition' no lugar
// dos campos de medicação. Todos os campos são OPCIONAIS.
const NutFieldLabel = ({ children }: { children: React.ReactNode }) => (
  <span className="text-xs text-muted-foreground font-medium whitespace-nowrap">{children}</span>
);
const NutTinyInput = (props: React.InputHTMLAttributes<HTMLInputElement>) => (
  <Input {...props} className={cn("h-6 text-xs bg-card border-border", props.className)} />
);
// Input com sufixo de unidade fixo à direita (ex.: "1500 mL")
const NutSuffixInput = ({
  value, onChange, suffix, width = 'w-24', placeholder, type = 'number', inputMode = 'decimal',
}: {
  value: string;
  onChange: (v: string) => void;
  suffix: string;
  width?: string;
  placeholder?: string;
  type?: string;
  inputMode?: 'decimal' | 'numeric' | 'text';
}) => (
  <div className={cn("relative inline-flex items-center", width)}>
    <Input
      type={type}
      inputMode={inputMode}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="h-7 text-xs font-medium pr-8 bg-card border-released-border focus-visible:ring-released/60"
    />
    <span className="absolute right-2 text-xs font-medium text-released-on-soft pointer-events-none select-none">
      {suffix}
    </span>
  </div>
);

function NutritionFields({
  item,
  onUpdate,
}: {
  item: PrescriptionItem;
  onUpdate: (id: string, field: keyof PrescriptionItem, value: string) => void;
}) {
  const subtype: NonNullable<PrescriptionItem['nutritionType']> =
    item.nutritionType ?? detectNutritionType(item.name) ?? 'diet_enteral';


  const setSubtype = (v: string) => onUpdate(item.id, 'nutritionType', v);

  // Sincronização Vol/dia ↔ Vazão para BIC contínua / Bomba ciclada
  const isContinuousMode = item.nutMode === 'Contínua BIC' || item.nutMode === 'Bomba ciclada';
  const isBolusMode = item.nutMode === 'Bolus' || item.nutMode === 'Gravitacional intermitente';
  const setVolDay = (v: string) => {
    onUpdate(item.id, 'nutVolDay', v);
    const n = parseDecimalBR(v);
    if (isContinuousMode && !isNaN(n) && n > 0) {
      const rate = Math.round(n / 24);
      onUpdate(item.id, 'infusionRate', String(rate));
    }
  };
  const setRate = (v: string) => {
    onUpdate(item.id, 'infusionRate', v);
    const n = parseDecimalBR(v);
    if (isContinuousMode && !isNaN(n) && n > 0) {
      onUpdate(item.id, 'nutVolDay', String(n * 24));
    }
  };

  // Vol/adm calculado para Bolus a partir de Vol/dia ÷ nº fracionamentos (parse simples "6x" ou "6")
  const bolusFractionN = (() => {
    const m = (item.nutFraction || '').match(/(\d+)\s*x?/i);
    return m ? parseInt(m[1], 10) : 0;
  })();
  const bolusVolPerAdm = (() => {
    const v = parseDecimalBR(item.nutVolDay || '');
    if (!isNaN(v) && bolusFractionN > 0) return Math.round(v / bolusFractionN);
    return null;
  })();

  // === Listas de opções da nova solicitação de dieta ===
  // Vocabulario unico com o assistente — ver src/lib/oralConsistency.ts.
  // Antes eram duas listas (6 aqui, 7 la) e um mapa achatando uma na outra,
  // que fazia "Semilíquida" virar "Pastosa" no caminho.
  const ORAL_DIET_TYPES = ORAL_DIET_CONSISTENCIES;
  const ENTERAL_DIET_TYPES = ['Polimérica padrão', 'Polimérica hipercalórica', 'Oligomérica', 'Específica diabético', 'Específica renal', 'Específica hepatopata', 'Imunomoduladora', 'Pediátrica'];
  const SUPPLEMENT_TYPES = ['Hiperproteico', 'Hipercalórico', 'Específico diabético', 'Específico renal', 'Espessante', 'Módulo de proteína', 'Módulo de fibra'];
  const DIET_PROFILES = ['Geral', 'Diabético', 'Cardiopata/Hipertenso', 'Renal', 'Hepatopata', 'Anêmico', 'Gastrointestinal', 'Pós-operatório', 'Oncológico', 'Pediátrico', 'Idoso'];
  // Vocabulario unico com o assistente — ver src/lib/enteralRoutes.ts. Antes
  // cada lado escrevia a via de um jeito e o seletor abria vazio.
  const ENTERAL_ROUTES = ENTERAL_ROUTE_VALUES;
  const SUPPLEMENT_ROUTES = SUPPLEMENT_ROUTE_OPTIONS;
  const DIET_INTERVALS = ['2/2h', '3/3h', '4/4h', '6/6h', '8/8h', '12/12h', '24h', 'Contínua'];
  const DIET_STEPS = ['1', '2', '3', '4', '5', '6', '7', '8'];

  // Componentes auxiliares compactos
  const SelectField = ({ label, value, options, onChange, placeholder = '—', width = 'w-40' }: {
    label: string; value: string | undefined; options: string[]; onChange: (v: string) => void; placeholder?: string; width?: string;
  }) => (
    <div className="flex items-center gap-1">
      <NutFieldLabel>{label}:</NutFieldLabel>
      <Select value={value || ''} onValueChange={onChange}>
        <SelectTrigger className={cn("h-7 text-xs font-medium bg-card border-released-border focus-visible:ring-released/60", width)}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map(o => <SelectItem key={o} value={o} className="text-xs">{o}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  /**
   * Perfil da dieta: SELECAO MULTIPLA.
   *
   * Um paciente pode precisar de dieta hipossodica E para diabetico ao mesmo
   * tempo. O assistente sempre permitiu escolher varios e os enviava unidos por
   * virgula; aqui havia um seletor de escolha unica, com OUTRO vocabulario --
   * entao o campo abria vazio e metade da prescricao se perdia no caminho.
   * Ver src/lib/dietProfiles.ts.
   */
  const ProfileField = ({ item, onUpdate, width = 'w-64' }: {
    item: PrescriptionItem; onUpdate: (id: string, field: string, value: string) => void; width?: string;
  }) => {
    const selecionados = readDietProfiles(item.dietProfile);
    const alterna = (perfil: string) => {
      const novo = selecionados.includes(perfil)
        ? selecionados.filter(p => p !== perfil)
        : [...selecionados, perfil];
      onUpdate(item.id, 'dietProfile', writeDietProfiles(novo));
    };
    return (
      <div className="flex items-center gap-1">
        <NutFieldLabel>Perfil:</NutFieldLabel>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              className={cn("h-7 justify-between px-2 text-xs font-medium bg-card border-released-border", width)}
            >
              {/* Ate tres perfis aparecem por extenso; so a partir do quarto
                  vira contagem. Resumir em "2 perfis" logo no segundo escondia
                  justamente a informacao que o medico acabou de configurar. */}
              <span className="truncate">
                {selecionados.length === 0
                  ? '—'
                  : selecionados.length <= 3
                    ? selecionados.join(', ')
                    : `${selecionados.slice(0, 3).join(', ')} +${selecionados.length - 3}`}
              </span>
              <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-80 p-3">
            <p className="text-xs text-muted-foreground mb-2">
              Selecione quantas condições o paciente tiver. A característica que cada uma impõe à dieta aparece ao lado.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {DIET_PROFILE_OPTIONS.map(o => {
                const sel = selecionados.includes(o.label);
                return (
                  <button
                    key={o.key}
                    type="button"
                    title={o.efeito}
                    onClick={() => alterna(o.label)}
                    className={cn(
                      "text-xs px-2.5 py-1.5 rounded-lg border transition-all text-left",
                      sel
                        ? "border-released bg-released text-white"
                        : "border-border hover:border-released-border",
                    )}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
            {selecionados.length > 0 && (
              <p className="mt-3 border-t border-border pt-2 text-xs text-muted-foreground">
                Dieta: {DIET_PROFILE_OPTIONS.filter(o => selecionados.includes(o.label)).map(o => o.efeito).join(' · ')}
              </p>
            )}
          </PopoverContent>
        </Popover>
      </div>
    );
  };

  // Mini-toggle (2 opções) reutilizável
  const MiniToggle = ({ value, options, onChange }: { value: string; options: { v: string; label: string }[]; onChange: (v: string) => void }) => (
    <div className="inline-flex rounded-md border border-released-border overflow-hidden h-7 bg-card">
      {options.map(o => (
        <button
          key={o.v}
          type="button"
          onClick={() => onChange(o.v)}
          className={cn(
            "px-2 text-xs font-medium transition",
            value === o.v
              ? "bg-released text-white"
              : "text-released-on-soft hover:bg-released-soft"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );

  // Bloco "Intervalo ↔ Etapas" (switch)
  const scheduleMode: 'interval' | 'steps' = item.nutScheduleMode ?? 'interval';
  const ScheduleSwitch = (
    <div className="flex items-center gap-2">
      <MiniToggle
        value={scheduleMode}
        options={[{ v: 'interval', label: 'Intervalo' }, { v: 'steps', label: 'Etapas' }]}
        onChange={(v) => onUpdate(item.id, 'nutScheduleMode', v)}
      />
      {scheduleMode === 'interval' ? (
        <Select value={item.dietInterval || ''} onValueChange={(v) => onUpdate(item.id, 'dietInterval', v)}>
          <SelectTrigger className="h-7 text-xs font-medium bg-card border-released-border w-28">
            <SelectValue placeholder="—" />
          </SelectTrigger>
          <SelectContent>
            {DIET_INTERVALS.map(o => <SelectItem key={o} value={o} className="text-xs">{o}</SelectItem>)}
          </SelectContent>
        </Select>
      ) : (
        <Select value={item.nutSteps || ''} onValueChange={(v) => onUpdate(item.id, 'nutSteps', v)}>
          <SelectTrigger className="h-7 text-xs font-medium bg-card border-released-border w-28">
            <SelectValue placeholder="—" />
          </SelectTrigger>
          <SelectContent>
            {DIET_STEPS.map(o => <SelectItem key={o} value={o} className="text-xs">{o} {o === '1' ? 'etapa/dia' : 'etapas/dia'}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
    </div>
  );

  // Bloco "Correr em" (switch mL/h ↔ gts/min).
  //
  // So faz sentido em infusao CONTINUA. Em dieta intermitente ou em bolus o
  // que a equipe precisa saber e o volume POR TOMADA — uma vazao horaria ali
  // nao corresponde a nada que se administre, e o placeholder "62" fazia o
  // campo parecer preenchido. Quando nao e continua, mostra-se o volume por
  // tomada, derivado do volume/dia e do numero de tomadas.
  const rateMode: 'mlh' | 'gtt' = item.nutRateMode ?? 'mlh';
  const modoContinuo = !item.dietInterval
    || /cont[ií]nu|bic|24\s*h/i.test(item.dietInterval || '');
  const volPorTomada = (() => {
    const vd = parseFloat((item.nutVolDay || '').replace(',', '.'));
    const n = parseInt((item.nutFraction || '').replace(/\D/g, ''), 10);
    if (!Number.isFinite(vd) || vd <= 0 || !Number.isFinite(n) || n <= 0) return null;
    return Math.round(vd / n);
  })();
  const PerIntake = (
    <div className="flex items-center gap-2">
      <NutFieldLabel>Por tomada:</NutFieldLabel>
      <span className="text-xs font-medium text-released-on-soft whitespace-nowrap">
        {volPorTomada !== null ? `≈ ${volPorTomada} mL` : '—'}
      </span>
    </div>
  );
  const RateSwitch = (
    <div className="flex items-center gap-2">
      <NutFieldLabel>Correr em:</NutFieldLabel>
      <MiniToggle
        value={rateMode}
        options={[{ v: 'mlh', label: 'mL/h' }, { v: 'gtt', label: 'gts/min' }]}
        onChange={(v) => onUpdate(item.id, 'nutRateMode', v)}
      />
      <NutSuffixInput
        value={item.infusionRate || ''}
        onChange={(v) => onUpdate(item.id, 'infusionRate', v)}
        suffix={rateMode === 'gtt' ? 'gts/min' : 'mL/h'}
        placeholder={rateMode === 'gtt' ? '30' : '62'}
      />
    </div>
  );

  // Orientacao do assistente: derivada da configuracao, nao editavel. Fica
  // ACIMA das recomendacoes para deixar claro quem escreveu o que — o medico
  // reconhece de imediato o que e dele e o que o sistema deduziu.
  /**
   * Orientacao do assistente: OPCIONAL, aplicada por escolha do medico.
   *
   * Antes ela ocupava um bloco fixo acima das Recomendacoes, sempre visivel e
   * so de leitura -- o item passava a ter dois textos concorrendo pelo mesmo
   * espaco, e o medico nao tinha o que fazer com aquele.
   *
   * Agora e um botao discreto ao lado do rotulo. Clicar acrescenta o texto ao
   * campo de Recomendacoes, que continua sendo do medico: ele edita, corta ou
   * remove o que quiser depois. Nada e escrito sem ele pedir, e o botao some
   * quando a orientacao ja esta aplicada.
   */
  const orientacaoAplicada = !!item.guidance
    && (item.instructions || "").includes(item.guidance);

  const aplicarOrientacao = () => {
    if (!item.guidance) return;
    const atual = (item.instructions || "").trim();
    onUpdate(item.id, 'instructions', atual ? `${atual} · ${item.guidance}` : item.guidance);
  };

  const RecommendationsField = (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <NutFieldLabel>Recomendações:</NutFieldLabel>
        {item.guidance && !orientacaoAplicada && (
          <button
            type="button"
            onClick={aplicarOrientacao}
            title={item.guidance}
            className="inline-flex items-center gap-1 rounded border border-released-border/70 bg-released-soft/40 px-1.5 py-0.5 text-[11px] font-medium text-released-on-soft transition-colors hover:bg-released-soft"
          >
            <Sparkles className="h-3 w-3" aria-hidden />
            Aplicar orientação do assistente
          </button>
        )}
      </div>
      <Textarea
        value={item.instructions}
        onChange={(e) => onUpdate(item.id, 'instructions', e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
        className="min-h-[44px] text-xs bg-muted/10 border-border/20 italic focus:not-italic"
        placeholder="Orientações à equipe (restrições, alergias, conduta em caso de intolerância, metas calóricas, observações específicas...)"
      />
    </div>
  );

  // ============== MODO MANUAL (modalidade + recomendações apenas) ==============
  if (item.nutManual) {
    const MODALITY_LABELS: Record<string, string> = {
      diet_oral: 'Oral', diet_enteral: 'Enteral', diet_parenteral: 'Parenteral',
      supplement: 'Suplementação', zero: 'Zero (jejum)', water: 'Água', npt: 'NPT',
    };
    return (
      <div className={cn(getCategoryContainerClass('nutrition'), getCategoryFieldAccent('nutrition').descendantOverrides, "space-y-2")}>
        <div className="flex items-center gap-2 flex-wrap">
          <NutFieldLabel>Modalidade:</NutFieldLabel>
          <Select value={subtype} onValueChange={(v) => {
            setSubtype(v);
            const label = MODALITY_LABELS[v] || v;
            onUpdate(item.id, 'name', label);
          }}>
            <SelectTrigger className="h-6 text-xs bg-card border-released-border w-44">
              <SelectValue>{MODALITY_LABELS[subtype] || subtype}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="diet_oral" className="text-xs">Oral</SelectItem>
              <SelectItem value="diet_enteral" className="text-xs">Enteral</SelectItem>
              <SelectItem value="diet_parenteral" className="text-xs">Parenteral</SelectItem>
              <SelectItem value="supplement" className="text-xs">Suplementação</SelectItem>
              <SelectItem value="zero" className="text-xs">Zero (jejum)</SelectItem>
            </SelectContent>
          </Select>
          <span className="text-xs px-2 py-1 rounded-md bg-released-soft text-released-on-soft font-medium uppercase tracking-wide">manual</span>
        </div>
        {RecommendationsField}
      </div>
    );
  }




  return (
    <div className={cn(getCategoryContainerClass('nutrition'), getCategoryFieldAccent('nutrition').descendantOverrides, "space-y-2")}>
      {/* Header com tipo de modalidade (somente leitura visual) */}
      <div className="flex items-center gap-2 flex-wrap">
        <NutFieldLabel>Modalidade:</NutFieldLabel>
        <Select value={subtype} onValueChange={setSubtype}>
          <SelectTrigger className="h-6 text-xs bg-card border-border w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="diet_oral" className="text-xs">Dieta oral</SelectItem>
            <SelectItem value="diet_enteral" className="text-xs">Dieta enteral</SelectItem>
            <SelectItem value="diet_parenteral" className="text-xs">Dieta parenteral</SelectItem>
            <SelectItem value="zero" className="text-xs">Dieta zero</SelectItem>
            <SelectItem value="supplement" className="text-xs">Suplementação</SelectItem>
            <SelectItem value="water" className="text-xs">Água / Hidratação (legado)</SelectItem>
            <SelectItem value="npt" className="text-xs">NPT (legado)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* ============== ORAL ============== */}
      {subtype === 'diet_oral' && (
        <>
          <div className="flex items-center gap-2 flex-wrap px-3 py-2 rounded-md bg-released-soft/70 border border-released-border/60 border-l-[3px] border-l-emerald-500/70">
            <UtensilsCrossed className="h-3.5 w-3.5 text-released-on-soft shrink-0" />
            <SelectField label="Tipo" value={normalizeConsistency(item.dietType)} options={ORAL_DIET_TYPES} onChange={(v) => onUpdate(item.id, 'dietType', v)} width="w-44" />
            <ProfileField item={item} onUpdate={onUpdate} width="w-64" />
            {/* Sem "Quantidade": dieta oral se prescreve por consistencia e
                intervalo, nao por volume. Quem serve a bandeja nao mede mL, e
                o campo em branco so ocupava espaco na linha. Volume/dia segue
                existindo para enteral e parenteral, onde e a propria
                prescricao. */}
            <SelectField label="Intervalo" value={item.dietInterval} options={DIET_INTERVALS} onChange={(v) => onUpdate(item.id, 'dietInterval', v)} width="w-28" />
          </div>
          {RecommendationsField}
        </>
      )}

      {/* ============== ENTERAL ============== */}
      {subtype === 'diet_enteral' && (
        <>
          <div className="space-y-2 px-3 py-2 rounded-md bg-released-soft/70 border border-released-border/60 border-l-[3px] border-l-emerald-500/70">
            <div className="flex items-center gap-2 flex-wrap">
              <UtensilsCrossed className="h-3.5 w-3.5 text-released-on-soft shrink-0" />
              <SelectField label="Tipo" value={item.dietType} options={ENTERAL_DIET_TYPES} onChange={(v) => onUpdate(item.id, 'dietType', v)} width="w-52" />
              <SelectField label="Via" value={normalizeEnteralRoute(item.route)} options={ENTERAL_ROUTES} onChange={(v) => onUpdate(item.id, 'route', v)} width="w-44" />
              <ProfileField item={item} onUpdate={onUpdate} width="w-64" />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <NutFieldLabel>Vol/dia:</NutFieldLabel>
              <NutSuffixInput value={item.nutVolDay || ''} onChange={(v) => onUpdate(item.id, 'nutVolDay', v)} suffix="mL" placeholder="1500" />
              {scheduleMode === 'steps' && (() => {
                const vd = parseFloat((item.nutVolDay || '').replace(',', '.'));
                const st = parseInt(item.nutSteps || '', 10);
                if (!isNaN(vd) && vd > 0 && st > 0) {
                  return <span className="text-xs font-medium text-released-on-soft whitespace-nowrap">≈ {Math.round(vd / st)} mL/etapa</span>;
                }
                return null;
              })()}
              {ScheduleSwitch}
              {modoContinuo ? RateSwitch : PerIntake}
            </div>
          </div>
          {RecommendationsField}
        </>
      )}

      {/* ============== PARENTERAL ============== */}
      {subtype === 'diet_parenteral' && (
        <>
          <div className="space-y-2 px-3 py-2 rounded-md bg-released-soft/70 border border-released-border/60 border-l-[3px] border-l-emerald-500/70">
            <div className="flex items-center gap-2 flex-wrap">
              <Droplets className="h-3.5 w-3.5 text-released-on-soft shrink-0" />
              <SelectField label="Tipo" value={item.dietType} options={ENTERAL_DIET_TYPES} onChange={(v) => onUpdate(item.id, 'dietType', v)} width="w-52" />
              <div className="flex items-center gap-1">
                <NutFieldLabel>Via:</NutFieldLabel>
                <Input value="Endovenosa" disabled className="h-7 text-xs font-medium bg-released-soft/60 border-released-border w-36" />
              </div>
              <ProfileField item={item} onUpdate={onUpdate} width="w-64" />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <NutFieldLabel>Vol/dia:</NutFieldLabel>
              <NutSuffixInput value={item.nutVolDay || ''} onChange={(v) => onUpdate(item.id, 'nutVolDay', v)} suffix="mL" placeholder="2000" />
              {scheduleMode === 'steps' && (() => {
                const vd = parseFloat((item.nutVolDay || '').replace(',', '.'));
                const st = parseInt(item.nutSteps || '', 10);
                if (!isNaN(vd) && vd > 0 && st > 0) {
                  return <span className="text-xs font-medium text-released-on-soft whitespace-nowrap">≈ {Math.round(vd / st)} mL/etapa</span>;
                }
                return null;
              })()}
              {ScheduleSwitch}
              {modoContinuo ? RateSwitch : PerIntake}
            </div>
          </div>
          {RecommendationsField}
        </>
      )}

      {/* ============== ZERO ============== */}
      {subtype === 'zero' && (
        <>
          <div className="px-3 py-2 rounded-md bg-warning-soft/70 border border-warning-border/60 border-l-[3px] border-l-amber-500/70 space-y-1">
            <NutFieldLabel>Motivo do jejum:</NutFieldLabel>
            <Input
              value={item.nutZeroReason || ''}
              onChange={(e) => onUpdate(item.id, 'nutZeroReason', e.target.value)}
              placeholder="pré-operatório, broncoaspiração, íleo, avaliação..."
              className="h-7 text-xs font-medium bg-card border-warning-border"
            />
          </div>
          {RecommendationsField}
        </>
      )}

      {/* ============== SUPLEMENTAÇÃO ============== */}
      {subtype === 'supplement' && (
        <>
          <div className="space-y-2 px-3 py-2 rounded-md bg-released-soft/70 border border-released-border/60 border-l-[3px] border-l-emerald-500/70">
            <div className="flex items-center gap-2 flex-wrap">
              <UtensilsCrossed className="h-3.5 w-3.5 text-released-on-soft shrink-0" />
              <SelectField label="Tipo" value={item.dietType} options={SUPPLEMENT_TYPES} onChange={(v) => onUpdate(item.id, 'dietType', v)} width="w-52" />
              <SelectField label="Via" value={item.route === 'Oral' ? 'Oral' : normalizeEnteralRoute(item.route)} options={SUPPLEMENT_ROUTES} onChange={(v) => onUpdate(item.id, 'route', v)} width="w-44" />
              <ProfileField item={item} onUpdate={onUpdate} width="w-64" />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <NutFieldLabel>Quantidade:</NutFieldLabel>
              <NutSuffixInput value={item.nutVolDay || ''} onChange={(v) => onUpdate(item.id, 'nutVolDay', v)} suffix="mL" placeholder="200" />
              <SelectField label="Intervalo" value={item.dietInterval} options={DIET_INTERVALS} onChange={(v) => onUpdate(item.id, 'dietInterval', v)} width="w-28" />
              <NutFieldLabel>Correr em:</NutFieldLabel>
              <NutSuffixInput value={item.infusionRate || ''} onChange={(v) => onUpdate(item.id, 'infusionRate', v)} suffix="mL/h" placeholder="—" />
            </div>
          </div>
          {RecommendationsField}
        </>
      )}

      {/* ============== LEGADO: água ============== */}
      {subtype === 'water' && (
        <>
          <div className="flex items-center gap-2 flex-wrap px-3 py-2 rounded-md bg-released-soft/70 border border-released-border/60 border-l-[3px] border-l-emerald-500/70">
            <Droplets className="h-3.5 w-3.5 text-released-on-soft shrink-0" />
            <NutFieldLabel>Vol/adm:</NutFieldLabel>
            <NutSuffixInput value={item.nutWaterVolPerAdmin || ''} onChange={(v) => onUpdate(item.id, 'nutWaterVolPerAdmin', v)} suffix="mL" placeholder="50" />
            {/* Mesma lista do assistente (29/12/2026): o texto livre obrigava o
                aprazamento a adivinhar a frequencia. Volume e frequencia
                recalculam a Meta/24h em updateItem (sincronizarAguaEditada). */}
            <SelectField label="Frequência" value={item.nutWaterFreq} options={opcoesFrequenciaAgua(item.nutWaterFreq)} onChange={(v) => onUpdate(item.id, 'nutWaterFreq', v)} placeholder="Selecione" width="w-48" />
            <NutFieldLabel>Meta/24h:</NutFieldLabel>
            <NutSuffixInput value={item.nutVolDay || ''} onChange={(v) => onUpdate(item.id, 'nutVolDay', v)} suffix="mL" placeholder="800" />
            {(() => {
              // Meta digitada que nao bate com volume x ofertas (ex.: item salvo
              // antes desta versao): avisa e oferece ajustar, sem mudar sozinho.
              const calc = totalAgua24h(item.nutWaterVolPerAdmin, item.nutWaterFreq);
              const meta = Number(String(item.nutVolDay ?? '').replace(',', '.'));
              if (calc === null || meta === calc) return null;
              return (
                <span className="basis-full flex items-center gap-2 text-[11px] text-warning-on-soft">
                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
                  {item.nutWaterVolPerAdmin} mL × {item.nutWaterFreq} = {calc} mL/24h{item.nutVolDay ? `, diferente da meta de ${item.nutVolDay} mL` : ''}.
                  <button type="button" onClick={() => onUpdate(item.id, 'nutVolDay', String(calc))} className="underline font-medium hover:no-underline">
                    Usar {calc} mL
                  </button>
                </span>
              );
            })()}
          </div>
          {RecommendationsField}
        </>
      )}

      {/* ============== LEGADO: NPT ============== */}
      {subtype === 'npt' && (
        <>
          <div className="flex items-center gap-2 flex-wrap px-3 py-2 rounded-md bg-released-soft/70 border border-released-border/60 border-l-[3px] border-l-emerald-500/70">
            <Droplets className="h-3.5 w-3.5 text-released-on-soft shrink-0" />
            <NutFieldLabel>Vol total:</NutFieldLabel>
            <NutSuffixInput value={item.volumeTotal || ''} onChange={(v) => onUpdate(item.id, 'volumeTotal', v)} suffix="mL" placeholder="2000" />
            <NutFieldLabel>Vazão:</NutFieldLabel>
            <NutSuffixInput value={item.infusionRate || ''} onChange={(v) => onUpdate(item.id, 'infusionRate', v)} suffix="mL/h" placeholder="83" />
          </div>
          {RecommendationsField}
        </>
      )}
    </div>
  );
}

function FlagToggle({ flag, active, onToggle }: {
  flag: typeof PRESCRIPTION_FLAGS[number];
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onToggle}
          className={cn(
            "text-xs font-semibold px-2 py-1 rounded-md border transition-all",
            active ? flag.color : "bg-muted/30 text-muted-foreground/50 border-border/30"
          )}
        >
          {flag.label}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="text-xs">{flag.fullLabel}</TooltipContent>
    </Tooltip>
  );
}

// --- Hydration optimized fields (expanded view) ---
const HYDRATION_PHASE_OPTIONS: Array<{ phases: number; interval: string; label?: string }> = [
  { phases: 1,  interval: '24/24h' },
  { phases: 2,  interval: '12/12h' },
  { phases: 3,  interval: '8/8h' },
  { phases: 4,  interval: '6/6h' },
  { phases: 6,  interval: '4/4h' },
  { phases: 8,  interval: '3/3h' },
  { phases: 12, interval: '2/2h' },
  { phases: 24, interval: '1/1h' },
  // Etapas sem intervalo fixo: horarios definidos no aprazamento (16/12/2026).
  ...ETAPAS_LIVRES_OPCOES.map((n) => ({ phases: n, interval: etapasLivresValor(n), label: `${n} etapas · horário livre` })),
  { phases: 1,  interval: 'ACM',       label: 'ACM' },
  { phases: 1,  interval: 'SOS',       label: 'SOS' },
  { phases: 1,  interval: 'Agora',     label: 'Agora' },
  { phases: 1,  interval: 'Dose única',label: 'Dose única' },
  { phases: 1,  interval: 'Contínuo',  label: 'Contínuo' },
];
const HYDRATION_DRIP_FACTOR = DRIP_FACTOR_MACRO; // macrogotas/mL — fonte única (solutoToken)

function intervalToPhases(interval?: string): number {
  const m = HYDRATION_PHASE_OPTIONS.find(o => o.interval === interval);
  return m ? m.phases : 1;
}

/**
 * Posologia PONTUAL (dose sem continuidade) — NAO renova na virada das 05h.
 * Regra (Artur): "Agora", "Dose unica" e "Dose de ataque" sao pontuais; vao para
 * o historico do dia (ficam consultaveis), mas NAO persistem para o plantao
 * seguinte. SOS/ACM/Continuo e os intervalos (X/Xh) SAO aprazados -> renovam.
 * "Dose de ataque" aparece como posologia "Dose unica" (mais comum) ou "Ataque".
 */
/** Impresso da dose programada: "1a dose 02/01/2027 · Sem dose hoje · proxima 04/01". */
function textoProgramacaoImpresso(item: { posology?: string; programacao?: unknown }): string {
  const desc = descricaoProgramacao(item.posology, item.programacao);
  const sit = rotuloSituacao(estadoProgramadoAgora(item.posology, item.programacao, new Date()));
  return [desc, sit].filter(Boolean).join(' · ');
}

function isPontualPosology(posology?: string): boolean {
  const p = (posology || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  if (!p) return false;
  return p === "agora" || p.includes("unica") || p.includes("ataque");
}

function HydrationFields({
  item,
  onUpdate,
}: {
  item: PrescriptionItem;
  onUpdate: (id: string, field: keyof PrescriptionItem, value: string) => void;
}) {
  const FieldLabel = ({ children }: { children: React.ReactNode }) => (
    <span className="text-xs text-muted-foreground font-medium whitespace-nowrap">{children}</span>
  );

  const phases = intervalToPhases(item.posology);
  const interval = item.posology || '24/24h';
  const volPhase = parseDecimalBR(item.volumeTotal || '0') || 0;
  const tValue = parseDecimalBR(item.infusionTime || '0') || 0;
  const tUnit: 'h' | 'min' = (item.infusionTimeUnit as 'h' | 'min') || 'h';
  const tempoMin = tValue * (tUnit === 'h' ? 60 : 1);
  const mlh = tempoMin > 0 ? volPhase / (tempoMin / 60) : 0;
  // gts arredondado com a MESMA regra da medicação IV (roundGtsToHospital) —
  // antes a hidratação mostrava/sincronizava o valor cru (ex.: 83) enquanto a
  // medicação mostrava o arredondado (84) para o mesmo volume/tempo.
  const gtt = tempoMin > 0 ? roundGtsToHospital((volPhase * HYDRATION_DRIP_FACTOR) / tempoMin) : 0;
  const dripMode: 'BIC' | 'gts' = (item.infusionMode as 'BIC' | 'gts') || 'BIC';
  const dripVal = dripMode === 'BIC' ? mlh : gtt;
  const volTotal24 = volPhase * phases;

  // Auto-sync calculated drip rate into infusionRate.
  // Não incluir `onUpdate` nas deps — a referência muda a cada render do pai
  // e dispararia este effect em loop, causando re-renders que roubam o foco
  // do <Input> ativo (sintoma: clique no campo não habilita digitação).
  const calcRateStr = isFinite(dripVal) && dripVal > 0 ? dripVal.toFixed(0) : '';
  const lastSyncedRateRef = React.useRef<string>('');
  React.useEffect(() => {
    // Modo ABERTO (fluxo livre): nao sincroniza vazao — nao ha vazao a exibir.
    if (!item.hydrationOpen && calcRateStr && calcRateStr !== item.infusionRate && calcRateStr !== lastSyncedRateRef.current) {
      lastSyncedRateRef.current = calcRateStr;
      onUpdate(item.id, 'infusionRate', calcRateStr);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calcRateStr, item.infusionRate, item.id, item.hydrationOpen]);

  const handlePhasesChange = (v: string) => {
    const opt = HYDRATION_PHASE_OPTIONS.find(o => o.interval === v);
    if (opt) onUpdate(item.id, 'posology', opt.interval);
  };

  // BUGFIX (07/08/2026): vias orais (VO, livre demanda) não têm tempo de
  // infusão nem gotejamento — são ingeridas, não infundidas. Ocultar esses
  // campos evita o alerta permanente "PENDENTE — preencha: tempo ou vazão"
  // e remove informação clinicamente errada no impresso (ex: gts/min em água VO).
  const isOral = isOralLikeRoute(item.route);

  return (
    <div className="space-y-2">
      <div className="relative flex items-center gap-x-3 gap-y-2 flex-wrap rounded-md p-2 bg-muted/50 border border-border/60 border-l-[3px] border-l-blue-500/70">
        <NutFieldLabel>Volume / fase:</NutFieldLabel>
        <Input
          type="number"
          value={item.volumeTotal || ''}
          onChange={(e) => onUpdate(item.id, 'volumeTotal', e.target.value)}
          className="h-6 text-xs bg-card border-border w-24 text-center font-medium focus-visible:ring-1 focus-visible:ring-ring"
          placeholder="mL"
        />
        <span className="text-xs text-muted-foreground">mL</span>

        <NutFieldLabel>Fases / intervalo:</NutFieldLabel>
        <Select value={interval} onValueChange={handlePhasesChange}>
          <SelectTrigger className="h-6 text-xs bg-card border-border w-44 focus:ring-1 focus:ring-ring"><SelectValue /></SelectTrigger>
          <SelectContent>
            {HYDRATION_PHASE_OPTIONS.map(o => (
              <SelectItem key={o.interval} value={o.interval} className="text-xs">
                {o.label ?? `${o.phases} fase${o.phases > 1 ? 's' : ''} (${o.interval})`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {etapasLivres(item.posology) && (
          <span className="text-xs text-muted-foreground" title="Sem intervalo fixo: defina o horário de cada etapa no aprazamento, ao validar (Definir horários).">
            horários no aprazamento
          </span>
        )}

        {/* Toggle Controlado <-> Aberto (fluxo livre) — so em via de infusao (EV).
            Espelha a toggle de bolus: ao ligar, limpa tempo/vazao e o impresso
            mostra "correr ABERTO" em vez de vazao/tempo. */}
        {!isOral && (
          <div className="flex items-center gap-2 px-2 py-1 rounded-md border border-border/60 bg-muted/40">
            <span className={`text-xs font-medium ${!item.hydrationOpen ? 'text-foreground' : 'text-muted-foreground'}`}>Controlado</span>
            <Switch
              checked={!!item.hydrationOpen}
              onCheckedChange={(v) => {
                onUpdate(item.id, 'hydrationOpen', (v as unknown as string));
                if (v) {
                  onUpdate(item.id, 'infusionTime', '');
                  onUpdate(item.id, 'infusionRate', '');
                }
              }}
              className="h-4 w-8"
            />
            <span className={`text-xs font-medium ${item.hydrationOpen ? 'text-foreground' : 'text-muted-foreground'}`}>Aberto</span>
          </div>
        )}

        {!isOral && !item.hydrationOpen && (
          <>
            <NutFieldLabel>Tempo / fase:</NutFieldLabel>
            <Input
              type="number"
              value={item.infusionTime || ''}
              onChange={(e) => onUpdate(item.id, 'infusionTime', e.target.value)}
              className="h-6 text-xs bg-card border-border w-14 text-center focus-visible:ring-1 focus-visible:ring-ring"
              placeholder="—"
            />
            <Select value={tUnit} onValueChange={(v) => onUpdate(item.id, 'infusionTimeUnit', v)}>
              <SelectTrigger className="h-6 text-xs bg-card border-border w-16 focus:ring-1 focus:ring-ring"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="h" className="text-xs">h</SelectItem>
                <SelectItem value="min" className="text-xs">min</SelectItem>
              </SelectContent>
            </Select>

            <NutFieldLabel>Gotejamento:</NutFieldLabel>
            <div className="h-6 px-2 flex items-center rounded-md border border-border bg-card text-xs font-medium w-16 justify-center">
              {isFinite(dripVal) && dripVal > 0 ? dripVal.toFixed(0) : '—'}
            </div>
            <Select value={dripMode} onValueChange={(v) => onUpdate(item.id, 'infusionMode', v)}>
              <SelectTrigger className="h-6 text-xs bg-card border-border w-20 focus:ring-1 focus:ring-ring"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="BIC" className="text-xs">mL/h</SelectItem>
                <SelectItem value="gts" className="text-xs">gts/min</SelectItem>
              </SelectContent>
            </Select>
          </>
        )}

        <NutFieldLabel>Via:</NutFieldLabel>
        <Select value={item.route || 'EV'} onValueChange={(v) => onUpdate(item.id, 'route', v)}>
          <SelectTrigger className="h-6 text-xs bg-card border-border w-20 font-medium focus:ring-1 focus:ring-ring">
            <SelectValue>{routeShort(item.route || 'EV')}</SelectValue>
          </SelectTrigger>
          <SelectContent className="max-h-72">
            {ROUTES.map((r) => (
              <SelectItem key={r} value={r} className="text-xs">
                <span className="font-medium mr-2">{routeShort(r)}</span>
                <span className="text-muted-foreground">— {routeLabel(r)}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <span className="basis-full text-right text-xs font-medium text-foreground mt-1">
          Total: {volTotal24}mL / 24h
        </span>
      </div>

      <div>
        <NutFieldLabel>Recomendações para a enfermagem:</NutFieldLabel>
        <Textarea
          value={item.instructions || ''}
          onChange={(e) => onUpdate(item.id, 'instructions', e.target.value)}
          className="min-h-[56px] text-xs bg-card border-border mt-1 focus-visible:ring-1 focus-visible:ring-ring"
          placeholder="Ex.: manter acesso pérvio; observar sinais de sobrecarga; reavaliar em 24h; trocar equipo a cada 72h..."
        />
      </div>
    </div>
  );
}


// --- Sortable Prescription Item Row ---
// ── CombinedItemsBlock ───────────────────────────────────────────────────────
// Exibe substâncias combinadas de um item (Hidratação, Reposição, Inalação)
// e permite adicionar novas via busca no catálogo da mesma categoria.
function CombinedItemsBlock({
  item, onUpdate, catalog, categoryLabel,
}: {
  item: PrescriptionItem;
  onUpdate: (id: string, field: string, value: any) => void;
  catalog: MedicationEntry[];
  categoryLabel: string;
}) {
  const combined = item.combinedItems || [];
  const [adding, setAdding] = useState(false);

  const addCombined = (med: MedicationEntry) => {
    const newSub: CombinedSubItem = {
      id: crypto.randomUUID(),
      name: med.name,
      presentation: med.presentation || '',
      dose: med.defaultDose || '',
      doseUnit: '',
      nebDose: '',
      nebDoseUnit: 'gts',
      quantity: '1',
      quantityUnit: med.presentation?.toLowerCase().includes('ampola') ? 'amp' : '',
    };
    onUpdate(item.id, 'combinedItems' as any, [...combined, newSub]);
    setAdding(false);
  };

  const updateSub = (subId: string, field: string, value: string) => {
    onUpdate(item.id, 'combinedItems' as any, combined.map(s =>
      s.id === subId ? { ...s, [field]: value } : s
    ));
  };

  const removeSub = (subId: string) => {
    onUpdate(item.id, 'combinedItems' as any, combined.filter(s => s.id !== subId));
  };

  const isInhalation = item.category === 'inhalation';

  return (
    <div className="mt-1 space-y-2">
      {combined.map((sub) => (
        <div key={sub.id} className="flex items-start gap-2 pl-3 border-l-2 border-dashed border-primary/30 ml-1">
          <div className="flex-1 space-y-1">
            {/* Nome da substância combinada */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-foreground/80">+</span>
              <span className="text-xs font-medium">{sub.name}</span>
              {sub.presentation && (
                <span className="text-xs text-muted-foreground">({sub.presentation})</span>
              )}
            </div>
            {/* Campos específicos por categoria */}
            <div className="flex items-center gap-2 flex-wrap">
              {isInhalation ? (
                <>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground">Dose:</span>
                    <Input
                      value={sub.nebDose || ''}
                      onChange={e => updateSub(sub.id, 'nebDose', e.target.value)}
                      className="h-6 text-xs w-14 text-center"
                      placeholder="—"
                    />
                    <Select value={sub.nebDoseUnit || 'gts'} onValueChange={v => updateSub(sub.id, 'nebDoseUnit', v)}>
                      <SelectTrigger className="h-6 text-xs w-16">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="gts" className="text-xs">gts</SelectItem>
                        <SelectItem value="mg" className="text-xs">mg</SelectItem>
                        <SelectItem value="mL" className="text-xs">mL</SelectItem>
                        <SelectItem value="mcg" className="text-xs">mcg</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground">Qtd:</span>
                    <Input
                      value={sub.quantity || ''}
                      onChange={e => updateSub(sub.id, 'quantity', e.target.value)}
                      className="h-6 text-xs w-16 text-center"
                      placeholder="1"
                    />
                    <Input
                      value={sub.quantityUnit || ''}
                      onChange={e => updateSub(sub.id, 'quantityUnit', e.target.value)}
                      className="h-6 text-xs w-16"
                      placeholder="amp/mL"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground">Dose:</span>
                    <Input
                      value={sub.dose || ''}
                      onChange={e => updateSub(sub.id, 'dose', e.target.value)}
                      className="h-6 text-xs w-24"
                      placeholder="ex: 19,1%"
                    />
                  </div>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => removeSub(sub.id)}
            className="text-muted-foreground/50 hover:text-destructive transition-colors mt-1 shrink-0"
            title="Remover substância combinada"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ))}

      {/* Botão + e busca */}
      {adding ? (
        <div className="pl-3 ml-1">
          <MedicationAutocomplete
            source={catalog}
            onSelect={(med) => addCombined(med)}
            placeholder={`Buscar em ${categoryLabel}...`}
          />
          <button
            type="button"
            onClick={() => setAdding(false)}
            className="text-xs text-muted-foreground mt-1 hover:text-foreground"
          >
            Cancelar
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="flex items-center gap-1 text-xs text-primary/70 hover:text-primary transition-colors ml-1 pl-1"
          title={`Adicionar substância combinada em ${categoryLabel}`}
        >
          <PlusCircle className="h-3 w-3" />
          <span>Adicionar substância combinada</span>
        </button>
      )}
    </div>
  );
}

const SortablePrescriptionItemRow = React.memo(function SortablePrescriptionItemRow({
  item,
  index,
  onUpdate,
  onRemove,
  onToggleFlag,
  onTogglePrintOnly,
  isSimple,
  isCompact,
  autoExpand,
  selected,
  onToggleSelect,
  onDuplicate,
  onRequestSuspend,
  onReactivate,
  onToggleValidation,
  onAssistant,
  onEditInsulin,
  onUpdateInsulinPlan,
  onOpenAntimicrobialGuide,
  onDecidirEsquemaAtb,
  isPastRenewalTime,
  prescriptionLocked,
  missingFields = [],
  previousInhalationItem,
  unifiedCatalog,
}: {
  item: PrescriptionItem;
  index: number;
  onUpdate: (id: string, field: keyof PrescriptionItem, value: string) => void;
  onRemove: (id: string) => void;
  onToggleFlag: (id: string, flag: PrescriptionFlag) => void;
  onTogglePrintOnly?: (id: string) => void;
  isSimple?: boolean;
  isCompact?: boolean;
  /** Abre este item já expandido (usado no item recém-adicionado). */
  autoExpand?: boolean;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  onDuplicate: (id: string) => void;
  onRequestSuspend: (id: string) => void;
  onReactivate?: (id: string) => void;
  onToggleValidation: (id: string) => void;
  onAssistant?: (id: string) => void;
  onEditInsulin?: (id: string) => void;
  onUpdateInsulinPlan?: (id: string, plan: InsulinPlan) => void;
  onOpenAntimicrobialGuide?: () => void;
  /** Fim do esquema ATB: abre a decisao (Estender / Encerrar) deste item. */
  onDecidirEsquemaAtb?: (id: string) => void;
  isPastRenewalTime: boolean;
  prescriptionLocked: boolean;
  missingFields?: string[];
  /** Item de inalação imediatamente anterior na lista (mesma categoria), para conjugação. */
  previousInhalationItem?: { id: string; name: string };
  unifiedCatalog?: Record<string, MedicationEntry[]>;
}) {
  const [individualExpanded, setIndividualExpanded] = useState(false);
  // Item recém-adicionado nasce expandido, pronto para preenchimento.
  useEffect(() => { if (autoExpand) setIndividualExpanded(true); }, [autoExpand]);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });

  // Compute lock state for the row (mirrors ValidationDot logic).
  // Once an item is validated within the current 05h window, the row is read-only:
  // dose/route/posology/instructions/flags/deletion are blocked.
  // Lock só vale se o item foi REALMENTE validado (flag true) E tem `validatedAt`
  // VÁLIDO (Date parseável). Isso evita travar item recém-adicionado se vier
  // algum `validatedAt` sujo do banco — sintoma: "clico no campo e não digita".
  const renewalCutoffNow = setSeconds(setMinutes(setHours(startOfDay(new Date()), 5), 0), 0);
  const validatedAtDate = item.validatedAt ? new Date(item.validatedAt) : null;
  const validatedAtIsValid = !!(validatedAtDate && !isNaN(validatedAtDate.getTime()));
  const validatedAfterCutoffNow = validatedAtIsValid && validatedAtDate! > renewalCutoffNow;
  const isLocked = !!item.validated && validatedAtIsValid && (!isPastRenewalTime || validatedAfterCutoffNow);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
    opacity: isDragging ? 0.8 : undefined,
  };


  const ItemActions = () => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity">
          <MoreHorizontal className="h-3.5 w-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {onEditInsulin && isInsulinMedication(item.name) && (
          <>
            <DropdownMenuItem onClick={() => onEditInsulin(item.id)} className="text-xs gap-2 text-foreground focus:text-foreground">
              <Wand2 className="h-3.5 w-3.5" /> Assistente de insulinoterapia
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        {onAssistant && ['replacement', 'hydration', 'nutrition'].includes(item.category) && (
          <>
            <DropdownMenuItem onClick={() => onAssistant(item.id)} className="text-xs gap-2 text-foreground focus:text-foreground">
              <Wand2 className="h-3.5 w-3.5" /> Configurar com assistente
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem onClick={() => onDuplicate(item.id)} className="text-xs gap-2">
          <CopyPlus className="h-3.5 w-3.5" /> Duplicar item
        </DropdownMenuItem>
        {item.status === 'active' && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onRequestSuspend(item.id)} className="text-xs gap-2 text-warning-on-soft">
              <Pause className="h-3.5 w-3.5" /> Suspender item
            </DropdownMenuItem>
          </>
        )}
        {onTogglePrintOnly && (
          <DropdownMenuItem onClick={() => onTogglePrintOnly(item.id)} className="text-xs gap-2 text-foreground focus:text-foreground">
            <Printer className="h-3.5 w-3.5" />
            {item.printOnly ? "Desmarcar 'Só impressão'" : "Marcar como 'Só impressão'"}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => onRemove(item.id)}
          disabled={isLocked}
          className="text-xs gap-2 text-destructive"
        >
          <Trash2 className="h-3.5 w-3.5" />
          {isLocked ? "Excluir (item validado — bloqueado)" : "Excluir item"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const ValidationDot = () => {
    // Considera validado se: marcado E (ainda não passou da renovação OU foi validado após o corte de 05:00 de hoje)
    const renewalCutoff = setSeconds(setMinutes(setHours(startOfDay(new Date()), 5), 0), 0);
    const validatedAfterCutoff = !!(item.validatedAt && new Date(item.validatedAt) > renewalCutoff);
    const isValidated = !!item.validated && (!isPastRenewalTime || validatedAfterCutoff);
    const isSuspended = item.status === 'suspended';
    const isBlocked = !isValidated && !isSuspended && missingFields.length > 0;

    // Item suspenso NUNCA pode ser revalidado pelo clique no ponto — precisa ser reativado primeiro.
    const canClick = !isValidated && !isSuspended && !isBlocked && prescriptionLocked;
    const tooltipMsg = isSuspended
      ? "Item suspenso — para retomar, adicione um novo item (mesma medicação com ajustes se necessário)"
      : isValidated
      ? "Validado — para retirar, suspenda o item"
      : isBlocked
      ? `Bloqueado — preencha: ${missingFields.join(', ')}`
      : item.needsShiftRevalidation
      ? "Renovação de plantão — clique para revalidar"
      : prescriptionLocked
      ? "Pendente — clique para validar com senha"
      : "Use 'Validar prescrição' para validar todos os itens";

    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => canClick && onToggleValidation(item.id)}
            disabled={!canClick}
            className={cn(
              "shrink-0 transition-transform",
              canClick ? "hover:scale-125 cursor-pointer" : "cursor-not-allowed",
              (isValidated || isBlocked || isSuspended) && "cursor-default"
            )}
          >
            <Circle className={cn(
              "h-3 w-3 fill-current",
              isSuspended ? "text-muted-foreground/60" : isValidated ? "text-released" : isBlocked ? "text-critical animate-pulse" : "text-warning"
            )} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="text-xs">
          {tooltipMsg}
        </TooltipContent>
      </Tooltip>
    );
  };

  if (isSimple) {
    // Detecta se é o item de esquema de correção (simples, category=care)
    // para habilitar a sanfona com faixas editáveis inline.
    const isSlidingSchemeItem = /esquema.*correc.*insulin/i.test(
      item.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    );

    // Parses as faixas do campo instructions para exibição/edição
    const parseSlidingInstructions = (raw: string): Array<{ label: string; units: string }> => {
      if (!raw) return [];
      return raw.split('|').map(seg => {
        const parts = seg.split(':');
        const label = parts[0]?.trim() ?? seg.trim();
        const units = parts.slice(1).join(':').trim();
        return { label, units };
      }).filter(r => r.label && r.units);
    };

    const serializeSlidingInstructions = (rows: Array<{ label: string; units: string }>) =>
      rows.map(r => `${r.label}: ${r.units}`).join(' | ');

    const slidingRows = isSlidingSchemeItem
      ? parseSlidingInstructions(item.instructions || '')
      : [];

    return (
      <div
        ref={setNodeRef}
        style={style}
        className={cn(
          "rounded-lg border group transition-all",
          item.status === 'suspended'
            ? "border-destructive/30 bg-destructive/5 opacity-60"
            : isSlidingSchemeItem
              ? "border-released-border/50 bg-released-soft/30"
              : "border-border/40 bg-muted/20",
          selected && "ring-2 ring-primary/40 border-primary/30",
          isDragging && "shadow-md"
        )}
      >
        {/* Linha principal — sempre visível */}
        <div className="flex items-center gap-2 px-3 py-2">
          <ValidationDot />
          <button
            className="cursor-grab active:cursor-grabbing text-muted-foreground/40 hover:text-muted-foreground transition-colors shrink-0 touch-none"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <Checkbox
            checked={selected}
            onCheckedChange={() => onToggleSelect(item.id)}
            className="shrink-0"
          />
          <span className="text-xs font-mono text-muted-foreground w-5">{index + 1}.</span>
          <div className="flex-1 min-w-0 flex items-center gap-2">
            <span className={cn("text-sm font-medium flex-1 min-w-0 truncate", item.status === 'suspended' && "line-through")}>
              {item.name}
            </span>
            {isSlidingSchemeItem && !isLocked && item.status !== 'suspended' && (
              <button
                type="button"
                onClick={() => setIndividualExpanded(v => !v)}
                className={cn(
                  "shrink-0 inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors",
                  individualExpanded
                    ? "border-released/60 bg-released-soft text-released-on-soft"
                    : "border-border/50 bg-secondary text-secondary-foreground hover:border-released/50 hover:bg-released-soft"
                )}
                title={individualExpanded ? "Fechar visualização das faixas" : "Ver e editar faixas de correção"}
              >
                <Syringe className="h-2.5 w-2.5" />
                {individualExpanded ? '↑ Fechar' : '↓ Ver faixas'}
              </button>
            )}
            {item.status === 'suspended' && item.suspensionReason && (
              <p className="text-xs text-destructive/70 italic truncate">Motivo: {item.suspensionReason}</p>
            )}
          </div>
          {item.dose !== '-' && <Badge variant="outline" className="text-xs">{item.dose}</Badge>}
          {isSimple ? (
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  disabled={isLocked || item.status === 'suspended'}
                  className={cn(
                    "shrink-0 inline-flex items-center gap-1 rounded-md border border-border/50 bg-secondary text-secondary-foreground text-xs px-2 py-1 hover:border-primary/50 hover:bg-secondary/80 transition-colors",
                    (isLocked || item.status === 'suspended') && "opacity-60 cursor-not-allowed"
                  )}
                  title="Ajustar aprazamento"
                >
                  {item.posology && item.posology !== '-' ? item.posology : 'Aprazar'}
                  <Pencil className="h-2.5 w-2.5 opacity-60" />
                </button>
              </PopoverTrigger>
            <PopoverContent className="w-64 p-3" align="end">
              <p className="text-xs font-medium text-muted-foreground mb-2">Aprazamento</p>
              {(() => {
                // Unificação 22/07/2026: as marcações SN/ACM/AG saíram das flags
                // e vivem aqui. Regras confirmadas pelo gestor:
                //  • S/N é MODIFICADOR — combina com intervalo fixo ("6/6h S/N").
                //  • ACM é EXCLUSIVO — trava o intervalo (não aceita esquema fixo
                //    nem modificador).
                const acmLocked = isExclusiveInterval(item.posology);
                const base = stripPRN(item.posology);
                const prnOn = hasPRN(item.posology);
                const pickInterval = (opt: string) => {
                  if (opt === 'ACM') { onUpdate(item.id, 'posology', acmLocked ? '-' : 'ACM'); return; }
                  if (opt === 'S/N') { onUpdate(item.id, 'posology', withPRN('', !prnOn || !!base)); return; }
                  // Demais intervalos preservam o modificador S/N já ativo.
                  onUpdate(item.id, 'posology', base === opt && !prnOn ? '-' : withPRN(opt, prnOn));
                };
                return (
                  <>
                    {/* S/N segue na lista: no teste com o time, quem procurava a
                        opcao entre os intervalos nao a encontrava, porque ela
                        existia apenas como toggle abaixo. Aqui ela liga/desliga o
                        modificador, preservando o intervalo escolhido. (23/07/2026.) */}
                    <div className="grid grid-cols-3 gap-2">
                      {PRESCRIPTION_INTERVALS.map(p => p.value)
                        .map(opt => {
                          const isAcm = opt === 'ACM';
                          const isPrn = opt === 'S/N';
                          const selected = isAcm ? acmLocked : isPrn ? prnOn : (!acmLocked && base === opt);
                          return (
                            <button
                              key={opt}
                              type="button"
                              // ACM sempre clicável (para poder desmarcar); os demais
                              // travam enquanto ACM estiver ativo.
                              disabled={acmLocked && !isAcm}
                              onClick={() => isPrn
                                ? onUpdate(item.id, 'posology', withPRN(item.posology, !prnOn))
                                : pickInterval(opt)}
                              className={cn(
                                "text-xs px-2 py-1 rounded-md border transition-colors",
                                selected && isPrn
                                  ? "border-warning bg-warning/15 text-warning-on-soft font-medium"
                                  : selected
                                    ? "border-primary bg-primary/10 text-primary font-medium"
                                    : "border-border/50 hover:border-primary/40 hover:bg-muted",
                                acmLocked && !isAcm && "opacity-40 cursor-not-allowed hover:border-border/50 hover:bg-transparent"
                              )}
                            >
                              {opt}
                            </button>
                          );
                        })}
                    </div>

                    {/* Modificador condicional — soma-se ao intervalo escolhido */}
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-md border border-border/50 px-2 py-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-foreground">S/N</p>
                        <p className="text-xs text-muted-foreground leading-tight">
                          {acmLocked ? 'Indisponível com ACM' : 'Se necessário — combina com o intervalo'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={acmLocked}
                        onClick={() => onUpdate(item.id, 'posology', withPRN(item.posology, !prnOn))}
                        className={cn(
                          "text-xs px-2 py-1 rounded-md border transition-colors shrink-0",
                          prnOn
                            ? "border-warning bg-warning/15 text-warning-on-soft font-medium"
                            : "border-border/50 hover:border-warning/60 hover:bg-muted",
                          acmLocked && "opacity-40 cursor-not-allowed"
                        )}
                      >
                        {prnOn ? 'Ativo' : 'Ativar'}
                      </button>
                    </div>

                    <div className="mt-3">
                      <label className="text-xs font-medium text-muted-foreground">Personalizado</label>
                      <Input
                        value={item.posology === '-' ? '' : item.posology}
                        disabled={acmLocked}
                        onChange={(e) => onUpdate(item.id, 'posology', e.target.value || '-')}
                        placeholder="Ex.: Antes das refeições"
                        className="h-7 text-xs mt-1"
                      />
                    </div>
                  </>
                );
              })()}
            </PopoverContent>
          </Popover>
        ) : (
          item.posology !== '-' && <Badge variant="secondary" className="text-xs">{item.posology}</Badge>
        )}
        {item.isExtra && (
          <Badge variant="outline" className="text-xs px-2 bg-warning-soft text-warning-on-soft border-warning-border">EXTRA</Badge>
        )}
        {item.printOnly && (
          <Badge variant="outline" className="text-xs px-2 bg-muted text-foreground border-border gap-1">
            <Printer className="h-2.5 w-2.5" /> SÓ IMPRESSÃO
          </Badge>
        )}
        {item.status === 'suspended' && (
           <Badge variant="destructive" className="text-xs px-2">Suspenso</Badge>
        )}
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          {PRESCRIPTION_FLAGS.map(f => (
            <FlagToggle
              key={f.key}
              flag={f}
              active={item.flags.includes(f.key)}
              onToggle={() => onToggleFlag(item.id, f.key)}
            />
          ))}
        </div>
        {/* Schedule removed — manual aprazamento by nursing */}
        <ItemActions />
      </div>

      {modoProgramado(item.posology) && item.status !== 'suspended' && (
        <div className="px-3 pb-2">
          <ProgramacaoDoseFields
            posology={item.posology}
            programacao={item.programacao}
            disabled={isLocked}
            onChange={(prog) => onUpdate(item.id, 'programacao', prog as unknown as string)}
          />
        </div>
      )}

      {/* Painel sanfonado de faixas — só para item de esquema de correção */}
      {isSlidingSchemeItem && individualExpanded && !isLocked && item.status !== 'suspended' && (
        <div className="border-t border-released-border/60 bg-released-soft/50 px-3 py-3 space-y-2">
          <p className="text-xs font-medium text-released-on-soft uppercase tracking-wide mb-2">
            Faixas de correção — editáveis
          </p>
          {slidingRows.map((row, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground w-48 shrink-0 truncate" title={row.label}>
                {row.label}:
              </span>
              <Input
                value={row.units}
                disabled={isLocked}
                onChange={(e) => {
                  const updated = slidingRows.map((r, j) =>
                    j === i ? { ...r, units: e.target.value } : r
                  );
                  onUpdate(item.id, 'instructions', serializeSlidingInstructions(updated));
                }}
                className="h-6 text-xs flex-1 min-w-0 bg-card border-released-border focus-visible:ring-released"
                placeholder="Ex: 2 UI SC"
              />
            </div>
          ))}
          {slidingRows.length === 0 && (
            <p className="text-xs text-muted-foreground italic">Nenhuma faixa encontrada. Edite o campo de instruções manualmente.</p>
          )}
        </div>
      )}
    </div>
    );
  }

  // === INSULIN PLAN VIEW (always grouped block, even in compact mode) ===
  if (item.insulinPlan) {
    const desc = describeInsulinPlan(item.insulinPlan);
    const plan = item.insulinPlan;
    const supportsInline = plan.scheme === 'sliding' || plan.scheme === 'basal_bolus';
    const canInlineEdit = !isLocked && supportsInline && !!onUpdateInsulinPlan;
    const showInline = canInlineEdit && individualExpanded;
    const rowsKey: 'slidingRows' | 'correctionRows' = plan.scheme === 'sliding' ? 'slidingRows' : 'correctionRows';
    const editorTitle = plan.scheme === 'sliding' ? 'Esquema de correção (sliding)' : 'Escala de correção pré-refeição';
    return (
      <div
        ref={setNodeRef}
        style={style}
        id={`prescription-item-${item.id}`}
        className={cn(
          "rounded-lg border-2 transition-all overflow-hidden",
          item.status === 'suspended'
            ? "border-destructive/30 bg-destructive/5 opacity-60"
            : "border-critical-border/60 bg-critical-soft/40 hover:border-critical/60",
          selected && "ring-2 ring-primary/40",
        )}
      >
        <div className="flex items-start gap-2 px-3 py-2">
          <ValidationDot />
          <button className="cursor-grab active:cursor-grabbing text-muted-foreground/40 hover:text-muted-foreground shrink-0 touch-none mt-1" {...attributes} {...listeners}>
            <GripVertical className="h-3.5 w-3.5" />
          </button>
          <Checkbox checked={selected} onCheckedChange={() => onToggleSelect(item.id)} className="shrink-0 mt-1" />
          <span className="text-xs font-mono text-muted-foreground w-5 text-right shrink-0 mt-1">{index + 1}.</span>
          <div className="flex-1 min-w-0">
            {/* Cabeçalho do item de insulinoterapia */}
            <div className="flex items-center gap-2 flex-wrap mb-2">
              <AlertTriangle className="h-3 w-3 text-critical-on-soft shrink-0" />
              <span className={cn("text-xs font-semibold text-foreground", item.status === 'suspended' && "line-through")}>
                INSULINOTERAPIA
              </span>
              <span className="text-xs text-muted-foreground font-normal">—</span>
              <span className={cn("text-xs font-medium text-critical-on-soft", item.status === 'suspended' && "line-through")}>
                {desc.headline}
              </span>
              <Badge variant="outline" className="text-xs px-1 bg-critical-soft text-critical-on-soft border-critical-border">MAV</Badge>
              {plan.scheme === 'iv_continuous' && (
                <Badge variant="outline" className="text-xs px-1 bg-warning-soft text-warning-on-soft border-warning-border">BIC</Badge>
              )}
              <div className="ml-auto flex items-center gap-2">
                {canInlineEdit && (
                  <button
                    type="button"
                    onClick={() => setIndividualExpanded(v => !v)}
                    className="text-xs px-2 py-1 rounded-md border border-border text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
                    title="Ajustar faixas sem reabrir o assistente"
                  >
                    {showInline ? '↑ Fechar ajuste' : '↓ Ajustar faixas'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onEditInsulin?.(item.id)}
                  className="text-xs px-2 py-1 rounded-md border border-primary/30 bg-primary/5 text-primary hover:bg-primary/10 transition-colors font-medium"
                >
                  Editar esquema
                </button>
              </div>
            </div>

            {/* Doses em grid compacto */}
            <div className="grid gap-x-3 gap-y-1 text-xs leading-relaxed"
              style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}
            >
              {desc.lines.map((l, i) => (
                <div key={i} className={cn(
                  "flex items-baseline gap-2",
                  l.startsWith('  •') ? "pl-3 text-muted-foreground text-xs" : ""
                )}>
                  {!l.startsWith('  •') && (
                    <span className="shrink-0 h-1.5 w-1.5 rounded-full bg-critical/70 mt-2" />
                  )}
                  <span>{l.replace(/^ {2}• /, '').replace(/^• /, '')}</span>
                </div>
              ))}
            </div>
            {showInline && (
              <div className="mt-2 rounded-lg border border-critical-border bg-card/70 p-2">
                <SlidingEditor
                  plan={plan}
                  onChange={(patch) => {
                    const nextPlan: InsulinPlan = { ...plan, ...patch };
                    onUpdateInsulinPlan?.(item.id, nextPlan);
                  }}
                  title={editorTitle}
                  rowsKey={rowsKey}
                  compact
                />
              </div>
            )}
            {isLocked && supportsInline && (
              <p className="mt-1 text-xs text-released-on-soft">
                Item validado — para alterar, suspenda e reescreva ou aguarde a renovação 05h.
              </p>
            )}
          </div>
          <ItemActions />
        </div>
      </div>
    );
  }

  // === COMPACT VIEW (with individual expand) ===
  if (isCompact && !isSimple && !individualExpanded) {
    const compactParts: string[] = [];
    const isHydration = item.category === 'hydration';
    const isInhalation = item.category === 'inhalation';
    const isNutrition = item.category === 'nutrition';

    if (isInhalation) {
      const phrase = assembleInhalationInstruction(item as any);
      if (phrase) compactParts.push(phrase);
    } else if (isNutrition) {
      const sub: NonNullable<PrescriptionItem['nutritionType']> =
        item.nutritionType ?? detectNutritionType(item.name) ?? 'diet_enteral';
      const subLabel: Record<NonNullable<PrescriptionItem['nutritionType']>, string> = {
        diet_enteral: 'Enteral',
        diet_oral: 'Oral',
        diet_parenteral: 'Parenteral',
        water: 'Água',
        npt: 'NPT',
        zero: 'Jejum',
        supplement: 'Suplementação',
      };
      compactParts.push(subLabel[sub]);
      // Compacto: só os campos essenciais para identificação e operação
      // imediata. Campos de detalhe clínico (progressão, cabeceira, perfil,
      // monitoramento, resíduo, pausa noturna) ficam disponíveis no item
      // expandido e no impresso, mas não aparecem na linha compacta para
      // evitar o transbordamento de texto observado (Opção B, 07/08/2026).
      {
        const f = { ...item, nutritionType: sub };
        const rateUnit = f.nutRateMode === 'gtt' ? 'gts/min' : 'mL/h';
        const scheduleText = f.nutScheduleMode === 'steps'
          ? (f.nutSteps ? `${f.nutSteps} ${f.nutSteps === '1' ? 'etapa/dia' : 'etapas/dia'}` : null)
          : (f.dietInterval ? `${f.dietInterval}` : null);
        const isInfusion = !['diet_oral','water','supplement','zero'].includes(sub ?? '');
        [
          f.dietType || null,
          f.nutAccess ? `${f.nutAccess}` : null,
          f.nutVolDay ? `${f.nutVolDay} mL/dia` : null,
          scheduleText,
          isInfusion && f.infusionRate ? `${f.infusionRate} ${rateUnit}` : null,
        ].filter(Boolean).forEach(p => compactParts.push(p as string));
      }
    } else if (isHydration) {
      // Frase única com volume/fases/intervalo/vazão/total — fonte única
      // (buildHydrationLine). Como o nome agora contém apenas o tipo
      // ("Água filtrada", sem volume/via/intervalo — Opção B, 07/08/2026),
      // a frase de detalhe traz todas as informações sem repetição.
      const phrase = buildHydrationLine(item);
      if (phrase) compactParts.push(phrase);
    } else {
      // Dose / Qtd+Forma — fonte única (buildSolutoTokenLabeled).
      // ANTES exigia item.dose preenchido, o que escondia a QUANTIDADE nas
      // medicações prescritas só por Qtd+Forma — justamente o caso típico das
      // NÃO-endovenosas ("2 CP", "1 ampola"). O campo Dose é opcional desde
      // 21/07/2026, então a linha compacta ficava sem a informação central.
      // (Correção 22/07/2026.)
      const doseLabel = composeDoseLabel(item);
      if (doseLabel) compactParts.push(doseLabel);

      // BUGFIX (07/08/2026): o modo compactado lia diluent/volumeTotal/infusionTime
      // DIRETAMENTE do objeto do item, sem checar o tipo de apresentação — se esses
      // campos estivessem preenchidos por uma sugestão IV aplicada indevidamente
      // (ex: Omeprazol VO recebendo sugestão do Omeprazol EV), apareciam na linha
      // compactada como "diluir em SF0,9% 100mL · vol 100mL · correr em 30min"
      // mesmo para via oral. A correção aplica o mesmo inferPresentationType já
      // usado na visualização expandida (linha 2457) antes de incluir esses campos.
      const ptypeCompact = inferPresentationType(item.presentation, item.route, item.name);
      const showInfusionCompact = showInfusionBlock(ptypeCompact);
      // Tempo, vazão e bolus são exclusivos de EV — não aparecem para inalatórios.
      const showIVCompact = showIVOnlyFields(ptypeCompact);

      if (showInfusionCompact && item.diluent && !isNoDiluent(item.diluent)) {
        const dilLabelHydr = item.diluent === 'diluente_proprio' ? 'Diluente próprio' : item.diluent;
        let dil = `diluir em ${dilLabelHydr}`;
        if (item.diluentVolume) dil += ` ${item.diluentVolume}mL`;
        compactParts.push(dil);
      }
      if (showInfusionCompact && item.volumeTotal) compactParts.push(`vol ${item.volumeTotal}mL`);
      if (item.ivBolus && isIVRoute(item.route || '')) {
        compactParts.push('EV em bolus');
      } else if (showIVCompact && item.infusionTime) {
        const tUnit = item.infusionTimeUnit === 'h' ? 'h' : 'min';
        let inf = `correr em ${item.infusionTime}${tUnit}`;
        if (item.infusionRate) {
          const rLabel = item.infusionMode === 'gts' ? 'gts/min' : 'mL/h';
          inf += ` (${item.infusionRate} ${rLabel})`;
        }
        compactParts.push(inf);
      } else if (showIVCompact && item.infusionRate) {
        const rLabel = item.infusionMode === 'gts' ? 'gts/min' : 'mL/h';
        compactParts.push(`${item.infusionRate} ${rLabel}`);
      }
    }
    // Route + posology inline (skip posology for hydration since interval já está na frase)
    const routePosology: string[] = [];
    // Via ABREVIADA na tela, como no impresso: o rotulo completo repetia a
    // informacao — "Enteral (SNE/SNG)" ja diz sonda no proprio nome e depois
    // repete entre parenteses. abbrevRoute devolve "SNE". (23/07/2026.)
    if (item.route && item.route !== '-' && !isInhalation && !isNutrition) routePosology.push(abbrevRoute(item.route));
    if (!isHydration && !isInhalation && !isNutrition && item.posology && item.posology !== '-') routePosology.push(item.posology);


    return (
      <div
        ref={setNodeRef}
        style={style}
        className={cn(
          "flex items-center gap-2 px-3 py-2 rounded-lg border group transition-all cursor-pointer",
          item.status === 'suspended'
            ? "border-destructive/30 bg-destructive/5 opacity-60"
            : "border-border/40 bg-card/50 hover:border-primary/20",
          item.highAlert && item.status !== 'suspended' && "border-critical-border/40",
          selected && "ring-2 ring-primary/40 border-primary/30",
        )}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button, input, [role="checkbox"], [data-radix-collection-item]')) return;
          setIndividualExpanded(true);
        }}
      >
        <ValidationDot />
        <button
          className="cursor-grab active:cursor-grabbing text-muted-foreground/40 hover:text-muted-foreground transition-colors shrink-0 touch-none"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>
        <Checkbox
          checked={selected}
          onCheckedChange={() => onToggleSelect(item.id)}
          className="shrink-0"
        />
        <span className="text-xs font-mono text-muted-foreground w-5 text-right shrink-0">{index + 1}.</span>
        <div className="flex-1 min-w-0 flex items-center gap-2">
          <span className={cn("text-xs font-medium text-foreground shrink-0", item.status === 'suspended' && "line-through")}>
            {item.highAlert && <AlertTriangle className="inline h-2.5 w-2.5 mr-1 text-critical" />}
            {item.name}
            {formatPresentation(item.presentation) && item.presentation !== '-' && (
              <span className="font-normal text-muted-foreground normal-case"> ({formatPresentation(item.presentation)})</span>
            )}
            {item.combinedItems && item.combinedItems.length > 0 && item.combinedItems.map(s => (
              <span key={s.id} className="font-normal text-muted-foreground normal-case"> + {s.name}{s.presentation ? ` (${formatPresentation(s.presentation)})` : ''}</span>
            ))}
          </span>
          {compactParts.length > 0 && (
            <span className="text-xs text-muted-foreground truncate">
              <span className="text-muted-foreground/50 mx-1">|</span>
              {compactParts.join(' | ')}
            </span>
          )}
          {routePosology.length > 0 && (
            <span className="text-xs font-medium text-foreground/70 shrink-0">
              <span className="text-muted-foreground/50 mx-1">|</span>
              {routePosology.join(' | ')}
            </span>
          )}
          {modoProgramado(item.posology) && (() => {
            const est = estadoProgramadoAgora(item.posology, item.programacao, new Date());
            return (
              <Badge variant="outline" className={cn("text-xs px-1 shrink-0",
                est?.situacao === 'dose_hoje' ? "border-primary/50 text-primary"
                  : est?.situacao === 'sem_dose_hoje' ? "border-border text-foreground"
                    : "border-destructive/60 text-destructive")}>
                {rotuloSituacao(est)}
              </Badge>
            );
          })()}
          <MedicationFlagChips name={item.name} route={item.route} className="shrink-0" size="xs" />
          {item.isExtra && (
            <Badge variant="outline" className="text-xs px-1 shrink-0 bg-muted/50 text-muted-foreground border-border/50">EXTRA</Badge>
          )}
          {item.printOnly && (
            <Badge variant="outline" className="text-xs px-1 shrink-0 bg-muted text-foreground border-border">SÓ IMPRESSÃO</Badge>
          )}
          {item.flags.length > 0 && item.flags.map(fk => {
            const f = PRESCRIPTION_FLAGS.find(pf => pf.key === fk);
            return f ? <Badge key={fk} variant="outline" className="text-xs px-1 shrink-0 text-muted-foreground border-border/50">{f.label}</Badge> : null;
          })}
        </div>
        {/* Aprazamento removido — feito manualmente pela enfermagem */}
        <ItemActions />
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      id={`prescription-item-${item.id}`}
      className={cn(
        "group relative rounded-lg border transition-all",
        item.status === 'suspended'
          ? "border-destructive/30 bg-destructive/5 opacity-60"
          : "border-border/50 bg-card/50 hover:border-primary/20",
        item.highAlert && item.status !== 'suspended' && "border-critical-border/50 bg-critical-soft/30",
        selected && "ring-2 ring-primary/40 border-primary/30",
        isDragging && "shadow-md",
      )}
    >
      <div className="flex items-start gap-2 p-3">
        {/* Left: validation dot + drag + checkbox */}
        <div className="flex flex-col items-center gap-2 shrink-0 pt-1">
          <ValidationDot />
          <button
            className="cursor-grab active:cursor-grabbing text-muted-foreground/40 hover:text-muted-foreground transition-colors touch-none"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <Checkbox
            checked={selected}
            onCheckedChange={() => onToggleSelect(item.id)}
          />
        </div>
        <span className="text-xs font-mono text-muted-foreground w-6 text-center shrink-0 pt-2">
          {index + 1}.
        </span>

        {/* Center: main content */}
        <div className="flex-1 min-w-0 space-y-2">
          {/* Name row with flags */}
          <div className="flex items-center gap-2 flex-wrap">
            {isCompact && individualExpanded && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setIndividualExpanded(false); }}
                className="shrink-0 p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                title="Compactar"
              >
                <ChevronUp className="h-4 w-4" />
              </button>
            )}
            <p className={cn("text-sm font-medium text-foreground", item.status === 'suspended' && "line-through")}>
              {item.highAlert && <AlertTriangle className="inline h-3 w-3 mr-1 text-critical" />}
              {item.name}
              {formatPresentation(item.presentation) && item.presentation !== '-' && (
                <span className="font-normal text-muted-foreground ml-1 normal-case">({formatPresentation(item.presentation)})</span>
              )}
            </p>
            <MedicationFlagChips name={item.name} route={item.route} size="sm" />
            {(() => {
              const ev = getEvidenceSuggestion(item.name);
              if (!ev) return null;
              const apply = () => {
                const isEmpty = (v?: string) => !v || !v.trim() || v.trim() === '-';
                if (ev.defaultDose && isEmpty(item.dose)) onUpdate(item.id, 'dose', ev.defaultDose);
                if (ev.defaultRoute && isEmpty(item.route)) onUpdate(item.id, 'route', ev.defaultRoute);
                if (ev.defaultPosology && isEmpty(item.posology)) onUpdate(item.id, 'posology', ev.defaultPosology);
                if (ev.diluent && isEmpty(item.diluent)) onUpdate(item.id, 'diluent', ev.diluent);
                if (ev.volumeTotal && isEmpty(item.volumeTotal)) onUpdate(item.id, 'volumeTotal', ev.volumeTotal);
                if (ev.infusionTime && isEmpty(item.infusionTime)) onUpdate(item.id, 'infusionTime', ev.infusionTime);
                if (ev.infusionTimeUnit) onUpdate(item.id, 'infusionTimeUnit', ev.infusionTimeUnit);
                toast.success('Sugestão aplicada');
              };
              // Bulário (tooltip com o detalhamento) e o rótulo da FONTE foram
              // removidos a pedido do gestor (22/07/2026) — poluíam a linha ao
              // lado da apresentação. Fica só o botão "Sugerir", que no futuro
              // receberá as opções de prescrição.
              return (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={(e) => { e.stopPropagation(); apply(); }}
                  className="h-5 px-2 text-xs rounded-md border border-border/60 text-foreground/80 hover:bg-muted hover:text-foreground"
                >
                  Sugerir
                </Button>
              );
            })()}
            {item.isExtra && (
              <Badge variant="outline" className="text-xs px-2 bg-warning-soft text-warning-on-soft border-warning-border">EXTRA</Badge>
            )}
            {item.status === 'suspended' && (
              <Badge variant="destructive" className="text-xs px-2">Suspenso</Badge>
            )}
            {isLocked && item.status !== 'suspended' && (
              <Badge variant="outline" className="text-xs px-2 bg-released-soft text-released-on-soft border-released-border">
                VALIDADO · BLOQUEADO
              </Badge>
            )}
            <div className="flex gap-1 ml-auto">
              {PRESCRIPTION_FLAGS.map(f => (
                <FlagToggle
                  key={f.key}
                  flag={f}
                  active={item.flags.includes(f.key)}
                  onToggle={() => onToggleFlag(item.id, f.key)}
                />
              ))}
              <ItemActions />
            </div>
          </div>
          {item.status === 'suspended' && item.suspensionReason && (
            <div className="flex items-center gap-2 px-2 py-1 rounded-md bg-destructive/10 border border-destructive/20">
              <Pause className="h-3 w-3 text-destructive/70 shrink-0" />
              <p className="text-xs text-destructive/80 italic">
                Motivo: {item.suspensionReason}
                {item.suspendedAt && <span className="ml-1 text-destructive/50">({item.suspendedAt})</span>}
              </p>
            </div>
          )}
          <div
            {...(isLocked ? ({ inert: '' } as any) : {})}
            className={cn(
              isLocked && "opacity-80",
              !isLocked && missingFields.length > 0 && "rounded-md ring-1 ring-critical/70 ring-offset-1 ring-offset-background p-2 -m-2"
            )}
            aria-disabled={isLocked || undefined}
          >
          {!isLocked && missingFields.length > 0 && item.status === 'active' && (
            <div className="mb-2 flex items-start gap-2 px-2 py-1 rounded-md bg-critical-soft border border-critical-border">
              <AlertTriangle className="h-3 w-3 mt-1 text-critical-on-soft shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-critical-on-soft uppercase tracking-wide">
                  Pendente para validação — preencha:
                </p>
                <p className="text-xs text-critical-on-soft/90">
                  {missingFields.join(' · ')}
                </p>
              </div>
            </div>
          )}
          {item.status === 'active' && item.category === 'nutrition' && (
            <NutritionFields item={item} onUpdate={onUpdate} />
          )}
          {item.status === 'active' && item.category === 'hydration' && (
            <>
              <HydrationFields item={item} onUpdate={onUpdate} />
              <CombinedItemsBlock
                item={item}
                onUpdate={onUpdate}
                catalog={unifiedCatalog?.['hydration'] || []}
                categoryLabel="hidratação"
              />
            </>
          )}
          {item.status === 'active' && item.category === 'inhalation' && (
            <>
              <InhalationFields
                item={item as any}
                onUpdate={onUpdate}
                previousInhalationItemId={previousInhalationItem?.id}
                previousInhalationItemName={previousInhalationItem?.name}
              />
              <CombinedItemsBlock
                item={item}
                onUpdate={onUpdate}
                catalog={unifiedCatalog?.['inhalation'] || []}
                categoryLabel="inalação"
              />
            </>
          )}
          {item.status === 'active' && item.category !== 'nutrition' && item.category !== 'hydration' && item.category !== 'inhalation' && (() => {
            const ptype = inferPresentationType(item.presentation, item.route, item.name);
            const renderInfusion = showInfusionBlock(ptype);
            const renderDiluent = showDiluentRow(ptype);
            // Campos exclusivos EV (rótulo "Infusão EV", tempo, vazão, bolus/BIC)
            // não aparecem para inalatórios — só diluente e volume fazem sentido.
            const renderIVOnly = showIVOnlyFields(ptype);
            return (
            <>
              {/* ===== Container integrado: 3 linhas de edição com fundo único ===== */}
              <div className={cn(getCategoryContainerClass(item.category), getCategoryFieldAccent(item.category).descendantOverrides, "space-y-2", item.category === 'antimicrobial' && "atb-themed")}>
              {/* ATB Header — campos regulatórios editáveis inline (início, duração, sítio) */}
              {item.category === 'antimicrobial' && (() => {
                // Dia clinico (05h -> 05h): de madrugada o card segue o dia da prescricao em vigor.
                const dayLine = buildAtbDayLine(item, { ref: diaClinico() });
                const esquema = situacaoEsquemaAtb(item);
                const avisoEsquema = rotuloSituacaoEsquema(esquema);
                return (
                  <>
                  <div className="flex items-center gap-2 flex-wrap pb-2 mb-2 px-2 py-2 rounded-md bg-primary/5 border border-primary/20 border-l-[3px] border-l-primary/70">
                    <div className="flex items-center gap-2 text-primary shrink-0">
                      <div className="flex items-center justify-center h-5 w-5 rounded-md bg-primary text-primary-foreground shadow-sm shadow-primary/30">
                        <Pill className="h-3 w-3" />
                      </div>
                      <span className="text-xs font-semibold uppercase tracking-[0.08em]">Antibiótico</span>
                    </div>
                    {guiaAtmEmitida(item) ? (
                      // Guia ATM ja emitida (28/12/2026): inicio, duracao e sitio so mudam por
                      // Guia ATM -> Atualizar (justificativa, senha na edicao, historico),
                      // para o impresso da farmacia nao divergir da prescricao.
                      <div
                        className="flex items-center gap-2 flex-wrap text-xs text-primary/90"
                        title="Guia ATM já emitida: para mudar início, duração ou sítio use Guia ATM → Atualizar"
                      >
                        <span><span className="text-primary/80 font-medium">Início:</span> <strong>{dataBRAtb(item.atbStartDate) || '—'}</strong></span>
                        <span><span className="text-primary/80 font-medium">Duração:</span> <strong>{item.atbPlannedDays || '—'}</strong> dias</span>
                        {item.atbInfectionSite && <span><span className="text-primary/80 font-medium">Sítio:</span> {item.atbInfectionSite}</span>}
                        <span className="text-primary/60 italic">alterar em Guia ATM → Atualizar{item.atbEdicoes?.length ? ` · ${item.atbEdicoes.length} ${item.atbEdicoes.length === 1 ? 'atualização' : 'atualizações'}` : ''}</span>
                      </div>
                    ) : (
                    <>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-primary/80 font-medium">Início:</span>
                      {/* O indicador nativo do calendario ficava espremido dentro do
                          campo (124px) e o medico nao achava onde clicar. Agora o clique
                          em qualquer ponto do campo abre o calendario, e ha um botao
                          proprio, visivel, ao lado. */}
                      <Input
                        type="date"
                        value={item.atbStartDate || ''}
                        onChange={(e) => onUpdate(item.id, 'atbStartDate' as any, e.target.value)}
                        onClick={(e) => abrirCalendarioNativo(e.currentTarget)}
                        className="h-6 text-xs bg-card border-primary/30 w-[136px] px-2 cursor-pointer"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-6 w-6 shrink-0 border-primary/40 text-primary hover:bg-primary/10"
                        title="Abrir calendário (data de início do antibiótico)"
                        aria-label="Abrir calendário da data de início do antibiótico"
                        onClick={(e) => {
                          const campo = e.currentTarget.previousElementSibling;
                          if (campo instanceof HTMLInputElement) abrirCalendarioNativo(campo);
                        }}
                      >
                        <CalendarDays className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-primary/80 font-medium">Duração:</span>
                      <Input
                        type="number"
                        min="1"
                        value={item.atbPlannedDays || ''}
                        onChange={(e) => onUpdate(item.id, 'atbPlannedDays' as any, e.target.value)}
                        className="h-6 text-xs bg-card border-primary/30 w-12 text-center px-1"
                        placeholder="—"
                      />
                      <span className="text-xs text-primary/70">dias</span>
                    </div>
                    <div className="flex items-center gap-1 flex-1 min-w-[160px]">
                      <span className="text-xs text-primary/80 font-medium shrink-0">Sítio:</span>
                      <Input
                        value={item.atbInfectionSite || ''}
                        onChange={(e) => onUpdate(item.id, 'atbInfectionSite' as any, e.target.value)}
                        className="h-6 text-xs bg-card border-primary/30 flex-1 px-2"
                        placeholder="ex.: pneumonia comunitária"
                      />
                    </div>
                    </>
                    )}
                    <div className="ml-auto flex items-center gap-2 shrink-0">
                      {dayLine && (
                        <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold bg-primary text-primary-foreground border border-primary/40 shadow-sm shadow-primary/20">
                          {dayLine.split(' — ')[0]} · {dayLine.match(/— (\d{2}\/\d{2})/)?.[1] || ''}
                        </span>
                      )}
                      {onOpenAntimicrobialGuide && (
                        <button
                          type="button"
                          onClick={onOpenAntimicrobialGuide}
                          className="inline-flex items-center gap-1 h-6 px-2 rounded-md text-xs font-medium bg-primary hover:bg-primary/90 text-primary-foreground border border-primary/50 transition-colors"
                          title="Abrir Guia ATM (CCIH / Norma Zero)"
                        >
                          <Shield className="h-3 w-3" />
                          Abrir Guia ATM
                        </button>
                      )}
                    </div>
                  </div>
                  {/* Fim do esquema (25/12/2026): penultimo, ultimo dia, concluido, sem duracao. */}
                  {avisoEsquema && (
                    <div
                      role={esquema.situacao === 'concluido' || esquema.situacao === 'ultimo' ? 'alert' : undefined}
                      className={cn(
                        "flex items-center gap-2 flex-wrap mb-2 px-2 py-1.5 rounded-md border text-xs font-semibold",
                        esquema.situacao === 'concluido' && "border-critical bg-critical text-critical-foreground",
                        esquema.situacao === 'ultimo' && "border-critical/60 bg-critical/10 text-critical-on-soft border-l-[4px] border-l-critical",
                        esquema.situacao === 'penultimo' && "border-warning/50 bg-warning/10 text-warning-on-soft",
                        esquema.situacao === 'sem_duracao' && "border-warning/40 bg-warning/5 text-warning-on-soft",
                      )}
                    >
                      <AlertTriangle className={cn("h-3.5 w-3.5 shrink-0", esquema.situacao === 'ultimo' && "animate-pulse")} />
                      <span className="flex-1 min-w-[180px]">
                        {esquema.situacao === 'sem_duracao' ? `D${esquema.dia} · ${avisoEsquema} — informe a duração prevista` : `D${esquema.dia}/${esquema.total} · ${avisoEsquema}`}
                      </span>
                      {onDecidirEsquemaAtb && (esquema.situacao === 'concluido' || esquema.situacao === 'ultimo') && (
                        <button
                          type="button"
                          onClick={() => onDecidirEsquemaAtb(item.id)}
                          className={cn(
                            "inline-flex items-center h-6 px-2 rounded-md text-xs font-semibold border transition-colors",
                            esquema.situacao === 'concluido' ? "bg-background text-critical-on-soft border-background hover:bg-background/90" : "bg-critical text-critical-foreground border-critical hover:bg-critical/90",
                          )}
                        >{esquema.situacao === 'concluido' ? 'Decidir: estender ou encerrar' : 'Estender agora'}</button>
                      )}
                    </div>
                  )}
                  </>
                );
              })()}
              {/* Row 1 removida — Int. (intervalo) movido para o final da Row 2 */}

              {/* Row 1.5: Reconstituição (pó liofilizado) — só quando catálogo indica */}
              {renderDiluent && (() => {
                const recon = getReconstitutionDefault(item.name);
                if (!recon.required) return null;
                return (
                  <div className="flex items-center gap-2 flex-wrap px-2 py-1 rounded-md bg-muted/40 border border-border/60">
                    <span className="text-xs text-foreground font-medium uppercase tracking-wide">Reconstituir</span>
                    <span className="text-xs text-muted-foreground">com</span>
                    <Input
                      value={item.reconstitutionVolume ?? recon.volumeMl ?? ''}
                      onChange={(e) => onUpdate(item.id, "reconstitutionVolume", e.target.value)}
                      placeholder="mL"
                      className="h-6 text-xs bg-card border-border w-14 text-center"
                    />
                    <span className="text-xs text-muted-foreground">mL de</span>
                    <Select
                      value={item.reconstitutionSolvent ?? recon.solvent ?? ''}
                      onValueChange={(v) => onUpdate(item.id, "reconstitutionSolvent", v)}
                    >
                      <SelectTrigger className="h-6 text-xs bg-card border-border w-36"><SelectValue placeholder="solvente" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="AD" className="text-xs">AD</SelectItem>
                        <SelectItem value="SF 0,9%" className="text-xs">SF 0,9%</SelectItem>
                        <SelectItem value="SG 5%" className="text-xs">SG 5%</SelectItem>
                        <SelectItem value="próprio diluente" className="text-xs">Próprio diluente do fabricante</SelectItem>
                      </SelectContent>
                    </Select>
                    <span className="text-xs text-muted-foreground italic ml-auto">Sugestão do catálogo · ajustável</span>
                  </div>
                );
              })()}

              {/* Row 2: Qtd → Forma → [Dose opcional] → Diluente → Vol. dil → Via → Int.
                  Campo "Dose:" separado deixou de ser fixo/obrigatório em
                  21/07/2026 (pedido do gestor): Qtd + Forma JÁ expressam a dose
                  quando prescrito em mg/mL. O campo Dose só reaparece — discreto
                  e OPCIONAL — quando prescrito em unidade (AMP/FA/CP), onde
                  "2 AMP" sozinho não diz a massa de cada unidade. Nunca bloqueia
                  validação; item.dose alimenta o impresso via buildSolutoToken. */}
              <div className="flex items-center gap-x-4 gap-y-2 flex-wrap">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs text-foreground font-medium shrink-0">Qtd:</span>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={item.quantity || ''}
                    onChange={(e) => {
                      onUpdate(item.id, "quantity", e.target.value);
                      const tempItem = { ...item, quantity: e.target.value };
                      // Só recalcula volumeTotal quando a unidade é mL — caso contrário
                      // (frasco, amp, comp...) o medVol vem da dose do catálogo e
                      // sobrescreveria qualquer valor que o usuário editou manualmente.
                      const isQtyMl = (tempItem.quantityUnit || '').toLowerCase() === 'ml';
                      if (isQtyMl) {
                        const autoVol = calcVolumeTotal(tempItem);
                        if (autoVol) {
                          onUpdate(item.id, "volumeTotal", autoVol);
                          const autoConc = calcConcentration({ ...tempItem, volumeTotal: autoVol });
                          if (autoConc) onUpdate(item.id, "concentration", autoConc);
                        }
                      }
                    }}
                    className="h-6 text-xs bg-card border-border px-2 text-center focus-visible:ring-1 focus-visible:ring-primary"
                    /* Largura acomoda 3-4 digitos + o spinner do type=number (que
                       antes espremia valores como 100/1000). */
                    style={{ width: `${Math.max(3.75, (String(item.quantity || '').length || 1) * 0.72 + 2.6)}ch`, minWidth: '3.75rem' }}
                    placeholder="1"
                    title={item.quantityUnit ? `Quantidade em ${item.quantityUnit}` : 'Quantidade'}
                  />
                  <span className="text-xs text-foreground font-medium shrink-0 ml-1">Forma:</span>
                  <Select value={item.quantityUnit || ''} onValueChange={(v) => onUpdate(item.id, "quantityUnit", v)}>
                    <SelectTrigger className="h-6 text-xs bg-card border-border w-[78px] font-medium focus:ring-1 focus:ring-primary" title={item.quantityUnit || 'Forma/unidade'}>
                      <SelectValue placeholder="—">{quantityUnitShort(item.quantityUnit)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {QUANTITY_UNITS.map(u => (
                        <SelectItem key={u} value={u} className="text-xs">
                          <span className="font-medium mr-2">{quantityUnitShort(u)}</span>
                          <span className="text-muted-foreground">— {u}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {/* Dose — campo OPCIONAL e discreto. Só aparece quando prescrito
                    em UNIDADE (AMP/FA/CP/gota...), onde "2 AMP" sozinho não diz
                    a massa/volume de cada unidade. Fica escondido quando
                    prescrito em mg/mL (a Qtd já É a dose). Nunca bloqueia
                    validação — estilo "apagado" sinaliza que é só um detalhe
                    opcional se o médico quiser explicitar a dose no impresso.
                    (21/07/2026 — pedido do gestor.) */}
                {(() => {
                  const unit = (item.quantityUnit || '').toLowerCase();
                  const prescritoEmMassaOuVolume = /^(mg|mcg|µg|ug|g|ui|ml)$/i.test(unit);
                  // Neste ramo do render a categoria já é medicação/ATB/high_alert/
                  // reposição/hemoterapia/não-padrão (care/nutrition/inhalation
                  // têm layout próprio). Só condicionamos por massa/volume.
                  if (prescritoEmMassaOuVolume) return null;

                  // Dose TOTAL prescrita = valor + grandeza (opcional). A partir dela
                  // e da apresentação, calcula a Qtd de ampolas/frascos. Fallback de
                  // texto livre para dose não numérica (faixa, ACM). Fonte para o
                  // cálculo: estruturado se houver; senão o texto livre.
                  const usaEstruturado = !!(item.doseValue && item.doseUnit);
                  const doseCalc = computeUnitsFromDose({
                    presentation: item.presentation,
                    doseValue: item.doseValue,
                    doseUnit: item.doseUnit,
                    dose: usaEstruturado ? undefined : item.dose,
                  });
                  let doseWarn: string | null = null;
                  if (doseCalc && doseCalc.ok === false) doseWarn = doseCalc.reason;
                  // Preenche a Qtd sem sobrescrever ajuste manual: só quando a Qtd
                  // atual está vazia ou igual ao valor auto anterior.
                  const aplicarCalc = (next: PrescriptionItem) => {
                    const prev = computeUnitsFromDose({
                      presentation: item.presentation, doseValue: item.doseValue, doseUnit: item.doseUnit,
                      dose: (item.doseValue && item.doseUnit) ? undefined : item.dose,
                    });
                    const r = computeUnitsFromDose({
                      presentation: next.presentation, doseValue: next.doseValue, doseUnit: next.doseUnit,
                      dose: (next.doseValue && next.doseUnit) ? undefined : next.dose,
                    });
                    // Enoxaparina (seringa): computeUnitsFromDose nao calcula;
                    // a Qtd em mL acompanha a dose pela regra propria.
                    {
                      const doseTxt = (x: PrescriptionItem) => (x.doseValue && x.doseUnit) ? `${x.doseValue} ${x.doseUnit}` : x.dose;
                      const qEnoxa = qtdEnoxaparinaAoMudarDose({ ...item, dose: doseTxt(item) }, doseTxt(next));
                      if (qEnoxa !== undefined) {
                        onUpdate(item.id, "quantity", qEnoxa);
                        onUpdate(item.id, "quantityUnit", "mL");
                        return;
                      }
                    }
                    if (r && r.ok) {
                      const prevQty = prev && prev.ok ? prev.quantity : '';
                      const curQty = (item.quantity || '').trim();
                      if (!curQty || curQty === prevQty) {
                        onUpdate(item.id, "quantity", r.quantity);
                        onUpdate(item.id, "quantityUnit", r.unit);
                        onUpdate(item.id, "dose", r.perUnitDose);
                      }
                    }
                  };
                  return (
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="text-xs text-muted-foreground font-normal shrink-0">Dose total:</span>
                      <Input
                        type="number" inputMode="decimal" min="0" step="any"
                        value={item.doseValue || ''}
                        onChange={(e) => { const v = e.target.value; onUpdate(item.id, "doseValue", v); aplicarCalc({ ...item, doseValue: v }); }}
                        placeholder="opc."
                        title="Dose total prescrita (ex.: 1 g). O sistema calcula a Qtd de ampolas/frascos pela apresentação. Opcional — nunca bloqueia."
                        className="h-6 text-xs bg-card border-border px-2 text-center focus-visible:ring-1 focus-visible:ring-primary"
                        style={{ width: `${Math.max(3, (String(item.doseValue || '').length || 2) * 0.7 + 1.5)}ch`, minWidth: '3.25rem' }}
                      />
                      <Select value={item.doseUnit || ''} onValueChange={(v) => { onUpdate(item.id, "doseUnit", v); aplicarCalc({ ...item, doseUnit: v }); }}>
                        <SelectTrigger className="h-6 text-xs bg-card border-border w-[70px] focus:ring-1 focus:ring-primary"><SelectValue placeholder="grand." /></SelectTrigger>
                        <SelectContent>
                          {DOSE_UNITS.map(u => <SelectItem key={u} value={u} className="text-xs">{u}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Input
                        value={usaEstruturado ? '' : (item.dose || '')}
                        onChange={(e) => { const v = e.target.value; onUpdate(item.id, "dose", v); onUpdate(item.id, "doseValue", ""); onUpdate(item.id, "doseUnit", ""); aplicarCalc({ ...item, dose: v, doseValue: "", doseUnit: "" }); }}
                        placeholder="ou texto (faixa/ACM)"
                        title="Para dose que não é um número único (faixa, ACM, conforme HGT). Substitui valor+grandeza."
                        className="h-6 text-xs bg-muted/50 border-border/70 px-2 text-muted-foreground placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-primary focus-visible:text-foreground"
                        style={{ width: `${Math.max(6, (String(usaEstruturado ? '' : (item.dose || '')).length || 10) * 0.55 + 1.5)}ch`, minWidth: '7rem', maxWidth: '12rem' }}
                      />
                      {doseWarn && (
                        <span className="text-[11px] text-warning-on-soft bg-warning-soft border border-warning-border rounded px-1.5 py-0.5 shrink-0" title={doseWarn}>
                          ⚠ {doseWarn}
                        </span>
                      )}
                    </div>
                  );
                })()}
                {renderDiluent && <>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-foreground font-medium">Diluente:</span>
                  <Select value={item.diluent || ''} onValueChange={(v) => {
                    onUpdate(item.id, "diluent", v);
                    const tempItem = { ...item, diluent: v };
                    // Só recalcula volumeTotal quando há diluentVolume já definido (soma
                    // tem sentido) ou quando o diluente está sendo removido — evita
                    // sobrescrever valor editado manualmente pelo usuário ao apenas
                    // selecionar o tipo de diluente sem informar o volume.
                    const hasDilVol = parseDecimalBR(item.diluentVolume || '') > 0;
                    if (v === 'sem_diluente' || hasDilVol) {
                      const autoVol = calcVolumeTotal(tempItem);
                      if (autoVol) {
                        onUpdate(item.id, "volumeTotal", autoVol);
                        const autoConc = calcConcentration({ ...tempItem, volumeTotal: autoVol });
                        if (autoConc) onUpdate(item.id, "concentration", autoConc);
                      }
                    }
                    if (v === 'sem_diluente') {
                      onUpdate(item.id, "diluentVolume", '');
                    }
                  }}>
                    <SelectTrigger className="h-6 text-xs bg-card border-border w-28 focus:ring-1 focus:ring-primary"><SelectValue placeholder="—" /></SelectTrigger>
                    <SelectContent className="max-h-72">
                      <SelectItem value="sem_diluente" className="text-xs font-medium">Sem diluente</SelectItem>
                      <SelectItem value="diluente_proprio" className="text-xs font-medium">Diluente próprio</SelectItem>
                      <SelectItem value="SF0,9%" className="text-xs">SF 0,9%</SelectItem>
                      <SelectItem value="SG5%" className="text-xs">SG 5%</SelectItem>
                      <SelectItem value="SG10%" className="text-xs">SG 10%</SelectItem>
                      <SelectItem value="RL" className="text-xs">Ringer Lactato</SelectItem>
                      <SelectItem value="AD" className="text-xs">AD</SelectItem>
                      <SelectItem value="SF0,45%" className="text-xs">SF 0,45%</SelectItem>
                      <SelectItem value="outro" className="text-xs">Outro</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {item.diluent && !isNoDiluent(item.diluent) && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-foreground font-medium">Vol. dil:</span>
                  <Input value={item.diluentVolume || ''} onChange={(e) => {
                    onUpdate(item.id, "diluentVolume", e.target.value);
                    const tempItem = { ...item, diluentVolume: e.target.value };
                    const autoVol = calcVolumeTotal(tempItem);
                    if (autoVol) onUpdate(item.id, "volumeTotal", autoVol);
                    const tempItem2 = { ...tempItem, volumeTotal: autoVol || item.volumeTotal || '' };
                    const autoConc = calcConcentration(tempItem2);
                    if (autoConc) onUpdate(item.id, "concentration", autoConc);
                  }} className="h-6 text-xs bg-card border-border w-16 text-center focus-visible:ring-1 focus-visible:ring-primary" placeholder="mL" />
                </div>
                )}
                </>}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-foreground font-medium">Via:</span>
                  <Select value={item.route} onValueChange={(v) => {
                    onUpdate(item.id, "route", v);
                    if (isIVRoute(v) && !item.infusionMode) {
                      onUpdate(item.id, "infusionMode", 'BIC');
                    }
                  }}>
                    <SelectTrigger className="h-6 text-xs bg-card border-border w-20 font-medium focus:ring-1 focus:ring-primary">
                      <SelectValue>{routeShort(item.route)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {ROUTES.map((r) => (
                        <SelectItem key={r} value={r} className="text-xs">
                          <span className="font-medium mr-2">{routeShort(r)}</span>
                          <span className="text-muted-foreground">— {routeLabel(r)}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-foreground font-medium">Int.:</span>
                  <Select value={item.posology} onValueChange={(v) => onUpdate(item.id, "posology", v)}>
                    <SelectTrigger className="h-6 text-xs bg-card border-border font-medium w-28 focus:ring-1 focus:ring-primary"><SelectValue placeholder="—" /></SelectTrigger>
                    <SelectContent className="max-h-72">{POSOLOGIES.map((p) => (<SelectItem key={p} value={p} className="text-xs">{p}</SelectItem>))}</SelectContent>
                  </Select>
                </div>

                {/* Diluição para sonda — aparece só em comprimido/cápsula por
                    via enteral. Nasce com o volume padrão preenchido: o médico
                    só ajusta se quiser, e a validação deixa de exigir que ele
                    escreva nas Observações. (22/07/2026.) */}
                {isOralSolidViaEnteral(item) && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-foreground font-medium whitespace-nowrap">Diluição:</span>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={item.enteralDilutionVolume ?? ''}
                      onChange={(e) => onUpdate(item.id, 'enteralDilutionVolume', e.target.value)}
                      placeholder={ENTERAL_DILUTION_DEFAULT_ML}
                      className="h-6 w-14 text-xs bg-card border-border font-medium text-center focus:ring-1 focus:ring-primary"
                    />
                    <span className="text-xs text-muted-foreground">mL de água</span>
                  </div>
                )}
              </div>

              {renderIVOnly && (
              <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-border/40">
                <Droplets className="h-3 w-3 text-muted-foreground shrink-0" />
                <span className="text-xs text-foreground font-medium uppercase tracking-wide">Infusão EV</span>
                {(() => {
                  // Bolus toggle: habilitado só p/ IV intermitente NÃO antimicrobiano e posologia ≠ Contínuo
                  const canBolusToggle =
                    ptype === 'iv_intermittent'
                    && item.category !== 'antimicrobial'
                    && item.posology !== 'Contínuo';
                  if (!canBolusToggle) return null;
                  const isBolus = !!item.ivBolus;
                  const nameLower = (item.name || '').toLowerCase();
                  const isBolusSafeDrug = /\b(atropina|adrenalina|epinefrina)\b/.test(nameLower) || ehDipirona(item.name);
                  return (
                    <div className="flex items-center gap-2 px-2 py-1 rounded-md border border-warning-border bg-warning-soft/60">
                      <span className={`text-xs font-medium ${!isBolus ? 'text-foreground' : 'text-muted-foreground'}`}>Tempo</span>
                      <Switch
                        checked={isBolus}
                        onCheckedChange={(v) => {
                          onUpdate(item.id, "ivBolus", v as any);
                          if (v) {
                            // limpa tempo/vazão p/ evitar inconsistência impressa
                            onUpdate(item.id, "infusionTime", "");
                            onUpdate(item.id, "infusionRate", "");
                          }
                        }}
                        className="h-4 w-8 data-[state=checked]:bg-warning"
                      />
                      <span className={`text-xs font-medium ${isBolus ? 'text-warning-on-soft' : 'text-muted-foreground'}`}>Bolus</span>
                      {isBolus && !isBolusSafeDrug && (
                        <span className="flex items-center gap-1 ml-1 text-xs text-warning-on-soft" title="Bolus EV é tipicamente reservado para drogas como atropina e adrenalina. Confirme a indicação antes de prescrever.">
                          <AlertTriangle className="h-3 w-3" />
                          confirmar indicação
                        </span>
                      )}
                    </div>
                  );
                })()}
                {item.ivBolus ? (
                  <>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-muted-foreground font-medium">Vol. final:</span>
                      <Input
                        value={item.volumeTotal || ''}
                        onChange={(e) => {
                          const newVol = e.target.value;
                          onUpdate(item.id, "volumeTotal", newVol);
                          const tempItem = { ...item, volumeTotal: newVol };
                          const autoConc = calcConcentration(tempItem);
                          if (autoConc) onUpdate(item.id, "concentration", autoConc);
                        }}
                        className="h-6 text-xs bg-card border-border w-16 text-center font-medium"
                        placeholder="opcional"
                      />
                      <span className="text-xs text-muted-foreground">mL</span>
                    </div>
                    <span className="text-xs font-medium text-warning-on-soft uppercase tracking-wide">EV em bolus</span>
                  </>
                ) : (
                  <>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-muted-foreground font-medium">Vol. final:</span>
                  <Input
                    value={item.volumeTotal || ''}
                    onChange={(e) => {
                      const newVol = e.target.value;
                      onUpdate(item.id, "volumeTotal", newVol);
                      // Auto-recalculate concentration
                      const tempItem = { ...item, volumeTotal: newVol };
                      const autoConc = calcConcentration(tempItem);
                      if (autoConc) onUpdate(item.id, "concentration", autoConc);
                      // Auto-recalculate rate from time when volume changes
                      if (newVol && item.infusionTime) {
                        const autoRate = calcRateFromTime(newVol, item.infusionTime, item.infusionMode || 'BIC', item.infusionTimeUnit || 'min');
                        if (autoRate) onUpdate(item.id, "infusionRate", autoRate);
                      }
                    }}
                    className="h-6 text-xs bg-card border-border w-16 text-center font-medium"
                    placeholder="opcional"
                    title="Volume final da solução (medicamento + diluente). Auto-calculado quando possível."
                  />
                  <span className="text-xs text-muted-foreground">mL</span>
                </div>
                <span className="text-muted-foreground/40">│</span>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-muted-foreground font-medium">Correr em:</span>
                  <Input
                    value={item.infusionTime || ''}
                    onChange={(e) => {
                      const newTime = e.target.value;
                      onUpdate(item.id, "infusionTime", newTime);
                      // Auto-calc rate from time
                      if (item.volumeTotal && newTime) {
                        const autoRate = calcRateFromTime(item.volumeTotal, newTime, item.infusionMode || 'BIC', item.infusionTimeUnit || 'min');
                        if (autoRate) onUpdate(item.id, "infusionRate", autoRate);
                      }
                    }}
                    className="h-6 text-xs bg-card border-border w-14 text-center"
                    placeholder="—"
                  />
                  <Select value={item.infusionTimeUnit || 'min'} onValueChange={(v) => {
                    onUpdate(item.id, "infusionTimeUnit", v);
                    if (item.volumeTotal && item.infusionTime) {
                      const autoRate = calcRateFromTime(item.volumeTotal, item.infusionTime, item.infusionMode || 'BIC', v as 'min' | 'h');
                      if (autoRate) onUpdate(item.id, "infusionRate", autoRate);
                    }
                  }}>
                    <SelectTrigger className="h-6 text-xs bg-card border-border w-16">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="min" className="text-xs">min</SelectItem>
                      <SelectItem value="h" className="text-xs">horas</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <span className="text-muted-foreground/40">⇄</span>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-muted-foreground font-medium">Vazão:</span>
                  <Input
                    value={item.infusionRate || ''}
                    onChange={(e) => {
                      const newRate = e.target.value;
                      onUpdate(item.id, "infusionRate", newRate);
                      // Auto-calc time from rate (bidirectional)
                      if (item.volumeTotal && newRate) {
                        const autoTime = calcTimeFromRate(item.volumeTotal, newRate, item.infusionMode || 'BIC', item.infusionTimeUnit || 'min');
                        if (autoTime) onUpdate(item.id, "infusionTime", autoTime);
                      }
                    }}
                    className="h-6 text-xs bg-card border-border w-16 text-center font-medium"
                    placeholder="—"
                  />
                  <Select value={item.infusionMode || 'BIC'} onValueChange={(v) => {
                    onUpdate(item.id, "infusionMode", v);
                    // Recalc rate with new mode
                    if (item.volumeTotal && item.infusionTime) {
                      const autoRate = calcRateFromTime(item.volumeTotal, item.infusionTime, v as 'BIC' | 'gts', item.infusionTimeUnit || 'min');
                      if (autoRate) onUpdate(item.id, "infusionRate", autoRate);
                    }
                  }}>
                    <SelectTrigger className="h-6 text-xs bg-card border-border w-24">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="BIC" className="text-xs">BIC (mL/h)</SelectItem>
                      <SelectItem value="gts" className="text-xs">gts/min</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <span className="text-muted-foreground/40">│</span>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-muted-foreground font-medium">Conc. final:</span>
                  <Input
                    value={item.concentration || ''}
                    onChange={(e) => onUpdate(item.id, "concentration", e.target.value)}
                    className="h-6 text-xs bg-card border-border w-24 text-center"
                    placeholder="auto"
                  />
                </div>
                {item.volumeTotal && item.posology && item.posology !== 'Contínuo' && item.posology !== 'Dose única' && (
                  <span className="text-xs text-muted-foreground ml-auto">
                    {posologyToIntervals(item.posology)}x/dia · {((parseDecimalBR(item.volumeTotal || '0') || 0) * posologyToIntervals(item.posology)).toFixed(0)}mL/24h
                  </span>
                )}
                {item.posology === 'Contínuo' && item.volumeTotal && (
                  <span className="text-xs text-muted-foreground ml-auto">infusão contínua 24h</span>
                )}
                  </>
                )}
              </div>
              )}
              </div>
              {/* ===== Fim do container integrado ===== */}

              {/* A.1 — Chip de concentração final calculada (somente expandido) */}
              {(() => {
                const conc = calcConcentration(item);
                if (!conc) return null;
                return (
                  <div className="flex items-center gap-2 px-3">
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border/50 bg-muted/40 text-xs font-medium text-muted-foreground">
                      {item.category === 'antimicrobial' && <span className="atb-subchip">Concentração</span>}
                      {item.category !== 'antimicrobial' && <>Conc. final:</>}
                      <span className="text-foreground font-medium">{conc}</span>
                    </span>
                  </div>
                );
              })()}

              {/* Line 2 — formato estruturado de preparo */}
              {(() => {
                const tokens = buildLine2Tokens(item);
                if (tokens.length === 0) return null;
                return (
                  <div className="flex items-center flex-wrap gap-x-2 gap-y-1 px-3 py-1 rounded-md bg-muted/20 border border-border/20">
                    {tokens.map((tok, i) => (
                      <React.Fragment key={i}>
                        {i > 0 && !tok.isBadge && !tokens[i - 1]?.isBadge && (
                          <span className="text-xs text-muted-foreground/40 select-none">|</span>
                        )}
                        {tok.isBadge ? (
                          <span className="inline-flex items-center px-2 py-1 rounded-md text-xs font-semibold bg-primary/15 text-foreground border border-border/30 tracking-wide">
                            {tok.text}
                          </span>
                        ) : (
                          <span className="text-xs text-foreground/80">{tok.text}</span>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                );
              })()}
              {/* ATB day badge agora vive no header inline (acima) — faixa removida */}
              {/* Additional manual notes */}
              <Input
                value={item.instructions}
                onChange={(e) => onUpdate(item.id, "instructions", e.target.value)}
                className="h-7 text-xs bg-muted/10 border-border/20 text-muted-foreground italic pl-3 focus:text-foreground focus:not-italic"
                placeholder="Observações adicionais..."
              />
            </>
            );
          })()}
          {item.status === 'active' && item.category === 'replacement' && (
            <CombinedItemsBlock
              item={item}
              onUpdate={onUpdate}
              catalog={unifiedCatalog?.['replacement'] || []}
              categoryLabel="reposição"
            />
          )}
          {item.status === 'active' && isTabletOrCapsule(item.presentation) && isEnteralRoute(item.route) && (
            <CompoundedTabletFields item={item} onUpdate={onUpdate} />
          )}
          {modoProgramado(item.posology) && item.status !== 'suspended' && (
            <ProgramacaoDoseFields
              posology={item.posology}
              programacao={item.programacao}
              disabled={isLocked}
              onChange={(prog) => onUpdate(item.id, 'programacao', prog as unknown as string)}
            />
          )}
          {item.flags.length > 0 && (
            <div className="flex gap-1 flex-wrap">
              {item.flags.map(fk => {
                const f = PRESCRIPTION_FLAGS.find(pf => pf.key === fk);
                return f ? (
                  <Badge key={fk} variant="outline" className={cn("text-xs px-2", f.color)}>
                    {f.fullLabel}
                  </Badge>
                ) : null;
              })}
            </div>
          )}
          </div>
        </div>
      </div>
    </div>
  );
});

// --- Suspension Dialog ---
function SuspensionDialog({
  open,
  onClose,
  onConfirm,
  itemName,
  isBatch,
  batchCount,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  itemName?: string;
  isBatch?: boolean;
  batchCount?: number;
}) {
  const [reason, setReason] = useState("");

  const handleConfirm = () => {
    if (!reason.trim()) {
      toast.error("Motivo obrigatório para suspensão");
      return;
    }
    onConfirm(reason.trim());
    setReason("");
  };

  const handleClose = () => {
    setReason("");
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-warning-on-soft">
            <Pause className="h-5 w-5" />
            Suspender {isBatch ? `${batchCount} itens` : 'Item'}
          </DialogTitle>
          <DialogDescription>
            {isBatch
              ? `Informe o motivo para suspender ${batchCount} itens selecionados.`
              : <>Informe o motivo para suspender: <strong>{itemName}</strong></>
            }
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label className="text-xs font-medium">Motivo da suspensão *</Label>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ex: Paciente apresentou reação adversa, substituição por outro medicamento..."
            className="min-h-[80px] text-sm"
            autoFocus
          />
          <div className="flex gap-2 flex-wrap">
            {['Reação adversa', 'Alta médica', 'Substituição terapêutica', 'Suspensão temporária', 'Erro de prescrição'].map(r => (
              <button
                key={r}
                type="button"
                onClick={() => setReason(r)}
                className="text-xs px-2 py-1 rounded-full border border-border bg-muted/50 hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
              >
                {r}
              </button>
            ))}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={handleClose}>Cancelar</Button>
          <Button size="sm" onClick={handleConfirm} disabled={!reason.trim()} className="gap-2 bg-warning hover:bg-warning text-white">
            <Pause className="h-3.5 w-3.5" /> Confirmar Suspensão
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- Extra Prescription Dialog ---
function ExtraPrescriptionDialog({
  open,
  onClose,
  onAddItems,
  allMedications,
  initialCategory = 'all',
  initialPick = null,
  patient,
  parentPrescriptionId,
  parentPrescriptionVersion,
  hospitalName,
  doctorName,
  doctorCrm,
  sectorLabel,
}: {
  open: boolean;
  onClose: () => void;
  onAddItems: (items: PrescriptionItem[]) => void;
  allMedications: MedicationEntry[];
  initialCategory?: PrescriptionCategory | 'all';
  /** Item/termo vindo da busca do seletor: entra pelo mesmo caminho da busca daqui. */
  initialPick?: ExtraChooserPick | null;
  patient?: PatientHeader;
  parentPrescriptionId?: string | null;
  parentPrescriptionVersion?: number | null;
  hospitalName?: string;
  doctorName?: string;
  doctorCrm?: string;
  sectorLabel?: string;
}) {
  // Fix ReferenceError "UNIFIED_CATALOG is not defined": este diálogo
  // renderiza <SortablePrescriptionItemRow>, que precisa do catálogo por
  // categoria para os blocos de itens combinados (hidratação/inalação/
  // reposição). Antes, o código referenciava a constante UNIFIED_CATALOG
  // do componente PrescricaoPage (fora de escopo aqui) diretamente.
  const { byCategory: UNIFIED_CATALOG } = useUnifiedMedicationCatalog();
  const [extraItems, setExtraItems] = useState<PrescriptionItem[]>([]);
  const [freeText, setFreeText] = useState("");
  /*
    DOIS assistentes na prescrição extra, com papéis distintos — não são
    duplicata, e por isso ambos ficam:

    1. ReplacementWizard (`extraAssistantOpen`) — MONTA itens de reposição do
       zero, a partir do distúrbio. Botão próprio no corpo do diálogo.

    2. ItemAssistantWizard (`extraAssistantId`) — AJUSTA um item já adicionado:
       diluente, acesso, modo, tempo e volume de infusão. Vive no botão da
       barra de busca, que a extra montava sem `onAssistantClick` — o botão nem
       aparecia aqui, e quem prescrevia um antimicrobiano pelo fluxo extra
       ficava sem a orientação que o fluxo principal oferece.

    Um responde "o que prescrever"; o outro, "como infundir".
  */
  const [extraAssistantOpen, setExtraAssistantOpen] = useState(false);
  const [extraAssistantId, setExtraAssistantId] = useState<string | null>(null);

  // ARS-02: a busca da extra cobre TODOS os tipos (medicacao, hidratacao,
  // nutricao, inalacao, cuidados...). O tipo escolhido no seletor so define o
  // grupo que aparece primeiro — antes ele filtrava o catalogo e nao havia como
  // prescrever outro tipo sem fechar o dialogo.
  const chosenCategoryLabel = initialCategory !== 'all'
    ? CATEGORY_CONFIG[initialCategory]?.label
    : undefined;
  // Rotulo "Tipo" do impresso: o dos itens (um tipo so) ou nenhum (tipos misturados).
  const categoryConfigLabel = rotuloTipoExtra(extraItems, (c) => CATEGORY_CONFIG[c as PrescriptionCategory]?.label);

  const handleClose = () => {
    setExtraItems([]);
    setFreeText("");
    onClose();
  };

  const addFromAutocomplete = (med: MedicationEntry) => {
    const autoUnit = detectQuantityUnit(med.presentation, med.defaultDose);
    const autoDefaults = detectDiluentDefaults(med.instructions || '');
    const isIV = isIVRoute(med.defaultRoute);
    const item: PrescriptionItem = {
      id: crypto.randomUUID(),
      name: med.name,
      presentation: med.presentation,
      dose: med.defaultDose,
      route: med.defaultRoute,
      // Extra nasce como "Agora" (dose pontual). Isso era a flag 'ag' até
      // 22/07/2026 — agora é INTERVALO, quando o catálogo não traz posologia.
      posology: med.defaultPosology && med.defaultPosology !== '-' ? med.defaultPosology : 'Agora',
      schedule: '',
      instructions: "", // Recomendação sempre em branco — preenchimento exclusivo do médico

      category: med.category,
      flags: [],
      highAlert: med.highAlert || false,
      status: 'active',
      isExtra: true,
      infusionMode: 'BIC',
      infusionTime: autoDefaults.infusionTime,
      infusionTimeUnit: (autoDefaults.infusionTimeUnit || 'min') as 'min' | 'h',
      volumeTotal: (() => {
        // volumeTotal = volume do medicamento + volume do diluente.
        // Bug A3: inicializar volumeTotal igual ao diluentVolume descartava o volume
        // do medicamento (KCl 30 mL + SF 270 mL devia dar 300 mL, não 270).
        // Padronização 16/07/2026: quando o catálogo define defaultQuantity > 1
        // (ex.: Noradrenalina = 2 ampolas de 4mL), o volume do medicamento é
        // por-unidade — precisa multiplicar pela quantidade real, senão o total
        // sai menor que o volume de fato preparado.
        const dilVol = parseDecimalBR(autoDefaults.diluentVolume || '') || 0;
        const doseStr = med.defaultDose || '';
        const qtyForVolume = parseFloat((med.defaultQuantity || '1').replace(',', '.')) || 1;
        const mlMatch = doseStr.match(/^([\d.,]+)\s*mL/i) || doseStr.match(/([\d.,]+)\s*mL/i);
        const medVol = mlMatch ? (parseFloat(mlMatch[1].replace(',', '.')) || 0) * qtyForVolume : 0;
        if (dilVol > 0 && medVol > 0) return String(Math.round(dilVol + medVol));
        if (dilVol > 0) return String(dilVol);
        if (medVol > 0) return String(medVol);
        return '';
      })(),
      quantity: med.defaultQuantity || '1',
      quantityUnit: autoUnit,
      diluent: isIV ? autoDefaults.diluent : '',
      diluentVolume: isIV ? autoDefaults.diluentVolume : '',
      accessType: '',
      concentration: '',
    };
    Object.assign(item, deriveNewItemDoseFields(med));
    // Sprint B — perfil de infusão (apenas para EV, preenche campos vazios)
    const finalItem = isIV
      ? applyInfusionProfileDefaults(item, getInfusionProfile(med.name))
      : item;
    setExtraItems(prev => [...prev, finalItem]);
  };

  // Escolha feita na busca do seletor: o item entra pelo MESMO addFromAutocomplete
  // da busca daqui (nao vai para a prescricao: segue exigindo "Confirmar", onde
  // disparam Guia ATM e formulario MAV). O ref impede adicionar duas vezes
  // (StrictMode / re-render com o mesmo pick); zera ao fechar.
  const consumedPickRef = useRef<ExtraChooserPick | null>(null);
  useEffect(() => {
    if (!open) { consumedPickRef.current = null; return; }
    if (!initialPick || consumedPickRef.current === initialPick) return;
    consumedPickRef.current = initialPick;
    if (initialPick.item) addFromAutocomplete(initialPick.item);
    else if (initialPick.termo) setFreeText(initialPick.termo);
    // addFromAutocomplete fica fora das deps de proposito: e recriada a cada render; o gatilho e so open/initialPick.
  }, [open, initialPick]);

  const addFreeItem = () => {
    if (!freeText.trim()) return;
    setExtraItems(prev => [...prev, {
      id: crypto.randomUUID(),
      name: freeText.trim(),
      presentation: '-', dose: '-', route: '-',
      posology: 'Agora', schedule: '-', instructions: '',
      category: 'medication', flags: [],
      highAlert: false, status: 'active', isExtra: true,
    }]);
    setFreeText("");
  };

  const updateExtraItem = (id: string, field: keyof PrescriptionItem, value: string) => {
    setExtraItems(prev => prev.map(i => i.id === id ? { ...i, [field]: value } : i));
  };

  const toggleExtraFlag = (id: string, flag: PrescriptionFlag) => {
    setExtraItems(prev => prev.map(i => {
      if (i.id !== id) return i;
      const flags = i.flags.includes(flag) ? i.flags.filter(f => f !== flag) : [...i.flags, flag];
      return { ...i, flags };
    }));
  };

  const toggleExtraPrintOnly = (id: string) => {
    setExtraItems(prev => prev.map(i => i.id === id ? { ...i, printOnly: !i.printOnly } : i));
  };

  const removeExtraItem = (id: string) => {
    setExtraItems(prev => prev.filter(i => i.id !== id));
  };

  const duplicateExtraItem = (id: string) => {
    setExtraItems(prev => {
      const idx = prev.findIndex(i => i.id === id);
      if (idx < 0) return prev;
      const src = prev[idx];
      const copy: PrescriptionItem = { ...src, id: crypto.randomUUID() };
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };

  const reorderExtraItems = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setExtraItems(prev => {
      const oldIndex = prev.findIndex(i => i.id === active.id);
      const newIndex = prev.findIndex(i => i.id === over.id);
      if (oldIndex < 0 || newIndex < 0) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  };

  const extraSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const noop = () => {};

  const handleConfirm = () => {
    if (extraItems.length === 0) {
      toast.error("Adicione pelo menos 1 item à prescrição extra");
      return;
    }
    onAddItems(extraItems);
    handleClose();
  };

  const agoraCount = extraItems.filter(i => isNowInterval(i.posology) || (i.flags as readonly string[]).includes('ag')).length;
  const scheduledCount = extraItems.length - agoraCount;

  const handlePrintIsolated = async () => {
    if (extraItems.length === 0) {
      toast.error("Adicione pelo menos 1 item antes de imprimir");
      return;
    }
    if (!patient) {
      toast.error("Contexto do paciente indisponível para impressão");
      return;
    }
    try {
      await printExtraPrescription({
        patient: {
          name: patient.name,
          bed: patient.bed,
          unit: patient.unit,
          age: patient.age,
          birthDate: patient.birthDate,
          record: patient.record,
          weight: patient.weight,
          allergies: patient.allergies,
          sex: patient.sex,
          socialName: patient.socialName,
          motherName: patient.motherName,
          atendimento: patient.encounterCode,
          sectorAdmission: patient.utiAdmissionDate || patient.admissionDate,
          diagnosisCid: patient.diagnosisCid,
          diagnosisHypotheses: patient.diagnosisHypotheses,
          diagnosisAntecedentes: patient.diagnosisAntecedentes,
        },
        items: extraItems.map(i => ({
          id: i.id,
          name: i.name,
          presentation: i.presentation,
          dose: i.dose,
          route: i.route,
          posology: i.posology,
          schedule: i.schedule,
          instructions: i.instructions,
          flags: i.flags,
          enteralDilutionVolume: i.enteralDilutionVolume,
          highAlert: i.highAlert,
          category: i.category,
          // Regulatório
          securityCategory: i.securityCategory,
          controlled: i.controlled,
          controlledList: i.controlledList,
          doubleCheck: i.doubleCheck,
          // Quantidade & preparo IV
          quantity: i.quantity,
          quantityUnit: i.quantityUnit,
          diluent: i.diluent,
          diluentVolume: i.diluentVolume,
          accessType: i.accessType,
          infusionTime: i.infusionTime,
          infusionTimeUnit: i.infusionTimeUnit,
          infusionMode: i.infusionMode,
          infusionRate: i.infusionRate,
          volumeTotal: i.volumeTotal,
          concentration: i.concentration,
          ivBolus: i.ivBolus,
          hydrationOpen: i.hydrationOpen,
          reconstitutionSolvent: i.reconstitutionSolvent,
          reconstitutionVolume: i.reconstitutionVolume,
          // Inalação
          inhalationMode: i.inhalationMode,
          nebDose: i.nebDose,
          nebDoseUnit: i.nebDoseUnit,
          oxygenFlow: i.oxygenFlow,
          stageDuration: i.stageDuration,
          continuousDuration: i.continuousDuration,
          inhalationInterface: i.inhalationInterface,
          puffs: i.puffs,
          spacer: i.spacer,
          gargle: i.gargle,
          inhalationOrientation: i.inhalationOrientation,
          // Nutrição
          nutVolDay: i.nutVolDay,
          nutMode: i.nutMode,
          nutFraction: i.nutFraction,
          nutNightPause: i.nutNightPause,
          nutBedHead: i.nutBedHead,
          nutAccess: i.nutAccess,
          nutComposition: i.nutComposition,
          nutMonitoring: i.nutMonitoring,
          nutResidualCheck: i.nutResidualCheck,
          nutWaterVolPerAdmin: i.nutWaterVolPerAdmin,
          nutWaterFreq: i.nutWaterFreq,
          // Orientação do assistente. Sem este repasse o impresso declara o
          // campo e recebe vazio — o mesmo elo que rompia nos demais casos.
          guidance: i.guidance,
          nutZeroReason: i.nutZeroReason,
          // Nutrição — novos campos (sync PDF ↔ tela compacta)
          dietType: i.dietType,
          dietProfile: i.dietProfile,
          dietInterval: i.dietInterval,
          nutScheduleMode: i.nutScheduleMode,
          nutSteps: i.nutSteps,
          nutRateMode: i.nutRateMode,
          nutProgression: i.nutProgression,
          nutConsistency: i.nutConsistency,
          nutManual: i.nutManual,
          // Guia ATB (sítio + dia de terapia) — sync anexo ↔ impresso principal
          atbStartDate: i.atbStartDate,
          atbPlannedDays: i.atbPlannedDays,
          atbInfectionSite: i.atbInfectionSite,
          // Insulinoterapia
          insulinPlan: i.insulinPlan,
        })),
        parentPrescriptionId,
        parentPrescriptionVersion,
        hospitalName,
        sectorLabel: sectorLabel || "Prescrição Médica — Anexo Extra",
        doctorName,
        doctorCrm,
        categoryLabel: categoryConfigLabel,
      });
    } catch (err: any) {
      toast.error("Não foi possível gerar PDF da prescrição extra", { description: err?.message });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-warning" />
            Prescrição Extra
            {categoryConfigLabel && (
              <Badge variant="outline" className="text-xs bg-warning-soft text-warning-on-soft border-warning-border ml-1">
                {categoryConfigLabel}
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            Adicione medicações avulsas durante o plantão. Itens marcados como <strong>"Agora"</strong> não serão renovados automaticamente.
            Itens com aprazamento (de horário) serão incorporados à rotina na próxima renovação.
          </DialogDescription>
        </DialogHeader>

        {/* Search */}
        <div className="space-y-2">
          <MedicationAutocomplete
            source={allMedications}
            onSelect={addFromAutocomplete}
            placeholder={chosenCategoryLabel
              ? `Buscar ${chosenCategoryLabel.toLowerCase()} ou qualquer outro tipo (hidratação, nutrição, inalação, cuidados)...`
              : "Buscar medicação, hidratação, nutrição, inalação, cuidados..."}
            category={initialCategory !== 'all' ? initialCategory : undefined}
            agruparPorTipo
            onAssistantClick={() => {
              const alvos = extraItems.filter(i => !i.suspendedAt);
              if (alvos.length === 0) {
                toast.info('Adicione um item primeiro', {
                  description: 'O assistente ajusta diluição, acesso e tempo de infusão de um item já adicionado.',
                });
                return;
              }
              // Na extra a lista costuma ser curta: abre no último adicionado,
              // que é quase sempre o que a pessoa quer ajustar.
              setExtraAssistantId(alvos[alvos.length - 1].id);
            }}
            assistantTooltip="Assistente de diluição e infusão"
          />
          <div className="flex gap-2">
            <Input
              value={freeText}
              onChange={(e) => setFreeText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addFreeItem()}
              placeholder="Ou digite item livre..."
              className="flex-1 h-8 text-xs"
            />
            <Button variant="outline" size="sm" onClick={addFreeItem} disabled={!freeText.trim()} className="h-8 gap-1 text-xs">
              <Plus className="h-3 w-3" /> Adicionar
            </Button>
          </div>
        </div>

        {/* ReplacementWizard conectado à Prescrição Extra */}
        <ReplacementWizard
          open={extraAssistantOpen}
          onOpenChange={setExtraAssistantOpen}
          onAdd={(entries) => {
            // Converte MedicationEntry → PrescriptionItem marcado como Extra
            entries.forEach(e => {
              const autoUnit = detectQuantityUnit(e.presentation, e.defaultDose);
              const autoDefaults = detectDiluentDefaults(e.instructions || '');
              const isIV = isIVRoute(e.defaultRoute);
              const item: PrescriptionItem = {
                id: crypto.randomUUID(),
                name: e.name,
                presentation: e.presentation,
                dose: e.defaultDose,
                route: e.defaultRoute,
                posology: e.defaultPosology && e.defaultPosology !== '-' ? e.defaultPosology : 'Agora',
                schedule: '',
                instructions: '',
                category: e.category,
                flags: [],
                highAlert: e.highAlert || false,
                status: 'active',
                isExtra: true,
                infusionMode: 'BIC',
                infusionTime: autoDefaults.infusionTime,
                infusionTimeUnit: (autoDefaults.infusionTimeUnit || 'min') as 'min' | 'h',
                diluent: autoDefaults.diluent,
                diluentVolume: autoDefaults.diluentVolume,
                quantity: e.defaultQuantity || '1',
                quantityUnit: autoUnit,
                volumeTotal: (() => {
                  const dilVol = parseDecimalBR(autoDefaults.diluentVolume || '') || 0;
                  const doseStr = e.defaultDose || '';
                  const qtyForVol = parseFloat((e.defaultQuantity || '1').replace(',', '.')) || 1;
                  const mlMatch = doseStr.match(/^([\d.,]+)\s*mL/i) || doseStr.match(/([\d.,]+)\s*mL/i);
                  const medVol = mlMatch ? (parseFloat(mlMatch[1].replace(',', '.')) || 0) * qtyForVol : 0;
                  if (dilVol > 0 && medVol > 0) return String(Math.round(dilVol + medVol));
                  if (dilVol > 0) return String(dilVol);
                  if (medVol > 0) return String(medVol);
                  return '';
                })(),
                validated: false,
                // `highAlertConfirmed: false` removido na auditoria de
                // 18/09/2026: era escrito aqui e NUNCA lido em lugar nenhum do
                // codigo, nao existe em PrescriptionItem, e ainda ia parar no
                // JSONB da prescricao. A marcacao que vale e o `highAlert`
                // acima, herdado do guia e de fato consumido pela interface.
              };
              Object.assign(item, deriveNewItemDoseFields(e));
              setExtraItems(prev => [...prev, item]);
            });
            toast.success(`${entries.length} ${entries.length === 1 ? 'item adicionado' : 'itens adicionados'} à prescrição extra`);
          }}
        />

        {/* Items list — usa o MESMO row do corpo principal para respeitar campos
            específicos por categoria (nutrição, hidratação, inalação, MAV, meds IV...) */}
        <div className="flex-1 overflow-y-auto min-h-0 space-y-2 pr-1">
          {extraItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
              <Syringe className="h-8 w-8 mb-2 opacity-30" />
              <p className="text-sm">Nenhum item adicionado</p>
              <p className="text-xs">Use a busca acima para adicionar medicações</p>
            </div>
          ) : (
            <DndContext
              sensors={extraSensors}
              collisionDetection={closestCenter}
              onDragEnd={reorderExtraItems}
            >
              <SortableContext
                items={extraItems.map(i => i.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2">
                  {extraItems.map((item, idx) => (
                    <SortablePrescriptionItemRow
                      key={item.id}
                      item={item}
                      index={idx}
                      onUpdate={updateExtraItem}
                      onRemove={removeExtraItem}
                      onToggleFlag={toggleExtraFlag}
                      onTogglePrintOnly={toggleExtraPrintOnly}
                      isSimple={false}
                      isCompact={false}
                      selected={false}
                      onToggleSelect={noop}
                      onDuplicate={duplicateExtraItem}
                      onRequestSuspend={noop}
                      unifiedCatalog={UNIFIED_CATALOG}
                      onToggleValidation={noop}
                      isPastRenewalTime={false}
                      prescriptionLocked={false}
                      missingFields={[]}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>

        {/* Summary footer */}
        {extraItems.length > 0 && (
          <div className="p-3 rounded-lg bg-muted/50 border border-border text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total de itens</span>
              <span className="font-medium">{extraItems.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Itens "Agora" <span className="text-warning">(não renovam)</span></span>
              <span className="font-medium text-warning-on-soft">{agoraCount}</span>
            </div>
            {scheduledCount > 0 && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Itens com horário <span className="text-primary">(entram na rotina)</span></span>
                <span className="font-medium text-primary">{scheduledCount}</span>
              </div>
            )}
          </div>
        )}

        {/* Assistente da prescrição extra — opera sobre os itens desta janela */}
        <ItemAssistantWizard
          open={!!extraAssistantId}
          onOpenChange={(o) => { if (!o) setExtraAssistantId(null); }}
          item={(() => {
            const it = extraItems.find(i => i.id === extraAssistantId);
            return it ? {
              id: it.id, name: it.name, category: it.category,
              diluent: it.diluent, diluentVolume: it.diluentVolume, volumeTotal: it.volumeTotal,
              route: it.route, accessType: it.accessType,
              infusionMode: it.infusionMode, infusionRate: it.infusionRate,
              infusionTime: it.infusionTime, infusionTimeUnit: it.infusionTimeUnit,
              posology: it.posology, instructions: it.instructions,
            } : null;
          })()}
          onApply={(patch) => {
            setExtraItems(prev => prev.map(i => i.id === extraAssistantId ? ({ ...i, ...patch } as PrescriptionItem) : i));
            setExtraAssistantId(null);
            toast.success('Parâmetros aplicados ao item');
          }}
        />


        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" size="sm" onClick={handleClose}>Cancelar</Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrintIsolated}
            disabled={extraItems.length === 0 || !patient}
            className="gap-2 border-warning-border text-warning-on-soft hover:bg-warning-soft"
            title="Imprime esta prescrição extra como anexo isolado (Norma Zero)"
          >
            <Printer className="h-3.5 w-3.5" /> Imprimir Anexo
          </Button>
          <Button size="sm" onClick={handleConfirm} disabled={extraItems.length === 0} className="gap-2 bg-warning hover:bg-warning text-white">
            <Zap className="h-3.5 w-3.5" /> Adicionar {extraItems.length} item{extraItems.length !== 1 ? 's' : ''} à prescrição
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- Renewal Dialog ---
function RenewalDialog({
  open,
  onClose,
  onConfirm,
  activeCount,
  suspendedCount,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (includeSuspended: boolean) => void;
  activeCount: number;
  suspendedCount: number;
}) {
  const [includeSuspended, setIncludeSuspended] = useState(false);
  const tomorrow = format(addDays(new Date(), 1), "dd/MM/yyyy", { locale: ptBR });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RefreshCw className="h-5 w-5 text-primary" />
            Renovar Prescrição
          </DialogTitle>
          <DialogDescription>
            Renovar prescrição para <strong>{tomorrow}</strong>
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="p-3 rounded-lg bg-muted/50 border border-border space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span>Itens ativos</span>
              <Badge variant="secondary">{activeCount}</Badge>
            </div>
            {suspendedCount > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Itens suspensos</span>
                <Badge variant="destructive" className="text-xs">{suspendedCount}</Badge>
              </div>
            )}
          </div>
          {suspendedCount > 0 && (
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={includeSuspended}
                onCheckedChange={(v) => setIncludeSuspended(!!v)}
              />
              Incluir itens suspensos (reativados)
            </label>
          )}
          <p className="text-xs text-muted-foreground">
            Os itens serão duplicados para a nova prescrição. Itens suspensos{!includeSuspended && ' NÃO'} serão incluídos.
            Itens extras marcados como "Agora" serão excluídos automaticamente da renovação.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>Cancelar</Button>
          <Button size="sm" onClick={() => onConfirm(includeSuspended)} className="gap-2">
            <RefreshCw className="h-3.5 w-3.5" /> Renovar para {tomorrow}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- Parse schedule string into time slots ---
// PREDISPOSIÇÃO (23/07/2026, decisão do gestor): este helper fica RESERVADO
// para o futuro campo editável de APRAZAMENTO, a ser construído quando a
// equipe multidisciplinar (enfermagem) entrar no fluxo e definir os horários
// em conjunto com a prescrição médica.
//
// Hoje NÃO há campo na UI para definir horário, e o valor que existia em
// item.schedule vinha do catálogo/legado — apareciam horários que o médico
// nunca configurou (ex.: "06h" na Dipirona, "08h" na Metoclopramida) e que ele
// sequer podia corrigir. Por isso a exibição foi REMOVIDA de todos os pontos.
// Não construir o campo agora: o desenho (quem apraza, como recalcula na
// virada de plantão, o que acontece na suspensão) ainda precisa ser estudado.
function parseScheduleSlots(schedule: string): string[] {
  if (!schedule || schedule === '-') return [];
  return schedule
    .split(/[,;/\s]+/)
    .map(s => s.trim().replace(/[hH]$/, 'h'))
    .filter(s => /^\d{1,2}h?$/.test(s) || /^\d{1,2}:\d{2}$/.test(s));
}

// PrintItemRow e PrintSimpleRow (componentes de impressao alternativos)
// REMOVIDOS em 21/07/2026: codigo morto (nenhum uso). PrintItemRow continha
// a lista mais completa de campos de nutricao (unica com nutProgression e
// nutConsistency) e serviu de referencia para o superconjunto da fonte unica
// buildNutritionParts (src/lib/nutritionHydration.ts), usada agora pela tela
// compacta, impresso principal e impresso extra.

function BatchActionBar({
  selectedCount,
  onSelectAll,
  onDeselectAll,
  allSelected,
  onSuspendSelected,
  onDeleteSelected,
  onDuplicateSelected,
  onPrintSelected,
}: {
  selectedCount: number;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  allSelected: boolean;
  onSuspendSelected: () => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
  onPrintSelected: () => void;
}) {
  if (selectedCount === 0 || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed bottom-20 right-5 z-[70] flex items-center gap-2 px-3 py-3 rounded-lg bg-background/95 backdrop-blur-sm border border-border shadow-md animate-in fade-in slide-in-from-bottom-3 duration-300">
      <Checkbox
        checked={allSelected}
        onCheckedChange={() => allSelected ? onDeselectAll() : onSelectAll()}
      />
      <span className="text-xs font-medium text-primary">
        {selectedCount} item{selectedCount > 1 ? 'ns' : ''}
      </span>
      <div className="w-px h-5 bg-border mx-1" />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onDuplicateSelected}>
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Duplicar</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className="h-7 w-7 text-foreground hover:text-foreground" onClick={onPrintSelected}>
            <Printer className="h-3.5 w-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Imprimir selecionados</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className="h-7 w-7 text-warning hover:text-warning" onClick={onSuspendSelected}>
            <Pause className="h-3.5 w-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Suspender</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={onDeleteSelected}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Excluir</TooltipContent>
      </Tooltip>
      <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" onClick={onDeselectAll}>
        <X className="h-3.5 w-3.5" />
      </Button>
    </div>,
    document.body
  );
}

// --- Sign Prescription Dialog (Dual Verification) ---
function SignPrescriptionDialog({
  open, onClose, onConfirm, totalItems, activeItems,
}: {
  open: boolean; onClose: () => void; onConfirm: (sig: DigitalSignature) => void;
  totalItems: number; activeItems: number;
}) {
  const currentDoctor = useCurrentDoctor();
  const [step, setStep] = useState<1 | 2>(1);
  const [doctorName, setDoctorName] = useState("");
  const [crm, setCrm] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");

  // Prefill com dados do médico logado (full_name + CRM do perfil)
  useEffect(() => {
    if (!open) return;
    if (!doctorName && currentDoctor.fullName) setDoctorName(currentDoctor.fullName);
    if (!crm && currentDoctor.crm) setCrm(currentDoctor.crm.replace(/\D/g, ""));
  }, [open, currentDoctor.fullName, currentDoctor.crm]);

  const reset = () => { setStep(1); setDoctorName(""); setCrm(""); setPassword(""); setConfirmPassword(""); setShowPassword(false); setShowConfirm(false); setVerifying(false); setError(""); };
  const handleClose = () => { reset(); onClose(); };
  const isStep1Valid = doctorName.trim().length >= 3 && /^\d{4,8}$/.test(crm.trim());

  const handleStep1 = () => { if (!isStep1Valid) return; setError(""); setStep(2); };

  const handleSign = async () => {
    setError("");
    if (password.length < 4) { setError("Senha deve ter no mínimo 4 caracteres"); return; }
    if (password !== confirmPassword) { setError("As senhas não coincidem"); return; }
    setVerifying(true);
    await new Promise(r => setTimeout(r, 1200));
    const now = format(new Date(), "dd/MM/yyyy HH:mm:ss", { locale: ptBR });
    const raw = `${doctorName}|${crm}|${now}|${activeItems}`;
    const hashBuffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
    const hash = Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('').substring(0, 16).toUpperCase();
    const sig: DigitalSignature = { doctorName: doctorName.trim(), crm: crm.trim(), signedAt: now, hash };
    setVerifying(false);
    reset();
    onConfirm(sig);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Fingerprint className="h-5 w-5 text-primary" /> Assinatura Digital da Prescrição
          </DialogTitle>
          <DialogDescription>
            {step === 1 ? "Etapa 1/2 — Identificação do prescritor" : "Etapa 2/2 — Dupla verificação de credenciais"}
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1">
          <div className="flex justify-between"><span className="text-muted-foreground">Itens ativos</span><span className="font-medium">{activeItems}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Total de itens</span><span className="font-medium">{totalItems}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Data/Hora</span><span className="font-medium">{format(new Date(), "dd/MM/yyyy HH:mm", { locale: ptBR })}</span></div>
        </div>
        <div className="flex items-center gap-2 justify-center">
          <div className={cn("w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold border-2 transition-colors", step >= 1 ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/30 text-muted-foreground")}>1</div>
          <div className={cn("w-12 h-0.5 transition-colors", step >= 2 ? "bg-primary" : "bg-muted-foreground/20")} />
          <div className={cn("w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold border-2 transition-colors", step >= 2 ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/30 text-muted-foreground")}>2</div>
        </div>
        {step === 1 ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="sig-name" className="text-xs font-medium">Nome completo do médico</Label>
              <Input id="sig-name" value={doctorName} onChange={(e) => setDoctorName(e.target.value)} placeholder="Dr(a). Nome Completo" className="bg-muted/30" autoFocus />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sig-crm" className="text-xs font-medium">Número do CRM</Label>
              <Input id="sig-crm" value={crm} onChange={(e) => setCrm(e.target.value.replace(/\D/g, ''))} placeholder="Ex: 12345" maxLength={8} className="bg-muted/30" />
              {crm && !/^\d{4,8}$/.test(crm) && <p className="text-xs text-destructive">CRM deve conter entre 4 e 8 dígitos</p>}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-2 rounded-lg bg-primary/5 border border-primary/20 text-xs text-primary flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0" />
              <span>Confirme sua identidade digitando sua senha duas vezes para validar a assinatura.</span>
            </div>
            <div className="space-y-2">
              <Label htmlFor="sig-pwd" className="text-xs font-medium">Senha</Label>
              <div className="relative">
                <Input id="sig-pwd" type={showPassword ? "text" : "password"} value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }} placeholder="Digite sua senha" className="bg-muted/30 pr-8" autoFocus />
                <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="sig-pwd2" className="text-xs font-medium">Confirmar senha</Label>
              <div className="relative">
                <Input id="sig-pwd2" type={showConfirm ? "text" : "password"} value={confirmPassword} onChange={(e) => { setConfirmPassword(e.target.value); setError(""); }} placeholder="Confirme sua senha" className="bg-muted/30 pr-8" />
                <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" onClick={() => setShowConfirm(!showConfirm)}>
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {password && confirmPassword && password === confirmPassword && <p className="text-xs text-released-on-soft flex items-center gap-1"><Check className="h-3 w-3" /> Senhas coincidem</p>}
            </div>
            {error && <p className="text-xs text-destructive flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> {error}</p>}
          </div>
        )}
        <DialogFooter className="gap-2 sm:gap-0">
          {step === 2 && <Button variant="ghost" size="sm" onClick={() => setStep(1)} disabled={verifying} className="mr-auto text-xs">Voltar</Button>}
          <Button variant="outline" size="sm" onClick={handleClose} disabled={verifying} className="text-xs">Cancelar</Button>
          {step === 1 ? (
            <Button size="sm" onClick={handleStep1} disabled={!isStep1Valid} className="gap-2 text-xs">Próximo <Check className="h-3 w-3" /></Button>
          ) : (
            <Button size="sm" onClick={handleSign} disabled={verifying || !password || !confirmPassword} className="gap-2 text-xs">
              {verifying ? (<><span className="animate-spin h-3 w-3 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full inline-block" /> Verificando...</>) : (<><ShieldCheck className="h-3.5 w-3.5" /> Assinar Prescrição</>)}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- Drug Interaction Check Dialog ---
function DrugInteractionDialog({
  open,
  onClose,
  items,
  patientContext,
}: {
  open: boolean;
  onClose: () => void;
  items: PrescriptionItem[];
  patientContext?: { age?: string; sex?: string; weight?: string; allergies?: string };
}) {
  const [result, setResult] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const medications = useMemo(() =>
    items
      .filter(i => i.status === 'active' && !['nutrition', 'care'].includes(i.category))
      .map(i => ({ name: i.name, dose: i.dose, route: i.route, posology: i.posology })),
    [items]
  );

  const runCheck = useCallback(async () => {
    if (medications.length < 2) {
      setError("São necessários pelo menos 2 medicamentos ativos para verificar interações.");
      return;
    }
    setLoading(true);
    setResult("");
    setError("");

    try {
      // Usa a mesma verificação local da validação — runClinicalAlertChecks
      // com detectSevereInteractions. Não depende de servidor externo.
      const { runClinicalAlertChecks } = await import("@/lib/clinicalAlertChecks");
      const alerts = runClinicalAlertChecks(
        items.filter(i => i.status === 'active'),
        patientContext?.allergies || ""
      );

      const interactions = alerts.filter(a => a.type === 'interaction');
      const duplicates = alerts.filter(a => a.type === 'duplicate');
      const allergyAlerts = alerts.filter(a => a.type === 'allergy');
      const routeAlerts = alerts.filter(a => a.type === 'route');

      if (alerts.length === 0) {
        setResult("## Nenhum alerta identificado\n\nA verificação automática não detectou interações graves, duplicatas, vias incompatíveis ou alertas de alergia entre os medicamentos ativos desta prescrição.\n\n> Esta verificação usa uma lista de pares de alto risco validados clinicamente. Consulte sempre fontes especializadas para casos complexos.");
        return;
      }

      let output = "";

      // Via proibida vem primeiro: é o achado de maior prioridade em
      // runClinicalAlertChecks (typePriority route = 0) e não pode ficar
      // abaixo de seções que o médico talvez não role até o fim.
      if (routeAlerts.length > 0) {
        output += "## Vias de Administração Incompatíveis\n\n";
        routeAlerts.forEach(a => {
          output += `**${a.title}**\n- Gravidade: ALTA\n- ${a.detail || "Via incompatível com o fármaco prescrito."}\n\n`;
        });
      }

      if (interactions.length > 0) {
        output += "## Interações Graves Identificadas\n\n";
        interactions.forEach(a => {
          output += `**${a.title}**\n- Gravidade: ALTA\n- ${a.detail || "Monitorar rigorosamente."}\n\n`;
        });
      } else {
        output += "## Sem interações graves identificadas\n\nNenhuma interação de alto risco detectada.\n\n";
      }

      if (duplicates.length > 0) {
        output += "## Duplicatas / Sobreposição Terapêutica\n\n";
        duplicates.forEach(a => {
          output += `**${a.title}**\n- ${a.detail || "Verificar se a duplicação é intencional."}\n\n`;
        });
      }

      if (allergyAlerts.length > 0) {
        output += "## Alertas de Alergia\n\n";
        allergyAlerts.forEach(a => {
          output += `**${a.title}**\n- ${a.detail || "Paciente tem alergia registrada."}\n\n`;
        });
      }

      output += `## Resumo\n- Vias incompatíveis: ${routeAlerts.length}\n- Interações graves: ${interactions.length}\n- Duplicatas: ${duplicates.length}\n- Alertas de alergia: ${allergyAlerts.length}\n\n> Verificação automática baseada em lista de pares de alto risco. Consulte fontes especializadas para análise completa.`;

      setResult(output);
    } catch (err: any) {
      setError(err.message || "Erro ao verificar interações");
    } finally {
      setLoading(false);
    }
  }, [medications, patientContext, items]);

  useEffect(() => {
    if (open && !result && !loading && !error) {
      runCheck();
    }
  }, [open]);

  const handleClose = () => {
    setResult("");
    setError("");
    setLoading(false);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-primary" />
            Verificação de Interações Medicamentosas
          </DialogTitle>
          <DialogDescription>
            Análise inteligente de {medications.length} medicamento{medications.length !== 1 ? 's' : ''} ativo{medications.length !== 1 ? 's' : ''} na prescrição.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto min-h-0">
          {loading && !result && (
            <div className="flex flex-col items-center justify-center py-8 gap-3">
              <Loader2 className="h-8 w-8 text-primary animate-spin" />
              <p className="text-sm text-muted-foreground">Analisando interações medicamentosas...</p>
            </div>
          )}

          {error && (
            <div className="p-4 rounded-lg bg-destructive/10 border border-destructive/20 text-sm text-destructive flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-1" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="prose prose-sm max-w-none px-1">
              <ReactMarkdown>{result}</ReactMarkdown>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t">
          {result && (
            <Button variant="outline" size="sm" onClick={runCheck} disabled={loading} className="mr-auto gap-2 text-xs">
              <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} /> Reanalisar
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={handleClose} className="text-xs">Fechar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Demo prescription items for fictitious patients
function getDemoPrescriptionItems(bedNumber: string): PrescriptionItem[] {
  const demoData: Record<string, PrescriptionItem[]> = {
    "L09": [
      { id: crypto.randomUUID(), name: "Dieta branda", presentation: "-", dose: "-", route: "-", posology: "-", schedule: "-", instructions: "", category: "nutrition", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "SF 0,9% 1000ml", presentation: "Solução 0,9%", dose: "1000ml", route: "EV", posology: "8/8h", schedule: "08-16-00h", instructions: "Manter acesso venoso pérvio", category: "hydration", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Dipirona", presentation: "500mg/ml — Ampola 2ml", dose: "1g EV", route: "EV", posology: "6/6h", schedule: "06-12-18-00h", instructions: "Diluir em 100ml SF 0,9%, infundir em 15 min", category: "medication", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Tramadol", presentation: "50mg/ml — Ampola 2ml", dose: "100mg EV", route: "EV", posology: "8/8h", schedule: "08-16-00h", instructions: "Diluir em 100ml SF 0,9%, infundir em 30 min", category: "medication", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Ceftriaxona", presentation: "1g — Frasco-ampola", dose: "2g EV", route: "EV", posology: "12/12h", schedule: "08-20h", instructions: "Reconstituir em 10ml AD, diluir em 100ml SF 0,9%, infundir em 30 min", category: "antimicrobial", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Enoxaparina", presentation: "40mg/0,4ml — Seringa", dose: "40mg SC", route: "SC", posology: "1x/dia", schedule: "22h", instructions: "Aplicar no tecido subcutâneo abdominal", category: "medication", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Omeprazol", presentation: "40mg — Frasco-ampola", dose: "40mg EV", route: "EV", posology: "1x/dia", schedule: "06h", instructions: "Reconstituir em 10ml AD, infundir em bolus lento", category: "medication", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Controle de sinais vitais", presentation: "-", dose: "-", route: "-", posology: "4/4h", schedule: "-", instructions: "", category: "care", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Cabeceira elevada a 30°", presentation: "-", dose: "-", route: "-", posology: "-", schedule: "-", instructions: "", category: "care", flags: [], highAlert: false, status: "active" },
    ],
    "L10": [
      { id: crypto.randomUUID(), name: "Dieta enteral hipercalórica", presentation: "-", dose: "60ml/h", route: "SNE", posology: "Contínua", schedule: "-", instructions: "Via sonda nasoenteral", category: "nutrition", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "SF 0,9% 500ml", presentation: "Solução 0,9%", dose: "500ml", route: "EV", posology: "12/12h", schedule: "08-20h", instructions: "", category: "hydration", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Meropenem", presentation: "1g — Frasco-ampola", dose: "1g EV", route: "EV", posology: "8/8h", schedule: "06-14-22h", instructions: "Infusão estendida em 3h — diluir em 250ml SF 0,9%", category: "antimicrobial", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Vancomicina", presentation: "500mg — Frasco-ampola", dose: "1g EV", route: "EV", posology: "12/12h", schedule: "08-20h", instructions: "Diluir em 250ml SF 0,9%, infundir em 1h. Monitorar vancocinemia vale", category: "antimicrobial", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Midazolam", presentation: "5mg/ml — Ampola 10ml", dose: "5mg/h", route: "EV", posology: "Contínua", schedule: "-", instructions: "BIC: 50mg em 50ml SF 0,9% — 5ml/h", category: "high_alert", flags: ["bi"], highAlert: true, status: "active" },
      { id: crypto.randomUUID(), name: "Fentanil", presentation: "50mcg/ml — Ampola 10ml", dose: "100mcg/h", route: "EV", posology: "Contínua", schedule: "-", instructions: "BIC: 500mcg em 50ml SF 0,9% — 10ml/h", category: "high_alert", flags: ["bi"], highAlert: true, status: "active" },
      { id: crypto.randomUUID(), name: "Noradrenalina", presentation: "2mg/ml — Ampola 4ml", dose: "0.3mcg/kg/min", route: "EV", posology: "Contínua", schedule: "-", instructions: "BIC: 16mg em 234ml SG 5% — titular para PAM >65mmHg", category: "high_alert", flags: ["bi"], highAlert: true, status: "active" },
      { id: crypto.randomUUID(), name: "Gasometria arterial", presentation: "-", dose: "-", route: "-", posology: "4/4h", schedule: "-", instructions: "", category: "care", flags: [], highAlert: false, status: "active" },
    ],
    "L11": [
      { id: crypto.randomUUID(), name: "Dieta zero", presentation: "-", dose: "-", route: "-", posology: "-", schedule: "-", instructions: "Jejum — avaliação cardiológica", category: "nutrition", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "SG 5% 500ml + NaCl 20% 30ml + KCl 19,1% 10ml", presentation: "Solução", dose: "500ml", route: "EV", posology: "12/12h", schedule: "08-20h", instructions: "Infundir em 6h", category: "hydration", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Dobutamina", presentation: "12,5mg/ml — Ampola 20ml", dose: "10mcg/kg/min", route: "EV", posology: "Contínua", schedule: "-", instructions: "BIC: 250mg em 230ml SG 5% — titular conforme débito cardíaco", category: "high_alert", flags: ["bi"], highAlert: true, status: "active" },
      { id: crypto.randomUUID(), name: "Heparina não fracionada", presentation: "5.000UI/ml — Frasco 5ml", dose: "1.000UI/h", route: "EV", posology: "Contínua", schedule: "-", instructions: "BIC: 25.000UI em 250ml SF 0,9% — 10ml/h. Controle TTPa 6/6h", category: "high_alert", flags: ["bi"], highAlert: true, status: "active" },
      { id: crypto.randomUUID(), name: "AAS", presentation: "100mg — Comprimido", dose: "100mg", route: "VO/SNE", posology: "1x/dia", schedule: "12h", instructions: "Macerar se via sonda", category: "medication", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Clopidogrel", presentation: "75mg — Comprimido", dose: "75mg", route: "VO/SNE", posology: "1x/dia", schedule: "12h", instructions: "Macerar se via sonda", category: "medication", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Monitorização hemodinâmica contínua", presentation: "-", dose: "-", route: "-", posology: "-", schedule: "-", instructions: "", category: "care", flags: [], highAlert: false, status: "active" },
    ],
  };

  // For beds L12-L18, generate a basic prescription
  if (!demoData[bedNumber] && bedNumber >= "L12" && bedNumber <= "L18") {
    return [
      { id: crypto.randomUUID(), name: "Dieta branda", presentation: "-", dose: "-", route: "-", posology: "-", schedule: "-", instructions: "", category: "nutrition", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "SF 0,9% 1000ml", presentation: "Solução 0,9%", dose: "1000ml", route: "EV", posology: "8/8h", schedule: "08-16-00h", instructions: "", category: "hydration", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Dipirona", presentation: "500mg/ml — Ampola 2ml", dose: "1g EV", route: "EV", posology: "6/6h", schedule: "06-12-18-00h", instructions: "Diluir em 100ml SF 0,9%", category: "medication", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Omeprazol", presentation: "40mg — Frasco-ampola", dose: "40mg EV", route: "EV", posology: "1x/dia", schedule: "06h", instructions: "", category: "medication", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Enoxaparina", presentation: "40mg/0,4ml — Seringa", dose: "40mg SC", route: "SC", posology: "1x/dia", schedule: "22h", instructions: "", category: "medication", flags: [], highAlert: false, status: "active" },
      { id: crypto.randomUUID(), name: "Controle de sinais vitais 4/4h", presentation: "-", dose: "-", route: "-", posology: "4/4h", schedule: "-", instructions: "", category: "care", flags: [], highAlert: false, status: "active" },
    ];
  }

  return demoData[bedNumber] || [];
}


// MIGRAÇÃO: prescricoes.criado_por / dispensacoes.dispensado_por referenciam
// profissionais.id — não auth.users.id. Resolve o profissional pelo user_id logado.
async function resolveProfissionalId(userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  try {
    const { data } = await supabase
      .from('profissionais')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();
    return (data as any)?.id ?? null;
  } catch {
    return null;
  }
}

const PrescricaoPage = () => {
  const { user, loading: authLoading } = useAuth();
  // Coordenador so valida prescricao se for coordenador MEDICO (regra HMDM,
  // 18/11/2026). Coordenacao de enfermagem/multi ou sem conselho/cargo
  // preenchido: consulta e impressao, sem validar.
  const { isCoordenador, kind: coordKind } = useIsCoordenador();
  const coordCannotValidate = isCoordenador && coordKind !== 'medico';
  const COORD_VALIDATION_MSG = "Coordenação de enfermagem/multiprofissional não valida prescrição — apenas o médico ou o coordenador médico.";
  // Perfil do medico logado (tabela profiles). Usado como fallback de nome/CRM
  // na reimpressao da Guia ATM: ate entao o nome so existia dentro do
  // SignPrescriptionDialog, e a 2a via estourava ReferenceError quando nao
  // havia assinatura digital no estado.
  const currentDoctor = useCurrentDoctor();
  const { currentHospital, currentState } = useHospital();
  const [searchParams] = useSearchParams();
  const { getCount: getFavoriteCount, trackUse: trackMedicationUse } = useMedicationFavorites();
  const { getDbProtocols, getPharmacySuggestion } = useMedicationProtocols();
  const { byCategory: UNIFIED_CATALOG, findControlledByName: findControlledCatalog } = useUnifiedMedicationCatalog();
  const { state: sidebarState, isMobile: sidebarIsMobile } = useSidebar();
  const sidebarCollapsed = sidebarState === "collapsed";

  // Initialize patient and items directly from URL params to avoid render delay
  const initialPatientName = searchParams.get('patientName') || '';
  const initialPatientBed = searchParams.get('patientBed') || '';
  const initialPatientSector = searchParams.get('patientSector') || '';
  const sectorMapInit: Record<string, string> = { red: "UTI 1", yellow: "UTI 2", blue: "UCI 1", outside: "UCI 2" };

  const [patient, setPatient] = useState<PatientHeader>(() => {
    //  CRÍTICO: jamais usar dados-demo quando há patientId real na URL.
    // Demos antigos (L09/L10/L11 = "Maria das Graças", etc) provocavam o
    // cabeçalho do PDF a vir com nome de outro paciente em UTI 2 leito 10.
    // Os campos abaixo serão hidratados pelos efeitos de pré-admissão,
    // identificadores e auto-load. Aqui só semeamos o que vem da URL.
    const urlPatientId = searchParams.get('patientId') || '';
    const hasRealPatient = !!urlPatientId;

    const demoPatients: Record<string, Omit<PatientHeader, 'bed' | 'unit'>> = {
      'L09': { name: 'Iglesio Ferreira da Silva', birthDate: '1953-07-14', age: '72 anos', sex: 'Masculino', record: 'PRN-2024-08451', admissionDate: '2026-03-15', utiAdmissionDate: '2026-03-15', weight: '78', allergies: 'Dipirona, Sulfa', motherName: 'Maria José da Silva', address: 'Rua das Palmeiras, 456', city: 'São Luís - MA' },
      'L10': { name: 'Maria das Graças Oliveira', birthDate: '1948-02-22', age: '78 anos', sex: 'Feminino', record: 'PRN-2024-09102', admissionDate: '2026-03-14', utiAdmissionDate: '2026-03-14', weight: '62', allergies: 'NDAM', motherName: 'Ana Maria Oliveira', address: 'Av. dos Holandeses, 1200', city: 'São Luís - MA' },
      'L11': { name: 'José Carlos Mendes', birthDate: '1960-11-03', age: '65 anos', sex: 'Masculino', record: 'PRN-2024-07833', admissionDate: '2026-03-16', utiAdmissionDate: '2026-03-16', weight: '85', allergies: 'Penicilina, AAS', motherName: 'Francisca Mendes', address: 'Rua do Sol, 89', city: 'São Luís - MA' },
    };
    // Só usa demo quando NÃO há paciente real (modo apresentação puro).
    const demo = !hasRealPatient && demoPatients[initialPatientBed]
      ? demoPatients[initialPatientBed]
      : { name: '', birthDate: '', age: '', sex: '', record: '', admissionDate: '', utiAdmissionDate: '', weight: '', allergies: '', motherName: '', address: '', city: '' };
    return {
      ...demo,
      name: hasRealPatient ? initialPatientName : (demo.name || initialPatientName),
      bed: initialPatientBed,
      unit: sectorMapInit[initialPatientSector] || initialPatientSector,
    };
  });

  // FIX: items demo NUNCA aparecem quando há patientId real na URL.
  // Antes, initialDemoItems era sempre calculado por leito — mesmo com paciente
  // real — fazendo itens fictícios aparecerem por 1-2s antes da prescrição
  // real chegar, gerando sensação de bug/travamento para o usuário.
  //
  // Agora: demo só existe no modo apresentação puro (sem patientId na URL).
  // Com paciente real → items começa vazio → spinner cobre tudo → prescrição
  // validada aparece pronta, sem nenhum "pulo" visual intermediário.
  const hasRealPatientUrl = !!(searchParams.get('patientId') || '');
  const initialDemoItems = useMemo(() => {
    if (hasRealPatientUrl) return []; // paciente real → sem demo
    return initialPatientBed ? getDemoPrescriptionItems(initialPatientBed) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [items, setItemsRaw] = useState<PrescriptionItem[]>(initialDemoItems);
  // Trava de inclusao: com a prescricao toda validada, itens NOVOS so entram depois
  // de "Adicionar itens" (addingItems). O ref e atualizado a cada render (ver
  // additionsGated) para que setItems, estavel, leia o estado vigente.
  const additionsGatedRef = useRef(false);
  const GATE_MSG = 'Prescrição validada: clique em "Adicionar itens" para incluir novos itens.';
  const guardAdd = useCallback((): boolean => {
    if (!additionsGatedRef.current) return true;
    toast.info(GATE_MSG, { id: 'rx-add-gate' });
    return false;
  }, []);
  // Rede de seguranca unica para TODOS os caminhos de inclusao (catalogo, templates,
  // extra, nutricao, insulina, ATM...): se a trava esta ativa e a atualizacao traria
  // ids novos, ela e descartada com aviso. Atualizacoes que so mapeiam/removem/
  // reordenam itens (mesmos ids) passam. Carregamentos completos (outra versao,
  // renovacao) usam setItemsRaw.
  const setItems = useCallback(
    (update: PrescriptionItem[] | ((prev: PrescriptionItem[]) => PrescriptionItem[])) => {
      setItemsRaw((prev) => {
        const next = typeof update === 'function' ? update(prev) : update;
        if (additionsGatedRef.current) {
          if (hasNewItemIds(prev, next)) {
            queueMicrotask(() => toast.info(GATE_MSG, { id: 'rx-add-gate' }));
            return prev;
          }
        }
        return next;
      });
    },
    [],
  );
  const [activeTab, setActiveTab] = useState<PrescriptionCategory>(initialDemoItems.length > 0 ? 'medication' : 'nutrition');
  // Sugestões de posologia para o último item adicionado
  const [posologySuggestion, setPosologySuggestion] = useState<{
    itemId: string;
    name: string;
    protocols: PosologyProtocol[];
  } | null>(null);
  // Popup de sugestão farmacêutica (pharmacy_suggestion_enabled = true no catálogo)
  const [pharmacySuggestion, setPharmacySuggestion] = useState<PharmacySuggestion | null>(null);
  // Flag que controla badge "Sugestão Farmácia · Editável" por item
  const [pharmacyFilledItems, setPharmacyFilledItems] = useState<Set<string>>(new Set());
  const [nonStdName, setNonStdName] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [freeRecommendation, setFreeRecommendation] = useState("");
  const [appliedCareProfiles, setAppliedCareProfiles] = useState<Set<string>>(new Set());
  // Pop-up para sugerir incluir esquema padrão de correção de insulina ao adicionar controle glicêmico
  const [insulinSchemePromptOpen, setInsulinSchemePromptOpen] = useState(false);
  // Pop-up orientativo após anexar antimicrobianos: lembra de imprimir Guia ATM 2 vias se D1
  const [atbAttachNotice, setAtbAttachNotice] = useState<{ open: boolean; isFirstDay: boolean; names: string[] }>({ open: false, isFirstDay: false, names: [] });
  // Fim do esquema ATB (25/12/2026): substitui o pop-up "termina hoje" (Fase E),
  // que aparecia uma vez por sessao e nao impedia validar o esquema vencido.
  // Agora: selo no card, decisao obrigatoria do concluido e ciencia do ultimo dia ao validar.
  const [atbFim, setAtbFim] = useState<{ open: boolean; acao: { type: 'all' } | { type: 'item'; itemId: string } | { type: 'decisao'; itemId: string } | null }>({ open: false, acao: null });
  /** Ciencia do ultimo dia ja dada nesta sessao: `${itemId}::${diaClinico}`. */
  const atbCienteUltimoDiaRef = useRef<Set<string>>(new Set());
  /** Extensao do esquema (status ATM e fim do esquema): nova duracao + justificativa (CCIH, Guia ATM, instrucoes). */
  /**
   * Atualizacao da Guia ATM (28/12/2026): extensao ou edicao, aplicada no item
   * (campos + snapshot da guia + historico atbEdicoes + nota em instructions).
   * Fonte unica: src/lib/atbAtualizacao.ts. O registro em logs_auditoria sai
   * ao salvar a prescricao (persistItems).
   */
  const atualizarGuiaAtm = useCallback((itemId: string, novos: NovosValoresGuia, motivo: string, tipo: 'edicao' | 'extensao', senhaConfirmada: boolean) => {
    const edicao = {
      id: crypto.randomUUID(),
      tipo,
      em: new Date().toISOString(),
      motivo,
      por: {
        nome: currentDoctor.fullName || user?.user_metadata?.full_name || user?.email || 'Usuário',
        crm: currentDoctor.crm || undefined,
        userId: user?.id ?? null,
        email: user?.email ?? null,
      },
      senhaConfirmada,
    };
    setItems(prev => prev.map(it => (it.id === itemId ? aplicarEdicaoGuia(it, novos, edicao) : it)));
    toast.success(tipo === 'edicao' ? 'Guia ATM editada — salve ou valide a prescrição' : 'Tratamento estendido — salve ou valide a prescrição');
  }, [setItems, currentDoctor.fullName, currentDoctor.crm, user]);
  /** Extensao do esquema (status ATM e fim do esquema): passa pela mesma atualizacao, com historico. */
  const estenderEsquemaAtb = useCallback((itemId: string, newPlannedDays: number, justification: string) => {
    atualizarGuiaAtm(itemId, { atbPlannedDays: String(newPlannedDays) }, justification, 'extensao', false);
  }, [atualizarGuiaAtm]);
  /** Encerrar pelo fim do esquema: suspende com motivo e hora (auditavel). */
  const encerrarEsquemaAtb = useCallback((itemId: string) => {
    const now = format(new Date(), "dd/MM HH:mm", { locale: ptBR });
    setItems(prev => prev.map(it => it.id === itemId
      ? { ...it, status: 'suspended' as const, suspensionReason: motivoEncerramentoEsquema(situacaoEsquemaAtb(it)), suspendedAt: now }
      : it));
    toast.success("Esquema encerrado", { description: "Item suspenso com o motivo registrado." });
  }, [setItems]);
  /** Itens a mostrar na decisao de fim de esquema para a acao (validar tudo, um item, ou botao do card). */
  const itensFimEsquema = useCallback((acao: { type: 'all' } | { type: 'item'; itemId: string } | { type: 'decisao'; itemId: string } | null): ItemFimEsquema[] => {
    if (!acao) return [];
    const hoje = diaClinico();
    const out: ItemFimEsquema[] = [];
    for (const it of items) {
      if (it.category !== 'antimicrobial' || it.status !== 'active') continue;
      if (acao.type !== 'all' && it.id !== acao.itemId) continue;
      const esquema = situacaoEsquemaAtb(it);
      const ciente = atbCienteUltimoDiaRef.current.has(`${it.id}::${hoje}`);
      if (esquema.situacao === 'concluido' || (esquema.situacao === 'ultimo' && (acao.type === 'decisao' || !ciente))) {
        out.push({ id: it.id, nome: it.name, resumo: [it.dose, it.route, it.posology].filter(Boolean).join(' · '), esquema });
      }
    }
    return out;
  }, [items]);

  // Detecta se o item de cuidado é de controle glicêmico (HGT / glicemia capilar)
  const isGlycemicControlName = useCallback((name: string) => {
    const n = (name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return n.includes('hgt') || n.includes('glicemia capilar') || n.includes('controle glicemico') || n.includes('dextro');
  }, []);
  const hasInsulinSchemeCare = useCallback((list: PrescriptionItem[]) => {
    // Considera tanto o item genérico de "Esquema de correção" (care) quanto
    // qualquer item ativo já configurado pelo assistente de Insulinoterapia
    // (com insulinPlan). Evita duplicidade no PDF (NPH Fixa + Regular Resgate).
    const hasActivePlan = list.some(i => i.status === 'active' && (i as any).insulinPlan);
    if (hasActivePlan) return true;
    return list.some(i => i.category === 'care' && /esquema.*correc.*insulin/i.test(i.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')));
  }, []);
  const [historyDate, setHistoryDate] = useState<Date | undefined>(undefined);
  // Conjunto de datas (yyyy-MM-dd) com prescrição salva — alimenta as bolinhas no calendário
  const [prescriptionDateKeys, setPrescriptionDateKeys] = useState<Set<string>>(new Set());
  // Rascunhos visíveis no calendário — só permanecem dentro do dia clínico atual SP (some às 05h).
  const [draftDateKeys, setDraftDateKeys] = useState<Set<string>>(new Set());

  // Phase 3 state
  const [suspendDialogOpen, setSuspendDialogOpen] = useState(false);
  const [suspendTarget, setSuspendTarget] = useState<{ id?: string; isBatch?: boolean; name?: string }>({});
  const [renewDialogOpen, setRenewDialogOpen] = useState(false);

  // Phase 4 state — Digital Signature
  const [signDialogOpen, setSignDialogOpen] = useState(false);
  const [digitalSignature, setDigitalSignature] = useState<DigitalSignature | null>(null);

  // Phase 5 state — AI Drug Interactions
  const [interactionDialogOpen, setInteractionDialogOpen] = useState(false);

  // Phase 7 state — Extra Prescription
  const [extraPrescriptionOpen, setExtraPrescriptionOpen] = useState(false);
  const [extraChooserOpen, setExtraChooserOpen] = useState(false);
  const [extraInitialCategory, setExtraInitialCategory] = useState<PrescriptionCategory | 'all'>('all');
  // Item ou termo escolhido na busca do seletor da extra (null = escolheu so o tipo).
  const [extraInitialPick, setExtraInitialPick] = useState<ExtraChooserPick | null>(null);

  // Pop-up de confirmação para "Nova" prescrição
  const [newRxChoiceOpen, setNewRxChoiceOpen] = useState(false);

  // Antimicrobial Guide & Psychotropic Form
  const [antimicrobialGuideOpen, setAntimicrobialGuideOpen] = useState(false);
  // Continuidade do curso de ATB (14/12/2026): ao abrir a Guia ATM, busca as
  // prescricoes gravadas da internacao nos ultimos 3 dias. Junto com os itens
  // da tela, define os cursos em andamento (janela de 48h, atbCurso.ts) — a
  // guia passa a herdar o inicio original em vez de reiniciar em D1.
  const [atbPrescricoesRecentes, setAtbPrescricoesRecentes] = useState<Array<{ criadoEm: string; itens: unknown }>>([]);
  const [atmStatusOpen, setAtmStatusOpen] = useState(false);
  const [psychotropicFormOpen, setPsychotropicFormOpen] = useState(false);
  const [psychotropicFormMode, setPsychotropicFormMode] = useState<'edit' | 'print_direct'>('edit');
  const [tevProtocolOpen, setTevProtocolOpen] = useState(false);
  const [pendingAntimicrobialMed, setPendingAntimicrobialMed] = useState<MedicationEntry | null>(null);
  // Modo de nova ATB vindo do AtmStatusDialog ('acrescimo' | 'troca' | 'inicial' | null)
  const [pendingAtbMode, setPendingAtbMode] = useState<'acrescimo' | 'troca' | 'inicial' | null>(null);
  // Flag transitória: true entre AtmStatusDialog → AntimicrobialGuideDialog,
  // para evitar que o cleanup do AtmStatusDialog limpe o pendingAntimicrobialMed
  // antes da guia abrir (quebraria o seed do med vindo da busca).
  const transitioningToAtmGuideRef = useRef(false);
  const [highAlertGuideOpen, setHighAlertGuideOpen] = useState(false);
  // Insulin therapy assistant
  const [insulinDialogOpen, setInsulinDialogOpen] = useState(false);
  const [pendingInsulinMed, setPendingInsulinMed] = useState<MedicationEntry | null>(null);
  const [editingInsulinItemId, setEditingInsulinItemId] = useState<string | null>(null);
  const [careCatalogOpen, setCareCatalogOpen] = useState(false);
  const [nutritionWizardOpen, setNutritionWizardOpen] = useState(false);
  const [nutritionConfirmOpen, setNutritionConfirmOpen] = useState(false);
  const [nutritionManualOpen, setNutritionManualOpen] = useState(false);
  const [nutritionGuidedOpen, setNutritionGuidedOpen] = useState(false);
  const [nutritionManualText, setNutritionManualText] = useState("");
  const [nutritionManualType, setNutritionManualType] = useState<NonNullable<PrescriptionItem['nutritionType']>>('diet_oral');
  const [nutritionManualRecs, setNutritionManualRecs] = useState("");
  const [hydrationWizardOpen, setHydrationWizardOpen] = useState(false);
  const [replacementWizardOpen, setReplacementWizardOpen] = useState(false);
  const [itemAssistantTargetId, setItemAssistantTargetId] = useState<string | null>(null);
  // Categoria cujo seletor de item do assistente está aberto (2+ itens candidatos).
  const [assistantPickerCat, setAssistantPickerCat] = useState<string | null>(null);

  // Roteamento UNICO do assistente por item (frente 3.1): para INSULINA, o
  // assistente e o fluxo de esquemas de insulinoterapia (InsulinTherapyDialog),
  // nao o de diluicao e infusao (ItemAssistantWizard). Para os demais itens
  // (eletrolitos, ATB, aminas...), segue o de diluicao. Chamado de todos os
  // pontos de entrada (barra de busca, seletor e menu do item) para que a regra
  // viva num lugar so.
  const openItemAssistant = useCallback((id: string) => {
    const it = items.find(i => i.id === id);
    if (it && isInsulinMedication(it.name)) {
      setEditingInsulinItemId(id);
      setPendingInsulinMed(null);
      setInsulinDialogOpen(true);
      return;
    }
    setItemAssistantTargetId(id);
  }, [items]);
  const [compactView, setCompactView] = useState(true);
  const [expandedCategories, setExpandedCategories] = useState<Set<PrescriptionCategory>>(new Set());
  // Item recém-adicionado: abre expandido para preenchimento imediato, sem
  // tirar o resto da seção do modo compacto. (22/07/2026.)
  const [autoExpandItemId, setAutoExpandItemId] = useState<string | null>(null);

  /**
   * Foco padrão do item recém-adicionado, para QUALQUER caminho de adição:
   * abre só ele expandido (sem tirar a seção do modo compacto), rola até ele e
   * destaca. Extraído do addItem em 22/07/2026 porque os demais caminhos
   * (nutrição, atalhos, esquema de insulina) ainda expandiam a CATEGORIA
   * inteira e não direcionavam para o item novo.
   */
  const focusNewItem = useCallback((itemId: string, ringClass: string = 'ring-primary') => {
    setAutoExpandItemId(itemId);
    setTimeout(() => {
      const el = document.getElementById(`prescription-item-${itemId}`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-4', ringClass, 'ring-offset-2', 'animate-pulse');
      setTimeout(() => {
        el.classList.remove('ring-4', ringClass, 'ring-offset-2', 'animate-pulse');
      }, 2200);
    }, 80);
  }, []);

  const [dispensationDialogOpen, setDispensationDialogOpen] = useState(false);
  const [dispensations, setDispensations] = useState<Array<{ id: string; dispensation_code: string; dispensed_at: string; dispensed_by_name: string | null }>>([]);
  const [dispensationSlip, setDispensationSlip] = useState<{ code: string; items: PrescriptionItem[]; patientName: string; bed: string; date: string } | null>(null);

  // Phase 5 state — Persistence
  const [currentPrescriptionId, setCurrentPrescriptionId] = useState<string | null>(null);
  // Etapa C (rastreio de autoria): criado_por da prescricao carregada (FK
  // profissionais.id) e o nome/CRM resolvidos a partir dele. Somente leitura.
  const [prescriptionCreatedBy, setPrescriptionCreatedBy] = useState<string | null>(null);
  const [createdByProfessional, setCreatedByProfessional] = useState<{ nome: string; crm: string | null } | null>(null);
  // Resolve nome/CRM do criador. prescricoes.criado_por referencia
  // profissionais.id; o CRM vive na coluna numero_conselho (nao ha coluna crm).
  useEffect(() => {
    let cancelled = false;
    if (!prescriptionCreatedBy) {
      setCreatedByProfessional(null);
      return;
    }
    (async () => {
      try {
        const { data } = await supabase
          .from('profissionais')
          .select('nome, numero_conselho')
          .eq('id', prescriptionCreatedBy)
          .maybeSingle();
        if (cancelled) return;
        if (data) {
          setCreatedByProfessional({
            nome: (data as { nome: string }).nome,
            crm: (data as { numero_conselho: string | null }).numero_conselho ?? null,
          });
        } else {
          setCreatedByProfessional(null);
        }
      } catch {
        if (!cancelled) setCreatedByProfessional(null);
      }
    })();
    return () => { cancelled = true; };
  }, [prescriptionCreatedBy]);
  const [saving, setSaving] = useState(false);

  // ─── Sincronização com PatientSwitcher (cabeçalho) ─────────────────────────
  // Quando o usuário alterna paciente pelo dropdown do header, a URL muda mas
  // este componente permanece montado. Sem este efeito, `patient`, `items`,
  // `currentPrescriptionId`, etc. ficavam congelados no paciente anterior —
  // só o cabeçalho refletia a troca. Aqui detectamos a mudança de patientId
  // e ressetamos todo o cockpit para o novo paciente, deixando os efeitos
  // dependentes de `patient.name` re-disparem (auto-load das últimas 24h,
  // pré-admissão, lista de prescrições, dispensações).
  const urlPatientId = searchParams.get('patientId') || '';
  // Chave de afinidade ROBUSTA — UUID do patient_registry vinculado ao leito.
  // ATENÇÃO: `urlPatientId` é `patients.id` (linha do leito), NÃO é
  // `patient_registry.id`. Precisamos resolver o registry_id real consultando
  // a tabela `patients` — usar `urlPatientId` direto fazia todas as queries
  // de prescrição/validação/dispensação voltarem vazias (homônimos OK, mas
  // o paciente original também não achava o próprio histórico).
  // Resolução blindada via helper único — fonte da verdade para registry_id.
  // Ver src/hooks/useResolvedRegistryId.ts para detalhes da garantia anti-vazamento.
  const { registryId: patientRegistryId } = useResolvedRegistryId(urlPatientId);
  const { encounterId: activeEncounterId } = useActiveEncounterId(urlPatientId);
  // MIGRAÇÃO: no schema novo as prescrições penduram em `internacao_id`.
  // O patientId da URL É o id da internação (ver MIGRACAO_SPEC). Ancoramos todas
  // as queries de prescrição/dispensação/pré-admissão nesse id em vez de
  // patient_registry_id + hospital_unit_id + state_id (colunas inexistentes).
  const internacaoId = asUuidOrNull(urlPatientId);
  const lastSyncedPatientIdRef = useRef<string>(urlPatientId);
  useEffect(() => {
    if (!urlPatientId || urlPatientId === lastSyncedPatientIdRef.current) return;
    lastSyncedPatientIdRef.current = urlPatientId;

    const newName = searchParams.get('patientName') || '';
    const newBed = searchParams.get('patientBed') || '';
    const newSector = searchParams.get('patientSector') || '';
    const newAge = searchParams.get('patientAge') || '';
    const sectorMap: Record<string, string> = { red: "UTI 1", yellow: "UTI 2", blue: "UCI 1", outside: "UCI 2" };

    setPatient(prev => ({
      ...prev,
      name: newName,
      bed: newBed,
      unit: sectorMap[newSector] || newSector,
      age: newAge || prev.age,
      // limpa campos que eram do paciente anterior — serão re-hidratados
      // pelos efeitos de pré-admissão / auto-load / alergias / registry.
      record: '',
      encounterCode: undefined,
      chiefComplaint: undefined,
      vitalSigns: undefined,
      riskClassification: undefined,
      allergies: '',
      //  Campos vindos do `patient_registry` (sincronizados pelo effect
      // logo abaixo via usePatientIdentifiers). Limpar aqui evita que dados
      // de identificação do paciente ANTERIOR (DN, sexo, mãe, endereço, CPF/CNS
      // exibidos no cabeçalho do PDF) "vazem" por 1-2 frames até o registry
      // novo ser resolvido. Crítico para troca rápida de leitos via
      // PatientSwitcher (UTI, UCI, UCC, Enf. Transição, Vascular, Neuro etc).
      birthDate: '',
      sex: '',
      motherName: '',
      address: '',
      city: '',
    }));
    setItems([]);
    setCurrentPrescriptionId(null);
    setDigitalSignature(null);
    setPrescriptionCreatedBy(null);
    setSelectedIds(new Set());
    setAppliedCareProfiles(new Set());
    setSavedPrescriptions([]);
    setVersionHistory([]);
    setDispensations([]);
    setPosologySuggestion(null);
    autoLoadAttemptedRef.current = false;
    autoLoadReadyRef.current = false;
    setAutoLoadTriggered(false);
    setAutoLoadDone(false);
    isLoadingRef.current = true; // novo paciente — aguarda carregamento antes de avaliar dirty
    loadGenerationRef.current += 1; // ← cancela qualquer load em andamento
    draftRestoreAttemptedRef.current = false;
  }, [urlPatientId, searchParams, setItems]);


  // Repeat previous prescription
  const [repeatDialogOpen, setRepeatDialogOpen] = useState(false);
  const [repeatLoading, setRepeatLoading] = useState(false);
  const [repeatSourceItems, setRepeatSourceItems] = useState<PrescriptionItem[]>([]);
  const [repeatSourceMeta, setRepeatSourceMeta] = useState<{ date: string; version: number } | null>(null);
  const [repeatSelectedIds, setRepeatSelectedIds] = useState<Set<string>>(new Set());
  const [savedPrescriptions, setSavedPrescriptions] = useState<Array<{ id: string; patient_name: string; status: string; version: number; created_at: string; digital_signature: DigitalSignature | null; items: PrescriptionItem[]; isValidated: boolean }>>([]);
  const [previewPrescription, setPreviewPrescription] = useState<null | { id: string; patient_name: string; status: string; version: number; created_at: string; digital_signature: DigitalSignature | null; items: PrescriptionItem[]; isValidated: boolean }>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [versionHistory, setVersionHistory] = useState<Array<{ id: string; version: number; status: string; created_at: string; digital_signature: DigitalSignature | null }>>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [diffDialogOpen, setDiffDialogOpen] = useState(false);

  // Keyboard shortcuts
  const globalSearchRef = useRef<GlobalPrescriptionSearchHandle | null>(null);
  const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState(false);

  // Quick templates (combos clínicos 1-clique)
  const { templates: quickTemplates, loading: quickTemplatesLoading, saveTemplate: saveQuickTemplate, deleteTemplate: deleteQuickTemplate, bumpUseCount: bumpQuickTemplateUse } = useQuickPrescriptionTemplates();
  const [quickTemplatesDialogOpen, setQuickTemplatesDialogOpen] = useState(false);
  const [saveTemplateDialogOpen, setSaveTemplateDialogOpen] = useState(false);
  const [templateSearchQuery, setTemplateSearchQuery] = useState("");
  const [templateScopeFilter, setTemplateScopeFilter] = useState<"all" | "personal" | "shared">("all");
  // Dose calculator (peso/SC)
  const [doseCalcOpen, setDoseCalcOpen] = useState(false);
  const [doseCalcInitialMed, setDoseCalcInitialMed] = useState<string | undefined>(undefined);

  const applyDoseCalculatorResult = useCallback((r: DoseCalculatorResult) => {
    if (!guardAdd()) return;
    const instructions = [
      r.diluent && r.diluentVolume ? `Diluir em ${r.diluentVolume} mL ${r.diluent}` : null,
      r.infusionTime ? `Infundir em ${r.infusionTime}` : null,
      r.rate ? `Vazão: ${r.rate}` : null,
      r.notes ? `Nota: ${r.notes}` : null,
    ].filter(Boolean).join(" · ");
    setItems(prev => [...prev, {
      id: crypto.randomUUID(),
      name: r.medication,
      presentation: r.diluent && r.diluentVolume ? `${r.diluentVolume} mL ${r.diluent}` : "-",
      dose: r.dose,
      route: r.route || "EV",
      posology: r.schedule,
      schedule: r.schedule,
      instructions,
      category: "antimicrobial" as PrescriptionCategory,
      flags: [],
      highAlert: false,
      status: "active",
      diluent: r.diluent,
      diluentVolume: r.diluentVolume,
      infusionTime: r.infusionTime,
    } as any]);
    toast.success("Item adicionado pela calculadora", { description: `${r.medication} — ${r.dose} ${r.schedule}` });
  }, [setItems, guardAdd]);

  // Validation: check if past 05:00 renewal time
  const isPastRenewalTime = useMemo(() => {
    const now = new Date();
    const renewalTime = setSeconds(setMinutes(setHours(startOfDay(now), 5), 0), 0);
    return isAfter(now, renewalTime);
  }, []);

  // Helper: item considerado validado para o dia atual
  const isItemValidatedToday = useCallback((item: PrescriptionItem) => {
    if (!item.validated) return false;
    if (!isPastRenewalTime) return true;
    const cutoff = setSeconds(setMinutes(setHours(startOfDay(new Date()), 5), 0), 0);
    return !!(item.validatedAt && new Date(item.validatedAt) > cutoff);
  }, [isPastRenewalTime]);

  // Prescrição está "travada" (já validada hoje) quando há ao menos 1 item ativo validado.
  // Nesse estado, novos itens podem ser validados individualmente (com senha).
  // Caso contrário, validação só pode ocorrer em bloco.
  const prescriptionLocked = useMemo(() => {
    return items.some(i => i.status === 'active' && isItemValidatedToday(i));
  }, [items, isItemValidatedToday]);

  // Categorias com bloqueio próprio (não seguem dose/via/posologia padrão)
  const NON_STANDARD_CATEGORIES = useMemo(
    () => new Set(['nutrition', 'care', 'nonstandard', 'hydration', 'inhalation', 'hemotherapy']),
    []
  );

  // Calcula quais campos obrigatórios estão faltando em um item ativo.
  // FILOSOFIA: regras adaptativas POR CENÁRIO REAL — cada categoria + tipo de
  // apresentação tem seu próprio conjunto mínimo. Sem incongruências:
  // ex.: comprimido VO não exige diluente; nebulização não exige posologia se
  // tem freeText; IV intermitente exige diluente + volume + tempo OU vazão.
  const getItemMissingFields = useCallback((item: PrescriptionItem): string[] => {
    if (item.status !== 'active') return [];
    const missing: string[] = [];
    const empty = (v?: string) => !v || !v.trim() || v.trim() === '-';
    const has = (v?: string) => !empty(v);
    const anyInstruction = (it: PrescriptionItem) =>
      has((it as any).instructions) || has((it as any).freeText);

    // Nome é obrigatório em qualquer cenário.
    if (empty(item.name)) {
      missing.push('nome');
      return missing;
    }
    // Fim do esquema (25/12/2026): ATB que passou do ultimo dia nao valida sem decisao.
    if (exigeDecisaoEsquema(item)) missing.push('decisão do fim do esquema (estender ou encerrar)');

    // ============= INSULINOTERAPIA (assistente) =============
    // Quando o item carrega um `insulinPlan` completo (gerado pelo InsulinTherapyDialog),
    // o plano já é a fonte de verdade clínica: concentração EV (ivConcentration),
    // velocidade inicial, faixas de correção, HGT, conduta hipoglicemia — tudo
    // renderizado diretamente de `insulinPlan` por describeInsulinPlan em cada
    // consumidor (tela, impresso normal, anexo). Não passa mais por `instructions`
    // (antes serializava o plano ali, causando duplicação no impresso — corrigido
    // em 16/07/2026).
    // Exigir diluente/volume/tempo estruturados aqui seria redundância e fonte de erro
    // de digitação (médico já validou o plano no wizard).
    if ((item as any).insulinPlan) {
      return missing;
    }


    // printOnly: item de impressão extra (orientações, dispositivos já em uso, observações).
    // Não exige posologia/via/dose — só o nome/descrição. Não vai para farmácia.
    if (item.printOnly) return [];

    // ============= CUIDADOS / NÃO-PADRONIZADO =============
    if (item.category === 'care' || item.category === 'nonstandard') {
      // Apenas o nome é necessário — texto livre opcional.
      return missing;
    }

    // ============= INALAÇÃO =============
    // Escape universal removido: cada campo estruturado deve ser preenchido.
    if (item.category === 'inhalation') {
      const mode = (item as any).inhalationMode || 'nebulization';
      if (mode === 'nebulization' || mode === 'nebulization_continuous') {
        if (empty((item as any).nebDose) && empty(item.dose)) {
          missing.push('dose');
        }
        if (empty((item as any).inhalationInterface)) {
          missing.push('interface');
        }
        if (mode === 'nebulization_continuous'
          && empty(item.posology) && empty((item as any).inhalationDuration)) {
          missing.push('duração');
        } else if (mode === 'nebulization' && empty(item.posology)) {
          missing.push('frequência');
        }
      } else if (mode === 'pmdi' || mode === 'dpi') {
        if (empty((item as any).puffs) && empty(item.dose)) {
          missing.push(mode === 'pmdi' ? 'puffs' : 'inalações');
        }
        if (empty(item.posology)) missing.push('frequência');
      }
      return missing;
    }

    // ============= HIDRATAÇÃO / REPOSIÇÃO =============
    // Escape universal removido.
    if (item.category === 'hydration') {
      if (empty(item.volumeTotal)) missing.push('volume');
      if (empty(item.posology)) missing.push('fases / intervalo');
      // Via oral (VO, livre demanda) não tem infusão: tempo/vazão não são
      // obrigatórios e o alerta "tempo ou vazão" não deve aparecer.
      // Modo ABERTO (fluxo livre) tambem nao exige tempo/vazao — correria aberto.
      if (!isOralLikeRoute(item.route) && !item.hydrationOpen && empty(item.infusionTime) && empty(item.infusionRate)) {
        missing.push('tempo ou vazão');
      }
      return missing;
    }

    // ============= NUTRIÇÃO =============
    // Escape universal removido.
    if (item.category === 'nutrition') {
      // Adição manual: recomendações são opcionais (apenas o nome basta)
      if (item.nutManual) {
        return missing;
      }

      const subType = (item as any).nutritionType as string | undefined;
      if (subType === 'zero') return missing;
      if (subType === 'diet_enteral') {
        if (empty((item as any).nutVolDay) && empty(item.volumeTotal) && empty(item.infusionRate)) {
          missing.push('volume/dia ou velocidade');
        }
        return missing;
      }
      if (subType === 'npt') {
        if (empty(item.volumeTotal)) missing.push('volume');
        if (empty(item.infusionTime) && empty(item.infusionRate)) {
          missing.push('tempo ou vazão');
        }
        return missing;
      }
      if (empty(item.posology) && empty((item as any).nutVolDay) && empty(item.volumeTotal)) {
        missing.push('volume ou fracionamento');
      }
      return missing;
    }

    // ============= HEMOTERAPIA =============
    // Escape universal removido.
    if (item.category === 'hemotherapy') {
      if (empty(item.dose)) missing.push('produto/quantidade');
      if (empty(item.route)) missing.push('via');
      if (empty(item.posology) && empty(item.infusionTime)) {
        missing.push('tempo de transfusão');
      }
      return missing;
    }

    // ============= PADRÃO (medication / antimicrobial / high_alert / mav / port_344) =============
    const ptype = inferPresentationType(item.presentation, item.route, item.name);

    // Tópicos / oftálmicos / retais
    // Recomendações NÃO substitui mais posologia/via (campo livre é sempre
    // opcional — pedido do gestor 16/07/2026: "digitar um ponto pra
    // validar" era o sintoma de dose/via sendo aceitos via bypass no texto
    // livre em vez de exigidos no campo certo).
    if (ptype === 'topical' || ptype === 'rectal') {
      if (empty(item.posology)) missing.push('posologia');
      if (empty(item.route)) missing.push('via');
      return missing;
    }

    // Núcleo comum: dose + posologia + via
    // Como o campo "Dose:" separado foi removido da tela (21/07/2026), a dose
    // passa a ser expressa por Qtd + Forma (ex.: "500 mg", "10 mL", "1 CP").
    // Portanto: Qtd preenchido satisfaz o requisito de dose para QUALQUER item
    // — antes essa equivalência existia só para sólido oral. item.dose ainda
    // pode vir do catálogo (alimenta o impresso), mas não é mais exigível na
    // tela, já que não há como editá-lo isoladamente.
    const presLower = (item.presentation || '').toLowerCase();
    const routeLower = (item.route || '').toLowerCase();
    const isSolidOral = /(comprimido|c[aá]psula|cap\.|dr[áa]gea|sublingual|orodispers)/i.test(presLower);
    const isOralLike = /(\boral\b|\bvo\b|sublingual|sng|sne|enteral|gastrostomia|jejunostomia)/i.test(routeLower);
    const hasQuantity = has(String((item as any).quantity ?? ''));

    // Dose satisfeita por Qtd (qualquer item) OU por dose vinda do catálogo.
    if (empty(item.dose) && !hasQuantity) missing.push('dose');
    if (empty(item.posology)) missing.push('posologia');
    if (empty(item.route)) missing.push('via');

    // ----- Sólido oral (cp/cápsula/drágea/SL/orodispersível) por via oral/SL/enteral -----
    // Posologia é OBRIGATÓRIA — instrução livre NÃO substitui (risco de erro de farmácia/enfermagem).
    if (isSolidOral && isOralLike && empty(item.posology) && !missing.includes('posologia')) {
      missing.push('posologia');
    }

    // ----- IV intermitente (ampola/frasco) -----
    // Escape universal removido.
    if (ptype === 'iv_intermittent') {
      if (empty(item.diluent)) missing.push('diluente');
      const hasAnyVolumeIVI = has(item.diluentVolume) || has(item.volumeTotal);
      if (item.diluent && !isNoDiluent(item.diluent) && !hasAnyVolumeIVI) {
        missing.push('volume de diluição');
      }
      // Bolus EV: remove a obrigatoriedade de tempo/vazão (administração direta)
      if (!item.ivBolus && empty(item.infusionTime) && empty(item.infusionRate)) {
        missing.push('tempo ou vazão');
      }
    }

    // ----- IV contínua (BIC) -----
    // Escape universal removido.
    if (ptype === 'iv_continuous') {
      if (empty(item.diluent)) missing.push('diluente');
      // Quando "sem diluente" (medicamento puro na seringa, ex.: Propofol),
      // não há volume de diluição a exigir — evita travamento indevido (ponto 8).
      if (item.diluent !== 'sem_diluente'
          && empty(item.volumeTotal) && empty(item.diluentVolume)) {
        missing.push('volume total');
      }
      if (empty(item.infusionTime) && empty(item.infusionRate)) {
        missing.push('tempo ou vazão');
      }
      const idx = missing.indexOf('posologia');
      if (idx >= 0) missing.splice(idx, 1);
    }

    // ----- Comprimido por sonda enteral -----
    const route = (item.route || '').toLowerCase();
    // Mesma regra usada pelo campo "Diluição" na tela (fonte única).
    if (isOralSolidViaEnteral(item)) {
      const isCrushable = (item as any).crushable !== false; // false explícito = bloqueado por catálogo ISMP
      if (!isCrushable) {
        missing.push('item NÃO triturável — trocar apresentação');
      }
      // A diluição NÃO bloqueia mais a validação: o volume tem padrão implícito
      // (effectiveEnteralDilution), então sempre existe um valor — explícito no
      // campo ou o padrão — e ele sai no impresso como "Triturar e diluir em
      // X mL de água". Antes exigia um campo que sequer tinha UI, forçando o
      // médico a escrever nas Observações. (23/07/2026.)
    }

    // ----- Controlado Port. 344 — só bloqueia para LISTAS DE ALTA RESTRIÇÃO (A1/A2/A3/B1/B2)
    // Listas C (uso comum, ex.: anticonvulsivantes) não bloqueiam validação para manter fluidez clínica.
    const cat = findControlledCatalog?.(item.name);
    if (cat?.controlled && cat?.lista && !cat.notification_type) {
      const highRestriction = /^(A1|A2|A3|B1|B2)$/i.test(String(cat.lista));
      if (highRestriction) missing.push('tipo de notificação');
    }

    return missing;
  }, [findControlledCatalog]);



  // Mapa id → campos faltando, recomputado quando items mudam
  const itemMissingMap = useMemo(() => {
    const m = new Map<string, string[]>();
    items.forEach(i => {
      const miss = getItemMissingFields(i);
      if (miss.length > 0) m.set(i.id, miss);
    });
    return m;
  }, [items, getItemMissingFields]);

  const blockedValidationItems = useMemo(
    () => items.filter(i => itemMissingMap.has(i.id)),
    [items, itemMissingMap]
  );

  // All items validated check (todos os ativos validados hoje)
  const allItemsValidated = useMemo(() => {
    const activeItems = items.filter(i => i.status === 'active');
    return activeItems.length > 0 && activeItems.every(isItemValidatedToday);
  }, [items, isItemValidatedToday]);

  // Modo "Adicionar itens": destrava a inclusao numa prescricao ja validada.
  // Fecha sozinho quando tudo volta a ficar validado (ou pendentes removidos) e
  // ao trocar de prescricao/paciente.
  const [addingItems, setAddingItems] = useState(false);
  const pendingSeenRef = useRef(false);
  const additionsGated = isAdditionsGated(allItemsValidated, addingItems);
  additionsGatedRef.current = additionsGated;
  useEffect(() => {
    if (!addingItems) { pendingSeenRef.current = false; return; }
    if (!allItemsValidated) { pendingSeenRef.current = true; return; }
    if (shouldExitAddingMode(addingItems, allItemsValidated, pendingSeenRef.current)) {
      pendingSeenRef.current = false;
      setAddingItems(false);
    }
  }, [addingItems, allItemsValidated]);
  useEffect(() => { setAddingItems(false); }, [currentPrescriptionId, internacaoId]);

  // Itens ativos que NÃO foram revalidados após o corte 05:00 de hoje
  const renewalPendingCount = useMemo(() => {
    const activeItems = items.filter(i => i.status === 'active');
    return activeItems.filter(i => !isItemValidatedToday(i)).length;
  }, [items, isItemValidatedToday]);

  // Password confirmation dialog state
  const [passwordConfirmOpen, setPasswordConfirmOpen] = useState(false);
  const [pendingValidationAction, setPendingValidationAction] = useState<
    | { type: 'all' }
    | { type: 'item'; itemId: string }
    | null
  >(null);

  // Janela de sessão validada (20min) — após validar com senha,
  // novas validações nesse intervalo dispensam nova digitação de senha.
  const VALIDATION_SESSION_MS = 20 * 60 * 1000; // 20 minutos
  const [validationSessionExpiresAt, setValidationSessionExpiresAt] = useState<number | null>(null);
  // Etapa pós-validação (só na validação TOTAL — por item seria intrusivo)
  const [justValidatedPrescription, setJustValidatedPrescription] = useState<Date | null>(null);
  // Flag para abrir o pop-up de impressão no próximo render, APÓS setItems ser processado
  const [pendingValidationPopup, setPendingValidationPopup] = useState(false);

  // Abre o pop-up de impressão somente depois que o React processou o novo state de items
  // Sem isso, o pop-up abria antes do setItems ser aplicado e o PDF saía com dados antigos
  useEffect(() => {
    if (pendingValidationPopup) {
      setPendingValidationPopup(false);
      setJustValidatedPrescription(new Date());
    }
  }, [pendingValidationPopup, items]);
  const [sessionTick, setSessionTick] = useState(0); // força re-render para countdown

  // Tick a cada 30s enquanto a sessão estiver ativa (suficiente p/ countdown em min)
  useEffect(() => {
    if (!validationSessionExpiresAt) return;
    const interval = setInterval(() => {
      if (Date.now() >= validationSessionExpiresAt) {
        setValidationSessionExpiresAt(null);
      } else {
        setSessionTick(t => t + 1);
      }
    }, 30_000);
    return () => clearInterval(interval);
  }, [validationSessionExpiresAt]);

  const isValidationSessionActive = useMemo(() => {
    void sessionTick; // dependência implícita p/ recomputar a cada tick
    return !!(validationSessionExpiresAt && Date.now() < validationSessionExpiresAt);
  }, [validationSessionExpiresAt, sessionTick]);

  const sessionMinutesLeft = useMemo(() => {
    if (!isValidationSessionActive || !validationSessionExpiresAt) return 0;
    return Math.max(1, Math.ceil((validationSessionExpiresAt - Date.now()) / 60_000));
  }, [isValidationSessionActive, validationSessionExpiresAt, sessionTick]);

  // Auditoria da Guia ATM (28/12/2026): ao salvar a prescricao, as atualizacoes
  // (edicao/extensao) ainda nao registradas viram linhas em logs_auditoria, uma
  // por campo. Dedupe por edicao_id (na sessao e consultando o banco), para que
  // salvar de novo ou a renovacao das 05h nao duplique. O historico principal
  // fica no proprio item (atbEdicoes) e sai na tela e no impresso; falha aqui
  // nao bloqueia o salvamento, mas avisa.
  const edicoesAtbAuditadasRef = useRef<Set<string>>(new Set());
  const auditarGuiasAtm = useCallback(async (itens: PrescriptionItem[], prescricaoId: string | null) => {
    if (!internacaoId) return;
    const { edicaoIds, linhas } = linhasAuditoriaGuia(itens, edicoesAtbAuditadasRef.current, {
      prescricaoId, internacaoId, pacienteId: patientRegistryId ?? null, hospitalId: currentHospital?.id ?? null,
    });
    if (!edicaoIds.length) return;
    try {
      const { data: existentes, error: erroLeitura } = await supabase
        .from('logs_auditoria')
        .select('dados_novos')
        .eq('internacao_id', internacaoId)
        .in('tipo_evento', ['edicao_guia_atm', 'extensao_guia_atm'])
        .in('dados_novos->>edicao_id', edicaoIds);
      if (erroLeitura) throw erroLeitura;
      const ja = new Set(((existentes ?? []) as Array<{ dados_novos: { edicao_id?: string } | null }>).map(r => r.dados_novos?.edicao_id).filter(Boolean) as string[]);
      const novas = linhas.filter(l => !ja.has((l.dados_novos as { edicao_id: string }).edicao_id));
      if (novas.length) {
        const { error } = await supabase.from('logs_auditoria').insert(novas as unknown as TablesInsert<'logs_auditoria'>[]);
        if (error) throw error;
      }
      edicaoIds.forEach(id => edicoesAtbAuditadasRef.current.add(id));
    } catch (err) {
      console.error('[auditarGuiasAtm]', err);
      toast.warning('Atualização da Guia ATM salva na prescrição, mas o registro de auditoria falhou', {
        description: 'O histórico continua na guia. Será tentado de novo no próximo salvamento.',
      });
    }
  }, [internacaoId, patientRegistryId, currentHospital?.id]);

  // Persiste o array de itens IMEDIATAMENTE no Supabase.
  // - mode 'update': atualiza a linha atual (usado para suspensão/reativação/validação intra-dia).
  // - mode 'newVersion': cria nova linha vinculada via parent_id e bump de version
  //   (usado quando o ato altera o conteúdo clínico do dia — ex.: revalidação após o corte 05h
  //   preserva o snapshot do dia anterior para auditoria/CCIH).
  const persistItems = useCallback(async (
    nextItems: PrescriptionItem[],
    opts: {
      mode?: 'update' | 'newVersion';
      reason?: string;
      sigOverride?: DigitalSignature | null;
      silent?: boolean;
      /**
       * Fase C — quando true, se o registro atual está SIGNED e não há nova
       * assinatura (sig=null), em vez do skip B1 promove automaticamente para
       * `newVersion` (parent_id + bump version). Usado por mutações conscientes
       * sobre prescrição assinada (suspender/reativar item). Autosave NÃO usa.
       */
      autoNewVersionIfSigned?: boolean;
    } = {}
  ) => {
    if (!currentHospital || !currentState || !patient.name.trim() || !internacaoId) {
      if (!opts.silent) {
        toast.error("Não foi possível salvar a prescrição", {
          description: "Falta internação/hospital ativo. Recarregue a página com o paciente correto antes de prosseguir.",
        });
      }
      throw new Error('persistItems: missing internacao/hospital context');
    }
    let mode = opts.mode || 'update';
    const sig = opts.sigOverride !== undefined ? opts.sigOverride : digitalSignature;
    // Departamento real do paciente (UCC, UTI, etc.) em vez do hardcoded
    const resolvedDepartment =
      (patient.unit && patient.unit.trim()) ||
      (initialPatientSector && (sectorMapInit[initialPatientSector] || initialPatientSector)) ||
      'GERAL';
    try {
      // Fase C — pré-checagem de status para decidir se update vira newVersion.
      // Roda apenas quando há id, modo update, sem nova assinatura e autoNewVersionIfSigned ligado.
      if (
        mode === 'update' &&
        currentPrescriptionId &&
        !sig &&
        opts.autoNewVersionIfSigned
      ) {
        // AUDITORIA 18/09/2026 — esta checagem FALHAVA ABERTA.
        // O erro caia num `catch {}` vazio e o fluxo seguia como 'update',
        // sobrescrevendo um registro possivelmente assinado. Pior: `.single()`
        // NAO lanca quando a linha nao e visivel (RLS ou 0 linhas) — devolve
        // { data: null, error }, o `if` dava falso e o update acontecia igual.
        // Agora: sem resposta confiavel, aborta. O autosave e `silent` e tem
        // queda para localStorage, entao a edicao do medico nao se perde.
        const { data: existing, error: erroStatus } = await supabase
          .from('prescricoes')
          .select('status')
          .eq('id', currentPrescriptionId)
          .maybeSingle();
        if (erroStatus || !existing) {
          throw new Error(
            'Nao foi possivel confirmar o status da prescricao antes de salvar. ' +
            'Nada foi gravado, para nao sobrescrever um documento assinado.',
          );
        }
        if ((existing as any).status === 'signed' || (existing as any).status === 'validated') {
          mode = 'newVersion';
        }
      }

      // Calcular status baseado em validação dos itens (não na assinatura digital)
      const activeNextItems = (nextItems as any[]).filter((i: any) => i.status === 'active');
      const allValidated = activeNextItems.length > 0 && activeNextItems.every((i: any) => i.validated);
      const computedStatus = sig ? 'signed' : allValidated ? 'validated' : 'draft';

      // MIGRAÇÃO: prescricoes só tem [internacao_id, itens, status, versao,
      // prescricao_pai_id, observacoes, assinatura_digital, criado_por].
      // DEGRADADOS (sem coluna nova): patient_name, patient_registry_id,
      // patient_data, department, hospital_unit_id, state_id.
      // `resolvedDepartment` acima fica sem destino de persistência.
      const criadoPor = await resolveProfissionalId(user?.id);
      const basePayload = {
        internacao_id: internacaoId,
        itens: nextItems as any,
        assinatura_digital: sig as any,
        status: computedStatus,
        criado_por: criadoPor,
      };

      if (mode === 'newVersion' && currentPrescriptionId) {
        // Busca version atual para incrementar.
        // AUDITORIA 18/09/2026 — antes, qualquer falha aqui era engolida por um
        // `catch {}` e a versao ia como 2 fixo, podendo colidir com uma versao 2
        // ja existente e criar duas linhas com o mesmo numero no prontuario.
        // Sem leitura confiavel da versao atual, nao ha numero correto a gravar.
        const { data: parentData, error: erroVersao } = await supabase
          .from('prescricoes')
          .select('versao')
          .eq('id', currentPrescriptionId)
          .maybeSingle();
        if (erroVersao || !parentData) {
          throw new Error(
            'Nao foi possivel ler a versao atual da prescricao. Nada foi gravado, ' +
            'para nao criar duas versoes com o mesmo numero.',
          );
        }
        const nextVersion = ((parentData as any)?.versao || 1) + 1;
        const { data, error } = await supabase
          .from('prescricoes')
          .insert({
            ...basePayload,
            versao: nextVersion,
            prescricao_pai_id: currentPrescriptionId,
          } as any)
          .select('id')
          .single();
        if (error) throw error;
        if (data) {
          setCurrentPrescriptionId(data.id);
        }
        return;
      }

      if (currentPrescriptionId) {
        // B1 — blindagem: nunca rebaixar uma prescrição já SIGNED via update.
        // Só permite update se for newVersion (tratado acima) OU se o caller traz uma
        // assinatura válida (sig). Autosave (sig=null) em registro signed → skip silencioso.
        // Fase C: se autoNewVersionIfSigned estava ligado, já foi promovido acima.
        // AUDITORIA 18/09/2026 — esta era a guarda que mais falhava aberta:
        // o `catch {}` engolia o erro e o update seguia assim mesmo. E, mesmo
        // sem erro, `.single()` devolvendo linha invisivel (RLS/0 linhas) fazia
        // o `if` dar falso e o update acontecer sobre um registro assinado.
        const { data: existing, error: erroStatus } = await supabase
          .from('prescricoes')
          .select('status')
          .eq('id', currentPrescriptionId)
          .maybeSingle();
        if (erroStatus || !existing) {
          throw new Error(
            'Nao foi possivel confirmar o status da prescricao antes de salvar. ' +
            'Nada foi gravado, para nao sobrescrever um documento assinado.',
          );
        }
        if ((existing as any).status === 'signed' && !sig) {
          // Registro ja assinado e nao ha nova assinatura -> nao rebaixar.
          return;
        }
        // Regra clinica: prescricao VALIDADA jamais retorna a rascunho DENTRO do
        // dia clinico. A virada das 05h e tratada no carregamento (renova em
        // nova linha, currentPrescriptionId=null -> INSERT, nao este update).
        // Aqui, dentro do dia, a recomputacao do status pode dar 'draft' (ex.:
        // item novo ainda nao validado, autosave) — mas a linha validada
        // permanece validada. Ainda persiste as mudancas (ex.: suspensao de
        // item); so o rebaixamento do status e barrado.
        if ((existing as any).status === 'validated' && !sig && basePayload.status === 'draft') {
          basePayload.status = 'validated';
        }
        // Defesa em profundidade: entre o SELECT acima e o UPDATE abaixo existe
        // uma ida e volta de rede (~250ms medidos ate o servidor) em que outro
        // medico pode assinar. Sem nova assinatura, o filtro impede no proprio
        // banco que um registro assinado seja rebaixado — a checagem de cima
        // sozinha nao e atomica.
        let consulta = supabase
          .from('prescricoes')
          .update(basePayload)
          .eq('id', currentPrescriptionId);
        if (!sig) consulta = consulta.neq('status', 'signed');
        // UPDATE que nao casa nenhuma linha (assinada no meio do caminho, ou
        // barrada pela RLS) volta SEM erro: conferimos as linhas gravadas para
        // nao dizer "salvo" quando nada foi gravado.
        const { data: gravadas, error } = await consulta.select('id');
        if (error) throw error;
        if (!gravadas || gravadas.length === 0) {
          throw new Error('A prescrição não foi gravada: ela já foi assinada por outro profissional ou você não tem permissão para alterá-la. Recarregue a tela antes de continuar.');
        }
      } else {
        // BUGFIX (07/08/2026) — Pontos 1 e 4 da otimização de rascunhos:
        //
        // ANTES: INSERT cego quando currentPrescriptionId === null, gerando um
        // novo rascunho a cada vez que o componente remontava (navegação entre
        // pacientes/módulos) — múltiplos rascunhos por dia para o mesmo paciente.
        //
        // AGORA: antes de INSERT, busca se já existe um rascunho (status='draft')
        // do dia clínico atual para este paciente nesta unidade. Se encontrar,
        // faz UPDATE (rascunho único por dia) e seta currentPrescriptionId.
        // Só faz INSERT se realmente não existir nenhum rascunho ainda.
        //
        // Isso garante que "Salvar rascunho" manual também sempre substitua o
        // anterior em vez de acumular, sem nenhuma mudança na chamada do caller.
        let existingDraftId: string | null = null;
        try {
          const dayStart = getClinicalDayWindowSP().start;
          // MIGRAÇÃO: rascunho-único-por-dia agora ancorado em internacao_id
          // (antes: hospital_unit_id + state_id + patient_registry_id, colunas
          // inexistentes; archived_at também não existe em prescricoes).
          const { data: existing } = await supabase
            .from('prescricoes')
            .select('id')
            .eq('internacao_id', internacaoId)
            .eq('status', 'draft')
            .gte('criado_em', dayStart.toISOString())
            .order('criado_em', { ascending: false })
            .limit(1);
          existingDraftId = (existing as any)?.[0]?.id ?? null;
        } catch { /* falha silenciosa — cai no INSERT normal */ }

        if (existingDraftId) {
          // Atualiza o rascunho existente — rascunho único por dia (Ponto 1 + 4)
          const { error: updErr } = await supabase
            .from('prescricoes')
            .update(basePayload)
            .eq('id', existingDraftId);
          if (updErr) throw updErr;
          setCurrentPrescriptionId(existingDraftId);
        } else {
          // Não existe rascunho do dia — cria o primeiro
          const { data, error } = await supabase
            .from('prescricoes')
            .insert(basePayload)
            .select('id')
            .single();
          if (error) throw error;
          if (data) setCurrentPrescriptionId(data.id);
        }
      }
    } catch (err: any) {
      console.error('[persistItems] persist failed', err);
      if (!opts.silent) {
        toast.error("Não foi possível persistir alteração", {
          description: "A alteração ficou apenas em memória. Salve manualmente para garantir.",
        });
      }
      throw err;
    }
    // Atualiza o ref de "último estado persistido" para que isDirty resete
    // corretamente após qualquer tipo de salvamento (autosave, validar, assinar,
    // salvar rascunho manual, imprimir). Sem isso, isDirty ficaria true mesmo
    // depois de salvar e o pop-up apareceria desnecessariamente.
    lastPersistedSerializedRef.current = JSON.stringify(nextItems);
    void auditarGuiasAtm(nextItems, currentPrescriptionId);
  }, [currentHospital, currentState, patient, digitalSignature, currentPrescriptionId, user?.id, initialPatientSector, patientRegistryId, auditarGuiasAtm]);

  // ============= AUTOSAVE DE RASCUNHO (CRÍTICO) =============
  // Persiste automaticamente qualquer alteração em `items` ~800ms após a última edição,
  // mesmo sem validação. Garante que ao trocar de paciente/aba os itens não se percam.
  // - Não dispara em prescrições já assinadas (digitalSignature !== null) → imutáveis.
  // - Faz fallback em localStorage caso o save remoto falhe (ex.: rede caiu).
  const [draftSavedAt, setDraftSavedAt] = useState<Date | null>(null);
  const [draftSaving, setDraftSaving] = useState(false);
  // ── UNSAVED CHANGES — detecta alterações não persistidas ──────────────────
  const { setDirty, registerSaveDraft } = useUnsavedPrescription();
  const isDirtyRef = useRef(false); // ref para o useBlocker (closure-safe)

  const lastPersistedSerializedRef = useRef<string>('');
  const autosaveSkipFirstRef = useRef(true);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // B2 — cache "existe signed hoje?" por (paciente+dia) para evitar query a cada keystroke.
  const signedTodayCacheRef = useRef<{ key: string; exists: boolean } | null>(null);

  const draftStorageKey = useMemo(() => {
    if (!patient.name?.trim()) return null;
    const dateKey = format(new Date(), 'yyyy-MM-dd');
    return `rx-draft::${patient.name.trim()}::${dateKey}`;
  }, [patient.name]);

  // Backup local imediato (localStorage) — sem autosave remoto.
  // O autosave remoto foi removido (ponto 2 da otimização de rascunhos):
  // ele criava múltiplos rascunhos por causar INSERTs repetidos sempre
  // que o componente remontava (currentPrescriptionId voltava a null).
  // O backup local continua para recuperação de emergência em caso de
  // falha de rede ou fechamento acidental da aba.
  useEffect(() => {
    if (autosaveSkipFirstRef.current) {
      autosaveSkipFirstRef.current = false;
      lastPersistedSerializedRef.current = JSON.stringify(items);
      return;
    }
    if (digitalSignature) return;
    if (!patient.name?.trim()) return;
    const serialized = JSON.stringify(items);
    if (serialized === lastPersistedSerializedRef.current) return;
    if (draftStorageKey) {
      try {
        localStorage.setItem(draftStorageKey, JSON.stringify({
          items, patient, savedAt: new Date().toISOString(),
        }));
      } catch {}
    }
    // Limpa o timer anterior se existir (deixado de autosave removido)
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
  }, [items, digitalSignature, patient, draftStorageKey]);

  // Restaura backup local se DB ainda não trouxe nada (paciente sem prescrição salva hoje)
  const draftRestoreAttemptedRef = useRef(false);

  // ── isDirty: verdadeiro SOMENTE após edição real do usuário ────────────────
  // Problema anterior: race condition entre carregamento assíncrono (loadPrescription)
  // e o useEffect de isDirty — se lastPersistedSerializedRef ainda era '' quando
  // items chegavam do banco, dirty=true mesmo sem edição.
  // Solução: isLoadingRef bloqueia isDirty enquanto o carregamento está em andamento.
  // loadPrescription seta isLoadingRef=true antes de buscar e false ao setar items.
  const isLoadingRef = useRef(true); // começa true — carregamento inicial em andamento

  useEffect(() => {
    if (isLoadingRef.current) return;

    // Regra absoluta: prescrição validada NUNCA gera dirty state.
    // Duas condições que indicam validação:
    // 1. digitalSignature preenchida (validada com senha)
    // 2. Todos os itens ativos têm validated=true (validada sem senha / sessão ativa)
    // Em qualquer um dos casos, o popup NUNCA aparece.
    const activeItems = items.filter(i => i.status === 'active');
    const allValidated = activeItems.length > 0 && activeItems.every(i => i.validated);
    if (digitalSignature || allValidated) {
      isDirtyRef.current = false;
      setDirty(false);
      return;
    }

    const serialized = JSON.stringify(items);
    const dirty = items.length > 0
      && !!patient.name?.trim()
      && serialized !== lastPersistedSerializedRef.current;
    isDirtyRef.current = dirty;
    setDirty(dirty);
  }, [items, patient.name, digitalSignature, setDirty]);

  // Registra o callback de salvar rascunho no Context para o PatientSidebar usar
  useEffect(() => {
    registerSaveDraft(async () => {
      if (items.length > 0 && patient.name?.trim() && !digitalSignature) {
        await persistItems(items, { mode: 'update', silent: true });
      }
    });
    return () => registerSaveDraft(null);
  }, [registerSaveDraft, items, patient.name, digitalSignature, persistItems]);

  // Limpa isDirty ao desmontar
  useEffect(() => () => { setDirty(false); }, [setDirty]);

  // ── useBlocker substituído por popstate ────────────────────────────────────
  const [backBlockerOpen, setBackBlockerOpen] = useState(false);
  const pendingBackRef = useRef(false);

  // Referência para verificar validação diretamente nos handlers de evento
  // sem depender do timing do useEffect do dirty state
  const digitalSignatureRef = useRef(digitalSignature);
  const itemsRef = useRef(items);
  useEffect(() => { digitalSignatureRef.current = digitalSignature; }, [digitalSignature]);
  useEffect(() => { itemsRef.current = items; }, [items]);

  const isPrescricaoValidada = () => {
    if (digitalSignatureRef.current) return true;
    const activeItems = itemsRef.current.filter(i => i.status === 'active');
    return activeItems.length > 0 && activeItems.every(i => i.validated);
  };

  useEffect(() => {
    const handler = () => {
      if (!isDirtyRef.current || isPrescricaoValidada()) return;
      window.history.pushState(null, '', window.location.href);
      setBackBlockerOpen(true);
      pendingBackRef.current = true;
    };
    window.history.pushState(null, '', window.location.href);
    window.addEventListener('popstate', handler);
    return () => window.removeEventListener('popstate', handler);
  }, []);

  // ── beforeunload: fechar aba ou recarregar página ──
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (isDirtyRef.current && !isPrescricaoValidada()) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);
  useEffect(() => {
    if (draftRestoreAttemptedRef.current) return;
    if (!draftStorageKey) return;
    if (currentPrescriptionId) { draftRestoreAttemptedRef.current = true; return; }
    if (items.length > 0) { draftRestoreAttemptedRef.current = true; return; }

    // Limpa todos os drafts antigos do localStorage (de plantões anteriores)
    // antes de tentar restaurar — evita contaminar o state com dados velhos.
    const clinicalStart = getClinicalDayWindowSP().start;
    try {
      Object.keys(localStorage)
        .filter(k => k.startsWith('rx-draft::'))
        .forEach(k => {
          try {
            const raw = localStorage.getItem(k);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            // Remove se savedAt é anterior ao início do plantão atual
            if (parsed?.savedAt && new Date(parsed.savedAt) < clinicalStart) {
              localStorage.removeItem(k);
            }
          } catch { localStorage.removeItem(k); }
        });
    } catch {}

    try {
      const raw = localStorage.getItem(draftStorageKey);
      if (!raw) { draftRestoreAttemptedRef.current = true; return; }
      const parsed = JSON.parse(raw);
      // Só restaura se o draft foi salvo no plantão atual (após 05h de hoje)
      if (parsed?.savedAt && new Date(parsed.savedAt) < clinicalStart) {
        localStorage.removeItem(draftStorageKey);
        draftRestoreAttemptedRef.current = true;
        return;
      }
      if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
        setItemsRaw((parsed.items as PrescriptionItem[]).map(normalizeLegacyIntervalFlags));
      }
    } catch {}
    draftRestoreAttemptedRef.current = true;
  }, [draftStorageKey, currentPrescriptionId, items.length]);

  // Limpa backup local quando a prescrição é assinada
  useEffect(() => {
    if (digitalSignature && draftStorageKey) {
      try { localStorage.removeItem(draftStorageKey); } catch {}
    }
  }, [digitalSignature, draftStorageKey]);
  // ============= FIM AUTOSAVE =============

  // Aplica a validação a um conjunto (sem pedir senha) — usado tanto pelo caminho rápido
  // quanto pelo executeValidation (após senha).
  // IMPORTANTE: persiste IMEDIATAMENTE no Supabase para garantir imutabilidade
  // entre sessões/setores. Validar = ato definitivo (só pode ser suspenso depois).
  // Após o corte das 05h, revalidar gera NOVA VERSÃO (parent_id) preservando o
  // snapshot do dia anterior (auditoria/CCIH).
  // === Aprazamento medico na validacao (TEMPORARIO — lib/aprazamentoMedico) ===
  // Depois da senha: o medico confere o aprazamento sugerido (grade HMDM +
  // prescricao anterior). Confirmar grava no proprio item (prescricoes.itens);
  // Pular segue como antes. Nos dois casos vem a etapa de impressao de sempre.
  const validationPersistRef = useRef<Promise<boolean> | null>(null);
  const abrirAprazamentoRef = useRef<((itens: PrescriptionItem[], validadoEm: Date, modo?: 'validacao' | 'manual') => void) | null>(null);
  const [apzAberto, setApzAberto] = useState(false);
  const [apzPlano, setApzPlano] = useState<PlanoAprazamento | null>(null);
  const [apzErro, setApzErro] = useState<string | null>(null);
  const [apzSalvando, setApzSalvando] = useState(false);
  // So libera "Confirmar" depois que a gravacao da validacao terminou e a tela
  // re-renderizou com o id da prescricao (newVersion troca o id). Sem isso a
  // gravacao do aprazamento podia cair na versao anterior.
  const [apzGravacaoPronta, setApzGravacaoPronta] = useState(false);
  const apzValidadoEmRef = useRef<Date | null>(null);
  // "validacao": aberto sozinho apos a senha (Pular/Confirmar seguem para a
  // impressao). "manual": pelo botao Aprazar da barra (fechar so fecha).
  const [apzModo, setApzModo] = useState<'validacao' | 'manual'>('validacao');
  const apzModoRef = useRef<'validacao' | 'manual'>('validacao');

  abrirAprazamentoRef.current = (itensValidados: PrescriptionItem[], validadoEm: Date, modo: 'validacao' | 'manual' = 'validacao') => {
    apzValidadoEmRef.current = validadoEm;
    apzModoRef.current = modo;
    setApzModo(modo);
    setApzPlano(null);
    setApzErro(null);
    setApzGravacaoPronta(false);
    setApzAberto(true);
    (async () => {
      // Manual: a validacao ja esta gravada (os itens vieram validados do banco).
      const ok = modo === 'manual' ? true : await (validationPersistRef.current ?? Promise.resolve(true));
      if (!ok) {
        setApzErro('A validação não foi gravada no banco, então o aprazamento não pode ser gravado. Use "Pular" e confira a prescrição.');
        return;
      }
      setApzGravacaoPronta(true);
      let anteriores: unknown[][] = [];
      if (internacaoId) {
        const { data, error } = await supabase
          .from('prescricoes')
          .select('itens, criado_em')
          .eq('internacao_id', internacaoId)
          .neq('status', 'draft')
          .order('criado_em', { ascending: false })
          .limit(4);
        // Sem historico o plano segue so pela grade — nao bloqueia o medico.
        if (!error) anteriores = ((data ?? []) as Array<{ itens: unknown }>).map((r) => (Array.isArray(r.itens) ? r.itens : []));
      }
      const plano = planejarAprazamentoMedico(itensValidados, historicoDosItens([itensValidados, ...anteriores]), validadoEm);
      if (modo === 'validacao' && !plano.linhas.some((l) => l.horarios.length > 0 || l.proximas.length > 0)) {
        // Nada a aprazar (so continuos / S/N): vai direto para a impressao.
        setApzAberto(false);
        setJustValidatedPrescription(validadoEm);
        return;
      }
      setApzPlano(plano);
    })().catch((e: unknown) => setApzErro(`Não foi possível calcular o aprazamento: ${e instanceof Error ? e.message : String(e)}. Use "Pular".`));
  };

  // Botao "Aprazar" da barra: reabre o passo a qualquer momento na vigencia da
  // validacao (depois de Pular, para revisar ou ajustar horarios avulsos).
  // Usa a validacao MAIS ANTIGA da vigencia mais recente como inicio, para nao
  // empurrar para a "proxima" as doses do dia ja conferidas.
  const apzBarra = useMemo(() => {
    if (!FEATURE_APRAZAMENTO_MEDICO) return null;
    const ativos = items.filter((i) => i.status === 'active');
    const datas = ativos
      .map((i) => (i.validatedAt ? new Date(i.validatedAt) : null))
      .filter((d): d is Date => !!d && !Number.isNaN(d.getTime()));
    if (!datas.length) return { validadoEm: null as Date | null, aprazada: false };
    const ultima = datas.reduce((a, b) => (b > a ? b : a));
    const janela = janelaDaValidacao(ultima).start.getTime();
    const validadoEm = datas.filter((d) => janelaDaValidacao(d).start.getTime() === janela).reduce((a, b) => (b < a ? b : a));
    return { validadoEm, aprazada: items.some((it) => !!aprazamentoParaImpressao(it)) };
  }, [items]);

  const abrirAprazamentoManual = useCallback(() => {
    if (!apzBarra || !abrirAprazamentoRef.current) return;
    if (!allItemsValidated || !apzBarra.validadoEm) {
      toast.error("Valide a prescrição antes de aprazar", { description: "O aprazamento é feito sobre os itens validados." });
      return;
    }
    if (!currentPrescriptionId) {
      toast.error("Prescrição ainda não gravada", { description: "Aguarde a gravação e tente de novo." });
      return;
    }
    if (janelaDaValidacao(apzBarra.validadoEm).end.getTime() <= Date.now()) {
      toast.error("A vigência desta validação já terminou", { description: "Valide a prescrição de novo para aprazar a vigência atual." });
      return;
    }
    abrirAprazamentoRef.current(items, apzBarra.validadoEm, 'manual');
  }, [apzBarra, allItemsValidated, currentPrescriptionId, items]);

  const pularAprazamento = useCallback(() => {
    setApzAberto(false);
    setApzPlano(null);
    if (apzModoRef.current === 'validacao') setJustValidatedPrescription(apzValidadoEmRef.current ?? new Date());
  }, []);

  const confirmarAprazamento = useCallback(async () => {
    const plano = apzPlano;
    if (!plano) return;
    setApzSalvando(true);
    try {
      const quem = { nome: currentDoctor.fullName || '', crm: currentDoctor.crm || '' };
      const agora = new Date();
      const porId = new Map(plano.linhas.map((l) => [l.itemId, l]));
      let nextItems: PrescriptionItem[] = [];
      let anteriores: PrescriptionItem[] = [];
      flushSync(() => {
        setItems((prev) => {
          anteriores = prev;
          nextItems = prev.map((it) => {
            const l = porId.get(it.id);
            if (!l) return it;
            // Linha sem horario grava registro vazio: apaga conferencia anterior da mesma vigencia.
            return { ...it, aprazamentoMedico: aprazamentoParaGravar(l, it, plano, quem, agora) };
          });
          return nextItems;
        });
      });
      lastPersistedSerializedRef.current = JSON.stringify(nextItems);
      try {
        await persistItems(nextItems, { mode: 'update' });
      } catch (e) {
        // Nao deixa no papel o que nao foi gravado.
        flushSync(() => setItems(anteriores));
        lastPersistedSerializedRef.current = JSON.stringify(anteriores);
        throw e;
      }
      toast.success("Aprazamento conferido e gravado");
      setApzAberto(false);
      setApzPlano(null);
      setJustValidatedPrescription(apzValidadoEmRef.current ?? new Date());
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error("Aprazamento não gravado", { description: `${msg}. Use "Pular" para imprimir com a coluna em branco.` });
    } finally {
      setApzSalvando(false);
    }
  }, [apzPlano, currentDoctor.fullName, currentDoctor.crm, setItems, persistItems]);

  const applyValidation = useCallback((action: { type: 'all' } | { type: 'item'; itemId: string }) => {
    if (coordCannotValidate) { toast.error(COORD_VALIDATION_MSG); return; }
    const now = new Date().toISOString();
    const cutoff = setSeconds(setMinutes(setHours(startOfDay(new Date()), 5), 0), 0);
    const isPast = isAfter(new Date(), cutoff);

    // Limpa o draft do localStorage imediatamente ao validar.
    // Sem isso: se o browser tiver draft antigo e houver race condition,
    // o popup de impressão pode capturar dados velhos do localStorage.
    if (draftStorageKey) {
      try { localStorage.removeItem(draftStorageKey); } catch {}
    }
    // Limpa também qualquer outro draft expirado
    try {
      const clinicalStart = getClinicalDayWindowSP().start;
      Object.keys(localStorage)
        .filter(k => k.startsWith('rx-draft::'))
        .forEach(k => {
          try {
            const raw = localStorage.getItem(k);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (parsed?.savedAt && new Date(parsed.savedAt) < clinicalStart) {
              localStorage.removeItem(k);
            }
          } catch { localStorage.removeItem(k); }
        });
    } catch {}

    // Calcula nextItems FORA do setItems para usar abaixo sem closure stale
    let nextItems: PrescriptionItem[] = [];
    let isRevalidationPostCutoff = false;

    // flushSync força o React a processar o setItems SINCRONICAMENTE antes de continuar.
    // Sem isso: setItems agenda o update, persistItems e o pop-up rodam antes do
    // render, e o PDF sai com os dados do render anterior (prescrição antiga).
    flushSync(() => {
      setItems(prev => {
        const affected = action.type === 'all'
          ? prev.filter(i => i.status === 'active')
          : prev.filter(i => i.id === action.itemId);
        isRevalidationPostCutoff = isPast && affected.some(i => i.validated && i.validatedAt && new Date(i.validatedAt) <= cutoff);

        nextItems = prev.map(item => {
          if (action.type === 'all') {
            return item.status === 'active' ? { ...item, validated: true, validatedAt: now } : item;
          }
          return item.id === action.itemId ? { ...item, validated: true, validatedAt: now } : item;
        });
        return nextItems;
      });
    });
    // Após flushSync: items já está atualizado no DOM e no state do React.

    // Marca imediatamente como "já salvo" para evitar dirty state falso
    // no intervalo entre o flushSync e o banco responder.
    // Sem isso: dirty = true aparecia por milissegundos após validar.
    lastPersistedSerializedRef.current = JSON.stringify(nextItems);
    isDirtyRef.current = false;
    setDirty(false);

    // Persistência imediata — best-effort, mas crítico para imutabilidade.
    // A promessa fica guardada: o aprazamento medico (passo seguinte) so grava
    // depois que esta gravacao terminar (newVersion troca o id da prescricao).
    validationPersistRef.current = persistItems(nextItems, { mode: isRevalidationPostCutoff ? 'newVersion' : 'update' })
      .then(() => true, () => false /* persistItems ja avisa o erro */);

    if (action.type === 'all') {
      toast.success(
        isRevalidationPostCutoff ? "Prescrição revalidada (nova versão)" : "Prescrição validada",
        { description: isRevalidationPostCutoff
            ? "Snapshot do dia anterior preservado no histórico."
            : "Todos os itens ativos foram validados e registrados." }
      );
      // Com flushSync acima, items já está atualizado — abre o pop-up diretamente.
      // Aprazamento medico (temporario): antes da etapa de impressao.
      if (FEATURE_APRAZAMENTO_MEDICO && abrirAprazamentoRef.current) {
        abrirAprazamentoRef.current(nextItems, new Date());
      } else {
        setJustValidatedPrescription(new Date());
      }
    } else {
      toast.success(isRevalidationPostCutoff ? "Item revalidado (nova versão)" : "Item validado");
    }
  }, [persistItems, setItems]);

  // === Pré-validação clínica: alertas (alergia / interações graves / duplicidade) ===
  // O médico é alertado mas NÃO bloqueado: pode confirmar ciência e prosseguir.
  const [alertDialogOpen, setAlertDialogOpen] = useState(false);
  const [pendingAlerts, setPendingAlerts] = useState<ClinicalAlert[]>([]);

  // === Exclusão auditada de rascunhos — handler definido abaixo (após fetchPrescriptions) ===

  // Continua o fluxo de validação após (eventual) checagem de alertas:
  // se sessão ativa → aplica direto; senão → pede senha.
  const proceedValidation = useCallback((action: { type: 'all' } | { type: 'item'; itemId: string }) => {
    if (isValidationSessionActive) {
      applyValidation(action);
      setValidationSessionExpiresAt(Date.now() + VALIDATION_SESSION_MS);
      return;
    }
    setPendingValidationAction(action);
    setPasswordConfirmOpen(true);
  }, [isValidationSessionActive, applyValidation, VALIDATION_SESSION_MS]);

  // Solicita validação em bloco — checa alertas antes; pode pular senha se sessão ativa
  const requestValidateAll = useCallback(() => {
    if (coordCannotValidate) { toast.error(COORD_VALIDATION_MSG); return; }
    const activeItems = items.filter(i => i.status === 'active');
    if (activeItems.length === 0) {
      toast.error("Nenhum item ativo para validar");
      return;
    }
    // Fim do esquema ATB: concluido exige decisao; ultimo dia exige ciencia.
    if (itensFimEsquema({ type: 'all' }).length > 0) {
      setAtbFim({ open: true, acao: { type: 'all' } });
      return;
    }
    const hasDiet = items.some(i => i.status === 'active' && i.category === 'nutrition');
    if (!hasDiet) {
      toast.error("Dieta obrigatória", {
        description: "Adicione um item de dieta (incluindo 'Dieta zero / jejum' se aplicável) antes de validar a prescrição.",
      });
      return;
    }
    // Bloqueia validação se houver itens com campos obrigatórios faltando
    if (blockedValidationItems.length > 0) {
      const lines = blockedValidationItems.slice(0, 4).map(i => {
        const miss = itemMissingMap.get(i.id) || [];
        return `• ${i.name}: ${miss.join(', ')}`;
      });
      const extra = blockedValidationItems.length > 4 ? `\n+ ${blockedValidationItems.length - 4} ${(blockedValidationItems.length - 4) === 1 ? 'outro' : 'outros'}` : '';
      toast.error("Validação bloqueada — campos obrigatórios faltando", {
        description: lines.join('\n') + extra,
        duration: 6000,
      });
      return;
    }
    const alerts = runClinicalAlertChecks(items, patient.allergies);
    if (alerts.length > 0) {
      setPendingAlerts(alerts);
      setPendingValidationAction({ type: 'all' });
      setAlertDialogOpen(true);
      return;
    }
    proceedValidation({ type: 'all' });
  }, [items, patient.allergies, proceedValidation, blockedValidationItems, itemMissingMap, itensFimEsquema]);

  // Solicita validação individual — checa alertas relativos ao item
  const requestValidateItem = useCallback((id: string) => {
    if (coordCannotValidate) { toast.error(COORD_VALIDATION_MSG); return; }
    if (itensFimEsquema({ type: 'item', itemId: id }).length > 0) {
      setAtbFim({ open: true, acao: { type: 'item', itemId: id } });
      return;
    }
    const miss = itemMissingMap.get(id);
    if (miss && miss.length > 0) {
      toast.error("Validação bloqueada — preencha os campos obrigatórios", {
        description: miss.join(', '),
      });
      return;
    }
    const alerts = runClinicalAlertChecks(items, patient.allergies, { onlyItemId: id });
    if (alerts.length > 0) {
      setPendingAlerts(alerts);
      setPendingValidationAction({ type: 'item', itemId: id });
      setAlertDialogOpen(true);
      return;
    }
    proceedValidation({ type: 'item', itemId: id });
  }, [items, patient.allergies, proceedValidation, itemMissingMap, itensFimEsquema]);

  // Após o médico confirmar ciência dos alertas → continua o fluxo
  const handleAlertAcknowledged = useCallback(() => {
    setAlertDialogOpen(false);
    setPendingAlerts([]);
    if (pendingValidationAction) proceedValidation(pendingValidationAction);
  }, [pendingValidationAction, proceedValidation]);

  const handleAlertCancelled = useCallback(() => {
    setAlertDialogOpen(false);
    setPendingAlerts([]);
    setPendingValidationAction(null);
  }, []);

  // Executa a validação após confirmação de senha — abre/renova a sessão de 20min
  const executeValidation = useCallback(() => {
    const action = pendingValidationAction;
    if (!action) return;
    applyValidation(action);
    setValidationSessionExpiresAt(Date.now() + VALIDATION_SESSION_MS);
    setPendingValidationAction(null);
  }, [pendingValidationAction, applyValidation, VALIDATION_SESSION_MS]);

  // Mantido por compatibilidade — não é mais chamado diretamente
  const toggleValidation = requestValidateItem;
  const validateAllItems = requestValidateAll;

  const prescriptionDate = format(new Date(), "dd/MM/yyyy HH:mm:ss", { locale: ptBR });

  // Auto-create encounter code for patient if not yet assigned
  // MIGRAÇÃO: patient_encounters (com encounter_code auto-gerado) não existe no
  // schema novo — a própria `internacoes` é o "encontro" e não tem código de
  // atendimento. DEGRADADO para no-op: o nº de atendimento exibido no cabeçalho
  // passa a vir apenas de usePatientIdentifiers (registryAtendimento).
  const ensureEncounterCode = useCallback(async () => {
    return;
  }, []);

  useEffect(() => { ensureEncounterCode(); }, [ensureEncounterCode]);

  // Sincroniza Nº de Prontuário (cadastro/registry) com o cabeçalho do PDF
  const urlPatientIdForRecord = searchParams.get('patientId');
  const {
    prontuario: registryProntuario,
    atendimento: registryAtendimento,
    registry: registryFull,
    loading: identifiersLoading,
  } = usePatientIdentifiers(
    urlPatientIdForRecord,
    patient.name || null,
    currentHospital?.id ?? null,
  );

  //  Sincroniza LEITO + UNIDADE em tempo real a partir da tabela `patients`.
  // Antes deste sync, `patient.bed`/`patient.unit` só eram alimentados pelo
  // searchParam inicial ou por `loadPrescription` (que herdava o snapshot
  // antigo). Resultado: PDF do L07 saía com bed="L05" após troca rápida de
  // paciente ou autoload de prescrição com bed obsoleto.
  // Agora, sempre que o paciente é relocado/transferido, o cabeçalho do PDF
  // reflete o leito ATUAL — mesmo blindagem do helper `resolveCurrentBedSector`
  // usado em `printAdmission`/`printEvolution`.
  const { patient: livePatientForBed } = usePatientLive(urlPatientIdForRecord);
  useEffect(() => {
    if (!livePatientForBed) return;
    const liveBed = livePatientForBed.bedNumber || '';
    const liveSector = (livePatientForBed.sector as string) || '';
    const liveUnit = sectorMapInit[liveSector] || liveSector;
    setPatient(prev => {
      if (prev.bed === liveBed && prev.unit === liveUnit) return prev;
      return { ...prev, bed: liveBed, unit: liveUnit };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [livePatientForBed?.bedNumber, livePatientForBed?.sector]);

  //  Sincroniza nome canônico, nome social, mãe, endereço, nascimento e sexo
  // a partir do `patient_registry` resolvido (com guarda anti-NI). Isso garante
  // que o cabeçalho do PDF de prescrição/evolução jamais apareça com dados de
  // outro paciente — bug observado em UTI 2 leito 10 e potencialmente em
  // UCI 1/2, UCC, Enfermaria de Transição, Vascular, Neuro, Clín. Cirúrgica.
  useEffect(() => {
    if (!registryFull || !urlPatientIdForRecord) return;
    setPatient(prev => {
      const next = { ...prev };
      let changed = false;
      const apply = (key: keyof PatientHeader, value: string | null | undefined) => {
        const v = (value ?? '').toString();
        if (v && v !== (prev[key] as string | undefined)) {
          (next as any)[key] = v;
          changed = true;
        }
      };
      apply('name', registryFull.fullName);
      apply('motherName', registryFull.motherName);
      apply('socialName', registryFull.socialName);
      apply('birthDate', registryFull.birthDate);
      // Idade: sincroniza a calculada ao vivo (a partir de birthDate) — para
      // de depender do valor semeado uma única vez via URL (?patientAge=),
      // que ficava congelado pelo resto da sessão de prescrição.
      apply('age', registryFull.age);
      apply('sex', registryFull.sex);
      const composedAddress = [registryFull.address, registryFull.neighborhood]
        .filter(Boolean)
        .join(', ');
      apply('address', composedAddress);
      const composedCity =
        registryFull.city && registryFull.state
          ? `${registryFull.city}/${registryFull.state}`
          : registryFull.city || registryFull.state || '';
      apply('city', composedCity);
      return changed ? next : prev;
    });
  }, [registryFull, urlPatientIdForRecord]);

  // Fallback defensivo: se patient.name ainda está vazio depois de registryFull
  // ser processado, ler diretamente de patients.name (manual patients sem registry).
  useEffect(() => {
    if (patient.name || !urlPatientIdForRecord) return;
    let cancelled = false;
    (async () => {
      // MIGRAÇÃO: patients → internacoes + paciente:pacientes (nome vem do cadastro).
      const { data } = await supabase
        .from('internacoes')
        .select('paciente:pacientes(nome_completo, nome_social)')
        .eq('id', urlPatientIdForRecord)
        .maybeSingle();
      const pac = (data as any)?.paciente;
      const nm = (pac?.nome_social || pac?.nome_completo || '').trim();
      if (cancelled || !nm) return;
      setPatient(prev => {
        if (prev.name) return prev;
        return { ...prev, name: nm };
      });
    })();
    return () => { cancelled = true; };
  }, [patient.name, urlPatientIdForRecord]);

  useEffect(() => {
    if (registryProntuario && registryProntuario !== patient.record) {
      setPatient(prev => ({ ...prev, record: registryProntuario }));
    }
  }, [registryProntuario, patient.record]);
  useEffect(() => {
    if (registryAtendimento && registryAtendimento !== patient.encounterCode) {
      setPatient(prev => ({ ...prev, encounterCode: registryAtendimento }));
    }
  }, [registryAtendimento, patient.encounterCode]);

  // Fallback de identificação a partir da própria tabela `patients`
  // (quando o registry não traz birth_date/idade — comum em pacientes NI e
  // em leitos onde o registry ainda não foi vinculado). Garante que o
  // cabeçalho exiba idade, data de admissão hospitalar e admissão UTI em
  // todos os setores (UTI, UCI, UCC, Enf. Transição, Vascular, Neuro etc).
  // Sinal de prontidão deste fetch — usado pelo gate de impressão (ver
  // `patientHeaderReady` mais abaixo). Não é um campo do paciente: é só
  // "esta busca específica já terminou de rodar?", true por padrão quando
  // não há paciente carregado (nada a esperar).
  const [fallbackDataReady, setFallbackDataReady] = useState(true);
  // Sinal REATIVO da hidratacao de alergias (o ref nao dispara re-render) — usado
  // pelo skeleton do cabecalho. Timeout de seguranca garante que o cabecalho nunca
  // fique preso no skeleton mesmo se algum fetch nao resolver.
  const [allergiesHydrated, setAllergiesHydrated] = useState(false);
  const [headerLoadTimedOut, setHeaderLoadTimedOut] = useState(false);
  useEffect(() => {
    setHeaderLoadTimedOut(false);
    const t = setTimeout(() => setHeaderLoadTimedOut(true), 2500);
    return () => clearTimeout(t);
  }, [urlPatientIdForRecord]);
  useEffect(() => {
    if (!urlPatientIdForRecord) { setFallbackDataReady(true); return; }
    let cancelled = false;
    setFallbackDataReady(false);
    (async () => {
      // MIGRAÇÃO: patients → internacoes(data_entrada) + paciente:pacientes.
      // DEGRADADOS: patients.age (sem coluna; idade só via birthDate) e
      // uti_admission_date (sem coluna equivalente). alergias vem do cadastro.
      const { data } = await supabase
        .from('internacoes')
        .select('data_entrada, data_admissao_uti, paciente:pacientes(data_nascimento, alergias)')
        .eq('id', urlPatientIdForRecord)
        .maybeSingle();
      if (cancelled) return;
      if (data) {
        const pac = (data as any)?.paciente;
        const admissionDate = (data as any)?.data_entrada;
        const pacAlergias = pac?.alergias;
        const pacNascimento = pac?.data_nascimento;
        setPatient(prev => {
          const next = { ...prev };
          let changed = false;
          // Idade: se ausente, calcula de birthDate (ou data_nascimento do cadastro).
          if (!prev.age || !prev.age.trim()) {
            const bdSource = prev.birthDate || pacNascimento;
            if (bdSource) {
              try {
                const bd = new Date(bdSource + 'T12:00:00');
                const now = new Date();
                let years = now.getFullYear() - bd.getFullYear();
                const m = now.getMonth() - bd.getMonth();
                if (m < 0 || (m === 0 && now.getDate() < bd.getDate())) years--;
                if (years > 0 && years < 130) {
                  next.age = years === 1 ? '1 ano' : `${years} anos`;
                  changed = true;
                }
              } catch { /* ignore */ }
            }
          }
          if ((!prev.admissionDate || !prev.admissionDate.trim()) && admissionDate) {
            next.admissionDate = String(admissionDate).slice(0, 10);
            changed = true;
          }
          // Data de admissao NO SETOR (data_admissao_uti; fallback = admissao hospitalar).
          const utiAdm = (data as { data_admissao_uti?: string | null } | null)?.data_admissao_uti;
          const setorAdm = utiAdm || admissionDate;
          if ((!prev.utiAdmissionDate || !prev.utiAdmissionDate.trim()) && setorAdm) {
            next.utiAdmissionDate = String(setorAdm).slice(0, 10);
            changed = true;
          }
          if ((!prev.allergies || !prev.allergies.trim()) && pacAlergias) {
            next.allergies = pacAlergias;
            changed = true;
          }
          return changed ? next : prev;
        });
      }
      setFallbackDataReady(true);
    })();
    return () => { cancelled = true; };
  }, [urlPatientIdForRecord, registryFull?.birthDate, patient.birthDate]);

  // Fetch pre-admission data for risk classification on print
  useEffect(() => {
    const fetchPreAdmission = async () => {
      if (!currentHospital || !currentState || !patient.name.trim() || !internacaoId) return;
      try {
        // MIGRAÇÃO: pre_admissions → pre_admissoes (ancorada em internacao_id).
        // DEGRADADOS: chief_complaint e vital_signs (sem colunas em pre_admissoes) —
        // riskClassification (classificacao_risco) é o único campo com destino.
        const { data } = await supabase
          .from('pre_admissoes')
          .select('classificacao_risco, data_hora')
          .eq('internacao_id', internacaoId)
          .order('data_hora', { ascending: false })
          .limit(1);
        if (data && data.length > 0) {
          const pa = data[0];
          setPatient(prev => ({
            ...prev,
            riskClassification: pa.classificacao_risco || undefined,
          }));
        }
      } catch (err) {
        console.error('Error fetching pre-admission:', err);
      }
    };
    fetchPreAdmission();
  }, [currentHospital, currentState, patient.name]);

  // Fetch dispensations for current prescription
  const fetchDispensations = useCallback(async () => {
    if (!currentPrescriptionId) { setDispensations([]); return; }
    try {
      // MIGRAÇÃO: dispensations → dispensacoes. dispensation_code→codigo,
      // dispensed_at→dispensado_em, prescription_id→prescricao_id.
      // DEGRADADO: dispensed_by_name (só há FK dispensado_por → profissionais).
      const { data } = await supabase
        .from('dispensacoes')
        .select('id, codigo, dispensado_em')
        .eq('prescricao_id', currentPrescriptionId)
        .order('dispensado_em', { ascending: false });
      setDispensations((data || []).map((d: any) => ({
        id: d.id,
        dispensation_code: d.codigo,
        dispensed_at: d.dispensado_em,
        dispensed_by_name: null,
      })));
    } catch (err) {
      console.error('Error fetching dispensations:', err);
    }
  }, [currentPrescriptionId]);

  useEffect(() => { fetchDispensations(); }, [fetchDispensations]);

  // Dispense prescription (pharmacy action)
  const handleDispense = useCallback(async () => {
    if (!currentPrescriptionId || !currentHospital || !currentState) {
      toast.error("Salve a prescrição antes de dispensar");
      return;
    }
    const activeItems = items.filter(i => i.status === 'active');
    if (activeItems.length === 0) { toast.error("Nenhum item ativo para dispensar"); return; }

    try {
      // MIGRAÇÃO: dispensations → dispensacoes.
      // dispensed_items→itens_dispensados, dispensed_by→dispensado_por (profissional).
      // DEGRADADOS: patient_name, encounter_code, dispensed_by_name, hospital_unit_id,
      // state_id (sem colunas). `codigo` é NOT NULL sem default no schema novo →
      // gerado no cliente (um trigger de banco pode sobrescrever, se existir).
      const dispensadoPor = await resolveProfissionalId(user?.id);
      const codigoDispensacao = `DISP-${Date.now().toString(36).toUpperCase()}`;
      const { data, error } = await supabase
        .from('dispensacoes')
        .insert({
          prescricao_id: currentPrescriptionId,
          itens_dispensados: activeItems.map(i => ({
            name: i.name,
            presentation: i.presentation,
            dose: i.dose,
            route: i.route,
            posology: i.posology,
            quantity: i.quantity || '1',
            quantityUnit: i.quantityUnit || '',
          })) as any,
          dispensado_por: dispensadoPor,
          codigo: codigoDispensacao,
        })
        .select('codigo')
        .single();

      if (error) throw error;

      toast.success(`Dispensação registrada: ${data.codigo}`);
      setDispensationSlip({
        code: data.codigo,
        items: activeItems,
        patientName: patient.name,
        bed: patient.bed,
        date: format(new Date(), "dd/MM/yyyy HH:mm", { locale: ptBR }),
      });
      fetchDispensations();
    } catch (err: any) {
      toast.error("Não foi possível registrar dispensação", { description: err.message });
    }
  }, [currentPrescriptionId, currentHospital, currentState, items, patient, user, fetchDispensations]);

  // (Patient header and demo items are now initialized synchronously from URL params above)

  // dnd-kit sensors
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // --- Handlers ---
  const createItem = (med: MedicationEntry): PrescriptionItem => {
    const autoUnit = detectQuantityUnit(med.presentation, med.defaultDose);
    const autoDefaults = detectDiluentDefaults(med.instructions || '');
    // Inferência por NOME corrige drogas do banco sem via/apresentacao cadastrada
    // (ex.: Fluconazol EV vinha sem route e era tratado como oral/cápsula no corpo).
    // CUIDADO: algumas drogas (fluconazol) existem em forma oral E EV. A inferência por
    // nome só assume EV quando NÃO há indicação explícita de via oral, para não inverter o erro.
    const _routeNorm = (med.defaultRoute || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const _presNorm = (med.presentation || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const explicitlyOral = /(oral|\bvo\b|sublingual|enteral|sonda)/.test(_routeNorm)
      || /(comprimido|capsula|cap\.|dragea|drágea|gota|xarope|suspensao|solucao oral|sache|sachê)/.test(_presNorm);
    const inferredType = inferPresentationType(med.presentation, med.defaultRoute, med.name);
    const inferredIV = !explicitlyOral && (inferredType === 'iv_continuous' || inferredType === 'iv_intermittent' || inferredType === 'iv_bolus');
    // Via efetiva: usa a cadastrada; só assume Intravenosa se ausente/ambígua E nome indica EV E não é oral.
    const routeIsAmbiguous = !med.defaultRoute || !med.defaultRoute.trim();
    // EXCEÇÃO ESCOPADA — FLUCONAZOL: se a apresentação selecionada é oral (cápsula/comprimido),
    // o guard explicitlyOral PREVALECE mesmo quando defaultRoute='Intravenosa' veio herdado
    // do medicationsDatabase.ts estático (que só conhece a Bolsa EV). Outros medicamentos com
    // múltiplas apresentações NÃO são afetados — correção será feita caso a caso.
    const _isFluconazol = /fluconazol/i.test(med.name || '');
    const effectiveRoute = (_isFluconazol && explicitlyOral)
      ? 'Oral'
      : (!routeIsAmbiguous
          ? med.defaultRoute
          : (inferredIV ? 'Intravenosa' : med.defaultRoute));
    const isIV = isIVRoute(effectiveRoute) || inferredIV;
    const baseItem: PrescriptionItem = {
      id: crypto.randomUUID(),
      name: med.name,
      presentation: med.presentation,
      dose: med.defaultDose,
      route: effectiveRoute,
      posology: med.defaultPosology,
      schedule: '',
      // Esquema de correção de insulina: preserva as faixas pré-definidas do catálogo.
      // Demais medicamentos: sempre em branco — preenchimento exclusivo do médico.
      instructions: med.instructions && /esquema.*correc.*insulin/i.test(
        med.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      ) ? med.instructions : "",
      category: med.category,
      flags: med.instructions?.toLowerCase().includes('bomba de infusão') ? ['bi' as PrescriptionFlag] : [],


      highAlert: med.highAlert || false,
      status: 'active',
      infusionMode: 'BIC',
      infusionTime: autoDefaults.infusionTime,
      infusionTimeUnit: (autoDefaults.infusionTimeUnit || 'min') as 'min' | 'h',
      quantity: med.defaultQuantity || '1',
      quantityUnit: autoUnit,
      diluent: isIV ? autoDefaults.diluent : '',
      diluentVolume: isIV ? autoDefaults.diluentVolume : '',
      volumeTotal: (() => {
        // volumeTotal = volume do medicamento + volume do diluente.
        // Volume do medicamento: extraído da dose com regex segura (primeiro número antes de mL).
        // Padronização 16/07/2026: quando o catálogo define defaultQuantity > 1
        // (ex.: Noradrenalina = 2 ampolas de 4mL), o volume extraído da dose é
        // por-unidade — multiplica pela quantidade real para não subestimar o total.
        const dilVol = parseDecimalBR(autoDefaults.diluentVolume || '') || 0;
        const doseStr = med.defaultDose || '';
        const qtyForVolume = parseFloat((med.defaultQuantity || '1').replace(',', '.')) || 1;
        const mlMatch = doseStr.match(/^([\d.,]+)\s*mL/i) || doseStr.match(/([\d.,]+)\s*mL/i);
        const medVol = mlMatch ? (parseFloat(mlMatch[1].replace(',', '.')) || 0) * qtyForVolume : 0;
        if (dilVol > 0 && medVol > 0) return String(Math.round(dilVol + medVol));
        if (dilVol > 0) return String(dilVol);
        if (medVol > 0) return String(medVol);
        return '';
      })(),
      accessType: '',
      concentration: '',
    };
    Object.assign(baseItem, deriveNewItemDoseFields(med));
    // ── Sincronização wizard → item (16/07/2026) ─────────────────────────────
    // O Assistente de Terapia Nutricional emite campos estruturados junto com
    // a entry (NutritionStructured). Sem esta cópia, o item nascia só com o
    // texto (dose/instructions) e o editor inline + resumo compacto + impressos
    // mostravam a dieta vazia — "como se a configuração não persistisse".
    //
    // A lista de chaves vem do PROPRIO assistente (NUTRITION_STRUCTURED_KEYS).
    // Ate 16/09/2026 havia aqui uma copia manual que ficou para tras: o
    // assistente passou a emitir dietProfile (perfil da dieta oral, sistema da
    // enteral) e nutAccess (via enteral, acesso parenteral central x
    // periferico), o corpo do item passou a ler os dois, mas a copia nunca foi
    // atualizada. O medico configurava e o dado sumia — na tela e no impresso.
    {
      for (const k of NUTRITION_STRUCTURED_KEYS) {
        const v = (med as unknown as Record<string, unknown>)[k];
        if (v !== undefined && v !== null && v !== '') (baseItem as unknown as Record<string, unknown>)[k] = v;
      }
      // O plano completo viaja como UM campo. Campo novo no assistente entra
      // aqui sozinho — nao ha lista para manter em sincronia.
      const plano = (med as unknown as { nutritionPlan?: NutritionPlan }).nutritionPlan;
      if (plano) baseItem.nutritionPlan = plano;
    }
    // Orientacao derivada: vale para TODOS os assistentes (nutricao, reposicao,
    // hidratacao), nao so nutricao. Fica fora do bloco acima para deixar isso
    // explicito — o escopo estava certo, mas o lugar sugeria o contrario.
    {
      const orientacao = (med as unknown as { guidance?: string }).guidance;
      if (orientacao) baseItem.guidance = orientacao;
    }
    // Autofills clínicos IV — FONTE ÚNICA (applyIvClinicalAutofills, definida
    // no nível do módulo). Extraída em 21/07/2026: o import de template
    // (applyQuickTemplate) montava itens sem passar por estes autofills —
    // a Ceftriaxona entrava COM reconstituição estruturada pelo catálogo e
    // CRUA pelo template. Agora ambos os caminhos chamam a mesma função.
    applyIvClinicalAutofills(baseItem, med.name, med.presentation, isIV);
    // Padroes pontuais da direcao clinica (16/12/2026), so na entrada pelo
    // catalogo: enoxaparina com Qtd em mL pela seringa (40 mg -> 0,4 mL) e
    // dipirona EV ja em bolus, sem o "diluir em 100 mL" do cadastro;
    // observacao padrao de administracao (domperidona).
    {
      const enoxa = padraoEnoxaparina({ name: med.name, presentation: med.presentation, dose: baseItem.dose });
      if (enoxa) Object.assign(baseItem, enoxa);
      const dipi = padraoDipironaEV(med.name, isIV, baseItem);
      if (dipi) Object.assign(baseItem, dipi);
      // Observacao de administracao orientada pela farmacia (domperidona VO:
      // 30 min antes das refeicoes). So via oral e so em observacao vazia.
      const obs = observacaoPadrao(med.name, baseItem.route);
      if (obs && !(baseItem.instructions || '').trim()) baseItem.instructions = obs;
      // Antibioticos EV com padrao institucional HMDM (16/12/2026): preparo e
      // tempo de infusao da farmacia clinica prevalecem sobre o perfil generico.
      const atb = isIV ? padraoAtbInstitucional(med.name) : null;
      if (atb) Object.assign(baseItem, atb);
    }
    // Autofill inhalation defaults from catalog
    if (med.category === 'inhalation') {
      const preset = getInhalationDefaults(med.name);
      if (preset) {
        baseItem.inhalationMode = preset.mode;
        if (preset.nebDose !== undefined) baseItem.nebDose = preset.nebDose;
        if (preset.nebDoseUnit) baseItem.nebDoseUnit = preset.nebDoseUnit;
        if (preset.diluent !== undefined) baseItem.diluent = preset.diluent;
        if (preset.diluentVolume !== undefined) baseItem.diluentVolume = preset.diluentVolume;
        if (preset.oxygenFlow !== undefined) baseItem.oxygenFlow = preset.oxygenFlow;
        if (preset.stageDuration !== undefined) baseItem.stageDuration = preset.stageDuration;
        if (preset.inhalationInterface) baseItem.inhalationInterface = preset.inhalationInterface;
        if (preset.posology) baseItem.posology = preset.posology;
        if (preset.puffs !== undefined) baseItem.puffs = preset.puffs;
        if (preset.spacer !== undefined) baseItem.spacer = preset.spacer;
        if (preset.gargle !== undefined) baseItem.gargle = preset.gargle;
        if (preset.inhalationOrientation) baseItem.inhalationOrientation = preset.inhalationOrientation;
      } else {
        baseItem.inhalationMode = 'nebulization';
      }
    }
    return baseItem;
  };

  const addItem = (med: MedicationEntry, opts?: { fromGlobalSearch?: boolean }) => {
    if (!guardAdd()) return;
    const fromGlobalSearch = opts?.fromGlobalSearch === true;
    // Track usage for favorites/ranking (best-effort, non-blocking)
    if (med.id && med.category !== 'nonstandard') {
      trackMedicationUse(med.id, med.name, med.category);
    }
    // Antimicrobials ALWAYS go through the ATM Status Dialog first
    // (mesmo fluxo do botão "Guia ATM": status → Nova ATB → guia seeded com o med).
    // Sincroniza com a entrada via toolbar e card violeta para que "Anexar à
    // prescrição" funcione exatamente da mesma forma.
    if (med.category === 'antimicrobial') {
      setPendingAntimicrobialMed(med);
      setAtmStatusOpen(true);
      return;
    }
    // Insulina entra como ITEM PADRAO de prescricao (insulina + quantidade +
    // diluente + vazao + recomendacoes), como os demais medicamentos — NAO forca
    // mais o Assistente de Insulinoterapia. O assistente segue disponivel como
    // OPCAO (botao do assistente / "editar esquema"), para quem quiser o calculo
    // guiado. NPH: um item por horario/dose; ajustes finos em recomendacoes.
    const newItem = createItem(med);

    // === Diferenciação regulatória (MAV / Portaria 344 / ambos) ===
    // Consulta o catálogo seed para identificar a categoria de segurança
    // e enriquece o item com as flags regulatórias correspondentes.
    const reg = findRegulatoryInfo(med.name);
    if (reg) {
      newItem.securityCategory = reg.categoria;
      newItem.highAlert = reg.high_alert || newItem.highAlert;
      newItem.controlled = reg.controlled;
      newItem.controlledList = reg.lista_portaria_344;
      newItem.controlledDoc = reg.documento_gerado;
      newItem.doubleCheck = reg.dupla_checagem;
    } else if (med.highAlert) {
      // Catálogo HMDM marcou como MAV mas não está no seed regulatório
      newItem.securityCategory = 'MAV';
      newItem.highAlert = true;
      newItem.doubleCheck = true;
    }
    setItems((prev) => [...prev, newItem]);

    const isMAV = newItem.highAlert === true;
    const isControlled = newItem.controlled === true;
    const docLabel = newItem.controlledDoc;

    // Helper: destaca visualmente o card recém-adicionado (scroll + ring pulsante)
    // Abre APENAS o item recém-adicionado, já expandido, rola até ele e
    // destaca (a cor do anel sinaliza a criticidade). Usa o helper único
    // focusNewItem — ANTES esta função tinha uma cópia local do destaque, e
    // expandia a CATEGORIA inteira, tirando todos os itens daquela seção do
    // modo compacto sem necessidade. (Correção 22/07/2026.)
    focusNewItem(newItem.id, isMAV ? 'ring-critical' : isControlled ? 'ring-warning' : 'ring-primary');

    // Sugestão de esquema de correção de insulina ao adicionar controle
    // glicêmico (HGT/glicemia capilar). Centralizado aqui — não só no
    // CareCatalogDialog — para disparar em QUALQUER caminho de adicionar o
    // item (busca direta na barra de Cuidados, atalhos, etc.). Antes só
    // funcionava vindo do modal dedicado de Cuidados; a via mais comum
    // (busca/autocomplete direto) nunca disparava o popup.
    // BUGFIX (07/08/2026): a guarda !hasInsulinSchemeCare bloqueava o pop-up
    // quando já havia insulina na prescrição — mas a decisão de incluir ou não
    // o esquema de correção é do médico, não do sistema. Pop-up aparece sempre.
    if (med.category === 'care' && isGlycemicControlName(med.name)) {
      setInsulinSchemePromptOpen(true);
    }

    if (isMAV && isControlled) {
      // ── MAV + Portaria 344 (opioides, midazolam, ketamina) ───────────
      toast.error(`ADICIONADO — ${med.name}`, {
        description: fromGlobalSearch
          ? `ALTA VIGILÂNCIA + CONTROLADO (${newItem.controlledList ?? '344'}). ${docLabel ?? 'Receita controlada'} será gerada na impressão.`
          : `ALTA VIGILÂNCIA + CONTROLADO (${newItem.controlledList ?? '344'}). ${docLabel ?? 'Receita controlada'} será gerada na impressão. Aplicando modelo MAV...`,
        duration: 5000,
      });
      // NAO auto-abre o guia MAV ao adicionar o item. O assistente de MAV abre
      // SO pelo botao dedicado (Assistente de MAV), no padrao dos demais
      // assistentes. Selecionar um item de alta vigilancia apenas o adiciona
      // e sinaliza (toast), sem popup.
    } else if (isMAV) {
      // ── Apenas MAV (insulinas, anticoagulantes, eletrólitos, BNM, aminas) ──
      toast.success(`ADICIONADO — ${med.name}`, {
        description: fromGlobalSearch
          ? "ALTA VIGILÂNCIA: dose, diluição e dupla checagem ficam sob sua responsabilidade."
          : "ALTA VIGILÂNCIA: aplicando modelo padronizado (diluição, dose, BIC, dupla checagem)...",
        duration: 4500,
        style: { background: 'hsl(0 84% 60%)', color: 'white' },
      });
      // Sem auto-open do guia MAV — abre so pelo botao dedicado (ver acima).
    } else if (isControlled) {
      // ── Apenas Portaria 344 (benzo VO, Z-drugs, metilfenidato, tramadol, etc.) ──
      toast.warning(`ADICIONADO — ${med.name}`, {
        description: `CONTROLADO Lista ${newItem.controlledList ?? '344'} — ${docLabel ?? 'Receita controlada'} será gerada automaticamente ao imprimir.`,
        duration: 4500,
      });
    } else if (isPsychotropicMedication(med.name)) {
      // Fallback (medicação psicotrópica não mapeada no seed regulatório)
      toast.info(`Psicotrópico identificado: ${med.name}`, {
        description: "A guia de notificação será gerada automaticamente ao imprimir.",
      });
    }

    // Sugestão farmacêutica explícita (pharmacy_suggestion_enabled = true no catálogo).
    // Só dispara o popup se a apresentação estiver explicitamente habilitada pela farmácia.
    const pharmaSugg = getPharmacySuggestion(med.name);
    if (pharmaSugg) {
      setPharmacySuggestion({ ...pharmaSugg, itemId: newItem.id, medicationName: med.name, presentation: med.presentation });
      setPosologySuggestion(null);
      return;
    }

    // Sugestões de posologia: combina protocolos clínicos manuais (sepse, TEV, etc.) com
    // protocolos de evidência farmacêutica do catálogo HMDM 2026 (diluição,
    // dose máx, tempo de infusão). Manuais aparecem primeiro pois costumam
    // ser mais acionáveis no contexto clínico.
    const manualProtocols = getProtocolsFor(med.name);
    const dbProtocols = getDbProtocols(med.name);
    const allProtocols = [...manualProtocols, ...dbProtocols];
    if (allProtocols.length > 0) {
      setPosologySuggestion({ itemId: newItem.id, name: med.name, protocols: allProtocols });
    } else {
      setPosologySuggestion(null);
    }
  };

  // Aplica um protocolo de posologia ao item-alvo, sobrescrevendo dose/via/etc.
  const applyPosologyProtocol = (itemId: string, p: PosologyProtocol) => {
    setItems((prev) => prev.map((it) => {
      if (it.id !== itemId) return it;
      // Enoxaparina: protocolo que troca a dose leva a Qtd em mL junto.
      const qEnoxa = p.dose ? qtdEnoxaparinaAoMudarDose(it, p.dose) : undefined;
      return {
        ...it,
        ...(qEnoxa !== undefined ? { quantity: qEnoxa, quantityUnit: 'mL' } : {}),
        dose: p.dose || it.dose,
        route: p.route || it.route,
        posology: p.posology || it.posology,
        schedule: p.schedule || it.schedule,
        instructions: p.instructions || it.instructions,
        diluent: p.diluent ?? it.diluent,
        diluentVolume: p.diluentVolume ?? it.diluentVolume,
        // Protocolos gravam o tempo em MINUTOS. A unidade precisa ir junto:
        // um item em horas (ex.: pip-tazo 4 h) recebendo "30" viraria 30 h.
        ...(p.infusionTime
          ? (tempoInfusaoItem(p.infusionTime) ?? { infusionTime: p.infusionTime, infusionTimeUnit: 'min' as const })
          : {}),
      };
    }));
    toast.success(`Protocolo "${p.label}" aplicado`);
    setPosologySuggestion(null);
  };

  // Aplica a sugestão farmacêutica ao item, marcando pharmacyFilled
  const applyPharmacySuggestion = (s: PharmacySuggestion) => {
    setItems((prev) => prev.map((it) => {
      if (it.id !== s.itemId) return it;
      const updates: Partial<typeof it> = { pharmacyFilled: true };
      if (s.ivBolus) {
        updates.ivBolus = true;
        updates.diluent = 'sem_diluente';
        updates.diluentVolume = '';
        updates.infusionTime = '';
      } else {
        // Extrair diluente e volume de standard_dilution ("SF 0,9% 100 mL" → diluent + volume)
        if (s.standardDilution) {
          const volMatch = s.standardDilution.match(/(\d+[\d.,]*)\s*m[Ll]/);
          const vol = volMatch ? volMatch[1] : '';
          const diluent = s.standardDilution.replace(/\s*\d+[\d.,]*\s*m[Ll]\s*/i, '').trim();
          updates.diluent = diluent || s.standardDilution;
          if (vol) updates.diluentVolume = vol;
        }
        // Extrair minutos de infusion_time ("30 min" → "30")
        if (s.infusionTime) {
          const minMatch = s.infusionTime.match(/(\d+)/);
          const hMatch = s.infusionTime.match(/(\d+)\s*h/i);
          if (hMatch) { updates.infusionTime = hMatch[1]; updates.infusionTimeUnit = 'h'; }
          else if (minMatch) { updates.infusionTime = minMatch[1]; updates.infusionTimeUnit = 'min'; }
        }
      }
      return { ...it, ...updates };
    }));
    setPharmacyFilledItems((prev) => new Set([...prev, s.itemId]));
    setPharmacySuggestion(null);
    toast.success(`Sugestão da Farmácia aplicada — ${s.medicationName}`);
  };

  // Callback when antimicrobial guide is confirmed — add both guide entry data and the prescription item
  useEffect(() => {
    if (!antimicrobialGuideOpen) return;
    const internacaoId = searchParams.get('patientId');
    if (!internacaoId) { setAtbPrescricoesRecentes([]); return; }
    let cancelado = false;
    const desde = new Date(Date.now() - 72 * 3_600_000).toISOString();
    supabase
      .from('prescricoes')
      .select('criado_em, itens, status')
      .eq('internacao_id', internacaoId)
      .neq('status', 'draft')
      .gte('criado_em', desde)
      .order('criado_em', { ascending: false })
      .then(({ data, error }) => {
        if (cancelado) return;
        if (error) {
          // Sem o historico, a guia ainda continua cursos presentes na tela.
          console.warn('[Guia ATM] prescricoes recentes indisponiveis', error);
          setAtbPrescricoesRecentes([]);
          return;
        }
        setAtbPrescricoesRecentes(((data ?? []) as Array<{ criado_em: string; itens: unknown }>)
          .map((r) => ({ criadoEm: r.criado_em, itens: r.itens })));
      });
    return () => { cancelado = true; };
  }, [antimicrobialGuideOpen, searchParams]);

  const cursosAtbEmCurso = useMemo(
    () => (antimicrobialGuideOpen ? cursosAtbEmAndamento(items, atbPrescricoesRecentes) : []),
    [antimicrobialGuideOpen, items, atbPrescricoesRecentes],
  );

  const handleAntimicrobialConfirm = useCallback((confirmedEntries: Array<{
    medication: string; presentation?: string; dose: string; route: string; posology: string;
    startDate?: string; plannedDuration?: string; infectionSite?: string;
    justification?: string; cultureCollected?: string; cultureResult?: string;
    reconSolvent?: string; reconVolume?: string;
    reconFinalDiluent?: string; reconFinalVolume?: string;
    reconInfusionTime?: string; reconSource?: string; reconNotes?: string;
    ccihApproval?: string; ccihNotes?: string;
  }>) => {
    const antimicrobialOptions = UNIFIED_CATALOG['antimicrobial'] || [];
    const newItems: PrescriptionItem[] = confirmedEntries.map(entry => {
      // Busca no catálogo local por nome + apresentação exata.
      // Sem fallback por nome: se não achar, usa os dados estruturados do entry.
      // Uma apresentação nunca pode ser silenciosamente substituída por outra.
      const matchedMed = entry.presentation
        ? antimicrobialOptions.find(m => m.name === entry.medication && m.presentation === entry.presentation)
        : antimicrobialOptions.find(m => m.name === entry.medication && !m.presentation);

      const base: PrescriptionItem = matchedMed
        ? { ...createItem(matchedMed), instructions: '',
            dose: entry.dose || createItem(matchedMed).dose,
            route: entry.route || createItem(matchedMed).route,
            posology: entry.posology || createItem(matchedMed).posology }
        : {
            id: crypto.randomUUID(),
            name: entry.medication,
            presentation: entry.presentation || '',
            dose: entry.dose,
            route: entry.route,
            posology: entry.posology,
            schedule: '',
            instructions: '',
            category: 'antimicrobial' as PrescriptionCategory,
            flags: [] as PrescriptionFlag[],
            highAlert: false,
            status: 'active' as const,
          };
      // Presentation do entry é sempre fonte de verdade — sobrescreve o que
      // createItem trouxe do catálogo local (pode estar stale ou diferente).
      if (entry.presentation) {
        base.presentation = entry.presentation;
      }
      // Alinha a Qtd. com os demais fluxos: se a dose do guia for apenas uma
      // contagem ("2 comprimido"), move para quantity+quantityUnit e limpa a
      // dose, evitando texto duplicado na linha. (23/07/2026.)
      const parsedQty = parseCountableDose(base.dose);
      if (parsedQty && !(base.quantity || '').trim()) {
        base.quantity = parsedQty.quantity;
        base.quantityUnit = parsedQty.unit;
        base.dose = '';
      }

      // Coerencia dose<->Qtd (mesma regra de deriveNewItemDoseFields/aplicarCalc):
      // o guia ATB gravava a dose TOTAL ("1g") em base.dose mantendo a Qtd calculada,
      // e o campo dose (que deve ser a forca POR UNIDADE) ficava inconsistente. Aqui,
      // quando a dose total do guia divide certo pela apresentacao, movemos o total
      // para doseValue/doseUnit (campo "Dose total") e gravamos a forca por-unidade em
      // base.dose, com a Qtd derivada da apresentacao. Cristalino: a dose depende da
      // apresentacao, da forma e da quantidade. So dispara quando calcula qty>1 com
      // seguranca (nao mexe em concentracao/faixa/dose por peso -> computeUnitsFromDose
      // recusa e nada muda).
      const totalSplit = splitDose(base.dose);
      if (totalSplit) {
        const calc = computeUnitsFromDose({ presentation: base.presentation, dose: base.dose });
        if (calc && calc.ok && calc.quantity !== '1') {
          base.doseValue = totalSplit.value;
          base.doseUnit = totalSplit.unit;
          base.quantity = calc.quantity;
          base.quantityUnit = calc.unit;
          base.dose = calc.perUnitDose;
        }
      }

      base.atbStartDate = entry.startDate || dataCivilAtb(new Date());
      base.atbPlannedDays = entry.plannedDuration || '';
      base.atbInfectionSite = entry.infectionSite || '';
      // Justificativa e cultura: o medico ja preenchia na Guia ATM e o dado
      // parava ali. Sao os campos que a CCIH exige para autorizar o
      // antimicrobiano, e o AtmStatusDialog os exibe.
      base.atbJustification = entry.justification || '';
      base.atbCultureCollected = entry.cultureCollected || 'nao';
      base.atbCultureResult = entry.cultureResult || '';

      // Snapshot IMUTAVEL da 1a via emitida (#40): fonte unica para a 2a via sair
      // identica. Espelha os dados da Guia ATM (entry), nao o item transformado —
      // e o que foi, de fato, para a 1a via. ccihApproval/ccihNotes/recon* incluidos
      // porque a 2a via antes os descartava e saia diferente da 1a.
      base.atbGuideSnapshot = {
        medication: entry.medication,
        presentation: entry.presentation,
        dose: entry.dose,
        route: entry.route,
        posology: entry.posology,
        startDate: base.atbStartDate,
        plannedDuration: entry.plannedDuration,
        justification: entry.justification,
        infectionSite: entry.infectionSite,
        cultureCollected: entry.cultureCollected,
        cultureResult: entry.cultureResult,
        ccihApproval: entry.ccihApproval,
        ccihNotes: entry.ccihNotes,
        reconSolvent: entry.reconSolvent,
        reconVolume: entry.reconVolume,
        reconFinalDiluent: entry.reconFinalDiluent,
        reconFinalVolume: entry.reconFinalVolume,
        reconInfusionTime: entry.reconInfusionTime,
        reconSource: entry.reconSource,
        reconNotes: entry.reconNotes,
      };

      // Migração Guia ATM → corpo da prescrição (NÃO sobrescrever campos já preenchidos)
      // RECONSTITUIÇÃO (solvente + volume do frasco-ampola) — o guia grava em
      // reconSolvent/reconVolume, mas o item e o buildPrepSegments leem
      // reconstitutionSolvent/reconstitutionVolume. Sem este mapeamento a
      // reconstituicao escolhida pelo medico era DESCARTADA e nunca saia na
      // tela nem no impresso. (Correção 23/07/2026, reportado pelo gestor.)
      // O que esta na Guia (pre-preenchido com o padrao institucional e
      // revisavel pelo medico) PREVALECE sobre o que createItem trouxe. Antes
      // so preenchia campos vazios: como createItem ja vinha com o perfil
      // generico (30 min, 100 mL), a edicao feita na Guia era descartada.
      // "—" na lista significa "nao se aplica" e nao e gravado.
      const naGuia = (v?: string) => {
        const t = (v || '').trim();
        return t && t !== '—' && t !== '-' ? t : '';
      };
      const reconSolv = naGuia(entry.reconSolvent);
      const reconVol = naGuia(entry.reconVolume);
      if (reconSolv && reconVol) {
        base.reconstitutionSolvent = reconSolv;
        base.reconstitutionVolume = reconVol;
      }
      // Diluente final + volume -> diluent/diluentVolume/volumeTotal
      // ("Ja pronto (...)" vira sem diluente, com o volume da bolsa).
      const dilGuia = diluenteFinalItem(naGuia(entry.reconFinalDiluent), naGuia(entry.reconFinalVolume));
      if (dilGuia) {
        // Diluente com alternativa ("SF 0,9% ou SG 5%") nao substitui um
        // diluente unico ja definido: a prescricao nao pode sair ambigua.
        if (!(/\sou\s/i.test(dilGuia.diluent) && (base.diluent || '').trim())) base.diluent = dilGuia.diluent;
        if (dilGuia.diluentVolume || dilGuia.diluent === 'sem_diluente') base.diluentVolume = dilGuia.diluentVolume;
        if (dilGuia.volumeTotal) base.volumeTotal = dilGuia.volumeTotal;
      }
      // Tempo de infusao (a Guia grava em minutos; 240 -> 4 h no item)
      const tGuia = tempoInfusaoItem(naGuia(entry.reconInfusionTime));
      if (tGuia) {
        base.infusionTime = tGuia.infusionTime;
        base.infusionTimeUnit = tGuia.infusionTimeUnit;
        base.infusionRate = '';
      }
      // Vancomicina > 1 g: volume e tempo escalam com a dose (padrao e 1 g).
      {
        const doseTotal = base.doseValue && base.doseUnit ? `${base.doseValue} ${base.doseUnit}` : base.dose;
        const vanco = ajusteVancomicinaPorDose(base.name, doseTotal, base);
        if (vanco) Object.assign(base, vanco);
      }
      return base;
    });
    setItems(prev => [...prev, ...newItems]);
    setPendingAntimicrobialMed(null);
    // Pop-up didático: D1 exige impressão da Guia ATM em 2 vias junto com a prescrição
    const today = dataCivilAtb(new Date());
    const d1Items = newItems.filter(it => (it.atbStartDate || today) === today);
    setAtbAttachNotice({
      open: true,
      isFirstDay: d1Items.length > 0,
      names: newItems.map(it => it.name),
    });
    toast.success(`${newItems.length} ${(newItems.length) === 1 ? 'antimicrobiano' : 'antimicrobianos'} ${(newItems.length) === 1 ? 'adicionado' : 'adicionados'} à prescrição via Guia ATM`);
  }, [setItems]);

  // Estado do pop-up de pré-visualização do perfil de cuidado
  const [careProfilePreview, setCareProfilePreview] = useState<{
    profile: CareProfile;
    selectedKeys: Set<string>;
  } | null>(null);

  // Ao clicar num perfil → abre pop-up; usuário desmarca o que não se aplica antes de incluir
  const applyCareProfile = (profile: CareProfile) => {
    const existingNames = new Set(items.filter(i => i.category === 'care').map(i => i.name));
    // Marca por padrão tudo que ainda NÃO está na prescrição
    const selectedKeys = new Set<string>();
    for (const careId of profile.items) {
      const careMed = CARE_OPTIONS.find(c => c.id === careId);
      if (careMed && !existingNames.has(careMed.name)) selectedKeys.add(`id:${careId}`);
    }
    for (const extraText of profile.extraItems) {
      if (!existingNames.has(extraText)) selectedKeys.add(`tx:${extraText}`);
    }
    setCareProfilePreview({ profile, selectedKeys });
  };

  const toggleCarePreviewKey = (key: string) => {
    setCareProfilePreview(prev => {
      if (!prev) return prev;
      const next = new Set(prev.selectedKeys);
      if (next.has(key)) next.delete(key); else next.add(key);
      return { ...prev, selectedKeys: next };
    });
  };

  const confirmApplyCareProfile = () => {
    if (!careProfilePreview) return;
    const { profile, selectedKeys } = careProfilePreview;
    const existingNames = new Set(items.filter(i => i.category === 'care').map(i => i.name));
    const newItems: PrescriptionItem[] = [];
    for (const careId of profile.items) {
      if (!selectedKeys.has(`id:${careId}`)) continue;
      const careMed = CARE_OPTIONS.find(c => c.id === careId);
      if (careMed && !existingNames.has(careMed.name)) {
        newItems.push(createItem(careMed));
        existingNames.add(careMed.name);
      }
    }
    for (const extraText of profile.extraItems) {
      if (!selectedKeys.has(`tx:${extraText}`)) continue;
      if (!existingNames.has(extraText)) {
        newItems.push({
          id: crypto.randomUUID(),
          name: extraText,
          presentation: '-', dose: '-', route: '-',
          posology: '-', schedule: '-', instructions: '',
          category: 'care', flags: [], highAlert: false, status: 'active',
        });
        existingNames.add(extraText);
      }
    }
    if (newItems.length > 0) {
      setItems(prev => [...prev, ...newItems]);
      toast.success(`Perfil "${profile.label}" aplicado — ${newItems.length} itens adicionados`);
    } else {
      toast.info(`Nenhum item selecionado para incluir`);
    }
    setAppliedCareProfiles(prev => new Set(prev).add(profile.id));
    setCareProfilePreview(null);
  };


  const addFreeRecommendation = () => {
    if (!freeRecommendation.trim()) return;
    if (!guardAdd()) return;
    setItems(prev => [...prev, {
      id: crypto.randomUUID(),
      name: freeRecommendation.trim(),
      presentation: '-', dose: '-', route: '-',
      posology: '-', schedule: '-', instructions: '',
      category: 'care', flags: [], highAlert: false, status: 'active',
    }]);
    setFreeRecommendation("");
    toast.success("Recomendação adicionada");
  };

  const addNonStandard = (overrideName?: string) => {
    const name = (overrideName ?? nonStdName).trim();
    if (!name) return;
    if (!guardAdd()) return;
    setItems(prev => [...prev, {
      id: crypto.randomUUID(),
      name,
      presentation: '-', dose: '-', route: '-',
      posology: '-', schedule: '-', instructions: '',
      category: 'nonstandard', flags: [], highAlert: false, status: 'active',
    }]);
    setNonStdName("");
  };

  // Guarda compartilhada: itens validados (e ainda dentro da janela do dia)
  // não podem ser editados, removidos ou ter flags alteradas.
  // Para alterar, é preciso suspender e re-prescrever, ou aguardar o corte das 05h
  // que devolve o item ao estado "pendente de revalidação".
  const isItemEditLocked = useCallback((item: PrescriptionItem) => {
    return isItemValidatedToday(item);
  }, [isItemValidatedToday]);

  const updateItem = useCallback((id: string, field: keyof PrescriptionItem, value: string) => {
    setItems((prev) => prev.map((item) => {
      if (item.id !== id) return item;
      if (isItemEditLocked(item)) {
        toast.error("Item validado", { description: "Suspenda o item para alterar ou aguarde a renovação 05h." });
        return item;
      }
      let next = { ...item, [field]: value } as PrescriptionItem;
      // Agua (29/12/2026): volume ou frequencia mudados no card recalculam a
      // Meta/24h e o total da orientacao do assistente, que antes ficavam
      // congelados no valor da criacao do item.
      if ((item.nutritionType ?? detectNutritionType(item.name)) === 'water' && (field === 'nutWaterVolPerAdmin' || field === 'nutWaterFreq')) {
        next = sincronizarAguaEditada(next);
      }
      // Domperidona: a orientacao "30 min antes das refeicoes" so vale por via
      // oral. Troca de via poe ou tira a observacao padrao (texto editado pelo
      // medico nao e tocado).
      if (field === 'route') {
        const obs = observacaoAoTrocarVia(item.name, item.route, value, item.instructions);
        if (obs !== undefined) next.instructions = obs;
      }
      // Dose programada (30/12/2026): ao escolher 48/48h, 1x/semana, semanas
      // alternadas ou datas programadas, a programacao nasce (1a dose = hoje,
      // ajustavel; datas: o medico marca). Posologia diaria tira a programacao.
      if (field === 'posology') {
        const prog = programacaoAoTrocarPosologia(value, item.programacao, new Date());
        if (prog) next.programacao = prog; else delete next.programacao;
      }
      // NOTA (22/07/2026): aqui existia um remendo que sincronizava
      // posology ↔ flags 'sn'/'acm' só para a mesma informação não sair
      // duplicada no impresso. Com a unificação dessas marcações no campo
      // INTERVALO, a duplicidade deixou de ser possível e o remendo caiu.
      return next;
    }));
  }, [isItemEditLocked, setItems]);

  const updateInsulinPlan = useCallback((id: string, plan: InsulinPlan) => {
    setItems((prev) => prev.map((item) => {
      if (item.id !== id) return item;
      if (isItemEditLocked(item)) {
        toast.error("Item validado", { description: "Suspenda o item para alterar o esquema de insulinoterapia." });
        return item;
      }
      // Não serializa mais o plano em `instructions` (causava duplicação no
      // impresso — a fonte de verdade é `insulinPlan`, renderizado direto
      // pelo describeInsulinPlan em cada consumidor). `instructions` fica
      // livre para uma observação real do médico, se houver (plan.notes).
      return { ...item, insulinPlan: plan };
    }));
  }, [isItemEditLocked, setItems]);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => {
      const target = prev.find(i => i.id === id);
      if (target && isItemEditLocked(target)) {
        toast.error("Item validado não pode ser excluído", { description: "Suspenda o item para retirá-lo da prescrição ativa." });
        return prev;
      }
      return prev.filter((item) => item.id !== id);
    });
    setSelectedIds(prev => { const n = new Set(prev); n.delete(id); return n; });
  }, [isItemEditLocked, setItems]);

  const toggleFlag = useCallback((id: string, flag: PrescriptionFlag) => {
    setItems((prev) => prev.map((item) => {
      if (item.id !== id) return item;
      if (isItemEditLocked(item)) {
        toast.error("Item validado", { description: "Flags não podem ser alteradas após validação." });
        return item;
      }
      const willEnable = !item.flags.includes(flag);
      const flags = willEnable
        ? [...item.flags, flag]
        : item.flags.filter(f => f !== flag);
      const next = { ...item, flags } as PrescriptionItem;
      return next;
    }));
  }, [isItemEditLocked, setItems]);

  const togglePrintOnly = useCallback((id: string) => {
    setItems((prev) => prev.map((item) => {
      if (item.id !== id) return item;
      if (isItemEditLocked(item)) {
        toast.error("Item validado", { description: "Marcação 'Só impressão' não pode ser alterada após validação." });
        return item;
      }
      return { ...item, printOnly: !item.printOnly };
    }));
  }, [isItemEditLocked, setItems]);


  // Individual duplicate
  const duplicateItem = useCallback((id: string) => {
    setItems(prev => {
      const source = prev.find(i => i.id === id);
      if (!source) return prev;
      const idx = prev.findIndex(i => i.id === id);
      const clone: PrescriptionItem = { ...source, id: crypto.randomUUID(), status: 'active', suspensionReason: undefined, suspendedAt: undefined };
      const next = [...prev];
      next.splice(idx + 1, 0, clone);
      return next;
    });
    toast.success("Item duplicado");
  }, [setItems]);

  // Suspend with reason (individual)
  const requestSuspendItem = useCallback((id: string) => {
    const item = items.find(i => i.id === id);
    if (!item) return;
    // Regra clinica: item em RASCUNHO (nao validado) nao e suspenso — deve ser
    // excluido. A suspensao e ato sobre um item ja validado (ordem ativa).
    if (!isItemValidatedToday(item)) {
      toast.error("Item em rascunho nao e suspenso", {
        description: "Itens nao validados devem ser excluidos. A suspensao vale para itens ja validados.",
      });
      return;
    }
    setSuspendTarget({ id, name: item.name });
    setSuspendDialogOpen(true);
  }, [items, isItemValidatedToday]);

  const confirmSuspend = useCallback((reason: string) => {
    const now = format(new Date(), "dd/MM HH:mm", { locale: ptBR });
    let nextItems: PrescriptionItem[] = [];
    if (suspendTarget.isBatch) {
      // Regra clinica: so itens VALIDADOS sao suspensos. Rascunhos selecionados
      // sao ignorados (devem ser excluidos, nao suspensos).
      let suspendedCount = 0;
      setItems(prev => {
        nextItems = prev.map(item => {
          if (selectedIds.has(item.id) && item.status === 'active' && isItemValidatedToday(item)) {
            suspendedCount += 1;
            return { ...item, status: 'suspended' as const, suspensionReason: reason, suspendedAt: now };
          }
          return item;
        });
        return nextItems;
      });
      if (suspendedCount > 0) {
        toast.success(`${suspendedCount} ${suspendedCount === 1 ? 'item suspenso' : 'itens suspensos'}`);
      } else {
        toast.error("Nenhum item validado na selecao", {
          description: "Itens em rascunho devem ser excluidos, nao suspensos.",
        });
        nextItems = [];
      }
      setSelectedIds(new Set());
    } else if (suspendTarget.id) {
      setItems(prev => {
        nextItems = prev.map(item =>
          item.id === suspendTarget.id
            ? { ...item, status: 'suspended' as const, suspensionReason: reason, suspendedAt: now }
            : item
        );
        return nextItems;
      });
      toast.success("Item suspenso");
    }
    // Persiste imediatamente — suspensão é ato auditável e imutável entre sessões.
    // Fase C: se a prescrição atual está SIGNED, promove automaticamente para nova versão.
    if (nextItems.length) persistItems(nextItems, { mode: 'update', reason, autoNewVersionIfSigned: true });
    setSuspendDialogOpen(false);
    setSuspendTarget({});
  }, [suspendTarget, selectedIds, persistItems, setItems]);

  // Reactivate: REMOVIDO por regra clínica. Item suspenso é irreversível —
  // o médico deve criar um novo item (mesma medicação com ajustes se necessário).
  // O suspenso permanece visível com line-through como registro histórico.

  // Selection
  const toggleSelect = useCallback((id: string) => {
    setSelectedIds(prev => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }, []);

  const selectAllInCategory = useCallback((cat: PrescriptionCategory) => {
    const catIds = items.filter(i => i.category === cat).map(i => i.id);
    setSelectedIds(prev => {
      const n = new Set(prev);
      catIds.forEach(id => n.add(id));
      return n;
    });
  }, [items]);

  const deselectAllInCategory = useCallback((cat: PrescriptionCategory) => {
    const catIds = new Set(items.filter(i => i.category === cat).map(i => i.id));
    setSelectedIds(prev => {
      const n = new Set(prev);
      catIds.forEach(id => n.delete(id));
      return n;
    });
  }, [items]);

  // Batch actions (suspend now opens dialog)
  const suspendSelected = useCallback(() => {
    setSuspendTarget({ isBatch: true });
    setSuspendDialogOpen(true);
  }, []);

  const deleteSelected = useCallback(() => {
    // Regra clinica: item VALIDADO nao e excluido — so suspenso. Exclui apenas os
    // selecionados em rascunho; validados na selecao ficam e sao sinalizados.
    const blockedValidated = items.filter(i => selectedIds.has(i.id) && isItemValidatedToday(i)).length;
    const deletable = new Set(items.filter(i => selectedIds.has(i.id) && !isItemValidatedToday(i)).map(i => i.id));
    setItems(prev => prev.filter(item => !deletable.has(item.id)));
    if (deletable.size > 0) {
      toast.success(`${deletable.size} ${deletable.size === 1 ? 'item excluído' : 'itens excluídos'}`);
    }
    if (blockedValidated > 0) {
      toast.error(`${blockedValidated} ${blockedValidated === 1 ? 'item validado nao excluido' : 'itens validados nao excluidos'}`, {
        description: "Item validado so pode ser suspenso, nao excluido.",
      });
    }
    setSelectedIds(new Set());
  }, [selectedIds, items, setItems]);

  const duplicateSelected = useCallback(() => {
    if (!guardAdd()) return;
    setItems(prev => {
      const duplicates = prev
        .filter(item => selectedIds.has(item.id))
        .map(item => ({ ...item, id: crypto.randomUUID(), status: 'active' as const, suspensionReason: undefined, suspendedAt: undefined }));
      return [...prev, ...duplicates];
    });
    toast.success(`${selectedIds.size} ${(selectedIds.size) === 1 ? 'item' : 'itens'} ${(selectedIds.size) === 1 ? 'duplicado' : 'duplicados'}`);
    setSelectedIds(new Set());
  }, [selectedIds, setItems, guardAdd]);

  // ===== Keyboard shortcuts =====
  // Ctrl/⌘+K or "/" → focus search · Ctrl/⌘+D → duplicate selected
  // Ctrl/⌘+Enter → validate prescription · Ctrl/⌘+Y → repeat yesterday
  // ? → show help
  const shortcutHandlersRef = useRef<{
    duplicate: () => void;
    repeat: () => void;
    validate: () => void;
  }>({ duplicate: () => {}, repeat: () => {}, validate: () => {} });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        !!target && (
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable
        );
      const mod = e.ctrlKey || e.metaKey;

      // Focus search: Ctrl/⌘+K (works even while typing) or "/" (only when not typing)
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        globalSearchRef.current?.focus();
        return;
      }
      if (!isTyping && e.key === "/") {
        e.preventDefault();
        globalSearchRef.current?.focus();
        return;
      }

      if (isTyping) return;

      // Help: ?
      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        setShortcutsHelpOpen(true);
        return;
      }

      // Duplicate selected: Ctrl/⌘+D
      if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        shortcutHandlersRef.current.duplicate();
        return;
      }

      // Repeat yesterday: Ctrl/⌘+Y
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        shortcutHandlersRef.current.repeat();
        return;
      }

      // Validate all: Ctrl/⌘+Enter
      if (mod && e.key === "Enter") {
        e.preventDefault();
        shortcutHandlersRef.current.validate();
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Drag & drop
  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    setItems(prev => {
      const oldIndex = prev.findIndex(i => i.id === active.id);
      const newIndex = prev.findIndex(i => i.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  }, [setItems]);

  const itemsByCategory = useMemo(() => {
    const map: Record<PrescriptionCategory, PrescriptionItem[]> = {
      nutrition: [], hydration: [], replacement: [], medication: [], antimicrobial: [],
      high_alert: [], inhalation: [], hemotherapy: [], care: [], nonstandard: [],
    };
    items.forEach(item => {
      const cat = item.category in map ? item.category : 'nonstandard' as PrescriptionCategory;
      map[cat].push(item);
    });
    return map;
  }, [items]);

  const totalItems = items.length;
  const activeItemsCount = items.filter(i => i.status === 'active').length;
  const suspendedItemsCount = items.filter(i => i.status === 'suspended').length;

  // Fetch saved prescriptions — filtered by current patient
  const fetchPrescriptions = useCallback(async () => {
    if (!currentHospital || !currentState || !patient.name.trim() || !internacaoId) return;
    setLoadingList(true);
    try {
      // MIGRAÇÃO: prescriptions → prescricoes (ancorada em internacao_id).
      // Colunas renomeadas: items→itens, version→versao, created_at→criado_em,
      // updated_at→atualizado_em, digital_signature→assinatura_digital.
      // DEGRADADOS: hospital_unit_id/state_id/patient_registry_id (filtro colapsa
      // em internacao_id); patient_name é derivado do cabeçalho atual.
      let query = supabase
        .from('prescricoes')
        .select('id, status, versao, criado_em, atualizado_em, assinatura_digital, itens')
        .eq('internacao_id', internacaoId)
        .order('criado_em', { ascending: false })
        .limit(30);

      if (historyDate) {
        const dayStart = startOfDay(historyDate).toISOString();
        const dayEnd = startOfDay(addDays(historyDate, 1)).toISOString();
        query = query.gte('criado_em', dayStart).lt('criado_em', dayEnd);
      }

      const { data, error } = await query;
      if (error) throw error;

      // Normaliza para o shape legado consumido pela UI.
      const rows = (data || []).map((d: any) => ({
        id: d.id,
        patient_name: patient.name,
        status: d.status,
        version: d.versao,
        created_at: d.criado_em,
        updated_at: d.atualizado_em,
        digital_signature: d.assinatura_digital,
        items: d.itens,
      }));

      // Filtro defensivo: oculta rascunhos órfãos (sem validação, sem assinatura,
      // updated_at > 24h e fora do dia clínico corrente).
      const clinicalDayStartMs = getClinicalDayWindowSP().start.getTime();
      const cutoff24hMs = Date.now() - 24 * 60 * 60 * 1000;

      setSavedPrescriptions(rows.filter((d: any) => {
        const items = (Array.isArray(d.items) ? d.items : []) as unknown as PrescriptionItem[];
        const hasValidatedItem = items.some((it: any) => it && it.validated === true);
        const isOrphanDraft =
          d.status === 'draft'
          && !d.digital_signature
          && !hasValidatedItem
          && new Date(d.updated_at).getTime() < cutoff24hMs
          && new Date(d.updated_at).getTime() < clinicalDayStartMs;
        return !isOrphanDraft;
      }).map(d => {
        const items = (Array.isArray(d.items) ? d.items : []) as unknown as PrescriptionItem[];
        const hasValidatedItem = items.some((it: any) => it && it.validated === true);
        const isValidated = d.status !== 'draft' || !!d.digital_signature || hasValidatedItem;
        return { ...d, items, digital_signature: d.digital_signature as unknown as DigitalSignature | null, isValidated };
      }));
    } catch (err) {
      console.error('Error fetching prescriptions:', err);
    } finally {
      setLoadingList(false);
    }
  }, [currentHospital, currentState, patient.name, internacaoId, historyDate]);

  useEffect(() => { fetchPrescriptions(); }, [fetchPrescriptions]);

  // === Exclusão auditada de rascunhos (acessível via popup do Calendário) ===
  const [draftToDelete, setDraftToDelete] = useState<{ id: string; patient_name: string; version: number; status: string; created_at: string } | null>(null);
  const [draftDeleteReason, setDraftDeleteReason] = useState("");
  const [draftDeleting, setDraftDeleting] = useState(false);

  const confirmDeleteDraft = useCallback(async () => {
    if (!draftToDelete) return;
    const reason = draftDeleteReason.trim();
    if (reason.length < 5) {
      toast.error("Informe o motivo da exclusão (mínimo 5 caracteres).");
      return;
    }
    if (draftToDelete.status !== 'draft') {
      toast.error("Apenas rascunhos podem ser excluídos.");
      return;
    }
    setDraftDeleting(true);
    try {
      // MIGRAÇÃO: prescriptions → prescricoes. digital_signature→assinatura_digital,
      // items→itens, parent_id→prescricao_pai_id, version→versao, created_at→criado_em.
      const { data: snap, error: snapErr } = await supabase
        .from('prescricoes')
        .select('*')
        .eq('id', draftToDelete.id)
        .single();
      if (snapErr) throw snapErr;
      if (!snap || snap.status !== 'draft') {
        throw new Error("Esta prescrição não está mais como rascunho.");
      }
      // 🔒 Blindagem 1: nunca apagar se tiver assinatura digital (mesmo que status==='draft' por bug)
      if ((snap as any).assinatura_digital) {
        throw new Error("Esta prescrição possui ASSINATURA DIGITAL e não pode ser excluída — mesmo marcada como rascunho.");
      }
      // 🔒 Blindagem 1b: nunca apagar se houver QUALQUER item já validado pela farmácia (prescrição oficial do dia)
      const snapItems = Array.isArray((snap as any).itens) ? ((snap as any).itens as any[]) : [];
      if (snapItems.some(it => it && it.validated === true)) {
        throw new Error("Esta prescrição possui itens VALIDADOS pela farmácia — é a prescrição oficial do dia e não pode ser excluída.");
      }
      // 🔒 Blindagem 2: nunca apagar se houver versões filhas (qualquer prescrição com prescricao_pai_id apontando para esta)
      const { data: children, error: childErr } = await supabase
        .from('prescricoes')
        .select('id, versao, status')
        .eq('prescricao_pai_id', draftToDelete.id)
        .limit(5);
      if (childErr) throw childErr;
      if (children && children.length > 0) {
        const desc = children.map((c: any) => `v${c.versao} (${c.status})`).join(', ');
        throw new Error(`Esta prescrição tem ${children.length} versão(ões) derivada(s): ${desc}. Exclusão bloqueada para preservar o histórico clínico.`);
      }
      // 🔒 Blindagem 3: nunca apagar se houver, para a mesma internação, uma prescrição assinada mais recente
      const { data: signedAfter, error: signedErr } = await supabase
        .from('prescricoes')
        .select('id, versao, status')
        .eq('internacao_id', (snap as any).internacao_id)
        .neq('status', 'draft')
        .gte('criado_em', (snap as any).criado_em)
        .limit(1);
      if (signedErr) throw signedErr;
      if (signedAfter && signedAfter.length > 0) {
        throw new Error("Há uma prescrição assinada/validada deste paciente posterior a este rascunho. Exclusão bloqueada por segurança — abra o item correto para conferir.");
      }
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) throw new Error("Sessão expirada.");

      // MIGRAÇÃO: prescription_draft_deletion_audit → logs_auditoria (tipo_evento).
      // DEGRADADOS: patient_name/patient_id/deleted_by_name viram email_ator/snapshot.
      const { error: auditErr } = await supabase
        .from('logs_auditoria')
        .insert([{
          tipo_evento: 'exclusao_rascunho_prescricao',
          nome_tabela: 'prescricoes',
          registro_id: draftToDelete.id,
          ator_user_id: uid,
          email_ator: auth.user?.email ?? null,
          dados_antigos: snap as any,
          motivo: reason,
          hospital_id: currentHospital?.id ?? null,
        }]);
      if (auditErr) throw auditErr;

      const { error: delErr } = await supabase
        .from('prescricoes')
        .delete()
        .eq('id', draftToDelete.id);
      if (delErr) throw delErr;

      if (currentPrescriptionId === draftToDelete.id) {
        setItems([]);
        setSelectedIds(new Set());
        setCurrentPrescriptionId(null);
        setDigitalSignature(null);
        setPrescriptionCreatedBy(null);
      }

      toast.success("Rascunho excluído", { description: `v${draftToDelete.version} — motivo registrado em auditoria.` });
      setDraftToDelete(null);
      setDraftDeleteReason("");
      fetchPrescriptions();
    } catch (err: any) {
      console.error('[deleteDraft]', err);
      toast.error("Não foi possível excluir o rascunho", { description: err?.message ?? String(err) });
    } finally {
      setDraftDeleting(false);
    }
  }, [draftToDelete, draftDeleteReason, currentPrescriptionId, fetchPrescriptions, setItems]);

  // ============================================================
  // AUTO-LOAD universal de prescrição ao abrir o paciente
  // ============================================================
  // Regras (acordadas com o usuário):
  //  1) Procura RASCUNHO do dia clínico atual (05h SP → 04h59 SP) para este
  //     paciente/encounter. Se achar: carrega como está (continua editando).
  //  2) Senão: busca a ÚLTIMA VALIDADA/ASSINADA do MESMO encounter (qualquer
  //     data passada) e carrega os itens como RASCUNHO NOVO (status renovado):
  //       • items: novo id, validated=false, validatedAt undefined, status active
  //       • digitalSignature limpo, currentPrescriptionId=null
  //       • a validada original PERMANECE INTOCADA no histórico/calendário
  //       • toast didático "carregada validada de DD/MM HH:mm — revise para validar hoje"
  //  3) Sem encounter ativo resolvido OU novo atendimento sem histórico no
  //     encounter → prescrição em branco (não vaza prescrição de alta anterior).
  //  4) NÃO faz autosave. Rascunho só persiste se o médico clicar "Salvar Rascunho".
  const autoLoadAttemptedRef = useRef(false);
  const [autoLoadTriggered, setAutoLoadTriggered] = useState(false); // sinaliza que pode executar

  // Reset ao montar — garante que o auto-load dispare mesmo quando
  // o componente é reusado pelo React (mesma key, mesmo patientId).
  // Acontece ao navegar entre módulos (Evolução → Prescrição) com o
  // mesmo paciente: sem este reset, autoLoadAttemptedRef ficaria true
  // da sessão anterior e o auto-load nunca redispararia.
  useEffect(() => {
    autoLoadAttemptedRef.current = false;
    autoLoadReadyRef.current = false;
    setAutoLoadTriggered(false);
    setAutoLoadDone(!hasRealPatientUrl);
    loadGenerationRef.current += 1;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // [] = executa apenas na montagem
  // FIX: autoLoadDone começa como false quando há paciente real na URL,
  // garantindo que o spinner cubra 100% da área de prescrição desde o primeiro
  // frame — sem piscar itens demo intermediários.
  // Sem paciente real (modo apresentação): começa true (sem loading desnecessário).
  const [autoLoadDone, setAutoLoadDone] = useState(!hasRealPatientUrl);

  // Safety timeout: se o auto-load não completar em 10s (rede lenta, erro
  // silencioso, race condition), força autoLoadDone=true para não prender o
  // usuário indefinidamente no spinner.
  useEffect(() => {
    if (autoLoadDone) return;
    if (!hasRealPatientUrl) return;
    const t = setTimeout(() => {
      console.warn('[PrescricaoPage] safety timeout: forçando autoLoadDone=true');
      setAutoLoadDone(true);
    }, 10_000);
    return () => clearTimeout(t);
  }, [autoLoadDone, hasRealPatientUrl, urlPatientId]);
  const loadGenerationRef = useRef(0); // incrementa a cada troca de paciente — cancela loads antigos
  const loadPrescriptionRef = useRef<((id: string) => Promise<void>) | null>(null);

  // ESPERA PROGRESSIVA: aguarda registry e encounter resolverem,
  // mas não aborta se encounter não chegar — usa fallback após 3s.
  // Isso garante que pacientes legados (sem encounter vinculado) também
  // tenham sua prescrição carregada.
  const autoLoadReadyRef = useRef(false);
  useEffect(() => {
    if (autoLoadAttemptedRef.current) return;
    if (!currentHospital || !currentState || !patient.name.trim()) return;
    if (currentPrescriptionId) return;
    if (!hasRealPatientUrl) return;

    // MIGRAÇÃO: âncora passa a ser internacao_id (não patient_registry_id).
    if (!internacaoId) return;

    autoLoadReadyRef.current = true;
  }, [currentHospital, currentState, patient.name, internacaoId, currentPrescriptionId, hasRealPatientUrl]);

  useEffect(() => {
    if (autoLoadAttemptedRef.current) return;
    if (!autoLoadReadyRef.current) return;
    if (!currentHospital || !currentState || !patient.name.trim()) return;
    if (currentPrescriptionId) return;
    if (!internacaoId) return;

    // Aguardar encounter por até 3s antes de prosseguir sem ele.
    // Se encounter chegar: usa como filtro (ideal).
    // Se não chegar em 3s: dispara com fallback por registry_id apenas.
    const ENCOUNTER_WAIT_MS = 3000;
    const startedAt = Date.now();

    const tryLoad = () => {
      if (autoLoadAttemptedRef.current) return;
      const elapsed = Date.now() - startedAt;
      const encounterReady = !!(activeEncounterId && activeEncounterId.length > 10);
      const timedOut = elapsed >= ENCOUNTER_WAIT_MS;

      // Ainda esperando encounter e não deu timeout
      if (!encounterReady && !timedOut) {
        setTimeout(tryLoad, 300);
        return;
      }

      if (autoLoadAttemptedRef.current) return;
      autoLoadAttemptedRef.current = true;
      setAutoLoadTriggered(true); // dispara o useEffect executor

      if (!encounterReady) {
        console.warn('[PrescricaoPage] encounter não resolveu em 3s — carregando sem filtro de encounter');
      }
    };

    tryLoad();
  }, [internacaoId, activeEncounterId, currentHospital, currentState, patient.name, currentPrescriptionId]);

  useEffect(() => {
    // Este effect executa o corpo do auto-load após autoLoadTriggered ser setado
    // pelo effect de espera progressiva acima.
    if (!autoLoadTriggered) return;
    if (currentPrescriptionId) return;
    if (!internacaoId) return;
    const capturedGeneration = loadGenerationRef.current; // captura geração atual
    (async () => {
      try {
        // MIGRAÇÃO: prescrições agora penduram diretamente em internacao_id, então
        // o guard anti-stale por patient_registry_id (lido de `patients`) foi
        // removido — o próprio internacaoId já é a âncora estável da internação.
        if (!internacaoId) { setAutoLoadDone(true); return; }

        // Helper: detecta se uma prescrição cruzou a janela das 05h SP do plantão atual.
        const hasCrossedShiftBoundary = (iso: string | null | undefined): boolean => {
          if (!iso) return false;
          try {
            const now = new Date();
            const todayInSP = now.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
            const [d, m, y] = todayInSP.split('/');
            const boundary5am = new Date(`${y}-${m}-${d}T05:00:00-03:00`);
            const activeBoundary = now < boundary5am
              ? new Date(boundary5am.getTime() - 24 * 60 * 60 * 1000)
              : boundary5am;
            const lastValidatedAt = new Date(iso);
            if (isNaN(lastValidatedAt.getTime())) return false;
            return lastValidatedAt < activeBoundary;
          } catch {
            return false;
          }
        };

        // Helper: carrega prescrição real (mesmo dia clínico) ou renova para
        // o plantão atual (cruzou 05h). Usado tanto na query principal quanto
        // no fallback 2b para legados sem encounter_id.
        const loadValidatedPrescription = async (row: { id: string; items: unknown; created_at: string }) => {
          const sourceItems = (Array.isArray(row.items) ? row.items as unknown as PrescriptionItem[] : []).map(normalizeLegacyIntervalFlags);
          if (sourceItems.length === 0) return false;
          const crossedShift = hasCrossedShiftBoundary(row.created_at);

          if (!crossedShift) {
            if (loadPrescriptionRef.current) {
              if (capturedGeneration !== loadGenerationRef.current) return false;
              await loadPrescriptionRef.current(row.id);
              return true;
            }
            return false;
          }

          // Cruzou 05h — renova para o plantão atual.
          // So o que e APRAZADO/continuo persiste. Pontuais (Agora / Dose unica /
          // Ataque) NAO renovam — ficaram no historico do dia anterior (prescricao
          // salva), mas nao entram no novo plantao. SOS/ACM/Continuo e intervalos
          // X/Xh renovam normalmente. (Regra confirmada por Artur.)
          const renewableItems = sourceItems.filter(
            (it) => it.status === 'active' && !it.isExtra && !isPontualPosology(it.posology),
          );
          const renewedItems: PrescriptionItem[] = renewableItems.map((it) => ({
            ...it,
            id: crypto.randomUUID(),
            validated: false,
            validatedAt: undefined,
            validatedByName: undefined,
            digitalSignature: null,
            status: 'active' as const,
            suspensionReason: undefined,
            suspendedAt: undefined,
            needsShiftRevalidation: true,
          }));
          if (capturedGeneration !== loadGenerationRef.current) return false;
          // Atualiza ref antes de setar items — evita dirty state falso após renovação
          lastPersistedSerializedRef.current = JSON.stringify(renewedItems);
          isLoadingRef.current = false;
          setItemsRaw(renewedItems);
          setDigitalSignature(null);
          setPrescriptionCreatedBy(null);
          setCurrentPrescriptionId(null);
          setSelectedIds(new Set());
          return true;
        };

        // ── QUERY UNIFICADA (MIGRAÇÃO) ───────────────────────────────────────
        // Como prescricoes penduram em internacao_id, toda a lógica de encounter
        // / registry / fallback legado colapsa numa única query: o registro mais
        // recente da internação (criado_em DESC), independente do status.
        // DEGRADADOS: filtro por encounter_id, hospital_unit_id, state_id,
        // archived_at e a âncora legada por admission_date de patient_encounters.
        const { data: rows, error: rowsErr } = await supabase
          .from('prescricoes')
          .select('id, itens, criado_em, versao, status')
          .eq('internacao_id', internacaoId)
          .order('criado_em', { ascending: false })
          .limit(1);
        if (rowsErr) throw rowsErr;
        if (capturedGeneration !== loadGenerationRef.current) return;
        const row = (rows || [])[0] as any;
        if (row?.id) {
          await loadValidatedPrescription({ id: row.id, items: row.itens, created_at: row.criado_em });
        }
      } catch (err) {
        console.error('[autoLoadPrescription] failed', err);
      } finally {
        setAutoLoadDone(true);
        // Libera o dirty tracker — se chegou aqui sem chamar loadPrescription
        // (nenhuma prescrição encontrada), o isLoadingRef fica true para sempre.
        // Garante que a tela em branco também libere o dirty state.
        isLoadingRef.current = false;
      }
    })();
  }, [autoLoadTriggered, currentHospital, currentState, internacaoId, activeEncounterId, currentPrescriptionId]);


  // Fetch version history for a prescription (by patient_name in same hospital)
  const fetchVersionHistory = useCallback(async (prescriptionId: string) => {
    if (!currentHospital || !currentState) return;
    try {
      // MIGRAÇÃO: histórico de versões agora agrupa por internacao_id (não
      // patient_name/registry). version→versao, created_at→criado_em,
      // digital_signature→assinatura_digital.
      const { data: current } = await supabase
        .from('prescricoes')
        .select('internacao_id')
        .eq('id', prescriptionId)
        .single();
      if (!current) return;
      const { data } = await supabase
        .from('prescricoes')
        .select('id, versao, status, criado_em, assinatura_digital')
        .eq('internacao_id', (current as any).internacao_id)
        .order('versao', { ascending: true });
      setVersionHistory((data || []).map((v: any) => ({
        id: v.id,
        version: v.versao,
        status: v.status,
        created_at: v.criado_em,
        digital_signature: v.assinatura_digital as unknown as DigitalSignature | null,
      })));
    } catch (err) {
      console.error('Error fetching version history:', err);
      setVersionHistory([]);
    }
  }, [currentHospital, currentState]);

  // Load a saved prescription
  const loadPrescription = useCallback(async (id: string) => {
    try {
      // MIGRAÇÃO: prescriptions → prescricoes. items→itens,
      // digital_signature→assinatura_digital.
      const { data, error } = await supabase
        .from('prescricoes')
        .select('*')
        .eq('id', id)
        .single();
      if (error) throw error;
      if (data) {
        // MIGRAÇÃO: patient_data DEGRADADO (sem coluna em prescricoes). O
        // cabeçalho do paciente já é mantido ao vivo (internacoes/pacientes/leito),
        // então não há mais snapshot histórico para restaurar aqui.
        const loadedItems = (((data as any).itens ?? []) as unknown as PrescriptionItem[]).map(normalizeLegacyIntervalFlags);
        setItemsRaw(loadedItems);
        // Atualiza a baseline ANTES de liberar isDirty (isLoadingRef=false).
        // Sem isso, o useEffect de isDirty via ao carregar e compara com ''→dirty=true.
        lastPersistedSerializedRef.current = JSON.stringify(loadedItems);
        // Libera o isDirty — a partir daqui somente edições reais do usuário marcam dirty.
        isLoadingRef.current = false;
        setDigitalSignature((data as any).assinatura_digital as unknown as DigitalSignature | null);
        setPrescriptionCreatedBy((data as { criado_por?: string | null }).criado_por ?? null);
        setCurrentPrescriptionId(data.id);
        setSelectedIds(new Set());
        fetchVersionHistory(id);
      }
    } catch (err: any) {
      toast.error("Não foi possível carregar prescrição", { description: err.message });
    }
  }, [fetchVersionHistory]);

  // Mantém o ref do auto-load apontando para a versão atual de loadPrescription
  useEffect(() => { loadPrescriptionRef.current = loadPrescription; }, [loadPrescription]);

  useEffect(() => {
    if (!currentHospital || !currentState || !patient.name.trim() || !internacaoId) {
      setPrescriptionDateKeys(new Set());
      setDraftDateKeys(new Set());
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
        // MIGRAÇÃO: prescriptions → prescricoes, ancorada em internacao_id.
        const { data, error } = await supabase
          .from('prescricoes')
          .select('criado_em, status')
          .eq('internacao_id', internacaoId)
          .gte('criado_em', since)
          .order('criado_em', { ascending: false })
          .limit(500);
        if (error) throw error;
        if (cancelled) return;
        // Janela do dia clínico atual SP (05h → 04h59 do dia seguinte).
        // Rascunhos só aparecem no calendário durante essa janela; depois somem.
        const clinicalWindow = getClinicalDayWindowSP();
        const validatedKeys = new Set<string>();
        const draftKeys = new Set<string>();
        (data || []).forEach((d: any) => {
          const dt = new Date(d.criado_em);
          const key = format(dt, 'yyyy-MM-dd');
          if (d.status === 'draft') {
            // Só inclui rascunho se estiver dentro do dia clínico atual
            if (dt.getTime() >= clinicalWindow.start.getTime() && dt.getTime() <= clinicalWindow.end.getTime()) {
              draftKeys.add(key);
            }
          } else {
            validatedKeys.add(key);
          }
        });
        setPrescriptionDateKeys(validatedKeys);
        setDraftDateKeys(draftKeys);
      } catch (err) {
        console.error('[prescriptionDateKeys] fetch failed', err);
      }
    })();
    return () => { cancelled = true; };
  }, [currentHospital, currentState, patient.name, internacaoId, currentPrescriptionId]);

  // ===== Repeat previous prescription =====
  const openRepeatDialog = useCallback(async () => {
    if (!currentHospital || !currentState || !patient.name.trim() || !internacaoId) {
      toast.error("Preencha o nome do paciente para buscar prescrições anteriores");
      return;
    }
    setRepeatLoading(true);
    setRepeatDialogOpen(true);
    try {
      // MIGRAÇÃO: prescriptions → prescricoes (ancorada em internacao_id).
      // items→itens, version→versao, created_at→criado_em.
      let query = supabase
        .from('prescricoes')
        .select('id, itens, versao, criado_em')
        .eq('internacao_id', internacaoId)
        .order('criado_em', { ascending: false })
        .limit(5);
      if (currentPrescriptionId) {
        query = query.neq('id', currentPrescriptionId);
      }
      const { data, error } = await query;
      if (error) throw error;
      const previous = (data || []).find((d: any) => Array.isArray(d.itens) && (d.itens as unknown[]).length > 0) as any;
      if (!previous) {
        setRepeatSourceItems([]);
        setRepeatSourceMeta(null);
        setRepeatSelectedIds(new Set());
        return;
      }
      // Normaliza marcações legadas ANTES de oferecer para repetir: sem isso,
      // um item antigo entraria com as flags sn/acm/ag, que a tela não exibe
      // mais (saíram do PRESCRIPTION_FLAGS) mas o impresso ainda imprimiria no
      // chip — o médico veria uma coisa na tela e outra no papel. (22/07/2026.)
      const sourceItems = (previous.itens as unknown as PrescriptionItem[])
        .map(normalizeLegacyIntervalFlags)
        .filter(i => i.status === 'active' && !i.isExtra);
      setRepeatSourceItems(sourceItems);
      setRepeatSourceMeta({
        date: format(new Date(previous.criado_em), "dd/MM/yyyy HH:mm", { locale: ptBR }),
        version: previous.versao,
      });
      // Pré-seleciona todos
      setRepeatSelectedIds(new Set(sourceItems.map(i => i.id)));
    } catch (err: any) {
      toast.error("Não foi possível buscar prescrição anterior", { description: err.message });
      setRepeatDialogOpen(false);
    } finally {
      setRepeatLoading(false);
    }
  }, [currentHospital, currentState, patient.name, internacaoId, currentPrescriptionId]);

  const applyRepeatedItems = useCallback(() => {
    if (repeatSelectedIds.size === 0) {
      toast.error("Selecione ao menos um item para repetir");
      return;
    }
    const cloned: PrescriptionItem[] = repeatSourceItems
      .filter(i => repeatSelectedIds.has(i.id))
      .map(i => ({
        ...i,
        id: crypto.randomUUID(),
        status: 'active',
        suspensionReason: undefined,
        suspendedAt: undefined,
        validated: false,
        validatedAt: undefined,
        isExtra: false,
      }));
    setItems(prev => [...prev, ...cloned]);
    toast.success(`${cloned.length} ${(cloned.length) === 1 ? 'item' : 'itens'} ${(cloned.length) === 1 ? 'repetido' : 'repetidos'} da prescrição anterior`);
    setRepeatDialogOpen(false);
    setRepeatSourceItems([]);
    setRepeatSelectedIds(new Set());
    setRepeatSourceMeta(null);
  }, [repeatSelectedIds, repeatSourceItems, setItems]);

  // === FASE 3.1 — Restaurar prescrição como rascunho (SOMAR sem duplicar) ===
  // Mescla itens da prescrição-fonte na lista atual usando assinatura
  // (name|dose|route|posology) normalizada. Itens já presentes são ignorados.
  // NÃO sobrescreve assinatura nem cria nova versão — apenas adiciona em memória.
  const restoreFromPrescription = useCallback((source: { id: string; version: number; items: PrescriptionItem[] }) => {
    if (!guardAdd()) return;
    const norm = (s: string | undefined) => (s || "").trim().toUpperCase().replace(/\s+/g, " ");
    const sig = (it: PrescriptionItem) =>
      `${norm(it.name)}|${norm(it.dose)}|${norm(it.route)}|${norm(it.posology)}`;
    const currentSigs = new Set(items.map(sig));
    let added = 0;
    let skipped = 0;
    const cloned: PrescriptionItem[] = [];
    for (const it of source.items) {
      if (!it?.name) { skipped++; continue; }
      // BUGFIX (05/08/2026): mesmo problema do caminho de renovação automática de
      // plantão — sem este filtro, um item suspenso (qualquer categoria) na versão
      // restaurada era somado de volta como ativo no rascunho atual.
      if (it.status !== 'active') { skipped++; continue; }
      if (currentSigs.has(sig(it))) { skipped++; continue; }
      currentSigs.add(sig(it));
      cloned.push({
        ...it,
        id: crypto.randomUUID(),
        status: 'active',
        suspensionReason: undefined,
        suspendedAt: undefined,
        validated: false,
        validatedAt: undefined,
        isExtra: false,
      });
      added++;
    }
    if (added === 0) {
      toast.info("Nenhum item novo para somar", {
        description: skipped > 0 ? `${skipped} ${(skipped) === 1 ? 'item' : 'itens'} já existem no rascunho atual.` : undefined,
      });
      return;
    }
    setItems(prev => [...prev, ...cloned]);
    toast.success(`v${source.version} restaurada — ${added} ${(added) === 1 ? 'item' : 'itens'} ${(added) === 1 ? 'somado' : 'somados'}`, {
      description: skipped > 0 ? `${skipped} ${(skipped) === 1 ? 'duplicado' : 'duplicados'} ${(skipped) === 1 ? 'ignorado' : 'ignorados'}.` : "Revise e assine quando estiver pronto.",
    });
  }, [items, setItems, guardAdd]);

  // Keep keyboard-shortcut handlers in sync with latest closures
  useEffect(() => {
    shortcutHandlersRef.current = {
      duplicate: () => {
        if (selectedIds.size > 0) duplicateSelected();
        else toast.info("Selecione um ou mais itens para duplicar");
      },
      repeat: () => openRepeatDialog(),
      validate: () => requestValidateAll(),
    };
  }, [selectedIds, duplicateSelected, openRepeatDialog, requestValidateAll]);

  // ===== Quick templates: apply + save =====
  const mapTemplateCategory = useCallback((cat: string): PrescriptionCategory => {
    const c = (cat || "").toLowerCase().trim();
    const valid: PrescriptionCategory[] = ['nutrition','hydration','replacement','medication','antimicrobial','high_alert','inhalation','hemotherapy','care','nonstandard'];
    if (valid.includes(c as PrescriptionCategory)) return c as PrescriptionCategory;
    // pt-BR aliases used in seed templates
    if (c === 'antimicrobianos') return 'antimicrobial';
    if (c === 'hidratacao' || c === 'hidratação') return 'hydration';
    if (c === 'reposicao' || c === 'reposição' || c === 'eletroliticos' || c === 'eletrolíticos') return 'replacement';
    if (c === 'dieta' || c === 'dietas') return 'nutrition';
    if (c === 'sintomaticos' || c === 'sintomáticos' || c === 'medicacoes' || c === 'medicações' || c === 'antiagregantes' || c === 'profilaxia') return 'medication';
    if (c === 'cuidados') return 'care';
    if (c === 'inalatorios' || c === 'inalatórios') return 'inhalation';
    return 'medication';
  }, []);

  const applyQuickTemplate = useCallback((tpl: QuickPrescriptionTemplate) => {
    if (!guardAdd()) return;
    if (!tpl.items?.length) {
      toast.error("Template vazio");
      return;
    }
    const cloned: PrescriptionItem[] = tpl.items.map((it: QuickTemplateItem) => ({
      id: crypto.randomUUID(),
      name: it.name,
      presentation: it.presentation || "",
      dose: it.dose || "",
      route: it.route || "",
      posology: it.posology || "",
      schedule: it.schedule || "",
      instructions: it.instructions || "",
      category: mapTemplateCategory(it.category),
      flags: (it.flags || []) as PrescriptionFlag[],
      highAlert: !!it.highAlert,
      status: "active" as const,
      validated: false,
      diluent: it.diluent,
      diluentVolume: it.diluentVolume,
      infusionTime: it.infusionTime,
      quantity: it.quantity,
      quantityUnit: it.quantityUnit,
      // Campos que o template pode ter salvo ([key:string]: any) e o clone
      // descartava — item de template perdia preparo IV completo (21/07/2026).
      volumeTotal: it.volumeTotal,
      infusionTimeUnit: it.infusionTimeUnit,
      infusionMode: it.infusionMode,
      infusionRate: it.infusionRate,
      ivBolus: it.ivBolus,
      hydrationOpen: it.hydrationOpen,
      accessType: it.accessType,
      reconstitutionSolvent: it.reconstitutionSolvent,
      reconstitutionVolume: it.reconstitutionVolume,
    }));
    // MESMOS autofills clínicos do catálogo (fonte única) — antes o template
    // pulava evidência/bolsa/reconstituição, gerando itens crus.
    cloned.forEach(ci => applyIvClinicalAutofills(ci, ci.name, ci.presentation, isIVRoute(ci.route)));
    setItems((prev) => [...prev, ...cloned]);
    bumpQuickTemplateUse(tpl.id);
    toast.success(`Template aplicado: ${tpl.name}`, {
      description: `${cloned.length} ${(cloned.length) === 1 ? 'item' : 'itens'} ${(cloned.length) === 1 ? 'adicionado' : 'adicionados'} à prescrição`,
    });
    setQuickTemplatesDialogOpen(false);
  }, [bumpQuickTemplateUse, mapTemplateCategory, setItems, guardAdd]);

  const handleSave = async () => {
    if (!patient.name.trim()) { toast.error("Preencha o nome do paciente"); return; }
    if (!currentHospital || !currentState) { toast.error("Hospital/Estado não selecionado"); return; }
    if (!internacaoId) { toast.error("Internação não identificada — abra o paciente a partir do leito"); return; }
    setSaving(true);
    try {
      // MIGRAÇÃO: prescriptions → prescricoes. items→itens,
      // digital_signature→assinatura_digital, created_by→criado_por (profissional).
      // DEGRADADOS: patient_name, patient_registry_id, patient_data, department,
      // hospital_unit_id, state_id (sem colunas em prescricoes).
      const criadoPor = await resolveProfissionalId(user?.id);
      const payload = {
        internacao_id: internacaoId,
        itens: items as any,
        assinatura_digital: digitalSignature as any,
        // 🔒 Status baseado na validação dos itens, não na assinatura digital.
        status: (() => {
          if (digitalSignature) return 'signed'; // legado — compatibilidade
          const activeItems = (items as any[]).filter(i => i.status === 'active');
          const allValidated = activeItems.length > 0 && activeItems.every(i => i.validated);
          return allValidated ? 'validated' : 'draft';
        })(),
        criado_por: criadoPor,
      };

      if (currentPrescriptionId) {
        // Update existing
        const { error } = await supabase
          .from('prescricoes')
          .update(payload)
          .eq('id', currentPrescriptionId);
        if (error) throw error;
        toast.success("Prescrição atualizada", { description: `${totalItems} itens registrados.` });
      } else {
        // Insert new
        const { data, error } = await supabase
          .from('prescricoes')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;
        if (data) setCurrentPrescriptionId(data.id);
        toast.success("Prescrição salva", { description: `${totalItems} itens registrados.` });
        void auditarGuiasAtm(items, data?.id ?? null);
      }
      if (currentPrescriptionId) void auditarGuiasAtm(items, currentPrescriptionId);
      fetchPrescriptions();
    } catch (err: any) {
      const detail = err?.message || err?.toString() || "Verifique sua conexão e tente novamente.";
      toast.error("Não foi possível salvar prescrição", {
        description: detail.length < 200 ? detail : "Falha no servidor. Verifique se há itens com campos obrigatórios em branco e tente novamente.",
        duration: 7000,
      });
    } finally {
      setSaving(false);
    }
  };

  // Nova prescrição (mantém identidade do paciente — apenas zera itens/assinatura/id)
  const resetPrescriptionForNewDay = useCallback(() => {
    setItems([]);
    setDigitalSignature(null);
    setCurrentPrescriptionId(null);
    setSelectedIds(new Set());
  }, [setItems]);

  const handleNewPrescription = () => {
    if (prescriptionLocked) {
      toast.error("Prescrição do dia já validada — não é possível abrir nova", {
        description: "O dia clínico encerra às 05h. Se estiver após esse horário, aguarde o corte automático ou use o botão de revalidação 05h para liberar a prescrição do novo dia.",
        duration: 7000,
      });
      return;
    }
    resetPrescriptionForNewDay();
  };

  const handleCopyPreviousFlow = useCallback(async () => {
    if (prescriptionLocked) {
      toast.error("Prescrição do dia já validada — não é possível copiar", {
        description: "Aguarde o corte das 05h ou use o botão de revalidação 05h para liberar o novo dia. A cópia da prescrição anterior ficará disponível após a liberação.",
        duration: 7000,
      });
      return;
    }
    if (!patient.name.trim()) {
      toast.error("Selecione um paciente antes de copiar a prescrição anterior");
      return;
    }
    resetPrescriptionForNewDay();
    await openRepeatDialog();
  }, [prescriptionLocked, patient.name, resetPrescriptionForNewDay, openRepeatDialog]);

  const [showPrintPortal, setShowPrintPortal] = useState(false);
  // Quando setado, PrintablePrescription imprime APENAS os itens cujo id está no set
  // (impressão parcial via "Imprimir selecionados" da barra de seleção em lote).
  const [printSelectionIds, setPrintSelectionIds] = useState<Set<string> | null>(null);
  const [printGuidesOpen, setPrintGuidesOpen] = useState(false);
  const [printPrescription, setPrintPrescription] = useState(true);
  const [printGuideAtm, setPrintGuideAtm] = useState(false);
  const [printGuidePsy, setPrintGuidePsy] = useState(false);

  const hasActiveAtb = items.some(i => i.status === 'active' && i.category === 'antimicrobial');
  // Guia de Psicotrópicos só dispara para itens controlled=true (catálogo). high_alert puro NÃO gera receita.
  const hasActivePsy = items.some(i => {
    if (i.status !== 'active') return false;
    // Catálogo regulatório (seed MAV/344) manda primeiro: cobre regras
    // institucionais como a Fenitoína, que o catálogo do banco não marca como controlada.
    if (findRegulatoryInfo(i.name)?.controlled) return true;
    const cat = findControlledCatalog?.(i.name);
    if (cat?.controlled) return true;
    // Fallback heurístico legado quando o item não está no catálogo
    return !cat && isPsychotropicMedication(i.name);
  });

  // Itens controlled sem tipo de notificação resolvido — bloqueiam impressão da guia
  const controlledWithoutType = items.filter(i => {
    if (i.status !== 'active') return false;
    const cat = findControlledCatalog?.(i.name);
    if (!cat?.controlled) return false;
    return !cat.notification_type;
  });

  //  BUGFIX (07/08/2026): gate de prontidão do cabeçalho impresso.
  //
  // O cabeçalho (nome, leito, prontuário, idade, peso, sexo, admissão,
  // nascimento, unidade, atendimento, alergias) é hidratado por buscas
  // assíncronas independentes que rodam em paralelo ao abrir a tela
  // (usePatientIdentifiers, fallback de patients, sincronização de peso).
  // Antes desta correção, o botão Imprimir não esperava nada — se disparado
  // antes de alguma dessas buscas terminar, o documento saía com o campo
  // daquela busca em branco. Reportado: sexo/nascimento ausentes ou
  // trocados, não reproduzível sob demanda — exatamente o padrão de uma
  // corrida entre fetch e impressão, não um bug determinístico de dado.
  //
  // Esta checagem NÃO dispara nenhuma busca nova — só lê sinais de
  // carregamento que essas buscas já expõem (loading do hook, refs/estado
  // dedicados). Para o caso comum (usuário já navegando na tela há alguns
  // segundos antes de clicar em Imprimir), tudo já terminou e a impressão
  // sai instantânea, sem nenhum atraso perceptível. Só nos casos raros
  // (clique muito rápido, rede lenta) é que há uma pausa curta — capada em
  // ~1.2s — antes de imprimir ou, se ainda não resolver, um aviso pedindo
  // para tentar de novo em vez de imprimir com dado incompleto.
  const isPatientHeaderReady = () =>
    !identifiersLoading &&
    fallbackDataReady &&
    // MIGRAÇÃO: peso deixou de sincronizar com o banco (sem coluna). O sinal de
    // "cadastro hidratado" passa a ser a leitura de alergias (pacientes.alergias).
    (allergiesHydratedRef.current || !allergiesPatientId);

  const waitForPatientHeaderReady = async (timeoutMs = 1200): Promise<boolean> => {
    if (isPatientHeaderReady()) return true;
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      await new Promise(r => setTimeout(r, 100));
      if (isPatientHeaderReady()) return true;
    }
    return false;
  };

  const doPrintPrescription = async () => {
    const headerReady = await waitForPatientHeaderReady();
    if (!headerReady) {
      toast.error("Dados do paciente ainda carregando", {
        description: "Aguarde um instante e tente imprimir novamente — isso evita imprimir com campos incompletos.",
      });
      return;
    }
    // Garante snapshot persistido ANTES da impressão (assinatura, validações, etc.)
    // FIX bug "PDF em branco": persistItems falhando silenciosamente abortava o print
    // sem o usuário entender; agora avisamos e seguimos imprimindo o snapshot em memória
    // (que é exatamente o que o usuário vê na tela).
    try {
      await persistItems(items);
    } catch (err: any) {
      console.warn('[Prescrição] persistItems falhou antes de imprimir — seguindo com snapshot em memória', err);
      toast.warning("Snapshot não persistido — imprimindo prescrição atual mesmo assim", {
        description: err?.message || "Reabra a prescrição depois para confirmar o salvamento.",
      });
    }
    setShowPrintPortal(true);
    // FIX bug "PDF em branco": mantém o portal montado DURANTE o diálogo de impressão
    // (alguns browsers serializam a página depois que o diálogo abre — se removermos o
    // portal cedo o "Salvar como PDF" captura DOM vazio). Só desmontamos no afterprint
    // (ou via fallback de segurança após 30s).
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      setShowPrintPortal(false);
      setPrintSelectionIds(null);
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(() => {
          window.print();
          // fallback caso afterprint não dispare (alguns browsers/iframes)
          setTimeout(cleanup, 30000);
        }, 500);
      });
    });
  };

  // === Impressão parcial — itens selecionados na barra de seleção em lote ===
  // Reaproveita o mesmo cabeçalho e layout do PDF, apenas filtra a lista.
  // Bypassa o fluxo de guias regulatórias (ATM/Psy) porque é uma reimpressão parcial.
  const printSelectedItems = useCallback(() => {
    if (selectedIds.size === 0) return;
    // Só faz sentido imprimir itens validados — bloqueia pendentes para evitar
    // impressão de prescrição não validada por engano.
    const selectedList = items.filter(i => selectedIds.has(i.id));
    const pendentes = selectedList.filter(i => i.status === 'active' && !isItemValidatedToday(i));
    if (pendentes.length > 0) {
      toast.error("Impressão bloqueada — há itens selecionados pendentes", {
        description: `${pendentes.length} ${pendentes.length === 1 ? 'item aguarda' : 'itens aguardam'} validação.`,
      });
      return;
    }
    setPrintSelectionIds(new Set(selectedIds));
    setShowPrintPortal(true);
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      setShowPrintPortal(false);
      setPrintSelectionIds(null);
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(() => {
          window.print();
          setTimeout(cleanup, 30000);
        }, 500);
      });
    });
  }, [selectedIds, items, isItemValidatedToday]);


  const handlePrint = () => {
    if (!hasActiveAtb && !hasActivePsy) {
      doPrintPrescription();
      return;
    }
    if (hasActivePsy && controlledWithoutType.length > 0) {
      toast.error("Defina o tipo de notificação dos medicamentos controlados antes de imprimir", {
        description: controlledWithoutType.map(i => i.name).join(', '),
      });
      return;
    }
    setPrintPrescription(true);
    setPrintGuideAtm(false);
    setPrintGuidePsy(false);
    setPrintGuidesOpen(true);
  };

  /**
   * `sel` explícito existe para a etapa pós-validação, que tem as próprias
   * caixas: setState é assíncrono, então ler o estado aqui logo após marcá-lo
   * pegaria o valor antigo. Sem argumento, cai no estado (diálogo de guias).
   */
  const executePrintSelection = (sel?: { prescription: boolean; atm: boolean; psy: boolean }) => {
    setPrintGuidesOpen(false);
    const querPrescricao = sel ? sel.prescription : printPrescription;
    const querAtm = sel ? sel.atm : printGuideAtm;
    const querPsy = sel ? sel.psy : printGuidePsy;
    const openPsy = () => { setPsychotropicFormMode('print_direct'); setPsychotropicFormOpen(true); };
    const afterPrintHandler = () => {
      window.removeEventListener('afterprint', afterPrintHandler);
      if (querAtm) setTimeout(() => setAntimicrobialGuideOpen(true), 200);
      if (querPsy) setTimeout(openPsy, querAtm ? 1000 : 200);
    };
    if (querPrescricao) {
      window.addEventListener('afterprint', afterPrintHandler);
      // Fallback caso o navegador não dispare afterprint
      setTimeout(() => {
        window.removeEventListener('afterprint', afterPrintHandler);
        if (querAtm && !antimicrobialGuideOpen) setAntimicrobialGuideOpen(true);
        if (querPsy && !psychotropicFormOpen) openPsy();
      }, 2500);
      doPrintPrescription();
    } else {
      if (querAtm) setTimeout(() => setAntimicrobialGuideOpen(true), 200);
      if (querPsy) setTimeout(openPsy, querAtm ? 1000 : 200);
    }
  };

  // Sign prescription
  const handleRequestSign = () => {
    if (!canPrescribe) { toast.error("Preencha o peso e as alergias antes de assinar"); return; }
    if (!patient.name.trim()) { toast.error("Preencha o nome do paciente antes de assinar"); return; }
    if (activeItemsCount === 0) { toast.error("Nenhum item ativo para assinar"); return; }
    setSignDialogOpen(true);
  };

  const confirmSign = useCallback(async (sig: DigitalSignature) => {
    // Se já existe assinatura prévia, esta é uma REASSINATURA → preserva versão anterior
    // imutável e cria nova versão com a assinatura do médico atual (parent_id encadeado).
    const isResign = !!digitalSignature;
    setDigitalSignature(sig);
    setSignDialogOpen(false);
    // Persistência IMEDIATA da assinatura — não pode ficar só em memória
    try {
      await persistItems(items, { sigOverride: sig, mode: isResign ? 'newVersion' : 'update' });
      toast.success(isResign ? "Prescrição reassinada digitalmente" : "Prescrição assinada digitalmente", {
        description: `Dr(a). ${sig.doctorName} — CRM ${sig.crm} — Hash: ${sig.hash}`,
        duration: 5000,
      });
    } catch {
      // persistItems já reportou o erro
    }
  }, [items, persistItems, digitalSignature]);

  // Salvar rascunho — preserva itens pendentes de validação (visível só p/ médico que salvou)
  const [savingDraft, setSavingDraft] = useState(false);
  const handleSaveDraft = useCallback(async () => {
    if (renewalPendingCount === 0) {
      toast.info("Nenhum item pendente de validação para salvar como rascunho");
      return;
    }
    if (!currentHospital || !currentState || !patient.name.trim()) {
      toast.error("Preencha o paciente antes de salvar rascunho");
      return;
    }
    setSavingDraft(true);
    try {
      // sigOverride=null força status='draft'; autoNewVersionIfSigned cria nova versão
      // draft sem rebaixar a assinada anterior, preservando auditoria.
      await persistItems(items, { sigOverride: null, autoNewVersionIfSigned: true });
      const savedAt = format(new Date(), "dd/MM/yyyy HH:mm:ss", { locale: ptBR });
      toast.success(`Rascunho salvo às ${savedAt}`, {
        description: `${renewalPendingCount} ${(renewalPendingCount) === 1 ? 'item' : 'itens'} ${(renewalPendingCount) === 1 ? 'pendente preservado' : 'pendentes preservados'}. Marcado com ponto cinza no calendário (some às 05h).`,
      });
    } catch {
      // persistItems já reportou erro
    } finally {
      setSavingDraft(false);
    }
  }, [items, persistItems, renewalPendingCount, currentHospital, currentState, patient.name]);

  // Renewal with dialog
  const handleRenew = () => {
    if (items.length === 0) { toast.error("Nenhum item para renovar"); return; }
    setRenewDialogOpen(true);
  };

  const confirmRenewal = useCallback(async (includeSuspended: boolean) => {
    const sourceItems = (includeSuspended ? items : items.filter(i => i.status === 'active'))
      // Itens NÃO renovam para o dia seguinte:
      //  • EXTRA — dose pontual, por definição não faz parte da rotina diária.
      //    Até 22/07/2026 isso vinha "de brinde" porque todo extra nascia com a
      //    flag 'ag'. Com a unificação (SN/ACM/AG viraram INTERVALO), o extra
      //    passou a herdar a posologia do catálogo (ex.: 6/6h) e deixou de ser
      //    filtrado — uma dose extra seria replicada como item FIXO no plantão
      //    seguinte, sem o médico ter prescrito. Agora a exclusão é pela
      //    NATUREZA do item (isExtra), não pelo texto da posologia. (23/07/2026.)
      //  • "Agora" — dose única / pontual (era a flag 'ag'); lê o intervalo, com
      //    fallback para a flag legada em prescrições antigas não normalizadas.
      //  • "Carro de Parada" (CP) — emergência, não faz parte da rotina diária
      .filter(i => !i.isExtra && !isNowInterval(i.posology) && !(i.flags as readonly string[]).includes('ag') && !i.flags.includes('cp'));
    const renewedItems: PrescriptionItem[] = sourceItems.map(item => ({
      ...item,
      id: crypto.randomUUID(),
      status: 'active' as const,
      suspensionReason: undefined,
      suspendedAt: undefined,
      // Nova prescrição = nova validação. Os outros 3 fluxos de cópia
      // (renovação automática de 05h, clonagem, template) já resetavam;
      // a renovação manual era a única que herdava validated:true de ontem
      // — o cutoff de plantão mitigava, mas a semântica deve ser idêntica.
      // Unificado 21/07/2026 (auditoria de consistência).
      validated: false,
      validatedAt: undefined,
      // Extra items with scheduled times become routine items on renewal
      isExtra: false,
    }));

    const tomorrow = format(addDays(new Date(), 1), "dd/MM/yyyy", { locale: ptBR });

    if (currentHospital && currentState && patient.name.trim() && internacaoId) {
      setSaving(true);
      try {
        // MIGRAÇÃO: prescriptions → prescricoes. items→itens,
        // digital_signature→assinatura_digital, version→versao,
        // parent_id→prescricao_pai_id, created_by→criado_por (profissional).
        // DEGRADADOS: patient_name, patient_registry_id, patient_data, department,
        // hospital_unit_id, state_id (sem colunas).
        const criadoPor = await resolveProfissionalId(user?.id);
        // Save current prescription first if it exists
        if (currentPrescriptionId) {
          const { error: erroGrav1 } = await supabase
            .from('prescricoes')
            .update({
              itens: items as any,
              assinatura_digital: digitalSignature as any,
              status: (() => {
                if (digitalSignature) return 'signed';
                const activeItems = (items as any[]).filter(i => i.status === 'active');
                const allValidated = activeItems.length > 0 && activeItems.every(i => i.validated);
                return allValidated ? 'validated' : 'draft';
              })(),
            })
            .eq('id', currentPrescriptionId);
          if (erroGrav1) throw erroGrav1;
        }

        // Get current version number
        let nextVersion = 1;
        if (currentPrescriptionId) {
          const { data: parentData } = await supabase
            .from('prescricoes')
            .select('versao')
            .eq('id', currentPrescriptionId)
            .single();
          nextVersion = ((parentData as any)?.versao || 1) + 1;
        }

        // Create new version (auto-saved)
        const { data: newData, error } = await supabase
          .from('prescricoes')
          .insert({
            internacao_id: internacaoId,
            itens: renewedItems as any,
            assinatura_digital: null,
            status: 'draft',
            versao: nextVersion,
            prescricao_pai_id: currentPrescriptionId || undefined,
            criado_por: criadoPor,
          })
          .select('id')
          .single();

        if (error) throw error;
        if (newData) {
          setCurrentPrescriptionId(newData.id);
          fetchVersionHistory(newData.id);
        }
        fetchPrescriptions();
        toast.success(`Prescrição renovada e salva para ${tomorrow} (v${nextVersion})`, {
          description: `${renewedItems.length} itens renovados${includeSuspended ? ' (incluindo suspensos reativados)' : ''}.`,
        });
      } catch (err: any) {
        toast.error("Não foi possível renovar prescrição", { description: err.message });
      } finally {
        setSaving(false);
      }
    } else {
      toast.success(`Prescrição renovada para ${tomorrow}`, {
        description: `${renewedItems.length} itens renovados${includeSuspended ? ' (incluindo suspensos reativados)' : ''}.`,
      });
    }

    setItemsRaw(renewedItems);
    setDigitalSignature(null);
    setRenewDialogOpen(false);
    setSelectedIds(new Set());
  }, [items, currentPrescriptionId, currentHospital, currentState, patient, digitalSignature, user, fetchPrescriptions, fetchVersionHistory]);

  const updatePatient = (field: keyof PatientHeader, value: string) => {
    setPatient((prev) => ({ ...prev, [field]: value }));
  };

  // ===== Sincroniza ALERGIAS com a Cockpit (patients.uti_allergies) — espelhamento bidirecional =====
  // Fonte única: patients.uti_allergies (lista, separada por \n). Aqui exibimos como string
  // com vírgulas para edição amigável e convertemos nos dois sentidos.
  const allergiesPatientId = searchParams.get('patientId');
  // Sinal REATIVO para o skeleton do cabecalho (o render so aparece quando
  // identidade + alergias carregaram; timeout de seguranca evita travar).
  const patientHeaderReady =
    (!identifiersLoading && (allergiesHydrated || !allergiesPatientId)) || headerLoadTimedOut;
  // CID-10 primário do paciente (puxado da admissão) — usado pelo receituário Portaria 344
  const { cidPrimary: admissionCidPrimary } = usePatientCid(allergiesPatientId);
  const lastSyncedAllergiesRef = useRef<string | null>(null); // formato canônico (\n)
  const allergiesHydratedRef = useRef(false);
  // MIGRAÇÃO: alergias moram em pacientes.alergias (não patients.uti_allergies).
  // allergiesPatientId é o id da INTERNAÇÃO; precisamos do paciente_id para
  // ler/gravar/assinar realtime no cadastro. Resolvido uma vez na hidratação.
  const allergiesPacienteIdRef = useRef<string | null>(null);

  // Conversões canônico (\n) ↔ display (", ")
  const canonicalToDisplay = (raw: string | null | undefined) =>
    (raw ?? '')
      .toString()
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean)
      .join(', ');
  const displayToCanonical = (val: string) =>
    val
      .split(/[,\n;]/)
      .map(s => s.trim())
      .filter(Boolean)
      .join('\n');

  // 1) Hidratação inicial + realtime: DB → estado local.
  //    Aceita o remoto sempre que ele divergir do último valor que nós mesmos sincronizamos
  //    (ou seja, é uma alteração feita na Cockpit / outro módulo).
  useEffect(() => {
    if (!allergiesPatientId) return;
    let cancelled = false;
    const applyRemote = (raw: string | null | undefined) => {
      if (cancelled) return;
      const remoteCanonical = (raw ?? '').toString();
      // Se o remoto é exatamente o que acabamos de gravar, ignora (evita loop).
      if (allergiesHydratedRef.current && remoteCanonical === (lastSyncedAllergiesRef.current ?? '')) return;
      lastSyncedAllergiesRef.current = remoteCanonical;
      allergiesHydratedRef.current = true;
      setAllergiesHydrated(true);
      const display = canonicalToDisplay(remoteCanonical);
      setPatient(prev => (prev.allergies === display ? prev : { ...prev, allergies: display }));
    };

    let channel: ReturnType<typeof supabase.channel> | null = null;
    (async () => {
      // MIGRAÇÃO: patients.uti_allergies → pacientes.alergias, via internacao_id → paciente_id.
      const { data, error } = await supabase
        .from('internacoes')
        .select('paciente_id, paciente:pacientes(alergias)')
        .eq('id', allergiesPatientId)
        .maybeSingle();
      if (cancelled) return;
      if (!error && data) {
        allergiesPacienteIdRef.current = (data as any).paciente_id ?? null;
        applyRemote((data as any)?.paciente?.alergias as string | null);
      } else {
        allergiesHydratedRef.current = true; setAllergiesHydrated(true); // libera write mesmo sem registro inicial
      }
      // Realtime na tabela de cadastro (pacientes), filtrada pelo paciente_id resolvido.
      if (allergiesPacienteIdRef.current) {
        channel = supabase
          .channel(`prescricao-allergies-${allergiesPacienteIdRef.current}-${Math.random().toString(36).slice(2, 8)}`)
          .on('postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'pacientes', filter: `id=eq.${allergiesPacienteIdRef.current}` },
            (payload) => applyRemote((payload.new as any)?.alergias))
          .subscribe();
      }
    })();
    return () => { cancelled = true; if (channel) supabase.removeChannel(channel); };
  }, [allergiesPatientId]);

  // 2) Persistência local → DB (debounced 500ms). Converte para formato canônico.
  useEffect(() => {
    if (!allergiesPatientId || !allergiesHydratedRef.current) return;
    const nextCanonical = displayToCanonical(patient.allergies ?? '');
    if (nextCanonical === (lastSyncedAllergiesRef.current ?? '')) return;
    const handle = setTimeout(async () => {
      const pacienteId = allergiesPacienteIdRef.current;
      if (!pacienteId) return; // sem paciente_id resolvido, nada a gravar
      // MIGRAÇÃO: grava em pacientes.alergias (não patients.uti_allergies).
      const { error } = await supabase
        .from('pacientes')
        .update({ alergias: nextCanonical || null })
        .eq('id', pacienteId);
      if (!error) {
        lastSyncedAllergiesRef.current = nextCanonical;
      } else {
        console.error('Falha ao sincronizar alergias com o cadastro:', error);
        toast.error('Não foi possível sincronizar alergias', { description: error.message });
      }
    }, 500);
    return () => clearTimeout(handle);
  }, [patient.allergies, allergiesPatientId]);

  // ===== PESO (kg) — persiste em internacoes.peso_kg =====
  // MIGRAÇÃO: patients.uti_weight_kg morreu no schema novo. O peso do paciente passa
  // a viver em internacoes.peso_kg (peso desta internacao; patient.id == internacoes.id).
  // Se a coluna ainda NAO existir no banco (ALTER TABLE pendente), o hidrate detecta o
  // erro e a persistencia fica DESLIGADA em silencio — o peso degrada para estado local
  // (comportamento anterior), sem spam de erro. Assim que a coluna e aplicada, persiste.
  const weightHydratedRef = useRef(false);
  const weightPersistRef = useRef(false); // true so quando internacoes.peso_kg existe
  const lastSyncedWeightRef = useRef<string>('');
  // UX "salvo e fechado apos o primeiro preenchimento": com peso preenchido e fora de
  // edicao, mostra um display read-only ("72 kg") com lapis; sem valor ou editando,
  // mostra o input.
  const [editingWeight, setEditingWeight] = useState(false);

  // Hipoteses diagnosticas + CID do cabecalho (mesma fonte do round: evolucao
  // mais recente que as tenha; reserva internacoes.hipotese_diagnostica).
  // Estado derivado do banco: nasce com o gatilho de atualizacao (realtime em
  // evolucoes e internacoes desta internacao) para nao ficar desatualizado.
  const [diagnosticoCab, setDiagnosticoCab] = useState<DiagnosticoCabecalho>(DIAGNOSTICO_VAZIO);
  useEffect(() => {
    setDiagnosticoCab(DIAGNOSTICO_VAZIO);
    if (!internacaoId) return;
    let cancelled = false;
    const load = () => {
      fetchDiagnosticoCabecalho(internacaoId).then((d) => { if (!cancelled) setDiagnosticoCab(d); });
    };
    load();
    const channel = supabase
      .channel(`prescricao-diagnostico-${internacaoId}-${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "evolucoes", filter: `internacao_id=eq.${internacaoId}` }, load)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "internacoes", filter: `id=eq.${internacaoId}` }, load)
      .subscribe();
    return () => { cancelled = true; supabase.removeChannel(channel); };
  }, [internacaoId]);
  const hipotesesLinha = linhaHipoteses(diagnosticoCab);
  const antecedentesLinha = linhaAntecedentes(diagnosticoCab);
  const patientParaImpressao = useMemo<PatientHeader>(
    () => ({ ...patient, diagnosisCid: diagnosticoCab.cid, diagnosisHypotheses: hipotesesLinha, diagnosisAntecedentes: antecedentesLinha }),
    [patient, diagnosticoCab.cid, hipotesesLinha, antecedentesLinha],
  );

  // 1) Hidrata o peso da internacao (e habilita a persistencia se a coluna existir).
  useEffect(() => {
    weightHydratedRef.current = false;
    weightPersistRef.current = false;
    lastSyncedWeightRef.current = '';
    if (!internacaoId) { weightHydratedRef.current = true; return; }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from('internacoes')
        .select('peso_kg')
        .eq('id', internacaoId)
        .maybeSingle();
      if (cancelled) return;
      if (!error) {
        weightPersistRef.current = true; // coluna existe → pode gravar
        const pesoDb = data?.peso_kg;
        if (pesoDb != null) {
          lastSyncedWeightRef.current = String(pesoDb);
          const label = String(pesoDb).replace('.', ',');
          setPatient(prev => (prev.weight?.trim() ? prev : { ...prev, weight: label }));
        }
      }
      // error → coluna ausente (ALTER pendente): persistencia desligada, degrada local.
      weightHydratedRef.current = true;
    })();
    return () => { cancelled = true; };
  }, [internacaoId]);

  // 2) Persiste o peso (debounced 500ms). So grava numero valido; so quando a coluna
  //    existe (weightPersistRef). Silencioso em erro para nao poluir a tela.
  useEffect(() => {
    if (!internacaoId || !weightHydratedRef.current || !weightPersistRef.current) return;
    const raw = (patient.weight ?? '').trim().replace(',', '.');
    if (raw !== '' && !Number.isFinite(Number(raw))) return; // valor invalido: nao grava
    const canonical = raw === '' ? '' : String(Number(raw));
    if (canonical === lastSyncedWeightRef.current) return;
    const handle = setTimeout(async () => {
      const { error } = await supabase
        .from('internacoes')
        // Peso digitado na prescricao: registra o momento; a origem fica desconhecida
        // (null) porque aqui nao se informa se foi aferido/estimado/referido — evita
        // herdar a origem de um peso anterior que nao e mais o vigente.
        .update(canonical === ''
          ? { peso_kg: null, peso_origem: null, peso_aferido_em: null }
          : { peso_kg: Number(canonical), peso_origem: null, peso_aferido_em: new Date().toISOString() })
        .eq('id', internacaoId);
      if (!error) lastSyncedWeightRef.current = canonical;
      else console.error('Peso nao sincronizado (internacoes.peso_kg):', error.message);
    }, 500);
    return () => clearTimeout(handle);
  }, [patient.weight, internacaoId]);


  const isSimpleCategory = (cat: PrescriptionCategory) => ['care'].includes(cat);
  const canPrescribe = patient.weight.trim() !== '' && patient.allergies.trim() !== '';

  // Selection helpers for current tab
  const currentCatItems = itemsByCategory[activeTab];
  const selectedInCurrentTab = currentCatItems.filter(i => selectedIds.has(i.id)).length;
  const allSelectedInTab = currentCatItems.length > 0 && selectedInCurrentTab === currentCatItems.length;

  // Show loading animation while contexts are resolving
  const isReady = !!currentHospital && !!currentState && patient.name !== '';

  // Rules of Hooks: cockpitPatient (useMemo) e usePageReady PRECISAM vir ANTES de
  // qualquer early return. Antes ficavam depois do `if (!isReady) return` abaixo —
  // quando isReady ia de false->true (paciente/contexto resolvendo async), a
  // contagem de hooks do componente aumentava e o React lancava o erro #310
  // ("Rendered more hooks than during the previous render"), caindo na
  // ErrorBoundary ("Recarregar / Limpar dados locais"). Movidos para ca.
  const cockpitPatient: Patient = useMemo(() => ({
    id: searchParams.get('patientId') || 'prescricao-stub',
    bedNumber: patient.bed,
    name: patient.name,
    age: typeof patient.age === 'string' ? patient.age.replace(/\s*anos?$/i, '') : patient.age,
    sector: (initialPatientSector as Patient['sector']) || 'outside',
    diagnoses: diagnosticoCab.hipoteses,
    medicalHistory: [],
    relevantExams: [],
    pendencies: [],
    schedule: [],
    admissionHistory: '',
    admissionDate: patient.admissionDate,
    utiAllergies: (patient.allergies ?? '')
      .split(/[,\n;]/)
      .map(s => s.trim())
      .filter(Boolean),
    clinicalStatus: 'regular',
    // Tarja de sinalizacao (transferencia) deriva SO de admissionStatus. O
    // cockpit e montado a mao aqui (sem spread de livePatient), entao o campo
    // sumia e a tarja nao aparecia na Prescricao. livePatientForBed ja e chaveado
    // pelo patientId da URL (=internacao) e traz o admissionStatus derivado.
    admissionStatus: livePatientForBed?.admissionStatus,
  }), [patient, searchParams, initialPatientSector, livePatientForBed, diagnosticoCab.hipoteses]);

  const pageReady = usePageReady({ loading: authLoading });

  if (!isReady) {
    return (
      <div className="max-w-6xl mx-auto p-4 sm:p-6 flex flex-col items-center justify-center min-h-[60vh] animate-fade-in">
        <div className="flex flex-col items-center gap-6">
          <div className="animate-pulse">
            <ArsenMark size={56} className="text-primary" />
          </div>
          <div className="flex flex-col items-center gap-2">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span className="text-sm font-medium">Carregando prescrição...</span>
            </div>
            {patient.name && (
              <p className="text-xs text-muted-foreground/70">
                Paciente: {patient.name} — Leito {patient.bed}
              </p>
            )}
          </div>
          <div className="w-40 h-1 rounded-full bg-muted overflow-hidden">
            <div className="h-full bg-primary/60 rounded-full animate-[loading_1.5s_ease-in-out_infinite]"
              style={{
                animation: 'loading 1.5s ease-in-out infinite',
              }}
            />
          </div>
        </div>
        <style>{`
          @keyframes loading {
            0% { width: 0%; margin-left: 0; }
            50% { width: 60%; margin-left: 20%; }
            100% { width: 0%; margin-left: 100%; }
          }
        `}</style>
      </div>
    );
  }

  if (!pageReady) {
    return <PageLoader message="Carregando prescrição" subMessage={patient?.name || undefined} />;
  }

  /**
   * Guia ATM (reimpressao, consolidada e atualizada): cada ATB usa o snapshot
   * da guia (que "Atualizar" mantem em dia); item legado sem snapshot e
   * reconstruido do estado atual.
   */
  const imprimirGuiasAtm = async (its: AtmStatusItem[], modo: { updated?: boolean; manualSignature?: boolean } = {}) => {
    const { printAtmGuide } = await import("@/lib/printAtmGuide");
    // doctorName: na reimpressao, prioriza a assinatura digital (medico que
    // validou). Na guia ATUALIZADA, quem assina e o medico logado, que fez a
    // atualizacao. Fallbacks: perfil do medico logado, depois user_metadata.
    const doctorName = (modo.updated ? currentDoctor.fullName : (digitalSignature?.doctorName || currentDoctor.fullName))
      || user?.user_metadata?.full_name
      || user?.email
      || '';
    const doctorCrm = (modo.updated ? currentDoctor.crm : (digitalSignature?.crm || currentDoctor.crm)) || '';
    await printAtmGuide({
      patient: { ...patient, patientId: searchParams.get('patientId') },
      entries: its.map((it): AtmPrintEntry => it.atbGuideSnapshot ?? ({
        medication: it.name,
        presentation: it.presentation,
        dose: buildSolutoTokenLabeled(it) || it.dose || '',
        route: it.route,
        posology: it.posology,
        startDate: it.atbStartDate,
        plannedDuration: it.atbPlannedDays,
        infectionSite: it.atbInfectionSite,
        justification: it.atbJustification,
        cultureCollected: it.atbCultureCollected,
        cultureResult: it.atbCultureResult,
      })),
      doctorName,
      doctorCrm,
      hospitalName: currentHospital?.name,
      reprint: true,
      updated: !!modo.updated,
      manualSignature: !!modo.manualSignature,
    });
  };

  return (
    <div className="animate-fade-in">
      <ClinicalHeader moduleLabel="Prescrição Médica" sticky />
      <div className="flex print:block">
        <div className="flex-1 min-w-0 p-3 sm:p-6 space-y-4 sm:space-y-4">
        <SapsPendingAlert
          patientId={urlPatientId}
          patientName={patient.name}
          patientBed={patient.bed}
          patientSector={initialPatientSector}
        />
      {/* Print styles — hide everything except portal */}
      <style dangerouslySetInnerHTML={{ __html: PRESCRIPTION_PRINT_CSS }} />

      {/* Banner didático — peso e alergias obrigatórios para liberar a prescrição */}
      {(!patient.weight.trim() || !patient.allergies.trim()) && (
        <div className="print:hidden mb-2 flex items-start gap-2 rounded-lg border border-warning-border/70 bg-warning-soft/80 px-3 py-2 text-warning-on-soft">
          <AlertTriangle className="h-4 w-4 mt-1 shrink-0" />
          <div className="text-xs leading-snug">
            <strong className="font-medium">PESO e ALERGIAS</strong> são obrigatórios para liberar o ato de prescrição (validar, assinar ou imprimir).{' '}
            <span className="opacity-80">
              Falta: {!patient.weight.trim() && !patient.allergies.trim() ? 'peso e alergias' : !patient.weight.trim() ? 'peso' : 'alergias'}.
            </span>
          </div>
        </div>
      )}

      {/* Faixa unica de estado da prescricao validada (substitui o strip "Validadas hoje" e o
          ribbon informativo). Assinatura legal e manual (carimbo + caneta no PDF impresso).
          Com tudo validado, a inclusao de itens fica travada ate "Adicionar itens". */}
      {(() => {
        const dayStart = getClinicalDayWindowSP().start.getTime();
        const todays = savedPrescriptions.filter(
          p => p.isValidated && new Date(p.created_at).getTime() >= dayStart,
        );
        const latest = todays[0]; // savedPrescriptions vem ordenado por criado_em desc
        const viewingOlder = !!latest && !!currentPrescriptionId && latest.id !== currentPrescriptionId;
        const fmtHm = (iso: string) => {
          try { return format(new Date(iso), "HH:mm", { locale: ptBR }); } catch { return ""; }
        };
        if (addingItems) {
          const pending = items.filter(i => i.status === 'active' && !isItemValidatedToday(i)).length;
          return (
            <div className="print:hidden mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-warning-on-soft">
              <Plus className="h-4 w-4 shrink-0" />
              <div className="text-xs leading-snug min-w-0 flex-1">
                <strong className="font-medium">ADICIONANDO ITENS À PRESCRIÇÃO</strong>
                {". "}
                <span className="opacity-80">
                  {pending > 0
                    ? `${pending} ${pending === 1 ? 'item pendente' : 'itens pendentes'} — valide para concluir (ou remova o item para desistir).`
                    : 'Itens novos entram pendentes e precisam ser validados. Itens já validados não são alterados.'}
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                disabled={pending > 0}
                title={pending > 0 ? "Há itens pendentes: valide ou remova antes de cancelar" : "Voltar ao estado travado"}
                onClick={() => setAddingItems(false)}
              >
                Cancelar
              </Button>
            </div>
          );
        }
        if (!allItemsValidated) return null;
        const validatedTimes = items
          .filter(i => i.status === 'active' && i.validatedAt)
          .map(i => new Date(i.validatedAt as string).getTime())
          .filter(t => !Number.isNaN(t));
        const hm = validatedTimes.length > 0
          ? fmtHm(new Date(Math.max(...validatedTimes)).toISOString())
          : (latest ? fmtHm(latest.created_at) : "");
        return (
          <div className="print:hidden mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-released-border/70 bg-released-soft/80 px-3 py-2 text-released-on-soft">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <div className="text-xs leading-snug min-w-0 flex items-center gap-2">
              <strong className="font-medium">
                {viewingOlder ? 'VERSÃO ANTERIOR VALIDADA' : 'PRESCRIÇÃO VALIDADA HOJE'}
              </strong>
              {hm && <span className="font-mono opacity-70">{hm}</span>}
              <span className="inline-flex items-center gap-1 opacity-70">
                <Lock className="h-3 w-3" />
                edição bloqueada
              </span>
            </div>
            <div className="ml-auto flex items-center gap-2">
              {todays.length > 1 && (
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" size="sm" className="h-7 text-xs gap-1 border-released-border/70 bg-card/80">
                      Versões ({todays.length}) <ChevronDown className="h-3 w-3" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-60 p-1">
                    {todays.map(p => {
                      const isCurrent = currentPrescriptionId === p.id;
                      return (
                        <div key={p.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-accent">
                          <Badge className="text-xs h-4 px-2 bg-released hover:bg-released shrink-0">v{p.version}</Badge>
                          <span className="font-mono text-muted-foreground shrink-0">{fmtHm(p.created_at)}</span>
                          {isCurrent ? (
                            <Badge variant="secondary" className="text-xs h-4 px-2 ml-auto">Atual</Badge>
                          ) : (
                            <button
                              type="button"
                              onClick={() => loadPrescription(p.id)}
                              className="ml-auto px-2 py-0.5 rounded-md border border-released-border/70 font-medium text-released-on-soft hover:bg-released-soft/60"
                            >
                              Abrir
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </PopoverContent>
                </Popover>
              )}
              {viewingOlder ? (
                <Button
                  size="sm"
                  className="h-7 text-xs gap-1 bg-released hover:bg-released text-white"
                  onClick={() => loadPrescription(latest.id)}
                >
                  Ir para a mais recente
                </Button>
              ) : (
                <Button
                  size="sm"
                  className="h-7 text-xs gap-1 bg-released hover:bg-released text-white"
                  onClick={() => {
                    if (!canPrescribe) { toast.error("Preencha o peso e as alergias antes de prescrever"); return; }
                    setAddingItems(true);
                  }}
                >
                  <CopyPlus className="h-3.5 w-3.5" /> Adicionar itens
                </Button>
              )}
            </div>
          </div>
        );
      })()}

      {/* ===== UNIFIED HEADER — title + context (peso/alergias/data/templates) + actions ===== */}
      <div className="print:hidden rounded-lg border border-border bg-card/60 shadow-[0_4px_18px_-8px_hsl(var(--primary)/0.18),0_1px_2px_-1px_hsl(var(--foreground)/0.06)] hover:shadow-[0_6px_24px_-8px_hsl(var(--primary)/0.22),0_1px_2px_-1px_hsl(var(--foreground)/0.08)] transition-shadow-sm duration-300">
        {/* Row 0 — Paciente em destaque (esq) · Título do módulo (dir) */}
        {/* Sub-cabecalho padrao de identidade (componente compartilhado). */}
        <PatientIdentityBar
          patientId={urlPatientIdForRecord}
          className="px-3 pt-3 pb-2"
          rightSlot={
            <p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground leading-tight">
              PRESCRIÇÃO
            </p>
          }
        />

        {/* Skeleton do cabecalho clinico ate os dados (peso/alergias/identidade)
            estarem prontos — evita o load parcial (sensacao de travado). */}
        {!patientHeaderReady && (
          <div className="flex items-center gap-2 flex-wrap px-2 sm:px-3 py-2 sm:border-t sm:border-border/40 animate-pulse">
            <div className="h-7 w-24 rounded-md bg-muted/60" />
            <div className="h-7 w-40 rounded-md bg-muted/60" />
            <div className="h-7 w-16 rounded-md bg-muted/60" />
            <span className="text-xs text-muted-foreground">Carregando dados do paciente…</span>
          </div>
        )}
        {/* Row 1 — Clinical context (peso, alergias, calendário, dose/kg, templates). A tecla ? abre os atalhos. */}
        <div className={cn("flex items-center gap-2 flex-wrap px-2 sm:px-3 py-2 sm:border-t sm:border-border/40", !patientHeaderReady && "hidden")}>
          {/* Peso + Alergias numa unica linha-grupo: ambos esticam a mesma altura
              (que cresce se as alergias quebrarem de linha) e encolhem juntos. */}
          <div className="flex items-stretch gap-2 min-w-0 max-w-full">
          {/* Peso — rotulo e valor numa UNIDADE unica (o numero faz parte da
              marcacao do peso, "abraçado" pelo mesmo contorno). */}
          <div className={cn(
            CONTEXT_CHIP,
            // Acompanha a altura do grupo de Alergias (que pode crescer com varias alergias).
            "h-auto min-h-7",
            !patient.weight.trim() && "border-warning/60 bg-warning-soft/30",
          )}>
            <span className="text-muted-foreground whitespace-nowrap">Peso</span>
            {patient.weight.trim() && !editingWeight ? (
              // Salvo e fechado: display read-only com lapis para reeditar.
              <button
                type="button"
                onClick={() => setEditingWeight(true)}
                title="Peso salvo. Clique para editar."
                className="inline-flex items-center gap-1 font-medium text-foreground hover:opacity-80"
              >
                <span className="tabular-nums">{patient.weight}</span>
                <span className="text-muted-foreground">kg</span>
                <Pencil className="h-3 w-3 text-muted-foreground" />
              </button>
            ) : (
              <>
                <Input
                  value={patient.weight}
                  // Ao comecar a digitar com o campo vazio, entra em modo edicao —
                  // senao, ao 1o digito o peso vira nao-vazio, a condicao flipa para
                  // o display read-only e o input "fecha sozinho". Fecha so no
                  // blur/Enter (salvo e fechado).
                  onChange={(e) => { if (!editingWeight) setEditingWeight(true); updatePatient("weight", e.target.value); }}
                  onBlur={() => { if (patient.weight.trim()) setEditingWeight(false); }}
                  onKeyDown={(e) => { if (e.key === "Enter" && patient.weight.trim()) { e.preventDefault(); (e.target as HTMLInputElement).blur(); setEditingWeight(false); } }}
                  autoFocus={editingWeight}
                  placeholder="72"
                  className="h-5 w-10 border-0 bg-transparent p-0 text-xs font-medium tabular-nums shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                />
                <span className="text-muted-foreground">kg</span>
              </>
            )}
          </div>
          {(() => {
            const isNDAM = isSemAlergia(patient.allergies);
            // Rotulo CONECTADO ao campo (grupo unico): o rotulo encosta no valor
            // que ele descreve, sem folga, formando uma so informacao.
            return (
              <div className="inline-flex items-stretch min-w-0">
                <span className={cn(CONTEXT_CHIP, "h-auto min-h-7 rounded-r-none border-r-0 whitespace-nowrap")}>
                  {isNDAM ? (
                    <ShieldCheck className="h-3 w-3 text-released-on-soft" />
                  ) : (
                    <AlertTriangle className="h-3 w-3 text-destructive" />
                  )}
                  Alergias
                </span>
                <AllergiesChipInput
                  value={patient.allergies}
                  onChange={(next) => updatePatient("allergies", next)}
                  className="rounded-l-none max-w-full"
                />
              </div>
            );
          })()}
          </div>
          {(!patient.weight.trim() || !patient.allergies.trim()) && (
            <span className="inline-flex items-center gap-1 text-xs text-warning-on-soft font-medium">
              <AlertTriangle className="h-3 w-3" />
              Preencha {!patient.weight.trim() && !patient.allergies.trim() ? 'peso e alergias' : !patient.weight.trim() ? 'o peso' : 'as alergias'}
            </span>
          )}

          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={fetchPrescriptions} disabled={loadingList} className="h-7 text-xs gap-1 px-2">
              <RefreshCw className={cn("h-3 w-3", loadingList && "animate-spin")} /> Atualizar
            </Button>
          </div>
        </div>

        {/* Row 1b — CID + hipoteses diagnosticas (mesma fonte e formato do round;
            atualiza sozinho quando uma evolucao e salva). Somente leitura: o
            diagnostico se edita na evolucao. */}
        {patientHeaderReady && (
          <div className="flex items-start gap-2 flex-wrap px-2 sm:px-3 pb-2 text-xs">
            <span className="font-medium text-muted-foreground whitespace-nowrap pt-0.5">Hipóteses diagnósticas</span>
            {diagnosticoCab.cid && (
              <span className="rounded border border-border bg-muted/40 px-1.5 py-0.5 font-mono text-[11px]">CID {diagnosticoCab.cid}</span>
            )}
            {hipotesesLinha ? (
              <span className="min-w-0 flex-1 pt-0.5 text-foreground">{hipotesesLinha}</span>
            ) : (
              <span className="pt-0.5 italic text-muted-foreground">Nenhuma registrada na evolução</span>
            )}
          </div>
        )}
        {/* Row 1c — Antecedentes / comorbidades: mesma fonte (campo antecedentes da evolucao mais recente). */}
        {patientHeaderReady && (
          <div className="flex items-start gap-2 flex-wrap px-2 sm:px-3 pb-2 text-xs">
            <span className="font-medium text-muted-foreground whitespace-nowrap pt-0.5">Antecedentes</span>
            {antecedentesLinha ? (
              <span className="min-w-0 flex-1 pt-0.5 text-foreground">{antecedentesLinha}</span>
            ) : (
              <span className="pt-0.5 italic text-muted-foreground">Nenhum registrado na evolução</span>
            )}
          </div>
        )}

        {/* Row 2 — Prescription actions (Nova, Extra, Interações, ATM, TEV | Compacto). Validar e Imprimir ficam so no fim da pagina. */}
        <div className="flex items-center gap-1 flex-wrap px-3 py-2 border-t border-border bg-muted/40 rounded-b-lg">

          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (prescriptionLocked) {
                      toast.error("Prescrição validada hoje", {
                        description: "Não é possível iniciar uma nova enquanto houver prescrição validada do dia. Use revalidação após o corte 05h.",
                      });
                      return;
                    }
                    setNewRxChoiceOpen(true);
                  }}
                  disabled={prescriptionLocked}
                  className="gap-1 text-[11px] text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors h-7 px-2 disabled:opacity-50"
                >
                  <Plus className="h-[9px] w-[9px]" /> Nova
                </Button>
              </span>
            </TooltipTrigger>
            {prescriptionLocked && (
              <TooltipContent side="bottom" className="text-xs max-w-[220px]">
                Bloqueado: já existe prescrição validada hoje. Aguarde corte 05h ou use renovação.
              </TooltipContent>
            )}
          </Tooltip>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (!guardAdd()) return;
              if (!canPrescribe) { toast.error("Preencha o peso e as alergias antes de prescrever"); return; }
              setExtraChooserOpen(true);
            }}
            className="gap-1 text-[11px] text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors h-7 px-2"
          >
            <Syringe className="h-[9px] w-[9px]" /> Extra
          </Button>
          <span className="h-5 w-px bg-border/60 mx-1" />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const activeMeds = items.filter(i => i.status === 'active' && !['nutrition', 'care'].includes(i.category));
              if (activeMeds.length < 2) {
                toast.error("Mínimo de 2 medicamentos ativos para verificar interações");
                return;
              }
              setInteractionDialogOpen(true);
            }}
            className="gap-1 text-[11px] text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors h-7 px-2"
          >
            <Zap className="h-[9px] w-[9px]" /> Interações
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setTevProtocolOpen(true)} className="gap-1 text-[11px] text-muted-foreground hover:text-foreground h-7 px-2">
            <Droplets className="h-[9px] w-[9px]" /> TEV
          </Button>
          <span className="h-5 w-px bg-border/60 mx-1" />
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-1 text-[11px] text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors h-7 px-2">
                <CalendarDays className="h-[9px] w-[9px]" />
                {historyDate ? format(historyDate, "dd/MM/yyyy") : "Calendário"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[320px] p-0" align="end">
              <Calendar
                mode="single"
                selected={historyDate}
                onSelect={(d) => { setHistoryDate(d); }}
                locale={ptBR}
                initialFocus
                className="pointer-events-auto"
                modifiers={{
                  hasPrescription: (date) => prescriptionDateKeys.has(format(date, 'yyyy-MM-dd')),
                  hasDraft: (date) => {
                    const key = format(date, 'yyyy-MM-dd');
                    // Ponto cinza só quando NÃO existir validada nesse mesmo dia
                    return draftDateKeys.has(key) && !prescriptionDateKeys.has(key);
                  },
                }}
                modifiersClassNames={{
                  hasPrescription:
                    "relative after:content-[''] after:absolute after:bottom-1 after:left-1/2 after:-translate-x-1/2 after:h-1 after:w-1 after:rounded-full after:bg-primary",
                  hasDraft:
                    "relative after:content-[''] after:absolute after:bottom-1 after:left-1/2 after:-translate-x-1/2 after:h-1 after:w-1 after:rounded-full after:bg-muted-foreground/60",
                }}
              />
              <div className="px-3 pb-2 -mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-primary" />
                  Validada
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-muted-foreground/60" />
                  Rascunho (some às 05h)
                </span>
              </div>
              {historyDate && (
                <div className="p-2 border-t">
                  <Button variant="ghost" size="sm" className="w-full text-xs" onClick={() => setHistoryDate(undefined)}>
                    Limpar filtro
                  </Button>
                </div>
              )}
              <div className="border-t p-2 max-h-64 overflow-y-auto">
                <div className="flex items-center justify-between mb-2 px-1">
                  <h3 className="text-xs font-medium text-muted-foreground tracking-wider uppercase">
                    Prescrições anteriores
                  </h3>
                  <span className="text-xs text-muted-foreground">{savedPrescriptions.length}</span>
                </div>
                {savedPrescriptions.length > 0 ? (
                  <div className="space-y-1">
                    {savedPrescriptions.map(p => (
                      <div
                        key={p.id}
                        className={cn(
                          "w-full flex items-center gap-1 px-2 py-2 rounded-md border text-xs transition-colors",
                          currentPrescriptionId === p.id ? "border-primary bg-primary/5" : "border-border hover:bg-accent/50"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewPrescription(p)}
                          className="flex-1 text-left min-w-0"
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            {p.isValidated ? (
                              <Badge variant="default" className="text-xs h-4 px-2 bg-released hover:bg-released">
                                Oficial validada
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-xs h-4 px-2 border-warning text-warning-on-soft">
                                Rascunho
                              </Badge>
                            )}
                            <span className="text-xs text-muted-foreground">v{p.version}</span>
                            <span className="text-xs text-muted-foreground ml-auto">{format(new Date(p.created_at), "dd/MM HH:mm", { locale: ptBR })}</span>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setPreviewPrescription(p); }}
                          className="shrink-0 p-1 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                          title="Visualizar prescrição"
                          aria-label="Visualizar prescrição"
                        >
                          <Eye className="h-3 w-3" />
                        </button>
                        {!p.isValidated && (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setDraftToDelete(p); setDraftDeleteReason(""); }}
                            className="shrink-0 p-1 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                            title="Excluir rascunho"
                            aria-label="Excluir rascunho"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : historyDate && prescriptionDateKeys.size > 0 ? (
                  <div className="px-1 py-2 space-y-2">
                    <p className="text-xs text-warning-on-soft font-medium">
                      Nenhuma prescrição nesta data.
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Existem prescrições deste paciente em {prescriptionDateKeys.size} {prescriptionDateKeys.size === 1 ? 'outra data' : 'outras datas'} (marcadas no calendário com ●).
                    </p>
                    <Button variant="outline" size="sm" className="w-full h-7 text-xs mt-1" onClick={() => setHistoryDate(undefined)}>
                      Limpar filtro e ver todas
                    </Button>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground italic px-1 py-2">Nenhuma prescrição encontrada{historyDate ? ' nesta data' : ''}.</p>
                )}
              </div>
            </PopoverContent>
          </Popover>
          {historyDate && savedPrescriptions.length === 0 && prescriptionDateKeys.size > 0 && (
            <button
              type="button"
              onClick={() => setHistoryDate(undefined)}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-warning-border bg-warning-soft text-xs font-medium text-warning-on-soft hover:bg-warning-soft transition-colors"
              title="Existem prescrições em outras datas — clique para limpar o filtro"
            >
              <AlertTriangle className="h-3 w-3" />
              Filtro oculta {prescriptionDateKeys.size} {prescriptionDateKeys.size === 1 ? 'data' : 'datas'} — limpar
            </button>
          )}
          <span className="h-5 w-px bg-border/60 mx-1" />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { setDoseCalcInitialMed(undefined); setDoseCalcOpen(true); }}
            className="gap-1 text-[11px] text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors h-7 px-2"
            title="Calculadora de dose por peso/superfície corporal"
          >
            <Calculator className="h-[9px] w-[9px]" /> Dose/kg
          </Button>
          <span className="h-5 w-px bg-border/60 mx-1" />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { if (guardAdd()) setQuickTemplatesDialogOpen(true); }}
            className="gap-1 text-[11px] text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors h-7 px-2"
            title="Templates clínicos prontos (Sepse, Pós-op, DPOC...)"
          >
            <Zap className="h-[9px] w-[9px]" /> Templates
            {quickTemplates.length > 0 && (
              <span className="ml-1 text-xs font-mono text-muted-foreground">
                ({quickTemplates.length})
              </span>
            )}
          </Button>
          <span className="h-5 w-px bg-border/60 mx-1" />
          {isValidationSessionActive && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex items-center gap-1 rounded-md border border-released/30 bg-released/10 px-2 py-1 text-xs font-medium text-released-on-soft">
                  <ShieldCheck className="h-3 w-3" />
                  Sessão validada · {sessionMinutesLeft}min
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs max-w-[240px]">
                Sua senha já foi confirmada. Novas validações nos próximos {sessionMinutesLeft} minuto(s) não pedirão senha. A janela é renovada a cada validação.
              </TooltipContent>
            </Tooltip>
          )}
          <div className="ml-auto flex items-center gap-0.5">
            {/* Acoes rapidas SO ICONE (espelham a barra do rodape) — tooltip
                explicativo, estados de hover e mesmos handlers/condicoes. */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleSaveDraft}
                  disabled={savingDraft || renewalPendingCount === 0 || !patient.name.trim()}
                  aria-label="Salvar rascunho"
                  className="h-7 w-7 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                >
                  {savingDraft ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs max-w-[220px]">
                {renewalPendingCount === 0
                  ? "Salvar rascunho — nenhum item pendente"
                  : `Salvar ${renewalPendingCount} ${renewalPendingCount === 1 ? 'item pendente' : 'itens pendentes'} como rascunho (visível só p/ você)`}
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={requestValidateAll}
                  disabled={allItemsValidated || coordCannotValidate}
                  aria-label="Validar prescrição"
                  className={cn(
                    "h-7 w-7 transition-colors",
                    allItemsValidated ? "text-released" : "text-muted-foreground hover:bg-released/10 hover:text-released",
                  )}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs">
                {allItemsValidated ? "Todos os itens já validados" : prescriptionLocked ? "Validar itens pendentes" : "Validar prescrição"}
              </TooltipContent>
            </Tooltip>

            {apzBarra && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={abrirAprazamentoManual}
                    aria-label="Aprazar prescrição"
                    className={cn(
                      "h-7 w-7 transition-colors",
                      apzBarra.aprazada ? "text-primary" : "text-muted-foreground hover:bg-primary/10 hover:text-primary",
                    )}
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top" className="text-xs max-w-[220px]">
                  {apzBarra.aprazada ? "Aprazada — revisar ou ajustar horários" : "Aprazar: horários automáticos pela grade HMDM, com ajuste avulso"}
                </TooltipContent>
              </Tooltip>
            )}

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    if (!allItemsValidated) {
                      const pending = items.filter(i => i.status === 'active' && !isItemValidatedToday(i)).length;
                      toast.error("Impressão bloqueada — há itens pendentes", {
                        description: `${pending} ${pending === 1 ? 'item aguarda' : 'itens aguardam'} validação. Valide ou exclua os itens pendentes antes de imprimir.`,
                      });
                      return;
                    }
                    handlePrint();
                  }}
                  aria-label="Imprimir prescrição"
                  className="h-7 w-7 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                >
                  <Printer className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs max-w-[220px]">
                Imprimir a prescrição validada e, quando aplicável, as guias regulatórias
              </TooltipContent>
            </Tooltip>

            <span aria-hidden className="mx-0.5 h-4 w-px bg-border/60" />

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setCompactView(!compactView)}
                  aria-label={compactView ? "Expandir prescrição" : "Compactar prescrição"}
                  className={cn("h-7 w-7 transition-colors", compactView ? "text-primary hover:bg-primary/10" : "text-muted-foreground hover:bg-primary/10 hover:text-primary")}
                >
                  {compactView ? <AlignJustify className="h-3.5 w-3.5" /> : <List className="h-3.5 w-3.5" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs">
                {compactView ? 'Expandir a prescrição (ver detalhes)' : 'Compactar a prescrição'}
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>

      {/* Requisitos (peso/alergias) integrados ao cabeçalho acima. */}

      {/* "Prescrições anteriores" foi integrado ao workbench unificado abaixo. */}
      {/* ===== VERSION HISTORY ===== */}
      {/* Toolbar de ações migrada para o cabeçalho superior (acima do workbench). */}

      {/* ===== UNIFIED PRESCRIPTION WORKBENCH (itens + histórico + busca) ===== */}
      <div className="rounded-lg border border-border bg-card overflow-visible print:hidden divide-y divide-border/40">

        {/* Prescrições anteriores agora acessíveis via popup do Calendário no cabeçalho. */}

        {/* Section 4 — Busca global (sem rótulo redundante) */}
        <div className="px-3 py-2 relative z-20">
          {additionsGated && (
            <button
              type="button"
              aria-label="Adicionar itens bloqueado: prescrição validada"
              title='Prescrição validada: clique em "Adicionar itens" para incluir novos itens'
              onClick={() => guardAdd()}
              className="absolute inset-0 z-30 cursor-not-allowed rounded-md bg-background/60"
            />
          )}
          <GlobalPrescriptionSearch
            ref={globalSearchRef}
            onAddItem={(med) => addItem(med, { fromGlobalSearch: true })}
            onAddNonStandard={(name: string) => { addNonStandard(name); }}
            getFavoriteCount={getFavoriteCount}
            onCategoryPopup={(cat) => {
              if (cat === 'antimicrobial') {
                // Mesmo fluxo do botão "Guia ATM": passa pelo AtmStatusDialog primeiro
                setPendingAntimicrobialMed(null);
                setAtmStatusOpen(true);
              } else if (cat === 'high_alert') {
                setHighAlertGuideOpen(true);
              } else if (cat === 'care') {
                setCareCatalogOpen(true);
              } else if (cat === 'nutrition') {
                setNutritionConfirmOpen(true);
              }
            }}
            onOpenCarePackages={() => setCareCatalogOpen(true)}
          />
        </div>
      </div>

      {/* ===== DISPENSATION HISTORY ===== */}
      {dispensations.length > 0 && (
        <div className="rounded-lg border border-border bg-card p-3 print:hidden">
          <h2 className="text-xs font-medium text-muted-foreground tracking-wider mb-2 flex items-center gap-2">
            <Package className="h-3.5 w-3.5" /> Dispensações ({dispensations.length})
          </h2>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {dispensations.map(d => (
              <div key={d.id} className="shrink-0 p-2 rounded-lg border border-border text-xs">
                <div className="font-mono font-semibold text-primary">{d.dispensation_code}</div>
                <div className="text-xs text-muted-foreground mt-1">
                  {format(new Date(d.dispensed_at), "dd/MM HH:mm", { locale: ptBR })}
                  {d.dispensed_by_name && ` — ${d.dispensed_by_name}`}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===== FULL PRESCRIPTION VIEW (all categories) ===== */}
      <div className={cn("space-y-3 print:hidden", !canPrescribe && "opacity-50 pointer-events-none")}>
        {/* Busca global movida para o workbench unificado acima. */}


        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={items.map(i => i.id)}
            strategy={verticalListSortingStrategy}
          >
            {(() => {
              // Agrupamento clínico em 3 blocos para legibilidade visual:
              //  - Suporte (dieta + hidratação)
              //  - Medicações (meds, ATB, alto alerta, inalatórios, hemo)
              //  - Cuidados e orientações (care + não padrão)
              const GROUPS: { id: string; label: string; cats: PrescriptionCategory[] }[] = [
                { id: 'suporte', label: 'Suporte clínico', cats: ['nutrition', 'hydration', 'replacement'] },
                { id: 'medicacoes', label: 'Medicações', cats: ['medication', 'antimicrobial', 'high_alert', 'inhalation', 'hemotherapy'] },
                { id: 'cuidados', label: 'Cuidados e orientações', cats: ['care', 'nonstandard'] },
              ];
              return GROUPS.map(group => {
                const visibleCats = group.cats.filter(c => itemsByCategory[c].length > 0);
                if (visibleCats.length === 0) return null;
                return (
                  <div key={group.id} className="space-y-3">
                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground">
                        {group.label}
                      </span>
                      <div className="flex-1 h-px bg-border/60" />
                    </div>
                    {visibleCats.map(cat => {
              const config = CATEGORY_CONFIG[cat];
              const catItems = itemsByCategory[cat];
              const simple = isSimpleCategory(cat);
              const IconComp = CATEGORY_ICONS[config.icon] || Pill;

              if (catItems.length === 0) return null;

              return (
                <div key={cat} id={`prescription-cat-${cat}`} className="rounded-lg border border-border bg-card scroll-mt-24">
                  {/* Category header with inline search */}
                  <div className={cn("flex items-center gap-2 px-3 py-2 border-b border-border/50", config.bgColor)}>
                    {catItems.length > 0 && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            onClick={() => {
                              const allSelected = catItems.every(i => selectedIds.has(i.id));
                              if (allSelected) deselectAllInCategory(cat);
                              else selectAllInCategory(cat);
                            }}
                            className="shrink-0 flex items-center justify-center"
                          >
                            {catItems.every(i => selectedIds.has(i.id)) ? (
                              <CheckSquare className="h-3.5 w-3.5 text-primary" />
                            ) : catItems.some(i => selectedIds.has(i.id)) ? (
                              <Square className="h-3.5 w-3.5 text-primary/60" />
                            ) : (
                              <Square className="h-3.5 w-3.5 text-muted-foreground/50" />
                            )}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="right" className="text-xs">
                          {catItems.every(i => selectedIds.has(i.id)) ? 'Desmarcar todos' : `Selecionar todos (${catItems.length})`}
                        </TooltipContent>
                      </Tooltip>
                    )}
                    <IconComp className={cn("h-3.5 w-3.5 shrink-0", config.color)} />
                    <span className="text-xs font-medium text-foreground whitespace-nowrap" title={config.label}>{config.shortLabel ?? config.label}</span>
                    <Badge variant="secondary" className="text-xs h-4 px-2 shrink-0">{catItems.length}</Badge>
                    {compactView && catItems.length > 0 && !isSimpleCategory(cat) && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            onClick={() => setExpandedCategories(prev => {
                              const n = new Set(prev);
                              if (n.has(cat)) n.delete(cat); else n.add(cat);
                              return n;
                            })}
                            className="shrink-0 text-muted-foreground hover:text-primary transition-colors"
                          >
                            {expandedCategories.has(cat) ? (
                              <List className="h-3.5 w-3.5" />
                            ) : (
                              <AlignJustify className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="text-xs">
                          {expandedCategories.has(cat) ? 'Compactar categoria' : 'Expandir categoria'}
                        </TooltipContent>
                      </Tooltip>
                    )}
                    <div className="flex-1 ml-2">
                      {cat === 'nonstandard' ? (
                        <div className="flex items-center gap-2">
                          <Input
                            value={activeTab === 'nonstandard' ? nonStdName : ''}
                            onChange={(e) => { setActiveTab('nonstandard'); setNonStdName(e.target.value); }}
                            onKeyDown={(e) => { if (e.key === "Enter") addNonStandard(); }}
                            placeholder="Adicionar item não padrão..."
                            className="bg-background/60 border-border/50 h-7 text-xs"
                          />
                          <Button variant="outline" size="sm" onClick={() => addNonStandard()} disabled={!nonStdName.trim()} className="h-7 px-2">
                            <Plus className="h-3 w-3" />
                          </Button>
                        </div>
                      ) : cat === 'nutrition' ? (
                        (() => {
                          const nutAccent = getCategoryFieldAccent('nutrition');
                          return (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  onClick={() => setNutritionConfirmOpen(true)}
                                  className={cn(
                                    "relative w-full h-7 rounded-md bg-background/60 text-xs pl-8 pr-8 text-left text-muted-foreground transition-colors flex items-center",
                                    "border", nutAccent.border, nutAccent.ring,
                                    "hover:bg-released-soft/40"
                                  )}
                                  aria-label="Abrir opções de nutrição"
                                >
                                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                                  <span className="truncate">Adicionar nutrição — manual · guiada · assistente</span>
                                  <span
                                    className="absolute right-1 top-1/2 -translate-y-1/2 h-5 w-5 rounded-md flex items-center justify-center bg-released/20 border border-released/40 text-released-on-soft"
                                    aria-hidden
                                  >
                                    <Sparkles className="h-3 w-3" />
                                  </span>
                                </button>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="text-xs">
                                Abrir opções: manual · guiada · assistente
                              </TooltipContent>
                            </Tooltip>
                          );
                        })()




                      ) : (
                        <MedicationAutocomplete
                          source={UNIFIED_CATALOG[cat]}
                          onSelect={addItem}
                          placeholder={`Buscar ${config.label.toLowerCase()}...`}
                          getFavoriteCount={getFavoriteCount}
                          category={cat}
                          onAssistantClick={
                            cat === 'hydration' ? () => setHydrationWizardOpen(true) :
                            cat === 'replacement' ? () => setReplacementWizardOpen(true) :
                            cat === 'care' ? () => setCareCatalogOpen(true) :
                            /*
                              Estas cinco categorias mostravam o botao do
                              assistente e respondiam "em construcao". O
                              ItemAssistantWizard ja existia e ja era acionavel
                              pelo menu de CADA ITEM — so nao estava ligado
                              aqui, na barra de busca.

                              Diferenca de escopo: os assistentes de hidratacao,
                              reposicao e cuidados MONTAM itens do zero; o
                              ItemAssistantWizard AJUSTA um item existente
                              (diluente, acesso, modo, tempo, volume). Por isso
                              aqui ele orienta a escolher o item primeiro, em
                              vez de abrir vazio — abrir sem alvo seria um
                              formulario sem paciente.
                            */
                            ['medication','antimicrobial','high_alert','inhalation','hemotherapy'].includes(cat)
                              ? () => {
                                  const doCat = items.filter(i => i.category === cat && !i.suspendedAt);
                                  if (doCat.length === 0) {
                                    toast.info('Adicione um item primeiro', {
                                      description: 'O assistente ajusta diluição, acesso e tempo de infusão de um item já prescrito.',
                                    });
                                    return;
                                  }
                                  // Um item só: abre direto, sem perguntar o óbvio.
                                  if (doCat.length === 1) { openItemAssistant(doCat[0].id); return; }
                                  setAssistantPickerCat(cat);
                                }
                              : undefined
                          }
                          assistantTooltip={
                            cat === 'hydration' ? 'Assistente de Hidratação' :
                            cat === 'replacement' ? 'Assistente de Reposição / Correção Eletrolítica' :
                            cat === 'care' ? 'Assistente de Cuidados (perfis clínicos)' :
                            ['medication','antimicrobial','high_alert','inhalation','hemotherapy'].includes(cat)
                              ? 'Assistente de diluição e infusão'
                              : 'Assistente — em breve'
                          }
                        />
                      )}
                    </div>
                  </div>

                  {/* Care Profiles Panel — only for 'care' category */}
                  {cat === 'care' && (
                    <div className="border-b border-border/50 bg-muted/20 p-3 space-y-3">
                      {/* Profile buttons */}
                      <div>
                        <p className="text-xs font-medium text-muted-foreground tracking-wider mb-2">Perfis de Cuidados</p>
                        <div className="flex flex-wrap gap-2">
                          {(() => { const { sugeridos, outros } = separarPerfisPorSetor(CARE_PROFILES, patient?.unit); return [...sugeridos, ...outros]; })().map(profile => {
                            const ProfileIcon = CATEGORY_ICONS[profile.icon] || ClipboardList;
                            const applied = appliedCareProfiles.has(profile.id);
                            return (
                              <Tooltip key={profile.id}>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant={applied ? "default" : "outline"}
                                    size="sm"
                                    className={cn(
                                      "h-7 text-xs gap-2 transition-all",
                                      applied && "opacity-70"
                                    )}
                                    onClick={() => applyCareProfile(profile)}
                                  >
                                    <ProfileIcon className="h-3 w-3" />
                                    {profile.label}
                                    {applied && <Check className="h-3 w-3" />}
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent side="bottom" className="text-xs max-w-xs">
                                  <p className="font-medium">{profile.label}</p>
                                  <p className="text-muted-foreground">{profile.description}</p>
                                  <p className="text-muted-foreground mt-1">{profile.items.length + profile.extraItems.length} itens</p>
                                </TooltipContent>
                              </Tooltip>
                            );
                          })}
                        </div>
                      </div>

                      {/* Free recommendation input */}
                      <div>
                        <p className="text-xs font-medium text-muted-foreground tracking-wider mb-2">Recomendação Avulsa</p>
                        <div className="flex items-start gap-2">
                          <Textarea
                            value={freeRecommendation}
                            onChange={(e) => setFreeRecommendation(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !e.shiftKey) {
                                e.preventDefault();
                                addFreeRecommendation();
                              }
                            }}
                            placeholder="Digitar cuidado ou recomendação personalizada... (Enter para adicionar)"
                            className="min-h-[36px] h-9 bg-background/60 border-border/50 text-xs resize-none flex-1"
                          />
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={addFreeRecommendation}
                            disabled={!freeRecommendation.trim()}
                            className="h-9 px-3"
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" />
                            <span className="text-xs">Adicionar</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Items */}
                  {catItems.length > 0 && (
                    <div className="p-2 space-y-2">
                      {catItems.map((item, i) => {
                        // Calcula o item de inalação imediatamente anterior (mesma categoria)
                        const prevInhal = item.category === 'inhalation' && i > 0 && catItems[i - 1].category === 'inhalation'
                          ? { id: catItems[i - 1].id, name: catItems[i - 1].name }
                          : undefined;
                        return (
                          <SortablePrescriptionItemRow
                            key={item.id}
                            item={item}
                            index={i}
                            onUpdate={updateItem}
                            onRemove={removeItem}
                            onToggleFlag={toggleFlag}
                            onTogglePrintOnly={togglePrintOnly}
                            isSimple={simple}
                            isCompact={compactView && !expandedCategories.has(cat)}
                            autoExpand={item.id === autoExpandItemId}
                            selected={selectedIds.has(item.id)}
                            onToggleSelect={toggleSelect}
                            onDuplicate={duplicateItem}
                            onRequestSuspend={requestSuspendItem}
                            unifiedCatalog={UNIFIED_CATALOG}
                            onAssistant={(id) => openItemAssistant(id)}
                            onEditInsulin={(id) => { setEditingInsulinItemId(id); setPendingInsulinMed(null); setInsulinDialogOpen(true); }}
                            onUpdateInsulinPlan={updateInsulinPlan}
                            onOpenAntimicrobialGuide={() => setAtmStatusOpen(true)}
                            onDecidirEsquemaAtb={(id) => setAtbFim({ open: true, acao: { type: 'decisao', itemId: id } })}
                            onToggleValidation={requestValidateItem}
                            isPastRenewalTime={isPastRenewalTime}
                            prescriptionLocked={prescriptionLocked}
                            missingFields={itemMissingMap.get(item.id) || []}
                            previousInhalationItem={prevInhal}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
                  </div>
                );
              });
            })()}
          </SortableContext>
        </DndContext>

        {/* Popup de sugestão farmacêutica (pharmacy_suggestion_enabled = true) */}
        <PharmacySuggestionDialog
          open={!!pharmacySuggestion}
          suggestion={pharmacySuggestion}
          onApply={applyPharmacySuggestion}
          onDismiss={() => setPharmacySuggestion(null)}
        />

        {posologySuggestion && items.some(i => i.id === posologySuggestion.itemId) && (
          <PosologySuggestionsBar
            medicationName={posologySuggestion.name}
            protocols={posologySuggestion.protocols}
            onApply={(p) => applyPosologyProtocol(posologySuggestion.itemId, p)}
            onDismiss={() => setPosologySuggestion(null)}
          />
        )}

        <BatchActionBar
          selectedCount={selectedIds.size}
          allSelected={items.length > 0 && selectedIds.size === items.length}
          onSelectAll={() => setSelectedIds(new Set(items.map(i => i.id)))}
          onDeselectAll={() => setSelectedIds(new Set())}
          onSuspendSelected={suspendSelected}
          onDeleteSelected={deleteSelected}
          onDuplicateSelected={duplicateSelected}
          onPrintSelected={printSelectedItems}
        />

      {/* Nutrition Wizard */}
      <NutritionWizard
        open={nutritionWizardOpen}
        onOpenChange={setNutritionWizardOpen}
        patientWeight={patient.weight}
        // Reabre PREENCHIDO quando ja existe dieta prescrita. Sem isto o
        // assistente era de uso unico: ajustar a via de uma dieta ja lancada
        // exigia refazer o fluxo do zero, e por isso ninguem reabria.
        initialPlan={
          readNutritionPlan(
            items.find(i => i.category === 'nutrition' && i.nutritionPlan)?.nutritionPlan,
            DEFAULT_WATER_STATE,
          )
        }
        onAdd={(entries) => {
          // Substitui qualquer item de nutrição existente para evitar duplicidade conflitante
          setItems(prev => {
            const filtered = prev.filter(i => i.category !== 'nutrition');
            const newItems = entries.map(e => createItem(e));
            return [...filtered, ...newItems];
          });
          toast.success(`${entries.length} ${entries.length === 1 ? 'item nutricional adicionado' : 'itens nutricionais adicionados'}`);
        }}
      />

      {/* Exclusão auditada de rascunho */}
      <AlertDialog open={!!draftToDelete} onOpenChange={(o) => { if (!o && !draftDeleting) { setDraftToDelete(null); setDraftDeleteReason(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-destructive" />
              Excluir rascunho de prescrição
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <span className="block">
                {draftToDelete && (
                  <>Você vai excluir o rascunho <strong>v{draftToDelete.version}</strong> de <strong>{draftToDelete.patient_name}</strong> criado em {format(new Date(draftToDelete.created_at), "dd/MM/yyyy HH:mm", { locale: ptBR })}.</>
                )}
              </span>
              <span className="block text-warning-on-soft text-xs">
                Esta ação é irreversível na interface, mas o conteúdo completo do rascunho e seu motivo ficam registrados em auditoria (resgate forense por administradores).
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <label className="text-xs font-medium">Motivo da exclusão <span className="text-destructive">*</span></label>
            <textarea
              value={draftDeleteReason}
              onChange={(e) => setDraftDeleteReason(e.target.value)}
              placeholder="Ex.: Rascunho duplicado / criado por engano / paciente trocado..."
              rows={3}
              className="w-full text-xs rounded-md border border-input bg-background px-2 py-2 focus:outline-none focus:ring-2 focus:ring-ring"
              disabled={draftDeleting}
            />
            <p className="text-xs text-muted-foreground">Mínimo 5 caracteres. Será gravado na auditoria.</p>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={draftDeleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); confirmDeleteDraft(); }}
              disabled={draftDeleting || draftDeleteReason.trim().length < 5}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {draftDeleting ? "Excluindo..." : "Excluir rascunho"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Visualização compacta de prescrição (oficial ou rascunho) */}
      <Dialog open={!!previewPrescription} onOpenChange={(o) => { if (!o) setPreviewPrescription(null); }}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm">
              <Eye className="h-4 w-4 text-primary" />
              Visualização compacta da prescrição
              {previewPrescription && (
                previewPrescription.isValidated ? (
                  <Badge className="text-xs h-4 px-2 bg-released hover:bg-released">Oficial validada</Badge>
                ) : (
                  <Badge variant="outline" className="text-xs h-4 px-2 border-warning text-warning-on-soft">Rascunho</Badge>
                )
              )}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {previewPrescription && (
                <>
                  <strong>{previewPrescription.patient_name}</strong> · v{previewPrescription.version} · {format(new Date(previewPrescription.created_at), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                  {previewPrescription.digital_signature && <> · Assinada</>}
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto -mx-6 px-6">
            {previewPrescription && previewPrescription.items.length > 0 ? (
              <table className="w-full text-xs border-collapse">
                <thead className="sticky top-0 bg-background z-10">
                  <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="py-2 pr-2 w-6">#</th>
                    <th className="py-2 pr-2">Item</th>
                    <th className="py-2 pr-2">Via</th>
                    <th className="py-2 pr-2">Posologia</th>
                    <th className="py-2 pr-2 w-12 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {previewPrescription.items.map((it, idx) => (
                    <tr key={it.id} className={cn("border-b last:border-0 align-top", it.status === 'suspended' && "opacity-50 line-through")}>
                      <td className="py-2 pr-2 text-muted-foreground tabular-nums">{idx + 1}</td>
                      <td className="py-2 pr-2">
                        <div className="font-medium uppercase tracking-wider">{it.name || '—'}</div>
                        {(it.dose || it.presentation) && (
                          <div className="text-xs text-muted-foreground">{[it.presentation, it.dose].filter(Boolean).join(' · ')}</div>
                        )}
                        {it.instructions && (
                          <div className="text-xs text-muted-foreground italic mt-1">{it.instructions}</div>
                        )}
                      </td>
                      <td className="py-2 pr-2 uppercase tracking-wider text-xs">{it.route || '—'}</td>
                      <td className="py-2 pr-2 text-xs">{it.posology || '—'}</td>
                      <td className="py-2 pr-2 text-center">
                        {it.validated ? (
                          <Badge className="text-xs h-4 px-1 bg-released hover:bg-released">VAL</Badge>
                        ) : it.status === 'suspended' ? (
                          <Badge variant="outline" className="text-xs h-4 px-1">SUSP</Badge>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-xs text-muted-foreground italic py-4 text-center">Prescrição sem itens.</p>
            )}
          </div>
          {/* Painel didático — explica qual ação acontece de acordo com o estado atual */}
          {previewPrescription && (() => {
            const hasCurrentValidated = items.some(i => i.status === 'active' && isItemValidatedToday(i));
            const isDraft = !previewPrescription.isValidated;
            // Fluxo solicitado pelo médico:
            // - Rascunho + corpo vazio/sem validação → SUBSTITUI integralmente
            // - Rascunho + corpo já tem validada → MESCLA (soma itens novos)
            // - Validada antiga → mesma lógica (substituir se nada validado; mesclar caso contrário)
            const willMerge = hasCurrentValidated;
            return (
              <div className={cn(
                "mx-6 mb-2 rounded-md border px-3 py-2 text-xs leading-snug",
                willMerge
                  ? "border-warning-border/70 bg-warning-soft/70 text-warning-on-soft"
                  : "border-border/70 bg-muted/70 text-foreground",
              )}>
                <strong className="font-medium">
                  {willMerge ? "Há prescrição validada hoje" : "Restauração integral"}
                </strong>
                {": "}
                {willMerge
                  ? <>os itens desta {isDraft ? "rascunho" : "prescrição"} serão <strong>somados</strong> ao corpo atual (duplicados são ignorados). A prescrição validada de hoje permanece intacta.</>
                  : <>o corpo atual será <strong>substituído</strong> pelos itens desta {isDraft ? "rascunho" : "prescrição"} — você poderá continuar editando.</>}
              </div>
            );
          })()}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" size="sm" onClick={() => setPreviewPrescription(null)}>Fechar</Button>
            {previewPrescription && (() => {
              const hasCurrentValidated = items.some(i => i.status === 'active' && isItemValidatedToday(i));
              if (hasCurrentValidated) {
                // Só permite mesclar — substituir poria a validada em risco
                return (
                  <Button
                    size="sm"
                    className="gap-2 bg-warning hover:bg-warning text-white"
                    onClick={() => { restoreFromPrescription(previewPrescription); setPreviewPrescription(null); }}
                    title="Soma os itens desta versão no rascunho atual, ignorando duplicados"
                  >
                    <CopyPlus className="h-3.5 w-3.5" />
                    Mesclar itens
                  </Button>
                );
              }
              return (
                <Button
                  size="sm"
                  className="gap-2"
                  onClick={() => { loadPrescription(previewPrescription.id); setPreviewPrescription(null); }}
                  title="Restaura por completo — substitui o corpo da prescrição atual"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Restaurar no corpo
                </Button>
              );
            })()}
          </DialogFooter>

        </DialogContent>
      </Dialog>



      <Dialog open={nutritionConfirmOpen} onOpenChange={setNutritionConfirmOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UtensilsCrossed className="h-4 w-4 text-released-on-soft" />
              Como deseja prescrever a dieta?
            </DialogTitle>
            <DialogDescription>
              Escolha o caminho que melhor se adapta ao seu fluxo: adição manual livre, modalidade guiada ou assistente clínico.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 py-2">
            {/* Manual */}
            <button
              type="button"
              onClick={() => {
                setNutritionConfirmOpen(false);
                setNutritionManualText("");
                setNutritionManualOpen(true);
              }}
              className="group text-left rounded-lg border border-released-border bg-card hover:border-released hover:bg-released-soft/50 transition p-3 flex flex-col gap-2"
            >
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-md bg-released-soft flex items-center justify-center">
                  <Pencil className="h-4 w-4 text-released-on-soft" />
                </div>
                <span className="text-sm font-medium text-foreground">Adição manual</span>
              </div>
              <p className="text-xs text-foreground leading-snug">
                Escreva livremente a conduta nutricional. Salvo como item de nutrição genérico com seu texto nas recomendações.
              </p>
            </button>

            {/* Guiado */}
            <button
              type="button"
              onClick={() => {
                setNutritionConfirmOpen(false);
                setNutritionGuidedOpen(true);
              }}

              className="group text-left rounded-lg border border-released-border bg-card hover:border-released hover:bg-released-soft/50 transition p-3 flex flex-col gap-2"
            >
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-md bg-released-soft flex items-center justify-center">
                  <ClipboardList className="h-4 w-4 text-released-on-soft" />
                </div>
                <span className="text-sm font-medium text-foreground">Solicitação guiada</span>
              </div>
              <p className="text-xs text-foreground leading-snug">
                Escolha a modalidade (Oral, Enteral, Parenteral, Suplementação ou Zero) e preencha os campos estruturados.
              </p>
            </button>

            {/* Assistente */}
            <button
              type="button"
              onClick={() => {
                setNutritionConfirmOpen(false);
                setNutritionWizardOpen(true);
              }}
              className="group text-left rounded-lg border border-released-border bg-released-soft/60 hover:border-released hover:bg-released-soft/60 transition p-3 flex flex-col gap-2"
            >
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-md bg-released flex items-center justify-center">
                  <Sparkles className="h-4 w-4 text-white" />
                </div>
                <span className="text-sm font-medium text-released-on-soft">Assistente clínico</span>
              </div>
              <p className="text-xs text-released-on-soft/90 leading-snug">
                Sugere estratégia, volume e cuidados com base no paciente (peso, condição clínica e via disponível).
              </p>
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Adição manual livre de nutrição */}
      <Dialog open={nutritionManualOpen} onOpenChange={(open) => {
        setNutritionManualOpen(open);
        if (!open) { setNutritionManualText(""); setNutritionManualRecs(""); setNutritionManualType('diet_oral'); }
      }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-4 w-4 text-released-on-soft" />
              Adição manual de nutrição
            </DialogTitle>
            <DialogDescription>
              Selecione a modalidade e preencha as recomendações à equipe.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {/* 1) Modalidade — chips compactos */}
            <div className="space-y-2">
              <label className="text-xs font-medium text-released-on-soft uppercase tracking-wide">Modalidade</label>
              <div className="flex flex-wrap gap-2">
                {([
                  { v: 'diet_oral',       label: 'Oral' },
                  { v: 'diet_enteral',    label: 'Enteral' },
                  { v: 'diet_parenteral', label: 'Parenteral' },
                  { v: 'supplement',      label: 'Suplementação' },
                  { v: 'zero',            label: 'Zero (jejum)' },
                ] as const).map(opt => (
                  <button
                    key={opt.v}
                    type="button"
                    onClick={() => setNutritionManualType(opt.v)}
                    className={cn(
                      "h-8 px-3 rounded-md border text-xs font-medium transition",
                      nutritionManualType === opt.v
                        ? "bg-released text-white border-released shadow-sm"
                        : "bg-card text-released-on-soft border-released-border hover:bg-released-soft"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 2) Recomendações (opcional) */}
            <div className="space-y-2">
              <label className="text-xs font-medium text-released-on-soft uppercase tracking-wide">
                Recomendações <span className="text-muted-foreground font-normal normal-case">(opcional)</span>
              </label>
              <Textarea
                value={nutritionManualRecs}
                onChange={(e) => setNutritionManualRecs(e.target.value)}
                placeholder="Orientações à equipe (descritivo da dieta, restrições, alergias, conduta em caso de intolerância, metas calóricas, observações específicas...)"
                rows={5}
                className="resize-none text-xs italic focus:not-italic"
                autoFocus
              />
              <p className="text-xs text-muted-foreground">Campo opcional — basta selecionar a modalidade para validar.</p>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setNutritionManualOpen(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-released hover:bg-released text-white"
              onClick={() => {
                const recs = nutritionManualRecs.trim();
                const MODALITY_LABELS: Record<string, string> = {
                  diet_oral: 'Oral', diet_enteral: 'Enteral', diet_parenteral: 'Parenteral',
                  supplement: 'Suplementação', zero: 'Zero (jejum)',
                };
                const label = MODALITY_LABELS[nutritionManualType] || 'Conduta nutricional';
                const newItem: PrescriptionItem = {
                  id: crypto.randomUUID(),
                  name: label,
                  presentation: '-',
                  dose: '-',
                  route: nutritionManualType === 'diet_parenteral' ? 'Endovenosa' : '-',
                  posology: '-',
                  schedule: '-',
                  instructions: recs,
                  category: 'nutrition',
                  flags: [],
                  highAlert: false,
                  status: 'active',
                  nutManual: true,
                  nutritionType: nutritionManualType,
                };

                setItems(prev => [...prev, newItem]);
                setNutritionManualOpen(false);
                setNutritionManualText("");
                setNutritionManualRecs("");
                setNutritionManualType('diet_oral');
                setActiveTab('nutrition');
                // Abre só o item novo e direciona até ele — antes expandia a
                // seção de nutrição inteira sem necessidade. (22/07/2026.)
                focusNewItem(newItem.id);
                toast.success('Conduta nutricional adicionada');
              }}
            >
              <Plus className="h-3.5 w-3.5 mr-2" />
              Adicionar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      {/* Solicitação guiada — passo 2: escolha da modalidade */}
      <Dialog open={nutritionGuidedOpen} onOpenChange={setNutritionGuidedOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-released-on-soft" />
              Escolha a modalidade
            </DialogTitle>
            <DialogDescription>
              Selecione a via nutricional. O corpo da prescrição abrirá em seguida para configuração.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 py-2">
            {([
              { sub: 'diet_oral',       label: 'Oral',          name: 'Dieta oral',                                desc: 'Via oral, dietas regulares/livres/brandas' },
              { sub: 'diet_enteral',    label: 'Enteral',       name: 'Dieta enteral',                             desc: 'Via SNE/SNG/gastrostomia/jejunostomia' },
              { sub: 'diet_parenteral', label: 'Parenteral',    name: 'Dieta parenteral', route: 'Endovenosa',     desc: 'NPT — via endovenosa central' },
              { sub: 'supplement',      label: 'Suplementação', name: 'Suplementação',                             desc: 'Módulos/suplementos orais ou enterais' },
              { sub: 'zero',            label: 'Zero',          name: 'Dieta zero',                                desc: 'NPO — paciente em jejum' },
            ] as const).map(m => (
              <button
                key={m.sub}
                type="button"
                onClick={() => {
                  const baseMed: MedicationEntry = {
                    id: '', name: m.name, presentation: '-', defaultDose: '-',
                    defaultRoute: (m as any).route || '-', defaultPosology: '-',
                    defaultSchedule: '-', instructions: '', category: 'nutrition',
                  };
                  const it = createItem(baseMed);
                  it.nutritionType = m.sub as PrescriptionItem['nutritionType'];
                  if ((m as any).route) it.route = (m as any).route;
                  setItems(prev => [...prev, it]);
                  setNutritionGuidedOpen(false);
                  // Abre só o item novo e direciona até ele. (22/07/2026.)
                  focusNewItem(it.id);
                }}
                className="text-left rounded-lg border border-released-border bg-card hover:border-released hover:bg-released-soft/50 transition p-3 flex flex-col gap-1"
              >
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 rounded-md bg-released-soft flex items-center justify-center">
                    <UtensilsCrossed className="h-3.5 w-3.5 text-released-on-soft" />
                  </div>
                  <span className="text-sm font-medium text-foreground">{m.label}</span>
                </div>
                <p className="text-xs text-foreground leading-snug pl-8">{m.desc}</p>
              </button>
            ))}
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => { setNutritionGuidedOpen(false); setNutritionConfirmOpen(true); }}>
              Voltar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>




      <HydrationWizard
        open={hydrationWizardOpen}
        onOpenChange={setHydrationWizardOpen}
        onAdd={(entries) => {
          entries.forEach(e => addItem(e));
          toast.success(`${entries.length} item de hidratação adicionado`);
        }}
      />

      <ReplacementWizard
        open={replacementWizardOpen}
        onOpenChange={setReplacementWizardOpen}
        onAdd={(entries) => {
          entries.forEach(e => addItem(e));
          toast.success(`${entries.length} ${entries.length === 1 ? 'item de reposição adicionado' : 'itens de reposição adicionados'}`);
        }}
      />

      {/*
        Seletor de alvo do assistente — aparece só quando a categoria tem 2+
        itens. Com um item, o assistente abre direto; sem nenhum, o botão
        orienta a adicionar antes.
      */}
      <Dialog open={!!assistantPickerCat} onOpenChange={(o) => { if (!o) setAssistantPickerCat(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Assistente de diluição e infusão</DialogTitle>
            <DialogDescription className="text-xs">
              Escolha o item que deseja ajustar — diluente, acesso, modo e tempo de infusão.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {items
              .filter(i => i.category === assistantPickerCat && !i.suspendedAt)
              .map(i => (
                <button
                  key={i.id}
                  onClick={() => { openItemAssistant(i.id); setAssistantPickerCat(null); }}
                  className="w-full text-left px-3 py-2 rounded-md border border-border hover:bg-accent hover:border-primary/40 transition-colors"
                >
                  <div className="text-xs font-medium text-foreground">{i.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {[i.dose, i.route, i.posology].filter(Boolean).join(" · ") || "sem parâmetros definidos"}
                  </div>
                </button>
              ))}
          </div>
        </DialogContent>
      </Dialog>

      <ItemAssistantWizard
        open={!!itemAssistantTargetId}
        onOpenChange={(o) => { if (!o) setItemAssistantTargetId(null); }}
        item={(() => {
          const it = items.find(i => i.id === itemAssistantTargetId);
          return it ? {
            id: it.id, name: it.name, category: it.category,
            diluent: it.diluent, diluentVolume: it.diluentVolume, volumeTotal: it.volumeTotal,
            route: it.route, accessType: it.accessType,
            infusionMode: it.infusionMode, infusionRate: it.infusionRate,
            infusionTime: it.infusionTime, infusionTimeUnit: it.infusionTimeUnit,
            posology: it.posology, instructions: it.instructions,
            nutVolDay: it.nutVolDay, nutMode: it.nutMode, nutFraction: it.nutFraction,
            nutNightPause: it.nutNightPause, nutBedHead: it.nutBedHead, nutResidualCheck: it.nutResidualCheck,
          } : null;
        })()}
        onApply={(patch: AssistantPatch) => {
          if (!itemAssistantTargetId) return;
          setItems(prev => prev.map(it => it.id === itemAssistantTargetId ? { ...it, ...patch } as PrescriptionItem : it));
          toast.success("Configuração aplicada pelo assistente");
        }}
      />

        {!autoLoadDone && (hasRealPatientUrl || !!patient.name) && !currentPrescriptionId && (
          <div className="flex flex-col items-center justify-center py-8 px-6 gap-6 rounded-lg border border-border/50 bg-card/60 animate-in fade-in duration-300">

            {/* Spinner com ícone central */}
            <div className="relative w-16 h-16">
              <div className="absolute inset-0 rounded-full border-2 border-primary/15 animate-pulse" />
              <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-primary animate-spin" />
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                  <Pill className="h-4 w-4 text-primary" />
                </div>
              </div>
            </div>

            {/* Chip do paciente */}
            {patient.bed && (
              <div className="inline-flex items-center gap-2 px-3 py-2 rounded-full border border-border/60 bg-background text-xs text-muted-foreground">
                <BedDouble className="h-3.5 w-3.5 text-primary shrink-0" />
                <span className="font-medium text-primary">{patient.bed}</span>
                <span className="text-border">·</span>
                <span className="font-medium text-foreground uppercase tracking-wide truncate max-w-[220px]">
                  {patient.name}
                </span>
              </div>
            )}

            {/* Texto */}
            <div className="text-center space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-foreground">
                Carregando prescrição
              </p>
              <p className="text-xs text-muted-foreground flex items-center justify-center gap-2">
                Buscando a última versão validada
                <span className="inline-flex gap-1 items-center">
                  <span className="w-1 h-1 rounded-full bg-muted-foreground/50 animate-bounce [animation-delay:0ms]" />
                  <span className="w-1 h-1 rounded-full bg-muted-foreground/50 animate-bounce [animation-delay:150ms]" />
                  <span className="w-1 h-1 rounded-full bg-muted-foreground/50 animate-bounce [animation-delay:300ms]" />
                </span>
              </p>
            </div>

            {/* Barra de progresso */}
            <div className="w-44 h-0.5 rounded-full bg-border/40 overflow-hidden">
              <div className="h-full w-2/5 rounded-full bg-primary/70 animate-shimmer" />
            </div>

          </div>
        )}

        {items.length === 0 && autoLoadDone && !currentPrescriptionId && (() => {
          const admissionTpls = quickTemplates.filter(t => t.clinical_category === 'admissao');
          return (
            <div className="rounded-lg border border-dashed border-border bg-primary/5 p-6">
              <div className="text-center mb-4">
                <Pill className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" />
                <p className="text-sm font-medium text-foreground">Comece a prescrição em 1 clique</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Aplique um modelo de admissão, abra um assistente ou use a busca acima
                </p>
              </div>

              {/* Atalhos para assistentes */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => setNutritionConfirmOpen(true)}
                  className="text-left rounded-lg border border-released-border bg-released-soft/50 hover:bg-released-soft hover:border-released transition-all p-3 group"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <UtensilsCrossed className="h-4 w-4 text-released-on-soft" />
                    <span className="text-xs font-semibold text-released-on-soft">Nutrição</span>
                    <Sparkles className="h-3 w-3 text-released ml-auto opacity-60 group-hover:opacity-100" />
                  </div>
                  <p className="text-xs text-muted-foreground leading-tight">Zero · Oral · Enteral · NPT</p>
                </button>
                <button
                  type="button"
                  onClick={() => setHydrationWizardOpen(true)}
                  className="text-left rounded-lg border border-border bg-muted/50 hover:bg-muted hover:border-border transition-all p-3 group"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Droplets className="h-4 w-4 text-foreground" />
                    <span className="text-xs font-semibold text-foreground">Hidratação</span>
                    <Sparkles className="h-3 w-3 text-muted-foreground ml-auto opacity-60 group-hover:opacity-100" />
                  </div>
                  <p className="text-xs text-muted-foreground leading-tight">SF · RL · SG · Soluções preparadas</p>
                </button>
                <button
                  type="button"
                  onClick={() => setReplacementWizardOpen(true)}
                  className="text-left rounded-lg border border-border bg-muted/50 hover:bg-muted hover:border-border transition-all p-3 group"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <FlaskConical className="h-4 w-4 text-foreground" />
                    <span className="text-xs font-semibold text-foreground">Reposição / Correção</span>
                    <Sparkles className="h-3 w-3 text-muted-foreground ml-auto opacity-60 group-hover:opacity-100" />
                  </div>
                  <p className="text-xs text-muted-foreground leading-tight">HipoK · HipoMg · HipoNa · HiperK</p>
                </button>
              </div>
              {admissionTpls.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 mb-2 px-1">
                    <Zap className="h-3.5 w-3.5 text-warning" />
                    <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Modelos de admissão
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {admissionTpls.map(tpl => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyQuickTemplate(tpl)}
                        className="group text-left rounded-lg border border-border bg-card hover:border-primary hover:shadow-md hover:-translate-y-0.5 transition-all p-3"
                      >
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <h4 className="text-xs font-semibold text-foreground leading-tight uppercase tracking-wide line-clamp-2">
                            {tpl.name}
                          </h4>
                          <Plus className="h-3.5 w-3.5 text-primary shrink-0 opacity-60 group-hover:opacity-100" />
                        </div>
                        {tpl.description && (
                          <p className="text-xs text-muted-foreground line-clamp-2 mb-2">
                            {tpl.description}
                          </p>
                        )}
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Pill className="h-2.5 w-2.5" />
                          <span>{tpl.items.length} itens</span>
                          {tpl.use_count > 0 && (
                            <>
                              <span>·</span>
                              <span>{tpl.use_count}x</span>
                            </>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuickTemplatesDialogOpen(true)}
                    className="mt-3 w-full text-xs text-primary hover:underline font-medium"
                  >
                    Ver todos os templates →
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* ===== PRINT PORTAL ===== */}
      {showPrintPortal && (() => {
        // Filtra itens quando há uma seleção parcial (botão "Imprimir selecionados")
        const printItems = printSelectionIds
          ? items.filter(i => printSelectionIds.has(i.id))
          : items;
        const printItemsByCategory = printSelectionIds
          ? (() => {
              const map: Record<PrescriptionCategory, PrescriptionItem[]> = {
                nutrition: [], hydration: [], replacement: [], medication: [], antimicrobial: [],
                high_alert: [], inhalation: [], hemotherapy: [], care: [], nonstandard: [],
              };
              printItems.forEach(item => {
                const cat = item.category in map ? item.category : 'nonstandard' as PrescriptionCategory;
                map[cat].push(item);
              });
              return map;
            })()
          : itemsByCategory;
        return createPortal(
          <div
            id="prescription-print-root"
            aria-hidden={!showPrintPortal}
            style={{
              position: 'fixed',
              left: '-10000px',
              top: 0,
              width: '186mm',
              minHeight: '1px',
              opacity: 0,
              visibility: 'hidden',
              pointerEvents: 'none',
              background: '#ffffff',
            }}
          >
            <PrintablePrescription
              patient={patientParaImpressao}
              items={printItems}
              itemsByCategory={printItemsByCategory}
              digitalSignature={digitalSignature}
              prescriptionDate={prescriptionDate}
              hospitalName={currentHospital?.name || 'HOSPITAL MUNICIPAL'}
            />
          </div>,
          document.body
        );
      })()}

      {/* ===== FOOTER SUMMARY ===== */}
      <div className="rounded-lg border border-border bg-muted/40 p-4 flex items-center justify-between print:hidden shadow-[0_4px_16px_-6px_hsl(var(--primary)/0.18)] ring-1 ring-border/40">
        <div className="flex items-center gap-4 flex-wrap">
          <Badge variant="outline" className="gap-1 text-xs">
            <Pill className="h-3 w-3" /> {totalItems} itens
          </Badge>
          {suspendedItemsCount > 0 && (
            <Badge variant="destructive" className="gap-1 text-xs">
              <Pause className="h-3 w-3" /> {suspendedItemsCount} suspenso{suspendedItemsCount > 1 ? 's' : ''}
            </Badge>
          )}
          <span className="text-xs text-muted-foreground">
            {TAB_ORDER.map(cat => {
              const count = itemsByCategory[cat].length;
              if (count === 0) return null;
              return `${count} ${CATEGORY_CONFIG[cat].label.toLowerCase()}`;
            }).filter(Boolean).join(' · ')}
          </span>
        </div>
        <div className="flex gap-2 flex-wrap justify-end">
          <Button
            size="sm"
            variant="outline"
            onClick={handleSaveDraft}
            disabled={savingDraft || renewalPendingCount === 0 || !patient.name.trim()}
            className="gap-2 text-xs"
            title={
              renewalPendingCount === 0
                ? "Nenhum item pendente — só salva rascunho com itens ainda não validados"
                : `Salvar ${renewalPendingCount} ${(renewalPendingCount) === 1 ? 'item' : 'itens'} ${(renewalPendingCount) === 1 ? 'pendente' : 'pendentes'} como rascunho (visível só p/ você)`
            }
          >
            <Save className="h-3.5 w-3.5" />
            {savingDraft ? "Salvando..." : "Salvar Rascunho"}
          </Button>
          {/* Validar — espelha o botão do topo para conveniência do médico */}
          <Button
            size="sm"
            variant={prescriptionLocked ? "outline" : "default"}
            onClick={requestValidateAll}
            disabled={allItemsValidated || coordCannotValidate}
            className={cn(
              "gap-2 text-xs",
              !prescriptionLocked && "bg-released hover:bg-released text-white"
            )}
            title={allItemsValidated ? "Todos os itens já validados" : prescriptionLocked ? "Validar itens pendentes" : "Validar prescrição"}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {allItemsValidated ? "Validada" : prescriptionLocked ? "Validar pendentes" : "Validar"}
          </Button>
          {/* Aprazar — horarios automaticos (grade HMDM) com ajuste avulso; reabre a qualquer momento na vigencia */}
          {apzBarra && (
            <Button
              size="sm"
              variant="outline"
              onClick={abrirAprazamentoManual}
              disabled={!allItemsValidated}
              className={cn("gap-2 text-xs", apzBarra.aprazada && "border-primary/40 text-primary")}
              title={!allItemsValidated ? "Valide a prescrição para aprazar" : apzBarra.aprazada ? "Aprazada — revisar ou ajustar horários" : "Aprazamento automático pela grade HMDM, com horários avulsos"}
            >
              <CalendarClock className="h-3.5 w-3.5" />
              {apzBarra.aprazada ? "Aprazada" : "Aprazar"}
            </Button>
          )}
          {/* Imprimir — espelha o botão do topo para conveniência do médico */}
          <Button
            size="sm"
            onClick={() => {
              if (!allItemsValidated) {
                const pending = items.filter(i => i.status === 'active' && !isItemValidatedToday(i)).length;
                toast.error("Impressão bloqueada — há itens pendentes", {
                  description: `${pending} ${pending === 1 ? 'item aguarda' : 'itens aguardam'} validação. Valide ou exclua os itens pendentes antes de imprimir.`,
                });
                return;
              }
              handlePrint();
            }}
            className="gap-2 text-xs text-primary-foreground font-medium border-0 bg-primary hover:bg-primary/90 shadow-[0_2px_8px_-2px_hsl(217_90%_55%/0.55)] hover:shadow-[0_4px_14px_-2px_hsl(217_90%_55%/0.7)] transition-all ring-1 ring-inset ring-white/20"
            title="Imprimir a prescrição validada e, quando aplicável, as guias regulatórias"
          >
            <Printer className="h-3.5 w-3.5" /> Imprimir
          </Button>
        </div>
      </div>

      {/* Spacer para evitar que a barra de ações fixa do rodapé cubra o conteúdo final */}
      <div aria-hidden className="h-14 print:hidden" />

      {/* ===== DIALOGS ===== */}
      <SuspensionDialog
        open={suspendDialogOpen}
        onClose={() => { setSuspendDialogOpen(false); setSuspendTarget({}); }}
        onConfirm={confirmSuspend}
        itemName={suspendTarget.name}
        isBatch={suspendTarget.isBatch}
        batchCount={selectedIds.size}
      />
      <RenewalDialog
        open={renewDialogOpen}
        onClose={() => setRenewDialogOpen(false)}
        onConfirm={confirmRenewal}
        activeCount={activeItemsCount}
        suspendedCount={suspendedItemsCount}
      />
      {/* ===== PRÉ-VISUALIZAÇÃO DO PERFIL DE CUIDADO ===== */}
      <Dialog open={!!careProfilePreview} onOpenChange={(o) => { if (!o) setCareProfilePreview(null); }}>
        <DialogContent className="max-w-lg">
          {careProfilePreview && (() => {
            const { profile, selectedKeys } = careProfilePreview;
            const existingNames = new Set(items.filter(i => i.category === 'care').map(i => i.name));
            const structured = profile.items
              .map(id => ({ id, opt: CARE_OPTIONS.find(c => c.id === id) }))
              .filter(x => !!x.opt) as Array<{ id: string; opt: typeof CARE_OPTIONS[number] }>;
            const extras = profile.extraItems;
            const selectableCount =
              structured.filter(s => !existingNames.has(s.opt.name)).length +
              extras.filter(t => !existingNames.has(t)).length;
            const selectedCount = selectedKeys.size;
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-base">
                    {(() => { const PIcon = CATEGORY_ICONS[profile.icon] || ClipboardList; return <PIcon className="h-4 w-4" />; })()} Aplicar perfil: {profile.label}
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    Desmarque o que não se aplica antes de incluir. Itens já presentes na prescrição aparecem como "já incluído".
                  </DialogDescription>
                </DialogHeader>

                <div className="max-h-[55vh] overflow-y-auto space-y-2 pr-1">
                  {structured.length > 0 && (
                    <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground mt-1 mb-1">
                      Cuidados estruturados
                    </div>
                  )}
                  {structured.map(({ id, opt }) => {
                    const key = `id:${id}`;
                    const already = existingNames.has(opt.name);
                    const checked = !already && selectedKeys.has(key);
                    return (
                      <label
                        key={key}
                        className={`flex items-start gap-2 rounded-md border p-2 text-xs ${
                          already ? 'bg-muted/40 text-muted-foreground cursor-not-allowed' : 'hover:bg-accent/50 cursor-pointer'
                        }`}
                      >
                        <Checkbox
                          checked={checked}
                          disabled={already}
                          onCheckedChange={() => toggleCarePreviewKey(key)}
                          className="mt-1"
                        />
                        <span className="flex-1 leading-snug">
                          {opt.name}
                          {already && <span className="ml-2 text-xs italic">(já incluído)</span>}
                        </span>
                      </label>
                    );
                  })}

                  {extras.length > 0 && (
                    <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground mt-3 mb-1">
                      Recomendações adicionais
                    </div>
                  )}
                  {extras.map((text) => {
                    const key = `tx:${text}`;
                    const already = existingNames.has(text);
                    const checked = !already && selectedKeys.has(key);
                    return (
                      <label
                        key={key}
                        className={`flex items-start gap-2 rounded-md border p-2 text-xs ${
                          already ? 'bg-muted/40 text-muted-foreground cursor-not-allowed' : 'hover:bg-accent/50 cursor-pointer'
                        }`}
                      >
                        <Checkbox
                          checked={checked}
                          disabled={already}
                          onCheckedChange={() => toggleCarePreviewKey(key)}
                          className="mt-1"
                        />
                        <span className="flex-1 leading-snug">
                          {text}
                          {already && <span className="ml-2 text-xs italic">(já incluído)</span>}
                        </span>
                      </label>
                    );
                  })}

                  {selectableCount === 0 && (
                    <div className="text-xs text-muted-foreground text-center py-4">
                      Todos os itens deste perfil já estão na prescrição.
                    </div>
                  )}
                </div>

                <DialogFooter className="gap-2">
                  <Button variant="outline" size="sm" onClick={() => setCareProfilePreview(null)}>
                    Cancelar
                  </Button>
                  <Button
                    size="sm"
                    onClick={confirmApplyCareProfile}
                    disabled={selectedCount === 0}
                  >
                    Incluir {selectedCount} {selectedCount === 1 ? 'item selecionado' : 'itens selecionados'}
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      <DrugInteractionDialog
        open={interactionDialogOpen}
        onClose={() => setInteractionDialogOpen(false)}
        items={items}
        patientContext={{
          age: patient.age,
          sex: patient.sex,
          weight: patient.weight,
          allergies: patient.allergies,
        }}
      />

      {/* ===== DISPENSATION SLIP DIALOG ===== */}
      <Dialog open={!!dispensationSlip} onOpenChange={(o) => !o && setDispensationSlip(null)}>
        <DialogContent className="max-w-md print:max-w-none print:border-0 print:shadow-none">
          <DialogHeader className="print:hidden">
            <DialogTitle className="flex items-center gap-2">
              <Package className="h-5 w-5 text-primary" /> Guia de Dispensação
            </DialogTitle>
            <DialogDescription>
              Dispensação registrada com sucesso. Imprima a guia abaixo.
            </DialogDescription>
          </DialogHeader>
          {dispensationSlip && (
            <div className="border border-border rounded-lg p-4 space-y-3" id="dispensation-slip">
              <div className="text-center border-b border-border pb-2">
                <div className="text-xs font-semibold tracking-wider uppercase text-foreground">Guia de Dispensação Farmacêutica</div>
                <div className="font-mono text-lg font-semibold text-primary mt-1">{dispensationSlip.code}</div>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                <div><span className="text-muted-foreground">Paciente:</span> <span className="font-medium text-foreground">{dispensationSlip.patientName}</span></div>
                <div><span className="text-muted-foreground">Leito:</span> <span className="font-medium text-foreground">{dispensationSlip.bed}</span></div>
                <div><span className="text-muted-foreground">Data/Hora:</span> <span className="font-medium text-foreground">{dispensationSlip.date}</span></div>
                {patient.encounterCode && <div><span className="text-muted-foreground">Atendimento:</span> <span className="font-mono font-medium text-foreground">{patient.encounterCode}</span></div>}
              </div>
              <div className="border-t border-border pt-2">
                <div className="text-xs font-medium text-muted-foreground tracking-wider mb-2">ITENS DISPENSADOS ({dispensationSlip.items.length})</div>
                <div className="space-y-1">
                  {dispensationSlip.items.map((item, i) => (
                    <div key={item.id} className="flex items-start gap-2 text-xs py-1 border-b border-border/30 last:border-0">
                      <span className="font-mono text-muted-foreground w-5 shrink-0 text-right">{i + 1}.</span>
                      <div className="flex-1 min-w-0">
                        <span className="font-medium text-foreground">{item.name}</span>
                        {item.presentation && item.presentation !== '-' && (
                          <span className="text-muted-foreground ml-1">({item.presentation})</span>
                        )}
                        {(item.dose && item.dose !== '-') || (item.route && item.route !== '-') || (item.posology && item.posology !== '-') ? (
                          <span className="text-muted-foreground ml-1">
                            {[
                              item.dose && item.dose !== '-' ? composeDoseLabel(item) : null,
                              item.route && item.route !== '-' ? item.route : null,
                              item.posology && item.posology !== '-' ? item.posology : null,
                            ].filter(Boolean).join(' · ')}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-border text-xs text-muted-foreground">
                <span>Dispensado por: {user?.email?.split('@')[0] || '—'}</span>
                <span>Arsen · Dispensação Digital</span>
              </div>
            </div>
          )}
          <DialogFooter className="print:hidden">
            <Button variant="outline" size="sm" onClick={() => setDispensationSlip(null)}>Fechar</Button>
            <Button size="sm" onClick={() => {
              const el = document.getElementById('dispensation-slip');
              if (el) {
                const printW = window.open('', '_blank', 'width=400,height=600');
                if (printW) {
                  const escH = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]!));
                  printW.document.write(`<html><head><title>Guia ${escH(dispensationSlip?.code)}</title><style>body{font-family:system-ui,-apple-system,sans-serif;padding:12px;font-size:11px;color:#0f172a}*{margin:0;padding:0;box-sizing:border-box}.slip{border:1px solid #cbd5e1;border-radius:6px;padding:12px}.center{text-align:center}.mono{font-family:monospace}.bold{font-weight:700}.code{font-size:18px;font-weight:800;margin:4px 0}.grid{display:grid;grid-template-columns:1fr 1fr;gap:2px 12px}.sep{border-top:1px solid #e2e8f0;padding-top:6px;margin-top:6px}.item{display:flex;gap:6px;padding:2px 0;border-bottom:1px solid #f1f5f9}.muted{color:#64748b}.footer{display:flex;justify-content:space-between;font-size:9px;color:#94a3b8}</style></head><body>`);
                  printW.document.write('<div class="slip">');
                  printW.document.write(`<div class="center"><div class="bold" style="text-transform:uppercase;letter-spacing:1px;font-size:9px">Guia de Dispensação Farmacêutica</div><div class="mono code">${escH(dispensationSlip?.code)}</div></div>`);
                  printW.document.write('<div class="sep grid">');
                  printW.document.write(`<div><span class="muted">Paciente:</span> <strong>${escH(dispensationSlip?.patientName)}</strong></div>`);
                  printW.document.write(`<div><span class="muted">Leito:</span> <strong>${escH(dispensationSlip?.bed)}</strong></div>`);
                  printW.document.write(`<div><span class="muted">Data:</span> ${escH(dispensationSlip?.date)}</div>`);
                  if (patient.encounterCode) printW.document.write(`<div><span class="muted">Atend:</span> <span class="mono">${escH(patient.encounterCode)}</span></div>`);
                  printW.document.write('</div>');
                  printW.document.write('<div class="sep"><div class="bold" style="font-size:9px;letter-spacing:1px;margin-bottom:4px">ITENS DISPENSADOS</div>');
                  dispensationSlip?.items.forEach((item, i) => {
                    printW.document.write(`<div class="item"><span class="mono muted" style="width:16px;text-align:right">${i+1}.</span><div><strong>${escH(item.name)}</strong>${item.presentation && item.presentation !== '-' ? ` (${escH(item.presentation)})` : ''} — ${escH(item.quantity||'1')} ${escH(item.quantityUnit||'un')}${item.dose && item.dose !== '-' ? ` · ${escH(item.dose)}` : ''}${item.route && item.route !== '-' ? ` · ${escH(item.route)}` : ''}</div></div>`);
                  });
                  printW.document.write('</div>');
                  printW.document.write(`<div class="sep footer"><span>Dispensado por: ${escH(user?.email?.split('@')[0] || '—')}</span><span>Arsen</span></div>`);
                  printW.document.write('</div></body></html>');
                  printW.document.close();
                  printW.print();
                }
              }
            }} className="gap-2">
              <Printer className="h-3.5 w-3.5" /> Imprimir Guia
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pop-up de confirmação para "Nova" prescrição */}
      <NewPrescriptionChoiceDialog
        open={newRxChoiceOpen}
        onClose={() => setNewRxChoiceOpen(false)}
        hasCurrentItems={items.length > 0}
        onStartBlank={handleNewPrescription}
        onCopyPrevious={handleCopyPreviousFlow}
      />

      {/* Seletor de tipo da prescrição extra */}
      <ExtraPrescriptionChooserDialog
        open={extraChooserOpen}
        onClose={() => setExtraChooserOpen(false)}
        onPick={(cat, pick) => {
          setExtraInitialCategory(cat);
          setExtraInitialPick(pick ?? null);
          setExtraPrescriptionOpen(true);
        }}
        catalog={Object.values(UNIFIED_CATALOG).flat()}
      />

      {/* Extra Prescription Dialog */}
      <ExtraPrescriptionDialog
        open={extraPrescriptionOpen}
        onClose={() => { setExtraPrescriptionOpen(false); setExtraInitialPick(null); }}
        initialCategory={extraInitialCategory}
        initialPick={extraInitialPick}
        patient={patientParaImpressao}
        parentPrescriptionId={currentPrescriptionId}
        parentPrescriptionVersion={versionHistory.find(v => v.id === currentPrescriptionId)?.version ?? null}
        hospitalName={currentHospital?.name}
        doctorName={digitalSignature?.doctorName}
        doctorCrm={digitalSignature?.crm}
        sectorLabel={`Prescrição Médica — ${patient.unit || 'Anexo Extra'}`}
        onAddItems={(newItems) => {
          setItems(prev => [...prev, ...newItems]);
          const agoraCount = newItems.filter(i => isNowInterval(i.posology) || (i.flags as readonly string[]).includes('ag')).length;
          const scheduledCount = newItems.length - agoraCount;
          toast.success(`${newItems.length} ${(newItems.length) === 1 ? 'item' : 'itens'} extra ${(newItems.length) === 1 ? 'adicionado' : 'adicionados'}`, {
            description: agoraCount > 0
              ? `${agoraCount} "Agora" (não renovam)${scheduledCount > 0 ? ` + ${scheduledCount} de horário (renovam)` : ''}`
              : `${scheduledCount} de horário (serão incorporados na renovação)`,
          });
          // Roteia para o fluxo especializado pelo tipo dos ITENS adicionados
          // (ARS-02: a extra pode misturar tipos; antes seguia so o seletor).
          // O tipo escolhido no seletor continua valendo (item livre nasce como
          // "medication" e, escolhido Antimicrobiano/MAV, o fluxo abria antes).
          const fluxos = fluxosAposAdicionar(newItems);
          if (fluxos.guiaAntimicrobiano || extraInitialCategory === 'antimicrobial') {
            setTimeout(() => setAntimicrobialGuideOpen(true), 250);
          } else if (fluxos.formularioAltaVigilancia || extraInitialCategory === 'high_alert') {
            setTimeout(() => setPsychotropicFormOpen(true), 250);
          }
        }}
        allMedications={Object.values(UNIFIED_CATALOG).flat()}
      />

      {/* Antimicrobial Guide Dialog */}
      <AntimicrobialGuideDialog
        open={antimicrobialGuideOpen}
        onOpenChange={(open) => {
          if (open) invalidateMedicationCatalog(); // força revalidação do catálogo
          setAntimicrobialGuideOpen(open);
          if (!open) { setPendingAntimicrobialMed(null); setPendingAtbMode(null); }
        }}
        patient={patient}
        antimicrobialItems={
          pendingAntimicrobialMed
            ? [{
                id: 'pending',
                name: pendingAntimicrobialMed.name,
                presentation: pendingAntimicrobialMed.presentation || '',
                // Dose: usa defaultDose se preenchido; senão extrai concentração da presentation
                // (ex: Penicilina G tem defaultDose=null mas presentation="5.000.000UI — fr-amp")
                dose: pendingAntimicrobialMed.defaultDose
                  || (pendingAntimicrobialMed.presentation?.includes(' — ')
                    ? pendingAntimicrobialMed.presentation.split(' — ')[0].trim()
                    : ''),
                route: pendingAntimicrobialMed.defaultRoute,
                posology: pendingAntimicrobialMed.defaultPosology,
                category: 'antimicrobial',
                status: 'active',
              }]
            : pendingAtbMode
              ? [] // Nova ATB do zero (acréscimo / troca / inicial)
              : items.filter(i => i.category === 'antimicrobial').map(i => ({
                  id: i.id, name: i.name,
                  presentation: i.presentation || '', // preserva presentation do item existente
                  dose: i.dose, route: i.route, posology: i.posology,
                  category: i.category, status: i.status,
                }))
        }
        doctorName={digitalSignature?.doctorName}
        doctorCrm={digitalSignature?.crm}
        hospitalName={currentHospital?.name}
        onConfirm={handleAntimicrobialConfirm}
        cursosEmAndamento={cursosAtbEmCurso}
        mode={(pendingAntimicrobialMed || pendingAtbMode) ? 'prescribe' : 'review'}
        patientId={searchParams.get('patientId') || undefined}
      />

      {/* ATM Status Dialog — acompanhamento + nova solicitação */}
      <AtmStatusDialog
        open={atmStatusOpen}
        onOpenChange={(open) => {
          setAtmStatusOpen(open);
          // Cleanup ao fechar: limpa o med vindo da busca SE não estamos
          // transitando para a guia (caso contrário, o seed seria perdido).
          if (!open && !transitioningToAtmGuideRef.current) {
            setPendingAntimicrobialMed(null);
          }
        }}
        activeItems={items
          .filter(i => i.category === 'antimicrobial' && i.status === 'active')
          .map(i => ({
            id: i.id, name: i.name, presentation: i.presentation,
            dose: i.dose, quantity: i.quantity, quantityUnit: i.quantityUnit,
            route: i.route, posology: i.posology,
            status: i.status, atbStartDate: i.atbStartDate, atbPlannedDays: i.atbPlannedDays,
            atbInfectionSite: i.atbInfectionSite,
            // Terceiro elo da mesma corrente: o dialogo declara estes campos
            // desde sempre, mas a prescricao parava de repassar no
            // atbInfectionSite. Justificativa e cultura chegavam vazias.
            atbJustification: i.atbJustification,
            atbCultureCollected: i.atbCultureCollected,
            atbCultureResult: i.atbCultureResult,
            atbGuideSnapshot: i.atbGuideSnapshot,
            atbEdicoes: i.atbEdicoes,
          }))
        }
        onSuspendItem={(id) => {
          setItems(prev => prev.map(it => it.id === id ? { ...it, status: 'suspended' } : it));
          toast.success("Antibiótico suspenso");
        }}
        onReprintItem={async (it) => {
          try {
            await imprimirGuiasAtm([it]);
            toast.success("2ª via da Guia ATM enviada para impressão");
          } catch (err) {
            console.error(err);
            toast.error("Não foi possível reimprimir Guia ATM");
          }
        }}
        onReprintAll={async (its) => {
          try {
            await imprimirGuiasAtm(its);
            toast.success(`Guia ATM consolidada (${its.length} antibióticos) enviada para impressão`);
          } catch (err) {
            console.error(err);
            toast.error("Não foi possível reimprimir Guia ATM consolidada");
          }
        }}
        onUpdateGuide={atualizarGuiaAtm}
        onPrintUpdated={async (itemId, opcoes) => {
          const it = items.find(i => i.id === itemId);
          if (!it) return;
          try {
            await imprimirGuiasAtm([it as AtmStatusItem], { updated: true, manualSignature: !!opcoes?.assinaturaManual });
            toast.success(opcoes?.assinaturaManual
              ? "Guia ATM aberta para assinatura manual — imprima ou salve em PDF"
              : "Guia ATM atualizada enviada para impressão");
          } catch (err) {
            console.error(err);
            toast.error("Não foi possível imprimir a Guia ATM atualizada");
          }
        }}
        onStartNew={(mode, suspendIds) => {
          if (mode === 'troca' && suspendIds.length > 0) {
            setItems(prev => prev.map(it => suspendIds.includes(it.id) ? { ...it, status: 'suspended' } : it));
            toast.info(`${suspendIds.length} ${(suspendIds.length) === 1 ? 'antibiótico' : 'antibióticos'} ${(suspendIds.length) === 1 ? 'suspenso' : 'suspensos'} — preencha o substituto na Guia ATM.`);
          }
          setPendingAtbMode(mode);
          transitioningToAtmGuideRef.current = true;
          setTimeout(() => {
            setAntimicrobialGuideOpen(true);
            transitioningToAtmGuideRef.current = false;
          }, 150);
        }}
        onExtendItem={(itemId, newPlannedDays, justification) => {
          estenderEsquemaAtb(itemId, newPlannedDays, justification);
        }}
      />

      {/* Psychotropic Form Dialog */}
      <PsychotropicFormDialog
        open={psychotropicFormOpen}
        onOpenChange={(o) => { setPsychotropicFormOpen(o); if (!o) setPsychotropicFormMode('edit'); }}
        patient={patient}
        controlledItems={items.filter(i => {
          if (i.status !== 'active') return false;
          if (findRegulatoryInfo(i.name)?.controlled) return true;
          const cat = findControlledCatalog?.(i.name);
          if (cat?.controlled) return true;
          return !cat && (i.category === 'high_alert' || isPsychotropicMedication(i.name));
        }).map(i => ({ id: i.id, name: i.name, dose: i.dose, route: i.route, posology: i.posology, category: i.category, status: i.status, highAlert: i.highAlert }))}
        doctorName={digitalSignature?.doctorName}
        doctorCrm={digitalSignature?.crm}
        hospitalName={currentHospital?.name}
        mode={psychotropicFormMode}
        cidPrimary={admissionCidPrimary}
      />

      {/* Print Guides Dialog */}
      <Dialog open={printGuidesOpen} onOpenChange={setPrintGuidesOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Printer className="h-5 w-5 text-primary" />
              Imprimir prescrição
            </DialogTitle>
            <DialogDescription className="text-xs">
              Esta prescrição contém itens com guias regulatórias associadas. Selecione o que deseja imprimir.
            </DialogDescription>
          </DialogHeader>
          {/* Renderizado a partir de buildPrescriptionPrintOptions — o MESMO
              catálogo que a etapa pós-validação usa. Antes os três rótulos
              existiam duplicados aqui em JSX: mudar um e esquecer o outro faria
              os dois diálogos descreverem a mesma escolha de formas
              diferentes. */}
          <div className="space-y-3 py-2">
            {(buildPrescriptionPrintOptions(hasActiveAtb, hasActivePsy) ?? []).map((opt) => {
              const regulatoria = opt.id !== "prescricao";
              const marcado =
                opt.id === "prescricao" ? printPrescription
                : opt.id === "atm" ? printGuideAtm
                : printGuidePsy;
              const alternar = (v: boolean) => {
                if (opt.id === "prescricao") setPrintPrescription(v);
                else if (opt.id === "atm") setPrintGuideAtm(v);
                else setPrintGuidePsy(v);
              };
              return (
                <label
                  key={opt.id}
                  className={cn(
                    "flex items-start gap-3 p-3 rounded-md border cursor-pointer",
                    regulatoria
                      ? "border-primary/30 bg-primary/5 hover:bg-primary/10"
                      : "border-border hover:bg-muted/30",
                  )}
                >
                  <Checkbox checked={marcado} onCheckedChange={(v) => alternar(!!v)} className="mt-1" />
                  <div className="text-xs">
                    <div className={cn(
                      "font-medium",
                      regulatoria && "text-primary",
                    )}>
                      {opt.label}
                    </div>
                    <div className="text-muted-foreground">{opt.description}</div>
                  </div>
                </label>
              );
            })}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" size="sm" onClick={() => setPrintGuidesOpen(false)}>Cancelar</Button>
            <Button size="sm" onClick={() => executePrintSelection()} className="gap-2" disabled={!printPrescription && !printGuideAtm && !printGuidePsy}>
              <Printer className="h-3.5 w-3.5" /> Imprimir selecionados
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* TEV Protocol Dialog */}
      <TevProtocolDialog
        open={tevProtocolOpen}
        onOpenChange={setTevProtocolOpen}
        patient={patient ? { name: patient.name, age: patient.age, bed: patient.bed, weight: patient.weight } : null}
        onAddToPrescription={(med) => addItem(med)}
      />

      {/* MAV — High-Alert Medications Guide */}
      <HighAlertGuideDialog
        open={highAlertGuideOpen}
        onOpenChange={setHighAlertGuideOpen}
        onAddItem={(med) => { addItem(med); }}
      />

      {/* Insulinoterapia — Assistente inteligente */}
      <InsulinTherapyDialog
        open={insulinDialogOpen}
        onOpenChange={(v) => {
          setInsulinDialogOpen(v);
          if (!v) { setPendingInsulinMed(null); setEditingInsulinItemId(null); }
        }}
        medicationName={pendingInsulinMed?.name ?? (editingInsulinItemId ? (items.find(i => i.id === editingInsulinItemId)?.name ?? '') : '')}
        initialWeightKg={patient?.weight ? Number(String(patient.weight).replace(',', '.')) || undefined : undefined}
        existingPlan={editingInsulinItemId ? items.find(i => i.id === editingInsulinItemId)?.insulinPlan : undefined}
        onConfirm={(plan) => {
          const desc = describeInsulinPlan(plan);
          // Remove o item genérico "Esquema de correção de insulina (Regular SC conforme HGT)"
          // sempre que o médico confirma um plano no assistente — evita duplicidade no PDF
          // (item NPH/Basal-Bolus correto + item genérico Regular Resgate).
          const stripGenericScheme = (list: PrescriptionItem[]) => {
            const isGeneric = (it: PrescriptionItem) =>
              it.status === 'active'
              && !(it as any).insulinPlan
              && /esquema.*correc.*insulin/i.test(it.name.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
            const removed = list.filter(isGeneric).length;
            if (removed === 0) return list;
            toast.info(`Esquema genérico de correção removido (${removed}) — substituído pelo plano configurado.`);
            return list.filter(it => !isGeneric(it));
          };
          if (editingInsulinItemId) {
            // Sincroniza o NOME com o esquema novo (mesma regra da criacao). Sem
            // isso, ao editar o esquema (ex.: EV Continua -> Basal-Bolus) o nome
            // ficava congelado no headline antigo enquanto o corpo mostrava o novo
            // (nome e corpo dessincronizados no impresso, que le item.name).
            setItems(prev => stripGenericScheme(prev).map(it => it.id === editingInsulinItemId
              ? { ...it, insulinPlan: plan, name: `Insulinoterapia — ${desc.headline}` } // instructions não é mais usado p/ insulina — evita duplicação no impresso
              : it
            ));
            toast.success('Plano de insulinoterapia atualizado');
          } else if (pendingInsulinMed) {
            const baseItem = createItem(pendingInsulinMed);
            const grouped: PrescriptionItem = {
              ...baseItem,
              name: `Insulinoterapia — ${desc.headline}`,
              dose: plan.scheme === 'gik'
                ? `${plan.gikInsulinUnits ?? 10} UI EV`
                : (plan.totalDailyDose ? `${plan.totalDailyDose} U/dia` : (baseItem.dose || 'conforme esquema')),
              // GIK (hipercalemia) e infusao EV UNICA, nao contínua: via EV, dose
              // unica, sem flag de bomba (BIC).
              route: (plan.scheme === 'iv_continuous' || plan.scheme === 'gik') ? 'Intravenosa' : 'Subcutânea',
              posology: plan.scheme === 'iv_continuous' ? 'BIC' : plan.scheme === 'gik' ? 'Dose única' : (plan.hgtFrequency ?? 'conforme esquema'),
              schedule: plan.scheme === 'iv_continuous' ? 'contínuo' : plan.scheme === 'gik' ? 'ACM (hipercalemia)' : 'múltiplos horários',
              insulinPlan: plan, // instructions não é mais usado p/ insulina — evita duplicação no impresso
              highAlert: true,
              securityCategory: 'MAV',
              doubleCheck: true,
              flags: plan.scheme === 'iv_continuous' ? ['bi' as PrescriptionFlag] : baseItem.flags,
            };
            setItems(prev => [...stripGenericScheme(prev), grouped]);
            toast.success(`${desc.headline}`, {
              description: 'ALTA VIGILÂNCIA · esquema completo gerado para enfermagem.',
              duration: 4000,
            });
            // Abre só o esquema recém-criado, com anel de alta vigilância —
            // antes expandia toda a seção de alta vigilância. (22/07/2026.)
            focusNewItem(grouped.id, 'ring-critical');
          }
        }}
      />

      {/* Care Catalog Dialog — só cuidados de suporte (sinais vitais, decúbito, fisio, fono, curativos) */}
      <CareCatalogDialog
        open={careCatalogOpen}
        onOpenChange={setCareCatalogOpen}
        onAddItem={(entry) => {
          // O disparo do popup de esquema de correção já é centralizado em
          // addItem() — cobre este caminho junto com todos os outros
          // (busca direta, atalhos, etc.), sem precisar repetir aqui.
          addItem(entry);
        }}
        onAddBulk={(structured, extras, profile) => {
          const existingNames = new Set(items.filter(i => i.category === 'care').map(i => i.name));
          const newItems: PrescriptionItem[] = [];
          for (const careMed of structured) {
            if (!existingNames.has(careMed.name)) {
              newItems.push(createItem(careMed));
              existingNames.add(careMed.name);
            }
          }
          for (const extraText of extras) {
            if (!existingNames.has(extraText)) {
              newItems.push({
                id: crypto.randomUUID(),
                name: extraText,
                presentation: '-', dose: '-', route: '-',
                posology: '-', schedule: '-', instructions: '',
                category: 'care', flags: [], highAlert: false, status: 'active',
              });
              existingNames.add(extraText);
            }
          }
          if (newItems.length > 0) {
            setItems(prev => [...prev, ...newItems]);
            toast.success(`${newItems.length} ${(newItems.length) === 1 ? 'cuidado' : 'cuidados'} ${(newItems.length) === 1 ? 'adicionado' : 'adicionados'}${profile ? ` — ${profile.label}` : ''}`);
            const addedGlycemic = newItems.some(i => isGlycemicControlName(i.name));
            if (addedGlycemic) {
              setInsulinSchemePromptOpen(true);
            }
          } else {
            toast.info('Todos os cuidados selecionados já constam na prescrição');
          }
          if (profile) setAppliedCareProfiles(prev => new Set(prev).add(profile.id));
        }}
        appliedProfileIds={appliedCareProfiles}
        patientName={patient?.name}
        setor={patient?.unit}
      />

      {/* Pop-up de alterações não salvas — botão Voltar do browser (popstate) */}
      <AlertDialog open={backBlockerOpen} onOpenChange={setBackBlockerOpen}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-sm">
              <AlertTriangle className="h-4 w-4 text-warning shrink-0" />
              Prescrição com alterações não salvas
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground">
              Você tem alterações na prescrição que ainda não foram salvas. Deseja salvar um rascunho antes de sair?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-2 mt-2">
            <AlertDialogAction
              className="w-full"
              onClick={async () => {
                try {
                  await persistItems(items, { mode: 'update', silent: true });
                  toast.success('Rascunho salvo');
                } catch {
                  toast.error('Não foi possível salvar o rascunho');
                } finally {
                  setBackBlockerOpen(false);
                  window.history.go(-2);
                }
              }}
            >
              Salvar rascunho e sair
            </AlertDialogAction>
            <AlertDialogCancel
              className="w-full"
              onClick={() => { setBackBlockerOpen(false); window.history.go(-2); }}
            >
              Sair sem salvar
            </AlertDialogCancel>
            <Button
              variant="ghost"
              size="sm"
              className="w-full text-xs"
              onClick={() => setBackBlockerOpen(false)}
            >
              Cancelar — continuar editando
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {/* Pop-up: sugerir incluir esquema padrão de correção de insulina ao adicionar controle glicêmico */}
      <AlertDialog open={insulinSchemePromptOpen} onOpenChange={setInsulinSchemePromptOpen}>
        <AlertDialogContent className="max-w-sm w-[calc(100vw-2rem)] p-4">
          <AlertDialogHeader className="space-y-2">
            <AlertDialogTitle className="flex items-center gap-2 text-sm">
              <Syringe className="h-4 w-4 text-primary shrink-0" />
              Incluir esquema de correção de insulina?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground leading-snug">
                  Insulina Regular SC conforme HGT — esquema padrão:
                </p>
                <div className="rounded-md border bg-muted/40 px-2 py-2 font-mono text-xs leading-5 space-y-0">
                  <div className="flex justify-between gap-2"><span className="text-destructive font-medium">&lt;70 mg/dL</span><span>SG 50% 40 mL EV + reavaliar 15 min</span></div>
                  <div className="flex justify-between gap-2"><span className="text-muted-foreground">70–149</span><span>não administrar</span></div>
                  <div className="flex justify-between gap-2"><span>150–200</span><span>2 UI SC</span></div>
                  <div className="flex justify-between gap-2"><span>201–250</span><span>4 UI SC</span></div>
                  <div className="flex justify-between gap-2"><span>251–300</span><span>6 UI SC</span></div>
                  <div className="flex justify-between gap-2"><span>301–350</span><span>8 UI SC</span></div>
                  <div className="flex justify-between gap-2"><span>351–400</span><span>10 UI SC + comunicar médico</span></div>
                  <div className="flex justify-between gap-2"><span className="text-destructive font-medium">&gt;400</span><span>chamar médico imediatamente</span></div>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-2 mt-3">
            <AlertDialogAction
              className="w-full"
              onClick={() => {
                const schemeName = 'Esquema de correção de insulina (Regular SC conforme HGT)';
                if (items.some(i => i.name === schemeName && i.status === 'active')) {
                  toast.info('Esquema já está na prescrição');
                  return;
                }
                const instructions =
                  '<70 mg/dL: SG 50% 40 mL EV + reavaliar em 15 min | 70-149: não administrar | ' +
                  '150-200: 2 UI SC | 201-250: 4 UI SC | 251-300: 6 UI SC | 301-350: 8 UI SC | ' +
                  '351-400: 10 UI SC + comunicar médico | >400: chamar médico imediatamente';
                setItems(prev => [...prev, {
                  id: crypto.randomUUID(),
                  name: schemeName,
                  presentation: 'Insulina Regular 100 UI/mL',
                  dose: 'Conforme HGT',
                  route: 'Subcutânea',
                  posology: 'Conforme glicemia capilar',
                  schedule: 'Atrelado ao HGT',
                  instructions,
                  category: 'care',
                  flags: [],
                  highAlert: true,
                  status: 'active',
                }]);
                toast.success('Esquema de correção adicionado aos Cuidados');
              }}
            >
              <Syringe className="h-3.5 w-3.5 mr-2" /> Sim, adicionar aos Cuidados
            </AlertDialogAction>
            <div className="flex gap-2">
              <AlertDialogCancel className="flex-1 h-8 text-xs">Não, somente HGT</AlertDialogCancel>
              <Button
                type="button"
                variant="outline"
                className="flex-1 h-8 text-xs gap-1"
                onClick={() => {
                  setInsulinSchemePromptOpen(false);
                  setPendingInsulinMed({
                    id: 'insulin-custom-from-hgt-prompt',
                    name: 'Insulina',
                    presentation: '100UI/mL - Frasco', defaultDose: 'Conforme esquema', defaultRoute: 'Subcutânea',
                    defaultPosology: 'Conforme esquema', defaultSchedule: '-', category: 'high_alert', highAlert: true,
                  });
                  setEditingInsulinItemId(null);
                  setInsulinDialogOpen(true);
                }}
              >
                <Syringe className="h-3 w-3" /> Editar esquema
              </Button>
            </div>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {/* Pop-up orientativo após anexar antimicrobianos via Guia ATM */}
      <AlertDialog
        open={atbAttachNotice.open}
        onOpenChange={(v) => setAtbAttachNotice(prev => ({ ...prev, open: v }))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Antimicrobianos anexados à prescrição</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                {atbAttachNotice.names.length > 0 && (
                  <div className="rounded-md border bg-muted/40 p-2 text-xs">
                    <div className="font-medium mb-1">Itens incluídos:</div>
                    <ul className="list-disc pl-4 space-y-1">
                      {atbAttachNotice.names.map((n, i) => <li key={i}>{n}</li>)}
                    </ul>
                  </div>
                )}
                {atbAttachNotice.isFirstDay ? (
                  <div className="rounded-md border-l-[3px] border-l-amber-500 bg-warning-soft/70 p-2 text-xs leading-relaxed">
                    <strong>Atenção — D1 (primeiro dia de antibiótico):</strong> ao imprimir a prescrição
                    do dia, é obrigatório anexar a <strong>Guia ATM em 2 vias</strong> (1 via para a
                    farmácia/CCIH e 1 via para o prontuário). Marque "Imprimir Guia ATM" no botão de
                    impressão da prescrição.
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Continuação de antibiótico já em curso. A Guia ATM <strong>não precisa</strong>
                    ser reimpressa diariamente — apenas no D1, na troca de esquema ou no escalonamento.
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  A duração programada (7, 10, 14 dias) e o sítio infeccioso ficam visíveis no cabeçalho
                  roxo do item — você pode editar a qualquer momento.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setAtbAttachNotice(prev => ({ ...prev, open: false }))}>
              Entendi
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Fim do esquema antimicrobiano (25/12/2026) */}
      <AtbFimEsquemaDialog
        open={atbFim.open}
        itens={itensFimEsquema(atbFim.acao)}
        modo={atbFim.acao?.type === 'decisao' ? 'decisao' : 'validacao'}
        onEstender={estenderEsquemaAtb}
        onEncerrar={encerrarEsquemaAtb}
        onCancelar={() => setAtbFim({ open: false, acao: null })}
        onContinuar={() => {
          const acao = atbFim.acao;
          const hoje = diaClinico();
          for (const i of itensFimEsquema(acao)) if (i.esquema.situacao === 'ultimo') atbCienteUltimoDiaRef.current.add(`${i.id}::${hoje}`);
          setAtbFim({ open: false, acao: null });
          if (acao?.type === 'all') requestValidateAll();
          else if (acao?.type === 'item') requestValidateItem(acao.itemId);
        }}
      />

      <Dialog open={quickTemplatesDialogOpen} onOpenChange={setQuickTemplatesDialogOpen}>

        <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Zap className="h-4 w-4 text-warning" />
              Templates de Prescrição Rápida
            </DialogTitle>
            <DialogDescription className="text-xs">
              Aplique combinações clínicas pré-definidas com 1 clique. Templates compartilhados ficam disponíveis para todo o hospital.
            </DialogDescription>
          </DialogHeader>

          {/* Filters + actions */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={templateSearchQuery}
                onChange={(e) => setTemplateSearchQuery(e.target.value)}
                placeholder="Buscar template (sepse, pós-op, DPOC...)"
                className="pl-8 h-8 text-xs"
              />
            </div>
            <div className="flex items-center gap-1">
              {(["all", "shared", "personal"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setTemplateScopeFilter(s)}
                  className={cn(
                    "text-xs font-medium px-3 py-1 rounded-full border transition-all",
                    templateScopeFilter === s
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-muted/30 text-muted-foreground border-border/50 hover:bg-muted/60"
                  )}
                >
                  {s === "all" ? "Todos" : s === "shared" ? "Compartilhados" : "Meus"}
                </button>
              ))}
            </div>
            <Button
              variant="default"
              size="sm"
              className="h-8 text-xs gap-1"
              onClick={() => {
                if (items.length === 0) {
                  toast.error("Adicione itens à prescrição antes de salvar como template");
                  return;
                }
                setSaveTemplateDialogOpen(true);
              }}
            >
              <Save className="h-3.5 w-3.5" />
              Salvar atual como template
            </Button>
          </div>

          {/* List */}
          <div className="flex-1 overflow-y-auto space-y-2 mt-1">
            {quickTemplatesLoading ? (
              <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Carregando templates...
              </div>
            ) : (() => {
              const q = templateSearchQuery.toLowerCase().trim();
              const filtered = quickTemplates.filter((t) => {
                if (templateScopeFilter !== "all" && t.scope !== templateScopeFilter) return false;
                if (!q) return true;
                return (
                  t.name.toLowerCase().includes(q) ||
                  (t.description || "").toLowerCase().includes(q) ||
                  t.clinical_category.toLowerCase().includes(q) ||
                  t.items.some((i) => (i.name || "").toLowerCase().includes(q))
                );
              });
              if (filtered.length === 0) {
                return (
                  <div className="text-center py-8 text-sm text-muted-foreground">
                    Nenhum template encontrado.
                  </div>
                );
              }
              return filtered.map((tpl) => (
                <div
                  key={tpl.id}
                  className="rounded-lg border border-border bg-card p-3 hover:border-primary/40 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-medium text-foreground">{tpl.name}</h4>
                        <Badge variant="outline" className="text-xs px-2 py-0 h-4">
                          {tpl.clinical_category}
                        </Badge>
                        <Badge
                          variant={tpl.scope === "shared" ? "secondary" : "outline"}
                          className="text-xs px-2 py-0 h-4"
                        >
                          {tpl.scope === "shared" ? "Hospital" : "Pessoal"}
                        </Badge>
                        {tpl.use_count > 0 && (
                          <span className="text-xs text-muted-foreground">
                            usado {tpl.use_count}x
                          </span>
                        )}
                      </div>
                      {tpl.description && (
                        <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                          {tpl.description}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-1">
                        {tpl.items.slice(0, 6).map((it, i) => (
                          <span
                            key={i}
                            className="text-xs px-2 py-1 rounded-md bg-muted/60 text-foreground border border-border/50"
                          >
                            {it.name}
                            {it.dose ? ` · ${it.dose}` : ""}
                          </span>
                        ))}
                        {tpl.items.length > 6 && (
                          <span className="text-xs px-2 py-1 rounded-md bg-muted/40 text-muted-foreground">
                            +{tpl.items.length - 6}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <Button
                        size="sm"
                        className="h-7 text-xs gap-1"
                        onClick={() => applyQuickTemplate(tpl)}
                      >
                        <Plus className="h-3 w-3" /> Aplicar
                      </Button>
                      {tpl.created_by === user?.id && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 text-xs text-destructive hover:text-destructive"
                          onClick={() => deleteQuickTemplate(tpl.id)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ));
            })()}
          </div>
        </DialogContent>
      </Dialog>

      {/* Save Current as Template Dialog */}
      <SaveTemplateDialog
        open={saveTemplateDialogOpen}
        onOpenChange={setSaveTemplateDialogOpen}
        currentItems={items}
        hospitalUnitId={currentHospital?.id || null}
        stateId={currentState?.id || null}
        onSave={async (input) => {
          const ok = await saveQuickTemplate(input);
          if (ok) setSaveTemplateDialogOpen(false);
        }}
      />

      {/* Dose Calculator Dialog (peso/SC) */}
      <DoseCalculatorDialog
        open={doseCalcOpen}
        onClose={() => setDoseCalcOpen(false)}
        initialMedication={doseCalcInitialMed}
        initialWeight={patient.weight}
        onApply={applyDoseCalculatorResult}
      />

      {/* Keyboard Shortcuts Help Dialog */}
      <Dialog open={shortcutsHelpOpen} onOpenChange={setShortcutsHelpOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Zap className="h-4 w-4 text-primary" />
              Atalhos de teclado · Prescrição
            </DialogTitle>
            <DialogDescription className="text-xs">
              Use atalhos para agilizar o fluxo. Funcionam em qualquer lugar da página.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            {[
              { keys: ["Ctrl/⌘", "K"], desc: "Focar na busca de itens" },
              { keys: ["/"], desc: "Focar na busca (alternativa)" },
              { keys: ["Ctrl/⌘", "D"], desc: "Duplicar itens selecionados" },
              { keys: ["Ctrl/⌘", "Y"], desc: "Repetir prescrição anterior" },
              { keys: ["Ctrl/⌘", "Enter"], desc: "Validar prescrição" },
              { keys: ["Esc"], desc: "Fechar diálogos" },
              { keys: ["?"], desc: "Mostrar este painel" },
            ].map((s) => (
              <div key={s.desc} className="flex items-center justify-between py-2 px-2 rounded-md hover:bg-accent/40 transition-colors">
                <span className="text-sm text-foreground">{s.desc}</span>
                <div className="flex items-center gap-1">
                  {s.keys.map((k, i) => (
                    <span key={i} className="flex items-center gap-1">
                      <kbd className="inline-flex items-center justify-center min-w-[28px] h-6 px-2 rounded-md border border-border bg-muted text-xs font-mono font-medium text-muted-foreground shadow-sm">
                        {k}
                      </kbd>
                      {i < s.keys.length - 1 && <span className="text-muted-foreground text-xs">+</span>}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground text-center mt-1">
            Atalhos não disparam enquanto você digita em campos de texto (exceto <kbd className="px-1 py-1 rounded-md border border-border bg-muted text-xs font-mono">Ctrl/⌘+K</kbd>).
          </p>
        </DialogContent>
      </Dialog>

      {/* Repeat Previous Prescription Dialog */}
      <Dialog open={repeatDialogOpen} onOpenChange={setRepeatDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CopyPlus className="h-5 w-5 text-primary" />
              Repetir prescrição anterior
            </DialogTitle>
            <DialogDescription>
              {repeatLoading
                ? "Buscando última prescrição do paciente..."
                : repeatSourceMeta
                  ? `Última prescrição encontrada: v${repeatSourceMeta.version} — ${repeatSourceMeta.date}. Selecione os itens que deseja repetir.`
                  : "Nenhuma prescrição anterior encontrada para este paciente."}
            </DialogDescription>
          </DialogHeader>

          {repeatLoading ? (
            <div className="flex-1 flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : repeatSourceItems.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 gap-2 text-center">
              <ClipboardList className="h-10 w-10 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">
                Não há itens ativos em prescrições anteriores deste paciente.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="repeat-select-all"
                    checked={repeatSelectedIds.size === repeatSourceItems.length}
                    onCheckedChange={(checked) => {
                      if (checked) {
                        setRepeatSelectedIds(new Set(repeatSourceItems.map(i => i.id)));
                      } else {
                        setRepeatSelectedIds(new Set());
                      }
                    }}
                  />
                  <label htmlFor="repeat-select-all" className="text-xs font-medium cursor-pointer">
                    Selecionar todos ({repeatSelectedIds.size}/{repeatSourceItems.length})
                  </label>
                </div>
                <span className="text-xs text-muted-foreground">
                  Itens copiados sem validação — você revalida no fluxo padrão
                </span>
              </div>

              <div className="flex-1 overflow-y-auto border border-border rounded-lg divide-y divide-border">
                {repeatSourceItems.map(item => {
                  const checked = repeatSelectedIds.has(item.id);
                  const catConfig = CATEGORY_CONFIG[item.category];
                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "flex items-start gap-3 p-3 cursor-pointer hover:bg-accent/40 transition-colors",
                        checked && "bg-primary/5"
                      )}
                      onClick={() => {
                        setRepeatSelectedIds(prev => {
                          const n = new Set(prev);
                          if (n.has(item.id)) n.delete(item.id);
                          else n.add(item.id);
                          return n;
                        });
                      }}
                    >
                      <Checkbox checked={checked} className="mt-1" onClick={(e) => e.stopPropagation()} onCheckedChange={() => {
                        setRepeatSelectedIds(prev => {
                          const n = new Set(prev);
                          if (n.has(item.id)) n.delete(item.id);
                          else n.add(item.id);
                          return n;
                        });
                      }} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          {catConfig && (
                            <Badge variant="outline" className="text-xs h-4 px-2">
                              {catConfig.label}
                            </Badge>
                          )}
                          <span className="text-sm font-medium text-foreground">{item.name}</span>
                          {item.highAlert && (
                            <Badge variant="destructive" className="text-xs h-4 px-2 gap-1">
                              <AlertTriangle className="h-2.5 w-2.5" /> Alta vigilância
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground mt-1 flex items-center gap-2 flex-wrap">
                          {item.presentation && <span>{item.presentation}</span>}
                          {item.dose && <span>· {item.dose}</span>}
                          {item.route && <span>· {item.route}</span>}
                          {item.posology && <span>· {item.posology}</span>}
                        </div>
                        {item.instructions && (
                          <div className="text-xs text-muted-foreground/80 mt-1 italic line-clamp-2">
                            {item.instructions}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setRepeatDialogOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={applyRepeatedItems}
              disabled={repeatLoading || repeatSelectedIds.size === 0}
              className="gap-2"
            >
              <CopyPlus className="h-4 w-4" />
              Adicionar {repeatSelectedIds.size > 0 ? `${repeatSelectedIds.size} ${(repeatSelectedIds.size) === 1 ? 'item' : 'itens'}` : ''} à prescrição
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Password Confirmation Dialog (validação) */}
      <PasswordConfirmDialog
        open={passwordConfirmOpen}
        onOpenChange={(open) => {
          setPasswordConfirmOpen(open);
          if (!open) setPendingValidationAction(null);
        }}
        title={pendingValidationAction?.type === 'all' ? "Validar prescrição" : "Validar item"}
        description={
          pendingValidationAction?.type === 'all'
            ? "Confirme sua senha para validar todos os itens ativos da prescrição."
            : "Este item foi adicionado após a validação. Confirme sua senha para validá-lo."
        }
        actionLabel="Validar"
        onConfirmed={executeValidation}
      />

      {/* Pre-Validation Clinical Alerts (alergia, interação grave, duplicidade) */}
      {FEATURE_APRAZAMENTO_MEDICO && (
        <AprazamentoMedicoDialog
          open={apzAberto}
          plano={apzPlano}
          erro={apzErro}
          salvando={apzSalvando}
          confirmarBloqueado={!apzGravacaoPronta}
          modo={apzModo}
          onTrocarOpcao={(itemId, key) => setApzPlano((p) => (p ? trocarOpcao(p, itemId, key) : p))}
          onAlternarFrequencia={(ih) => setApzPlano((p) => (p ? alternarFrequencia(p, ih) : p))}
          onDefinirHoras={(itemId, horas) => setApzPlano((p) => (p ? definirHorasAvulsas(p, itemId, horas) : p))}
          onRestaurar={(itemId) => setApzPlano((p) => (p ? restaurarSugestao(p, itemId) : p))}
          onModoChecagem={(itemId, modo) => setApzPlano((p) => (p ? definirModoChecagem(p, itemId, modo) : p))}
          onVolumeEtapa={(itemId, hora, ml) => setApzPlano((p) => (p ? definirVolumeEtapa(p, itemId, hora, ml) : p))}
          onRedistribuir={(itemId) => setApzPlano((p) => (p ? redistribuirVolumes(p, itemId) : p))}
          onConfirmar={confirmarAprazamento}
          onPular={pularAprazamento}
        />
      )}
      <PostValidationPrintDialog
        open={!!justValidatedPrescription}
        onOpenChange={(v) => { if (!v) setJustValidatedPrescription(null); }}
        documentLabel="Prescrição"
        validatedAt={justValidatedPrescription}
        // Mesmas opções do diálogo do botão de impressora. Guia regulatória
        // NUNCA vem marcada: quem decide o que sai é o usuário, e a etapa não
        // pode prometer que "sai junto".
        options={buildPrescriptionPrintOptions(hasActiveAtb, hasActivePsy)}
        onPrint={(sel) => {
          const psy = sel.includes('psy');
          // Mesmo bloqueio do fluxo do botão: psicotrópico sem tipo de
          // notificação definido não pode gerar guia.
          if (psy && controlledWithoutType.length > 0) {
            toast.error("Defina o tipo de notificação dos medicamentos controlados antes de imprimir", {
              description: controlledWithoutType.map(i => i.name).join(', '),
            });
            return;
          }
          if (!hasActiveAtb && !hasActivePsy) { doPrintPrescription(); return; }
          executePrintSelection({ prescription: sel.includes('prescricao'), atm: sel.includes('atm'), psy });
        }}
      />

      <PreValidationAlertDialog
        open={alertDialogOpen}
        alerts={pendingAlerts}
        scopeLabel={pendingValidationAction?.type === 'all' ? 'na prescrição' : 'neste item'}
        onCancel={handleAlertCancelled}
        onConfirm={handleAlertAcknowledged}
      />

      {/* Diff visual entre versões da prescrição */}
      <PrescriptionDiffDialog
        open={diffDialogOpen}
        onOpenChange={setDiffDialogOpen}
        versions={versionHistory}
        defaultRightId={currentPrescriptionId ?? undefined}
      />
      </div>
        <PatientCockpit patient={cockpitPatient} className="print:hidden" />
      </div>
    </div>
  );
};

// === PRINTABLE PRESCRIPTION (portal-based, ATM guide aesthetic) ===
// Exportado para o Historico do paciente reimprimir no MESMO layout oficial
// (HistoricoPacientePage carrega este modulo sob demanda, so no clique).
/**
 * Horarios do impresso (aprazamento medico, temporario). So o horario, sem
 * caixa nem contorno: a enfermagem checa com caneta em cima da hora
 * (Direcao Clinica, 17/12/2026). 10,5pt cabe 6 horarios (4/4h) na coluna.
 */
function CaixasAprazamento({ apz, volume }: { apz: AprazamentoMedico; volume?: number | null }) {
  // Hidratacao e dieta/agua em grade: o volume (mL, sem unidade) sai embaixo
  // de cada horario (23/12/2026, pedido do Artur: "500 500", "250 250").
  // Dieta/agua conferida (25/12/2026): volume gravado por horario; no modo
  // "checar por volume" sai so o volume com a caixinha, sem hora.
  const vol = volume != null && volume > 0 ? Math.round(volume) : null;
  const caixas = caixasDoImpresso(apz);
  const porVolume = checarPorVolume(apz);
  const algumVol = vol != null || caixas.some((c) => c.volume);
  if (porVolume) {
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline' }}>
        {caixas.map((c, i) => {
          const v = c.volume ?? vol;
          return c.proxima ? (
            <span key={`p${i}`} style={{ margin: '0 6px 4px 0', fontSize: '8pt', fontWeight: 600, color: '#64748b', fontVariantNumeric: 'tabular-nums' }}>{v ?? c.rotulo} próx.</span>
          ) : (
            <span key={i} style={{ margin: '0 8px 4px 0', display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '10.5pt', fontWeight: 800, color: '#0c4a6e', fontVariantNumeric: 'tabular-nums' }}>
              <span style={{ display: 'inline-block', width: '9px', height: '9px', border: '1px solid #0f172a', borderRadius: '1px' }} />
              {v ?? c.rotulo}
            </span>
          );
        })}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: algumVol ? 'flex-start' : 'baseline' }}>
      {caixas.map((c, i) => {
        const [hora, d1] = c.diaSeguinte ? [c.rotulo.replace(/\s*D\+1$/, ''), true] : [c.rotulo, false];
        const v = c.volume ?? vol;
        return c.proxima ? (
          <span key={`p${i}`} style={{ margin: '0 6px 4px 0', fontSize: '8pt', fontWeight: 600, color: '#64748b', fontVariantNumeric: 'tabular-nums' }}>{c.rotulo} próx.</span>
        ) : (
          <span key={i} style={{ margin: '0 6px 4px 0', display: v ? 'inline-flex' : undefined, flexDirection: v ? 'column' : undefined, alignItems: v ? 'center' : undefined }}>
            <span style={{ padding: '0 1px', fontSize: '10.5pt', fontWeight: 800, lineHeight: 1.3, color: '#0f172a', fontVariantNumeric: 'tabular-nums', backgroundColor: c.primeira ? '#fee2e2' : undefined, borderRadius: c.primeira ? '2px' : undefined }}>
              {hora}{c.primeira ? ' 1ª' : ''}{d1 && <span style={{ fontSize: '7.5pt', fontWeight: 700 }}>{'\u00a0'}D+1</span>}
            </span>
            {v ? <span style={{ fontSize: '8.5pt', fontWeight: 700, lineHeight: 1.1, color: '#0c4a6e', fontVariantNumeric: 'tabular-nums' }}>{v}</span> : null}
          </span>
        );
      })}
    </div>
  );
}

export function PrintablePrescription({ patient, items, itemsByCategory, digitalSignature, prescriptionDate, hospitalName }: {
  patient: PatientHeader;
  items: PrescriptionItem[];
  itemsByCategory: Record<PrescriptionCategory, PrescriptionItem[]>;
  digitalSignature: DigitalSignature | null;
  prescriptionDate: string;
  hospitalName: string;
}) {
  const cellStyle: React.CSSProperties = { border: '0.5px solid #94a3b8', padding: '3px 6px', fontSize: '7.5pt', lineHeight: 1.3, verticalAlign: 'top' };
  const headerCellStyle: React.CSSProperties = { ...cellStyle, fontWeight: 700, fontSize: '6.5pt', backgroundColor: '#f1f5f9', color: '#334155', textTransform: 'uppercase', letterSpacing: '0.3px' };
  const sectionStyle: React.CSSProperties = { fontWeight: 800, fontSize: '7pt', backgroundColor: '#0c4a6e', color: '#fff', textAlign: 'center', letterSpacing: '0.5px', padding: '4px 6px', border: '0.5px solid #0c4a6e' };
  const thStyle: React.CSSProperties = { backgroundColor: '#0c4a6e', color: '#fff', padding: '5px 6px', fontSize: '7pt', fontWeight: 700, textAlign: 'left', letterSpacing: '0.5px', border: '0.5px solid #0c4a6e' };
  const safeFormatPatientDate = (value?: string | null): string => {
    if (!value) return '—';
    const raw = String(value).trim();
    const isoDate = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoDate) {
      const [, y, m, d] = isoDate;
      const year = Number(y);
      if (year >= 1850 && year <= new Date().getFullYear()) return `${d}/${m}/${y}`;
      return raw;
    }
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return raw;
    const parsedYear = parsed.getFullYear();
    if (parsedYear < 1850 || parsedYear > new Date().getFullYear()) return raw;
    return parsed.toLocaleDateString('pt-BR');
  };

  // Sexo por extenso (M/F → Masculino/Feminino; qualquer outro valor sai como cadastrado, nunca
  // assume F) agora vive em lib/documentHeaderLayout.ts (formatSexLabel), com teste.

  const isSimple = (cat: PrescriptionCategory) => ['nutrition', 'care'].includes(cat);

  const docCode = generatePrintDocCode("PRESC");
  // Aprazamento conferido pelo medico (temporario): nota de rodape; null = impresso como sempre.
  const notaAprazamento = FEATURE_APRAZAMENTO_MEDICO ? rodapeAprazamento(items) : null;

  // Linha de identificação discreta do paciente (repetida no rodapé de TODAS as páginas)
  const footerPatientLine = [
    patient.name || null,
    patient.age || null,
    patient.birthDate ? safeFormatPatientDate(patient.birthDate) : null,
    patient.bed ? `Leito ${patient.bed}` : null,
    patient.record ? `Pront. ${patient.record}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div style={{ fontFamily: '"Helvetica Neue", "Segoe UI", "Inter", Arial, sans-serif', color: '#1e293b', width: '186mm', margin: '0 auto', lineHeight: 1.3, letterSpacing: '-0.005em' }}>
      {/* Rodapé fixo de identificação — repetido no rodapé de TODAS as páginas (inclusive a 1ª) */}
      {footerPatientLine && (
        <div id="prescription-page-footer" style={{
          fontSize: '6pt',
          fontWeight: 600,
          color: '#64748b',
          textAlign: 'center',
          padding: '2pt 12mm',
          borderTop: '0.5px dotted #cbd5e1',
          background: '#ffffff',
          letterSpacing: '0.2px',
        }}>
          {footerPatientLine}
        </div>
      )}
      {/* Bloco cabeçalho + paciente — não pode ser separado do corpo da prescrição */}
      <div style={{ pageBreakInside: 'auto', breakInside: 'auto' }}>
      {/* Cabeçalho padronizado (modelo assistencial): timbrado compacto + faixa com o
          nome do documento + identificação do paciente. Código do documento no rodapé. */}
      <DocumentHeader
        model="assistencial"
        title="Prescrição médica diária"
        emission={prescriptionDate}
        width="186mm"
        patient={{
          name: patient.name,
          socialName: patient.socialName,
          bed: patient.bed,
          sector: patient.unit,
          record: patient.record,
          atendimento: patient.encounterCode,
          birthDate: safeFormatPatientDate(patient.birthDate),
          age: patient.age,
          sex: patient.sex,
          weight: patient.weight ? `${patient.weight}kg` : '',
          sectorAdmission: safeFormatPatientDate(patient.utiAdmissionDate || patient.admissionDate),
          allergies: patient.allergies,
          motherName: patient.motherName,
        }}
        // CID dividindo a linha com os antecedentes + hipoteses diagnosticas em
        // linha propria. Linha sem valor nao sai.
        {...linhasCabecalhoDiagnostico(patient.diagnosisCid, patient.diagnosisAntecedentes, patient.diagnosisHypotheses)}
      />

      {/* QP / Sinais Vitais / Classificação de Risco removidos do PDF —
          informações pertencem a outros documentos (evolução / triagem). */}
      </div>

      {/* Prescription Items — Lista contínua sem subtítulos de categoria (Cuidados separados ao final) */}
      {(() => {
        // Itens contínuos seguindo TAB_ORDER, EXCETO 'care' (vai à parte ao final)
        const continuousItems: PrescriptionItem[] = TAB_ORDER
          .filter(cat => cat !== 'care')
          .flatMap(cat => itemsByCategory[cat].filter(i => i.status === 'active'));
        const careItems = itemsByCategory['care'].filter(i => i.status === 'active');

        const renderItemRow = (item: PrescriptionItem, displayIndex: number, rowBg: string) => {
          const isInhalation = item.category === 'inhalation';
          // (hasIvPreparo removido em 21/07/2026 junto com o bloco de preparo
          // legado que era seu único consumidor.)
          const inhalationLine = isInhalation ? assembleInhalationInstruction(item as any) : '';
          // A frase INALATORIO carrega a dose? (nebulizacao com nebDose, ou
          // puffs em pMDI/DPI). So entao o corpo generico pode sair; sem dose
          // na frase ele fica, senao a dose sumiria do papel (18/12/2026).
          const inhalationModo = item.inhalationMode || 'nebulization';
          const inhalationTemDose = isInhalation && !!inhalationLine
            && (inhalationModo === 'pmdi' || inhalationModo === 'dpi' || !!item.nebDose);
          const insulinDesc = item.insulinPlan ? describeInsulinPlan(item.insulinPlan) : null;

          // Chip regulatório (MAV / Portaria 344)
          const sec = item.securityCategory;
          let regChip: { label: string; bg: string; fg: string; border: string } | null = null;
          if (sec === 'MAV_PORT_344') {
            regChip = { label: `MAV + PORT.344${item.controlledList ? ' · ' + item.controlledList : ''}`, bg: '#7e22ce', fg: '#fff', border: '#7e22ce' };
          } else if (sec === 'MAV') {
            regChip = { label: 'MAV', bg: '#991b1b', fg: '#fff', border: '#991b1b' };
          } else if (sec === 'PORT_344' || item.controlled) {
            regChip = { label: `PORT.344${item.controlledList ? ' · ' + item.controlledList : ''}`, bg: '#1d4ed8', fg: '#fff', border: '#1d4ed8' };
          } else if (item.highAlert) {
            regChip = { label: 'MAV', bg: '#991b1b', fg: '#fff', border: '#991b1b' };
          }

          return (
            <tr key={item.id} style={{ pageBreakInside: 'avoid' }}>
              <td style={{ ...cellStyle, width: '22px', textAlign: 'center', backgroundColor: rowBg, verticalAlign: 'top', color: '#0f172a', fontSize: '9.5pt', fontWeight: 800 }}>
                {displayIndex}
              </td>
              <td style={{ ...cellStyle, backgroundColor: rowBg }}>
                <div style={{ fontSize: '10.5pt', lineHeight: 1.35, color: '#0f172a' }}>
                  {regChip && (
                    <span style={{ fontSize: '7.5pt', fontWeight: 800, marginRight: '4px', color: regChip.fg, backgroundColor: regChip.bg, padding: '0.5px 4px', borderRadius: '2px', border: `0.5px solid ${regChip.border}`, letterSpacing: '0.3px', verticalAlign: 'middle' }}>{regChip.label}</span>
                  )}
                  {item.doubleCheck && (
                    <span style={{ fontSize: '7pt', fontWeight: 800, marginRight: '4px', color: '#fff', backgroundColor: '#0f172a', padding: '0.5px 3px', borderRadius: '2px', letterSpacing: '0.3px', verticalAlign: 'middle' }}>2x CHECK</span>
                  )}
                  <span style={{ fontWeight: 800 }}>{insulinDesc ? `Insulinoterapia — ${insulinDesc.headline}` : item.name}</span>
                  {abbrevPresentation(item.presentation) && item.presentation !== '-' && !apresentacaoRepeteNome(item.name, item.presentation) && (
                    <span style={{ fontWeight: 600, color: '#1e293b', fontSize: '9pt' }}> ({abbrevPresentation(item.presentation)})</span>
                  )}
                </div>
                {item.category !== 'nutrition' && !item.insulinPlan && !inhalationTemDose && (() => {
                  // Inalacao (18/12/2026): a frase do bloco INALATORIO ja traz
                  // dose, diluicao, fluxo, interface e intervalo. O corpo
                  // generico repetia via e intervalo e mostrava a Qtd residual
                  // do createItem ("Qtd.: 1 gts" ao lado de "30 gts diluido").
                  // Insulina: o corpo generico (dose/via/BIC/vazao) nao se aplica —
                  // a dose real vive no insulinPlan e o bloco estruturado abaixo
                  // (insulinDesc) ja traz tudo para a enfermagem. Sem esse guard,
                  // saiam residuais do createItem ("Qtd.: 1 UI . EV . BIC . BIC .
                  // Vazao: conforme protocolo"). Mesma regra do impresso extra
                  // (printExtraPrescription.buildLine2: if (it.insulinPlan) return '')
                  // e da tela (insulin plan view com return cedo).
                  const isHydr = item.category === 'hydration';
                  // Hidratação: frase única da fonte única (buildHydrationLine)
                  // — mesma da tela compacta, com fases, vazão e TOTAL/24h
                  // (balanço hídrico), que o impresso não mostrava. A dose
                  // genérica e os prep segments não se aplicam (o soro É o
                  // item; volume/fase e vazão já estão na frase).
                  // IMPRESSO: so a quantidade prescrita (sem dose/massa derivada entre
                  // parenteses). O calculo automatico fica na tela/edicao.
                  const dose = isHydr ? '' : buildSolutoTokenLabeledBare(item);
                  const via  = item.route && item.route !== '-' ? abbrevRoute(item.route) : null;
                  // Acesso: so exibe quando difere do padrao clinico sugerido do
                  // perfil (preferredAccess). O acesso auto-preenchido (ex.: "central"
                  // para vasopressor) nao e mais gravado em itens novos, mas itens JA
                  // salvos o carregam; comparar com o padrao remove esse residual sem
                  // esconder uma escolha real do medico (ex.: periferico onde o padrao
                  // era central).
                  const autoAccess = getInfusionProfile(item.name)?.preferredAccess;
                  const access = item.accessType && item.accessType !== '-'
                    && item.accessType.toLowerCase() !== String(autoAccess ?? '').toLowerCase()
                    ? item.accessType : null;
                  const { head, tail } = isHydr ? { head: [] as string[], tail: [] as string[] } : buildPrepSegments(item);
                  // Posologia "Continuo/Continua" e redundante quando o modo ja e BIC
                  // (bomba de infusao CONTINUA) — o tail ja mostra "BIC" + Vazao. Nesse
                  // caso oculta a posologia para nao duplicar a informacao de continuidade.
                  const freq = !isHydr && item.posology && item.posology !== '-'
                    && !(tail.includes('BIC') && /^cont[íi]nu[ao]$/i.test(item.posology.trim()))
                    ? item.posology : null;
                  const hasPrep = (head.length + tail.length) > 0;
                  // NOVA ORDEM (raciocínio do médico): DOSE · Dil. · Vol. · Via · Acesso · Intervalo · Modo · Infusão
                  // Segmentos do corpo da linha, na ordem definida. Cada um vira um "·"-separado.
                  type Seg = { text: string; strong?: boolean; dil?: boolean };
                  const bodySegs: Seg[] = [];
                  if (isHydr) {
                    // Impresso sem o total/24h (18/12/2026): poluia e quebrava a linha.
                    const line = buildHydrationLine(item, { impresso: true });
                    if (line) bodySegs.push({ text: line, strong: true });
                  }
                  head.forEach(h => bodySegs.push({ text: h, dil: h.startsWith('Dil.') || h === 'Sem diluente' }));
                  if (via)  bodySegs.push({ text: via, strong: true });
                  if (access) bodySegs.push({ text: access });
                  if (freq) bodySegs.push({ text: freq, strong: true });
                  // Dose programada: o que foi marcado e a situacao no dia do impresso.
                  if (freq && modoProgramado(item.posology)) bodySegs.push({ text: textoProgramacaoImpresso(item) });
                  tail.forEach(t => bodySegs.push({ text: t }));
                  return (
                    <div style={{ marginTop: '3px' }}>
                      {/* Linha única: DOSE + (Dil./Vol.) + Via + Acesso + Intervalo + Modo/Infusão */}
                      <div style={{ fontSize: '9.5pt', color: '#0f172a', lineHeight: 1.4, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0 3px' }}>
                        {dose && (
                          <span style={{ fontWeight: 800, fontSize: '10pt', backgroundColor: '#f1f5f9', padding: '0 4px', borderRadius: '3px', border: '0.5px solid #cbd5e1', letterSpacing: '-0.1px' }}>{dose}</span>
                        )}
                        {bodySegs.map((seg, i) => (
                          <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            <span style={{ color: '#94a3b8', fontWeight: 300 }}>·</span>
                            <span style={{
                              // 17/12/2026: detalhamento da administracao legivel (era 7pt cinza)
                              fontWeight: seg.dil || seg.strong ? 800 : 600,
                              color: '#0f172a',
                              fontSize: '9.5pt',
                            }}>{seg.text}</span>
                          </span>
                        ))}
                        {(() => {
                          // Flag "BI" (bomba de infusao) e redundante quando o corpo ja
                          // mostra "BIC" (bomba de infusao CONTINUA) — remove o badge BI
                          // nesse caso para nao duplicar a mesma informacao.
                          const shownFlags = tail.includes('BIC')
                            ? item.flags.filter(f => f.toLowerCase() !== 'bi')
                            : item.flags;
                          return shownFlags.length > 0 ? (
                            <span style={{ fontSize: '8pt', fontWeight: 700, marginLeft: '2px', color: '#fff', backgroundColor: '#0f172a', padding: '0.5px 4px', borderRadius: '2px', letterSpacing: '0.3px' }}>{shownFlags.join(', ').toUpperCase()}</span>
                          ) : null;
                        })()}
                        {item.isExtra && (
                          <span style={{ fontSize: '7pt', fontWeight: 700, marginLeft: '2px', color: '#9a3412', backgroundColor: '#fff7ed', padding: '0.5px 4px', borderRadius: '2px', border: '0.5px solid #fdba74' }}>EXTRA</span>
                        )}
                      </div>
                      {/* Recomendação livre do médico (preservada, opcional) */}
                      {hasPrep && item.instructions && !insulinDesc && (
                        <div style={{ fontSize: '9pt', fontStyle: 'italic', color: '#334155', lineHeight: 1.3, marginTop: '2px' }}>— {item.instructions}</div>
                      )}
                      {/* Instrução de preparo quando NÃO há campos estruturados (fallback) */}
                      {!hasPrep && item.instructions && !insulinDesc && !isInhalation && (
                        <div style={{
                          fontSize: '9pt',
                          color: item.ivBolus ? '#334155' : '#1e293b',
                          lineHeight: 1.3,
                          marginTop: '1px',
                          fontWeight: item.ivBolus ? 400 : 500,
                          fontStyle: 'normal',
                          borderLeft: item.ivBolus ? 'none' : '2px solid #e2e8f0',
                          paddingLeft: item.ivBolus ? 0 : '5px',
                        }}>
                          {item.instructions}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Insulinoterapia: bloco estruturado para enfermagem */}
                {insulinDesc && (
                  <div style={{ fontSize: '9pt', color: '#1e293b', lineHeight: 1.3, marginTop: '3px', paddingLeft: '8px', borderLeft: '2px solid #991b1b', backgroundColor: '#fef2f2', padding: '3px 6px 3px 8px', borderRadius: '0 2px 2px 0' }}>
                    <div style={{ fontWeight: 800, fontSize: '9pt', color: '#991b1b', textTransform: 'uppercase', letterSpacing: '0.3px', marginBottom: '1px' }}>{insulinDesc.headline}</div>
                    {insulinDesc.lines.map((ln, i) => (
                      <div key={i} style={{ fontWeight: ln.startsWith('  •') ? 500 : 600, paddingLeft: ln.startsWith('  •') ? '6px' : 0 }}>{ln.replace(/^  •\s*/, '• ')}</div>
                    ))}
                  </div>
                )}

                {/* Inalação: bloco específico (sem campos de infusão IV) */}
                {isInhalation && inhalationLine && (
                  <div style={{ fontSize: '9pt', color: '#1e293b', lineHeight: 1.3, marginTop: '2px', paddingLeft: '8px', borderLeft: '2px solid #0891b2', fontWeight: 500 }}>
                    {item.inhalationConjugatedWithId ? (
                      <span style={{ fontSize: '7pt', fontWeight: 800, color: '#fff', backgroundColor: '#0e7490', padding: '0.5px 4px', borderRadius: '2px', letterSpacing: '0.3px', marginRight: '4px' }}>↳ MESMA NEB.</span>
                    ) : (
                      <span style={{ fontSize: '7pt', fontWeight: 800, color: '#fff', backgroundColor: '#0891b2', padding: '0.5px 4px', borderRadius: '2px', letterSpacing: '0.3px', marginRight: '4px' }}>INALATÓRIO</span>
                    )}
                    {inhalationLine}
                    {item.spacer && <span style={{ marginLeft: '4px', fontStyle: 'italic', color: '#475569' }}>· c/ espaçador</span>}
                    {item.gargle && <span style={{ marginLeft: '4px', fontStyle: 'italic', color: '#475569' }}>· gargarejo após</span>}
                    {item.instructions && (
                      <span style={{ marginLeft: '6px', fontStyle: 'italic', color: '#475569' }}> — {item.instructions}</span>

                    )}
                  </div>
                )}

                {/* Subitens combinados — Hidratação, Reposição, Inalação */}
                {(item.category === 'hydration' || item.category === 'replacement' || item.category === 'inhalation') &&
                  item.combinedItems && item.combinedItems.length > 0 && (
                  <div style={{ marginTop: '3px', paddingLeft: '8px', borderLeft: '2px solid #e2e8f0' }}>
                    {item.combinedItems.map((sub) => {
                      const subDose = item.category === 'inhalation'
                        ? [sub.nebDose, sub.nebDoseUnit].filter(Boolean).join(' ')
                        : [sub.quantity, sub.quantityUnit, sub.dose].filter(Boolean).join(' ');
                      return (
                        <div key={sub.id} style={{ fontSize: '9pt', color: '#1e293b', lineHeight: 1.4, marginTop: '1px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <span style={{ fontWeight: 700, color: '#64748b', fontSize: '9.5pt' }}>+</span>
                          <span style={{ fontWeight: 700, color: '#0f172a' }}>{sub.name}</span>
                          {sub.presentation && (
                            <span style={{ color: '#64748b', fontWeight: 400 }}>({sub.presentation})</span>
                          )}
                          {subDose && (
                            <span style={{ color: '#334155', fontWeight: 600 }}>· {subDose}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Preparo IV (medicação / hidratação) */}
                {/* Bloco de preparo IV legado (DEPRECATED, {false && ...})
                    removido em 21/07/2026 — a linha de preparo do impresso é
                    montada por buildPrepSegments (fonte única) logo acima. */}

                {/* Linha de acompanhamento ATB (sítio + dia de terapia + janela) */}
                {item.category === 'antimicrobial' && (item.atbInfectionSite || item.atbStartDate) && (
                  <div style={{ fontSize: '8.5pt', color: '#5b21b6', lineHeight: 1.3, marginTop: '3px', paddingLeft: '8px', borderLeft: '2px solid #7c3aed', fontWeight: 600, backgroundColor: '#faf5ff', padding: '2px 6px 2px 8px', borderRadius: '0 2px 2px 0' }}>
                    <span style={{ fontSize: '7pt', fontWeight: 800, color: '#fff', backgroundColor: '#7c3aed', padding: '0.5px 4px', borderRadius: '2px', letterSpacing: '0.3px', marginRight: '4px' }}>ATB</span>
                    {buildAtbLineParts(item, { usarValidacao: true }).join(' · ')}
                  </div>
                )}
                {/* Fim do esquema (25/12/2026): item sem decisao nunca sai como se seguisse valendo. */}
                {!item.validated && exigeDecisaoEsquema(item) && (
                  <div style={{ fontSize: '9pt', fontWeight: 800, color: '#fff', backgroundColor: '#b91c1c', padding: '2px 6px', marginTop: '3px', borderRadius: '2px' }}>
                    ESQUEMA CONCLUÍDO — NÃO ADMINISTRAR (aguarda decisão médica)
                  </div>
                )}

                {/* Nutrição: campos específicos */}
                {item.category === 'nutrition' && !item.nutManual && (() => {
                  // Fonte única do papel (buildNutritionPrintLines), a mesma do
                  // impresso extra; a tela compacta segue em buildNutritionParts.
                  // No papel (18/12/2026): duas linhas — o quê/por onde em
                  // negrito, quanto/como em peso normal (buildNutritionPrintLines).
                  const nl = buildNutritionPrintLines(item, item.name);
                  if (nl.linha1.length === 0 && nl.linha2.length === 0 && !nl.perfil && !item.instructions) return null;
                  const instr = item.instructions ? (
                    <span style={{ marginLeft: '6px', fontStyle: 'italic', color: '#475569', fontWeight: 500 }}> — {item.instructions}</span>
                  ) : null;
                  return (
                    <div style={{ fontSize: '9pt', color: '#0f172a', lineHeight: 1.35, marginTop: '2px', paddingLeft: '8px', borderLeft: '2px solid #16a34a' }}>
                      {(nl.linha1.length > 0 || nl.perfil) && (
                        <div style={{ fontWeight: 700 }}>
                          {nl.linha1.join(' · ')}
                          {nl.perfil && <span style={{ fontWeight: 400, color: '#64748b' }}>{nl.linha1.length ? ' · ' : ''}perfil {nl.perfil}</span>}
                          {nl.linha2.length === 0 && instr}
                        </div>
                      )}
                      {nl.linha2.length > 0 && (
                        <div style={{ fontWeight: 400 }}>
                          {nl.linha2.join(' · ')}
                          {instr}
                        </div>
                      )}
                      {nl.linha1.length === 0 && !nl.perfil && nl.linha2.length === 0 && instr}
                    </div>
                  );
                })()}

                {/* Nutrição manual: só recomendações abaixo do nome (texto livre já é o name) */}
                {item.category === 'nutrition' && item.nutManual && item.instructions && (
                  <div style={{ fontSize: '9pt', color: '#334155', lineHeight: 1.3, marginTop: '2px', paddingLeft: '8px', borderLeft: '2px solid #16a34a', fontStyle: 'italic', fontWeight: 500 }}>
                    {item.instructions}
                  </div>
                )}

                {/* Recomendações livres já são impressas no bloco principal (linha 10560),
                    tanto no ramo com `prepLine` (italic com "— ") quanto no ramo sem `prepLine`.
                    Bloco de fallback removido para evitar duplicação na via SNE/SNG/enteral. */}

              </td>
              <td style={{ ...cellStyle, width: '230px', textAlign: 'left', verticalAlign: 'top', backgroundColor: '#fff', padding: '4px 6px' }}>
                {/* Coluna de aprazamento: em branco para a enfermagem, ou com o
                    aprazamento conferido pelo medico na validacao (temporario). */}
                {(() => {
                  const apz = FEATURE_APRAZAMENTO_MEDICO ? aprazamentoParaImpressao(item) : null;
                  if (apz) return <CaixasAprazamento apz={apz} volume={volumePorHorario(item)} />;
                  // Prescricao com aprazamento conferido: S/N e continuo dizem por que estao sem horario.
                  const semHorario = notaAprazamento ? textoSemHorarioDoItem(item) : null;
                  if (!semHorario) return <div style={{ minHeight: '38px' }} />;
                  const sn = semHorario.startsWith('S/N');
                  return (
                    <div style={{ fontSize: '6.5pt', color: '#334155' }}>
                      {semHorario}{sn ? ' — anotar horário:' : ''}
                      {sn && <div style={{ borderBottom: '0.5px dotted #64748b', height: '9px' }} />}
                    </div>
                  );
                })()}
              </td>
            </tr>
          );
        };

        return (
          <>
            {continuousItems.length > 0 && (
              <div style={{ marginBottom: '3px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead style={{ display: 'table-header-group' }}>
                    <tr>
                      <td style={{ ...thStyle, width: '22px', textAlign: 'center', fontSize: '6pt' }}>Nº</td>
                      <td style={thStyle}>Descrição</td>
                      <td style={{ ...thStyle, width: '230px', textAlign: 'center', fontSize: '6.5pt' }}>Aprazamento / Checagem</td>
                    </tr>
                  </thead>
                  <tbody>
                    {continuousItems.map((item, idx) => renderItemRow(item, idx + 1, idx % 2 === 0 ? '#ffffff' : '#fafbfc'))}
                  </tbody>
                </table>
              </div>
            )}

            {careItems.length > 0 && (
              <div style={{ marginTop: '8px', marginBottom: '3px' }}>
                {/* Cuidados no MESMO formato do plano terapeutico (18/12/2026):
                    Nº | Descricao | Aprazamento / Checagem, horarios na coluna
                    da direita; sem horario fixo, o motivo aparece na coluna. */}
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead style={{ display: 'table-header-group' }}>
                    <tr>
                      <td style={sectionStyle} colSpan={3}>
                        CUIDADOS ({careItems.length})
                      </td>
                    </tr>
                    <tr>
                      <td style={{ ...thStyle, width: '22px', textAlign: 'center', fontSize: '6pt' }}>Nº</td>
                      <td style={thStyle}>Descrição</td>
                      <td style={{ ...thStyle, width: '230px', textAlign: 'center', fontSize: '6.5pt' }}>Aprazamento / Checagem</td>
                    </tr>
                  </thead>
                  <tbody>
                    {careItems.map((item, i) => {
                      const rowBg = i % 2 === 0 ? '#ffffff' : '#fafbfc';
                      const apz = FEATURE_APRAZAMENTO_MEDICO ? aprazamentoParaImpressao(item) : null;
                      const semHorario = !apz && notaAprazamento ? textoSemHorarioDoItem(item) : null;
                      return (
                        <tr key={item.id} style={{ pageBreakInside: 'avoid' }}>
                          <td style={{ ...cellStyle, width: '22px', textAlign: 'center', backgroundColor: rowBg, color: '#0f172a', fontSize: '9.5pt', fontWeight: 800, verticalAlign: 'top' }}>
                            {i + 1}
                          </td>
                          <td style={{ ...cellStyle, backgroundColor: rowBg, padding: '4px 6px', lineHeight: 1.35 }}>
                            <span style={{ fontWeight: 800, fontSize: '10.5pt', color: '#0f172a' }}>{item.name}</span>
                            {item.dose && item.dose !== '-' && <span style={{ color: '#0f172a', fontWeight: 800, fontSize: '9.5pt' }}> — {item.dose}</span>}
                            {item.route && item.route !== '-' && <span style={{ color: '#0f172a', fontWeight: 600, fontSize: '9.5pt' }}> · {abbrevRoute(item.route)}</span>}
                            {item.posology && item.posology !== '-' && <span style={{ color: '#0f172a', fontWeight: 800, fontSize: '9.5pt' }}> — {item.posology}</span>}
                            {modoProgramado(item.posology) && <span style={{ color: '#0f172a', fontSize: '9.5pt' }}> · {textoProgramacaoImpresso(item)}</span>}
                            {item.instructions && (
                              <div style={{ fontSize: '9pt', color: '#334155', fontStyle: 'italic', fontWeight: 500, marginTop: '2px' }}>— {item.instructions}</div>
                            )}
                          </td>
                          <td style={{ ...cellStyle, width: '230px', textAlign: 'left', verticalAlign: 'top', backgroundColor: '#fff', padding: '4px 6px' }}>
                            {apz ? <CaixasAprazamento apz={apz} /> : semHorario ? (
                              <div style={{ fontSize: '8pt', color: '#334155' }}>{semHorario}</div>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        );
      })()}

      {/* Aprazamento conferido pelo medico (temporario): quem conferiu e como checar no papel */}
      {(() => {
        const nota = notaAprazamento;
        if (!nota) return null;
        return (
          <div style={{ marginTop: '8px', border: '0.5px dashed #94a3b8', padding: '3px 6px', fontSize: '6.3pt', color: '#334155', lineHeight: 1.35, pageBreakInside: 'avoid' }}>
            {nota} A enfermagem pode reaprazar à caneta: riscar, escrever o novo horário e rubricar. Checagem com caneta em cima do horário: ✓ + rubrica = administrado; ✗ + motivo no verso = não administrado.
          </div>
        );
      })()}

      {/* Signature */}
      <div style={{ marginTop: '14px', display: 'flex', justifyContent: 'space-between', gap: '20px', pageBreakInside: 'avoid' }}>
        <div style={{ flex: 1, textAlign: 'center' }}>
          <div style={{ paddingTop: '14px' }}>
            <div style={{ width: '200px', borderBottom: '1.5px solid #0f172a', margin: '0 auto 4px auto' }} />
            <div style={{ fontSize: '7pt', fontWeight: 700 }}>Assinatura / Carimbo do Médico</div>
            <div style={{ fontSize: '6.5pt', color: '#64748b' }}>CRM: _______________</div>
          </div>
        </div>
        <div style={{ flex: 1, textAlign: 'center', paddingTop: '14px' }}>
          <div style={{ width: '200px', borderBottom: '1.5px solid #0f172a', margin: '0 auto 4px auto' }} />
          <div style={{ fontSize: '7pt', fontWeight: 700 }}>Enfermeiro(a) Responsável</div>
          <div style={{ fontSize: '6.5pt', color: '#64748b' }}>COREN: _______________</div>
        </div>
        <div style={{ flex: 1, textAlign: 'center', paddingTop: '14px' }}>
          <div style={{ width: '200px', borderBottom: '1.5px solid #0f172a', margin: '0 auto 4px auto' }} />
          <div style={{ fontSize: '7pt', fontWeight: 700 }}>Farmacêutico</div>
          <div style={{ fontSize: '6.5pt', color: '#64748b' }}>CRF: _______________</div>
        </div>
      </div>

      {/* Rodapé Norma Zero (MAN.05-001).
          A identificação do paciente vem do rodapé fixo (#prescription-page-footer),
          repetido em todas as páginas — não duplicar aqui. */}
      <NormaZeroPrintFooter width="186mm" showAddress documentCode={docCode} />
    </div>
  );
}

export default PrescricaoPage;
