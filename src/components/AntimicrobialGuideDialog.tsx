import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { aplicarContinuidade, cursoDoAntimicrobiano, dataBR, dataCivil, dataTermino, diaDeTerapia, duracaoDias, prorrogacaoPendente, type CursoAtb } from "@/lib/atbCurso";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Shield, Printer, Plus, Trash2, AlertTriangle, FileText, ClipboardList,
  Loader2, FlaskConical, Check, ChevronsUpDown, Pill, CheckCircle2, AlertCircle,
  Beaker, Info, X, CalendarDays,
} from "lucide-react";
import { getReconstitutionDefault, hasReconstitutionSuggestion } from "@/lib/ivMedicationFlags";
import { logReconstitutionFeedback } from "@/lib/auditReconstitution";
import { ANTIMICROBIAL_INTERVAL_GROUPS, ANTIMICROBIAL_INTERVAL_VALUES } from "@/lib/prescriptionIntervals";
import { DOSE_UNITS, parseDoseLegacy, formatDose } from "@/lib/doseUnits";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";

import { Button } from "@/components/ui/button";
import { abrirCalendarioNativo } from "@/lib/abrirCalendarioNativo";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { ANTIMICROBIAL_OPTIONS, type MedicationEntry } from "@/data/medicationsDatabase";
import { useUnifiedMedicationCatalog } from "@/hooks/useUnifiedMedicationCatalog";
import { printAtmGuide } from "@/lib/printAtmGuide";
import { cn } from "@/lib/utils";
import { useCurrentDoctor } from "@/hooks/useCurrentDoctor";
import { isSemAlergia } from "@/lib/allergyStatus";

interface AntimicrobialEntry {
  id: string;
  /** Continuidade (atbCurso.ts): inicio herdado de curso em andamento. */
  cursoContinuado?: string;
  /** Medico decidiu o inicio (novo curso D1 ou data digitada). */
  inicioDecidido?: boolean;
  medication: string;
  presentation: string;
  // === FASE 1: dose estruturada (valor + unidade) ===
  // `dose` permanece como string derivada para compatibilidade com PDF,
  // validação, persistência e leitores legados. Fonte de verdade: doseValue + doseUnit.
  dose: string;
  doseValue: string;   // Numérico em string (ex.: "1", "500", "1.200.000")
  doseUnit: string;    // Token canônico de DOSE_UNITS (g, mg, mcg, UI, mL, ampola, ...)
  route: string;
  posology: string;
  // === FASE 3: unidade/setor editável no guia ===
  // Pré-preenchido com patient.unit; o médico pode ajustar (ex.: paciente em transferência).
  unit: string;
  startDate: string;
  plannedDuration: string;
  justification: string;
  infectionSite: string;
  cultureCollected: "sim" | "nao" | "pendente";
  cultureResult: string;
  previousAntibiotic: string;
  ccihApproval: "pendente" | "aprovado" | "restrito" | "negado";
  ccihNotes: string;
  // === Reconstituição / Diluição (modelo "Sugestão revisável") ===
  reconSolvent?: string;
  reconVolume?: string;
  reconFinalDiluent?: string;
  reconFinalVolume?: string;
  reconInfusionTime?: string;
  reconSource?: string;
  reconNotes?: string;
  reconSuggestedSnapshot?: {
    solvent?: string;
    volumeMl?: string;
    finalDiluent?: string;
    finalVolumeMl?: string;
    infusionTimeMin?: string;
    source?: string;
  };
}

/**
 * Aplica a sugestão de reconstituição (se houver) sobre uma entry.
 * Modelo "Sugestão revisável": pré-preenche apenas campos vazios e grava
 * snapshot da sugestão original para auditoria de feedback à farmácia.
 */
function applyReconSuggestion(entry: AntimicrobialEntry, medicationName: string): AntimicrobialEntry {
  if (!medicationName) return entry;
  const recon = getReconstitutionDefault(medicationName);
  if (!hasReconstitutionSuggestion(medicationName)) return entry;
  return {
    ...entry,
    reconSolvent: entry.reconSolvent ?? recon.solvent ?? '',
    reconVolume: entry.reconVolume ?? recon.volumeMl ?? '',
    reconFinalDiluent: entry.reconFinalDiluent ?? recon.finalDiluent ?? '',
    reconFinalVolume: entry.reconFinalVolume ?? recon.finalVolumeMl ?? '',
    reconInfusionTime: entry.reconInfusionTime ?? recon.infusionTimeMin ?? '',
    reconSource: entry.reconSource ?? recon.source ?? '',
    reconNotes: entry.reconNotes ?? recon.notes ?? '',
    reconSuggestedSnapshot: entry.reconSuggestedSnapshot ?? {
      solvent: recon.solvent,
      volumeMl: recon.volumeMl,
      finalDiluent: recon.finalDiluent,
      finalVolumeMl: recon.finalVolumeMl,
      infusionTimeMin: recon.infusionTimeMin,
      source: recon.source,
    },
  };
}

interface PatientData {
  name: string;
  bed: string;
  record: string;
  age: string;
  sex: string;
  weight: string;
  allergies: string;
  unit: string;
  birthDate?: string;
}

interface PrescriptionItem {
  id: string;
  name: string;
  // A apresentacao e enviada pelo chamador (PrescricaoPage) e lida em
  // buildEntryFrom; sem declarar aqui, o TS acusava TS2339 e o literal do
  // chamador batia no excess property check.
  presentation?: string;
  dose: string;
  route: string;
  posology: string;
  category: string;
  status: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: PatientData;
  antimicrobialItems?: PrescriptionItem[];
  doctorName?: string;
  doctorCrm?: string;
  hospitalName?: string;
  onConfirm?: (entries: Array<{
    medication: string; presentation?: string; dose: string; route: string; posology: string;
    startDate?: string; plannedDuration?: string; infectionSite?: string;
    justification?: string; cultureCollected?: string; cultureResult?: string;
    reconSolvent?: string; reconVolume?: string;
    reconFinalDiluent?: string; reconFinalVolume?: string;
    reconInfusionTime?: string; reconSource?: string; reconNotes?: string;
    ccihApproval?: string; ccihNotes?: string;
  }>) => void;
  mode?: 'review' | 'prescribe';
  patientId?: string;
  /**
   * Cursos de ATB em andamento na internacao (ativos ou vistos ha ate 48h).
   * Represcrever o mesmo farmaco herda o inicio original em vez de D1.
   */
  cursosEmAndamento?: CursoAtb[];
}

// Fonte unica (atbCurso, 14/12/2026): termino = ultimo dia (inicio + N - 1).
function computeEndDate(startDate: string, days: string): string | null {
  const fim = dataTermino(startDate, days);
  return fim ? dataBR(fim) : null;
}

const INFECTION_SITES = [
  "Pneumonia comunitária", "Pneumonia nosocomial / PAV", "ITU complicada", "ITU não complicada",
  "Infecção de pele e partes moles", "Sepse / Choque séptico", "Meningite", "Endocardite",
  "Infecção intra-abdominal", "Infecção de corrente sanguínea", "Infecção de sítio cirúrgico",
  "Profilaxia cirúrgica", "Osteomielite", "Artrite séptica", "Neutropenia febril",
  "Infecção fúngica invasiva", "Tuberculose", "Outro",
];

const RESTRICTION_CLASSES = [
  { value: "livre", label: "Livre", color: "text-released-on-soft" },
  { value: "restrito_24h", label: "Restrito (liberar em 24h)", color: "text-warning-on-soft" },
  { value: "restrito_ccih", label: "Restrito CCIH (aguardar)", color: "text-critical-on-soft" },
  { value: "profilaxia", label: "Profilaxia (máx 24h)", color: "text-foreground" },
];

// === Validação obrigatória para anexar à prescrição ===
// Campos exigidos pela CCIH/Norma Zero antes de o ATB entrar no corpo da prescrição.
// Se faltar qualquer um, o "Anexar" é bloqueado e a UI guia o médico.
const REQUIRED_LABELS: Record<string, string> = {
  medication: "Antimicrobiano",
  dose: "Dose",
  route: "Via",
  posology: "Posologia",
  startDate: "Data de início",
  infectionSite: "Sítio de infecção",
  justification: "Justificativa clínica",
};

function getMissingFields(e: AntimicrobialEntry): string[] {
  const missing: string[] = [];
  if (!e.medication?.trim()) missing.push(REQUIRED_LABELS.medication);
  if (!e.dose?.trim()) missing.push(REQUIRED_LABELS.dose);
  if (!e.route?.trim()) missing.push(REQUIRED_LABELS.route);
  if (!e.posology?.trim()) missing.push(REQUIRED_LABELS.posology);
  if (!e.startDate?.trim()) missing.push(REQUIRED_LABELS.startDate);
  if (!e.infectionSite?.trim()) missing.push(REQUIRED_LABELS.infectionSite);
  if (!e.justification?.trim()) missing.push(REQUIRED_LABELS.justification);
  // Curso continuado alem da duracao prevista = prorrogacao: exige nova duracao
  // total, senao a guia copiaria a antiga e nasceria vencida (ex.: D14/10).
  const diaHoje = prorrogacaoPendente(e);
  if (diaHoje !== null) missing.push(`Nova duração (hoje D${diaHoje} — prorrogação)`);
  return missing;
}

const Req = () => <span className="text-critical ml-1" aria-label="obrigatório">*</span>;

function createEmptyEntry(
  item?: PrescriptionItem | MedicationEntry,
  opts?: { defaultUnit?: string },
): AntimicrobialEntry {
  const isMed = item && 'defaultDose' in item;
  const medicationName = item ? (isMed ? (item as MedicationEntry).name : (item as PrescriptionItem).name) : "";
  const rawDose = item ? (isMed ? (item as MedicationEntry).defaultDose : (item as PrescriptionItem).dose) : "";
  // Preserva presentation do PrescriptionItem existente (modo review)
  // Antes: isMed=false → presentation sempre "" para PrescriptionItem
  // Isso fazia a 1ª via confirmar com entry.presentation="" → item híbrido
  const existingPresentation = item
    ? (isMed ? (item as MedicationEntry).presentation || "" : (item as PrescriptionItem).presentation || "")
    : "";
  const presRaw = existingPresentation;
  // Quando defaultDose está vazio mas a presentation tem concentração
  // (ex: "5.000.000UI — fr-amp"), usa a concentração como dose para que
  // buildSolutoToken exiba "1 FA (5.000.000UI)" em vez de "1 FA".
  const concFromPresentation = (!rawDose && presRaw.includes(' — '))
    ? presRaw.split(' — ')[0].trim()
    : '';
  const effectiveDose = rawDose || concFromPresentation;
  // Fase 1: tenta extrair doseValue/doseUnit do legacy. Se não der match, deixa vazio
  // (médico escolhe explicitamente na UI — sem fallback livre, decisão #1 do PO).
  const parsed = parseDoseLegacy(effectiveDose);
  const base: AntimicrobialEntry = {
    id: crypto.randomUUID(),
    medication: medicationName,
    presentation: existingPresentation,
    dose: effectiveDose,
    doseValue: parsed?.value ?? "",
    doseUnit: parsed?.unit ?? "",
    route: item ? (isMed ? (item as MedicationEntry).defaultRoute : (item as PrescriptionItem).route) : "",
    posology: item ? (isMed ? (item as MedicationEntry).defaultPosology : (item as PrescriptionItem).posology) : "",
    unit: opts?.defaultUnit ?? "",
    startDate: dataCivil(new Date()),
    plannedDuration: "",
    justification: "",
    infectionSite: "",
    cultureCollected: "nao",
    cultureResult: "",
    previousAntibiotic: "",
    ccihApproval: "pendente",
    ccihNotes: "",
  };
  return medicationName ? applyReconSuggestion(base, medicationName) : base;
}

// === Searchable antimicrobial combobox (allows free text + selectable presets) ===
function AntimicrobialCombobox({
  value, onSelectMed, onChangeText, options,
}: {
  value: string;
  onSelectMed: (med: MedicationEntry) => void;
  onChangeText: (text: string) => void;
  options: MedicationEntry[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between h-8 text-xs font-normal"
        >
          <span className={cn("truncate", !value && "text-muted-foreground")}>
            {value || "Selecionar antimicrobiano ou digitar..."}
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 opacity-50 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[420px] p-0" align="start">
        <Command>
          <CommandInput
            placeholder="Buscar ou digitar nome livre..."
            className="h-9 text-xs"
            value={value}
            onValueChange={onChangeText}
          />
          <CommandList className="max-h-[280px]">
            <CommandEmpty className="py-3 px-3 text-xs text-muted-foreground">
              Nenhum antimicrobiano padrão. O texto digitado será usado.
            </CommandEmpty>
            <CommandGroup heading="Padronizados">
              {options.map(med => (
                <CommandItem
                  key={med.id}
                  value={`${med.name} ${med.presentation || ''}`}
                  onSelect={() => { onSelectMed(med); setOpen(false); }}
                  className="text-xs"
                >
                  <Check className={cn("mr-2 h-3.5 w-3.5", value === med.name ? "opacity-100 text-primary" : "opacity-0")} />
                  <Pill className="mr-2 h-3 w-3 text-primary shrink-0" />
                  <div className="flex flex-col flex-1 min-w-0">
                    <span className="font-medium truncate">{med.name}</span>
                    <span className="text-xs text-muted-foreground truncate">
                      {med.presentation} · {med.defaultDose} {med.defaultPosology} {med.defaultRoute}
                    </span>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function AntimicrobialGuideDialog({
  open, onOpenChange, patient, antimicrobialItems = [],
  doctorName: doctorNameProp = "", doctorCrm: doctorCrmProp = "", hospitalName = "",
  onConfirm, mode = 'review', patientId, cursosEmAndamento,
}: Props) {
  const currentDoctor = useCurrentDoctor();
  // Sincroniza com o usuário logado quando a prescrição não estiver assinada digitalmente
  const doctorName = doctorNameProp || currentDoctor.fullName;
  const doctorCrm = doctorCrmProp || currentDoctor.crm;
  const { antimicrobials: unifiedAntimicrobials, refetch: refetchCatalog } = useUnifiedMedicationCatalog();
  const antimicrobialOptions = unifiedAntimicrobials.length > 0 ? unifiedAntimicrobials : ANTIMICROBIAL_OPTIONS;
  const [catalogReady, setCatalogReady] = useState(false);
  const refetchDoneRef = useRef(false);

  // Ao abrir: dispara refetch e aguarda as opções serem atualizadas no state React.
  // Não basta aguardar o fetch terminar (Promise) — o React ainda precisa re-renderizar
  // com os novos dados antes de liberar o dropdown.
  useEffect(() => {
    if (!open) { setCatalogReady(false); refetchDoneRef.current = false; return; }
    refetchDoneRef.current = false;
    setCatalogReady(false);
    refetchCatalog()
      .catch(() => {})
      .finally(() => { refetchDoneRef.current = true; });
  }, [open, refetchCatalog]);

  // Só libera o dropdown quando o fetch terminou E as opções já foram atualizadas no render.
  // Fallback de 3s: se dados não mudaram (cache já tinha tudo), libera assim mesmo.
  useEffect(() => {
    if (refetchDoneRef.current && unifiedAntimicrobials.length > 0) {
      setCatalogReady(true);
    }
  }, [unifiedAntimicrobials]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => { if (!catalogReady) setCatalogReady(true); }, 3000);
    return () => clearTimeout(t);
  }, [open, catalogReady]);
  const [entries, setEntries] = useState<AntimicrobialEntry[]>([]);
  const [loadingImport, setLoadingImport] = useState<Record<string, 'history' | 'evolution' | 'cultures' | null>>({});
  const [availableCultures, setAvailableCultures] = useState<Array<{ id: string; culture_type: string; collection_date: string | null; status: string; microorganism: string | null; antibiogram: string | null; sensitivity_profile: string | null; result_text: string | null; created_at: string }>>([]);
  // Versão do schema do rascunho — incrementar quando AntimicrobialEntry mudar.
  // Rascunhos com versão diferente são descartados automaticamente com aviso ao usuário.
  // v2: adicionados campos de reconstituição (reconSolvent, reconVolume, …)
  // v3: doseValue/doseUnit estruturados (Fase 1) + unit no entry (Fase 3) + intervalos canônicos (Fase 2)
  const DRAFT_V = 3;
  const draftKey = patientId ? `atb-draft-v${DRAFT_V}-${patientId}` : null;
  const entryRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [showErrors, setShowErrors] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  // Banner didático da sugestão de reconstituição — aparece 1x por sessão do navegador.
  const RECON_BANNER_KEY = 'atb-recon-banner-dismissed-v1';
  const [reconBannerOpen, setReconBannerOpen] = useState<boolean>(() => {
    try { return sessionStorage.getItem(RECON_BANNER_KEY) !== '1'; } catch { return true; }
  });
  const dismissReconBanner = () => {
    setReconBannerOpen(false);
    try { sessionStorage.setItem(RECON_BANNER_KEY, '1'); } catch { /* ignore */ }
  };

  // Mapa de erros por entrada (sempre calculado, mas só exibido após tentativa de anexar
  // ou quando o item já tem alguma coisa preenchida — evita poluir a tela inicial).
  const missingByEntry = useMemo(() => {
    const map: Record<string, string[]> = {};
    entries.forEach(e => { map[e.id] = getMissingFields(e); });
    return map;
  }, [entries]);
  const allValid = entries.length > 0 && entries.every(e => missingByEntry[e.id].length === 0);
  const validCount = entries.filter(e => missingByEntry[e.id].length === 0).length;

  // Chave separada para prescribe vs review — evita anexar medicamento errado
  // em prescribe, mas preserva tudo que o médico está digitando entre trocas de aba.
  const autosaveKey = draftKey ? `${draftKey}-${mode === 'prescribe' ? 'prescribe' : 'review'}` : null;
  // Chave legada (sem versão) — usada apenas para detectar e limpar rascunhos antigos
  const legacyDraftKey = patientId ? `atb-draft-${patientId}` : null;

  // Lê e valida versão de um rascunho no localStorage.
  // Retorna as entries se compatível, null se inválido ou versão diferente.
  const readVersionedDraft = (key: string): AntimicrobialEntry[] | null => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      // Formato novo: { v: N, entries: [...] }
      if (parsed && typeof parsed === "object" && "v" in parsed) {
        if (parsed.v !== DRAFT_V) {
          // Versão incompatível — descarta e avisa
          localStorage.removeItem(key);
          toast.warning("Rascunho descartado", {
            description: "Um rascunho salvo em uma versão anterior do sistema foi removido. Os campos estão limpos para preenchimento.",
            duration: 6000,
          });
          return null;
        }
        const entries = parsed.entries as AntimicrobialEntry[];
        return Array.isArray(entries) && entries.length > 0 ? entries : null;
      }
      // Formato antigo (array direto sem versão) — descarta silenciosamente
      localStorage.removeItem(key);
      return null;
    } catch {
      return null;
    }
  };

  const hasInitializedRef = useRef(false);

  useEffect(() => {
    if (!open) { hasInitializedRef.current = false; return; }
    // Só inicializa entries UMA VEZ por abertura do dialog.
    // antimicrobialItems é recriado a cada render da PrescricaoPage (array inline),
    // então sem esse guard o useEffect reinicializa os entries quando o catálogo
    // revalida — descartando dose e presentation que o médico já via/editou.
    if (hasInitializedRef.current) return;
    hasInitializedRef.current = true;

    // Limpa chaves legadas (sem versão) que possam existir de versões anteriores
    if (legacyDraftKey) {
      try { localStorage.removeItem(legacyDraftKey); } catch {/* ignore */}
      try { localStorage.removeItem(`${legacyDraftKey}-prescribe`); } catch {/* ignore */}
      try { localStorage.removeItem(`${legacyDraftKey}-review`); } catch {/* ignore */}
    }

    // 1) Tenta restaurar autosave da MESMA sessão (mesmo modo, mesmo paciente).
    // Em modo prescribe: NÃO restaura autosave porque pode ter presentation
    // stale (gravada quando o catálogo só tinha 5.000.000UI). O catálogo
    // é revalidado ao abrir — médico seleciona com dados frescos.
    if (autosaveKey && mode === 'review') {
      const saved = readVersionedDraft(autosaveKey);
      if (saved) { setEntries(saved); return; }
    }

    // 2) Sem autosave → seed limpo do parent (ou rascunho em review).
    // Fase 3: passa patient.unit como default do setor de cada nova entry.
    const defaultUnit = patient?.unit;
    if (mode === 'prescribe') {
      if (antimicrobialItems.length > 0) {
        setEntries(antimicrobialItems.filter(i => i.status === 'active').map(item => createEmptyEntry(item, { defaultUnit })));
      } else {
        setEntries([createEmptyEntry(undefined, { defaultUnit })]);
      }
      return;
    }

    // Modo "review": tenta rascunho antes do seed
    if (draftKey) {
      const saved = readVersionedDraft(draftKey);
      if (saved) { setEntries(saved); return; }
    }

    if (antimicrobialItems.length > 0) {
      setEntries(antimicrobialItems.filter(i => i.status === 'active').map(item => createEmptyEntry(item, { defaultUnit })));
    } else {
      setEntries([createEmptyEntry(undefined, { defaultUnit })]);
    }
  }, [open, antimicrobialItems, draftKey, autosaveKey, mode, legacyDraftKey, patient?.unit]);

  // === Autosave com debounce — preserva tudo ao trocar de aba/voltar ===
  useEffect(() => {
    if (!open || !autosaveKey || entries.length === 0) return;
    // Só persiste se houver algo realmente preenchido (não salva o seed vazio).
    const hasContent = entries.some(
      e => (e.medication || e.dose || e.posology || e.infectionSite || e.justification || e.ccihNotes).trim().length > 0
    );
    if (!hasContent) return;
    const handle = window.setTimeout(() => {
      // Salva com wrapper de versão — garante compatibilidade futura
      try { localStorage.setItem(autosaveKey, JSON.stringify({ v: DRAFT_V, entries })); } catch {/* quota */}
    }, 600);
    return () => window.clearTimeout(handle);
  }, [entries, autosaveKey, open]);

  useEffect(() => {
    if (open && patientId) {
      // MIGRAÇÃO: culture_results → resultados_cultura (ancorada em internacao_id).
      // Colunas renomeadas mapeadas de volta ao shape legado do componente.
      supabase
        .from('resultados_cultura')
        .select('id, tipo_cultura, data_coleta, status, microorganismo, antibiograma, perfil_sensibilidade, resultado_texto, criado_em')
        .eq('internacao_id', patientId)
        .order('criado_em', { ascending: false })
        .then(({ data }) => {
          if (data) setAvailableCultures((data as any[]).map(c => ({
            id: c.id,
            culture_type: c.tipo_cultura,
            collection_date: c.data_coleta,
            status: c.status,
            microorganism: c.microorganismo,
            antibiogram: c.antibiograma,
            sensitivity_profile: c.perfil_sensibilidade,
            result_text: c.resultado_texto,
            created_at: c.criado_em,
          })));
        });
    }
  }, [open, patientId]);

  const cursos = useMemo(() => cursosEmAndamento ?? [], [cursosEmAndamento]);
  const continuar = useCallback(
    (e: AntimicrobialEntry) => aplicarContinuidade(e, cursos, dataCivil(new Date())),
    [cursos],
  );

  // Continuidade: os cursos chegam de forma assincrona (historico do banco) e
  // as entradas podem nascer antes. Reaplica sempre que a lista muda; entradas
  // com decisao do medico (inicioDecidido) nao sao tocadas.
  useEffect(() => {
    if (!open) return;
    setEntries(prev => {
      let mudou = false;
      const next = prev.map(e => { const n = continuar(e); if (n !== e) mudou = true; return n; });
      return mudou ? next : prev;
    });
  }, [open, continuar]);

  const updateEntry = (id: string, field: keyof AntimicrobialEntry, value: string) => {
    setEntries(prev => prev.map(e => {
      if (e.id !== id) return e;
      // Data digitada pelo medico e decisao dele: a continuidade nao a sobrescreve.
      if (field === 'startDate') return { ...e, startDate: value, inicioDecidido: true, cursoContinuado: undefined };
      const next = { ...e, [field]: value };
      return field === 'medication' ? continuar(next) : next;
    }));
  };

  /**
   * Decisao explicita do medico sobre o inicio:
   *  - novo curso: inicio hoje (D1), sem continuidade automatica;
   *  - continuar: devolve a entrada a continuidade (herda o inicio do curso).
   */
  const decidirInicio = (id: string, acao: 'novo' | 'continuar') => {
    setEntries(prev => prev.map(e => {
      if (e.id !== id) return e;
      if (acao === 'novo') {
        return { ...e, startDate: dataCivil(new Date()), cursoContinuado: undefined, inicioDecidido: true };
      }
      return continuar({ ...e, inicioDecidido: false, cursoContinuado: undefined });
    }));
  };

  const updateEntryFromMed = (id: string, med: MedicationEntry) => {
    setEntries(prev => prev.map(e => (e.id === id ? continuar(entryFromMed(e, med)) : e)));
  };

  const entryFromMed = (e: AntimicrobialEntry, med: MedicationEntry): AntimicrobialEntry => {
    {
      const newDose = med.defaultDose || e.dose;
      const parsed = parseDoseLegacy(newDose);
      const updated: AntimicrobialEntry = {
        ...e,
        medication: med.name,
        presentation: med.presentation || '',
        dose: newDose,
        // Re-parse doseValue/doseUnit do default do medicamento — só sobrescreve se parser obteve algo
        doseValue: parsed?.value ?? e.doseValue,
        doseUnit: parsed?.unit ?? e.doseUnit,
        route: med.defaultRoute || e.route,
        posology: med.defaultPosology || e.posology,
      };
      // Aplica sugestão de reconstituição apenas se for outro medicamento
      // ou se ainda não há sugestão preenchida (evita sobrescrever ajustes do médico).
      if (e.medication !== med.name || !e.reconSuggestedSnapshot) {
        return applyReconSuggestion({
          ...updated,
          reconSolvent: undefined,
          reconVolume: undefined,
          reconFinalDiluent: undefined,
          reconFinalVolume: undefined,
          reconInfusionTime: undefined,
          reconSource: undefined,
          reconNotes: undefined,
          reconSuggestedSnapshot: undefined,
        }, med.name);
      }
      return updated;
    }
  };

  /**
   * Fase 1: helper para edição dos campos estruturados de dose.
   * Mantém `dose` derivado em sincronia com `${doseValue} ${doseUnit}` para
   * que PDF, validação e persistência legacy continuem funcionando.
   */
  const updateDoseField = (id: string, field: 'doseValue' | 'doseUnit', value: string) => {
    setEntries(prev => prev.map(e => {
      if (e.id !== id) return e;
      const nextValue = field === 'doseValue' ? value : e.doseValue;
      const nextUnit  = field === 'doseUnit'  ? value : e.doseUnit;
      return {
        ...e,
        [field]: value,
        dose: formatDose(nextValue, nextUnit),
      };
    }));
  };

  const addEntry = () => setEntries(prev => [...prev, createEmptyEntry(undefined, { defaultUnit: patient?.unit })]);
  const removeEntry = (id: string) => setEntries(prev => prev.filter(e => e.id !== id));

  const importAdmissionHistory = async (entryId: string) => {
    if (!patientId) return;
    setLoadingImport(prev => ({ ...prev, [entryId]: 'history' }));
    try {
      // MIGRAÇÃO: admission_histories → internacoes (id = patientId).
      // chief_complaint→queixa_principal, clinical_history→historia_clinica,
      // diagnostic_hypothesis→hipotese_diagnostica, initial_conduct→conduta_inicial.
      const { data: admHistory } = await supabase
        .from('internacoes')
        .select('queixa_principal, historia_clinica, hipotese_diagnostica, conduta_inicial')
        .eq('id', patientId).maybeSingle();
      if (admHistory) {
        const parts = [
          admHistory.queixa_principal && `QUEIXA PRINCIPAL: ${admHistory.queixa_principal}`,
          admHistory.historia_clinica && `HISTÓRIA CLÍNICA: ${admHistory.historia_clinica}`,
          admHistory.hipotese_diagnostica && `HIPÓTESE DIAGNÓSTICA: ${admHistory.hipotese_diagnostica}`,
          admHistory.conduta_inicial && `CONDUTA INICIAL: ${admHistory.conduta_inicial}`,
        ].filter(Boolean).join('\n');
        if (parts) {
          const cur = entries.find(e => e.id === entryId)?.justification || '';
          updateEntry(entryId, 'justification', cur + (cur ? '\n\n' : '') + `[HISTÓRIA ADMISSIONAL]\n${parts}`);
          return;
        }
      }
      // MIGRAÇÃO: patients.admission_history DEGRADADO (sem coluna em internacoes) —
      // fallback removido; a bridge do view-model já define admissionHistory="".
    } catch (err) { console.error(err); }
    finally { setLoadingImport(prev => ({ ...prev, [entryId]: null })); }
  };

  const importEvolution = async (entryId: string) => {
    if (!patientId) return;
    setLoadingImport(prev => ({ ...prev, [entryId]: 'evolution' }));
    try {
      // MIGRAÇÃO: patients → internacoes (bridge). diagnoses→hipotese_diagnostica,
      // medical_history→historia_clinica, relevant_exams→exames_relevantes,
      // pendencies→pendencias. DEGRADADOS: uti_cultures_antibiotics e
      // uti_current_status (blocos uti_* não têm coluna no schema novo).
      const { data: patientData } = await supabase
        .from('internacoes')
        .select('hipotese_diagnostica, historia_clinica, exames_relevantes, pendencias')
        .eq('id', patientId).maybeSingle();
      if (patientData) {
        const parts = [
          patientData.hipotese_diagnostica && `DIAGNÓSTICOS: ${patientData.hipotese_diagnostica}`,
          patientData.historia_clinica && `ANTECEDENTES: ${patientData.historia_clinica}`,
          patientData.exames_relevantes && `EXAMES RELEVANTES: ${patientData.exames_relevantes}`,
          patientData.pendencias && `PENDÊNCIAS/PROGRAMAÇÕES: ${patientData.pendencias}`,
        ].filter(Boolean).join('\n');
        if (parts) {
          const cur = entries.find(e => e.id === entryId)?.justification || '';
          updateEntry(entryId, 'justification', cur + (cur ? '\n\n' : '') + `[EVOLUÇÃO CLÍNICA]\n${parts}`);
        }
      }
    } catch (err) { console.error(err); }
    finally { setLoadingImport(prev => ({ ...prev, [entryId]: null })); }
  };

  const importCultureResults = async (entryId: string) => {
    if (!patientId || availableCultures.length === 0) return;
    setLoadingImport(prev => ({ ...prev, [entryId]: 'cultures' }));
    try {
      const cultureLines = availableCultures.map(c => [
        `• Tipo: ${c.culture_type || 'N/I'}`,
        c.collection_date ? `  Data coleta: ${format(new Date(c.collection_date + 'T12:00:00'), 'dd/MM/yyyy')}` : `  Solicitado em: ${format(new Date(c.created_at), 'dd/MM/yyyy')}`,
        `  Status: ${c.status === 'completed' ? 'Concluída' : c.status === 'pending' ? 'Pendente' : c.status}`,
        c.microorganism ? `  Microrganismo: ${c.microorganism}` : null,
        c.antibiogram ? `  Antibiograma: ${c.antibiogram}` : null,
        c.sensitivity_profile ? `  Perfil sensibilidade: ${c.sensitivity_profile}` : null,
        c.result_text ? `  Resultado: ${c.result_text}` : null,
      ].filter(Boolean).join('\n')).join('\n\n');
      const currentEntry = entries.find(e => e.id === entryId);
      if (currentEntry) {
        const hasCompleted = availableCultures.some(c => c.status === 'completed');
        const hasPending = availableCultures.some(c => c.status === 'pending');
        updateEntry(entryId, 'cultureCollected', hasCompleted ? 'sim' : hasPending ? 'pendente' : 'sim');
        const completedCultures = availableCultures.filter(c => c.microorganism || c.result_text);
        const resultSummary = completedCultures.map(c =>
          [c.microorganism, c.sensitivity_profile || c.antibiogram].filter(Boolean).join(' — ')
        ).filter(Boolean).join('; ');
        if (resultSummary) updateEntry(entryId, 'cultureResult', resultSummary);
        const cur = currentEntry.justification || '';
        updateEntry(entryId, 'justification', cur + (cur ? '\n\n' : '') + `[RESULTADOS DE CULTURAS]\n${cultureLines}`);
      }
    } catch (err) { console.error(err); }
    finally { setLoadingImport(prev => ({ ...prev, [entryId]: null })); }
  };

  const today = format(new Date(), "dd/MM/yyyy", { locale: ptBR });

  // === PRINT (Norma Zero) ===
  const handlePrint = async (sourceEntries: AntimicrobialEntry[] = entries) => {
    const valid = sourceEntries.filter(e => e.medication.trim());
    if (valid.length === 0) return;
    await printAtmGuide({
      patient: { ...patient, patientId },
      entries: valid,
      doctorName,
      doctorCrm,
      hospitalName,
    });
  };

  const validEntries = () => entries.filter(e => getMissingFields(e).length === 0);

  // Centraliza e destaca a primeira entrada incompleta
  const focusFirstInvalid = (): boolean => {
    const firstInvalid = entries.find(e => missingByEntry[e.id]?.length > 0);
    if (!firstInvalid) return false;
    setHighlightId(firstInvalid.id);
    setTimeout(() => {
      entryRefs.current[firstInvalid.id]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
    setTimeout(() => setHighlightId(null), 2500);
    return true;
  };

  const doAttach = (close: boolean): boolean => {
    if (!onConfirm) return false;
    setShowErrors(true);
    if (entries.length === 0) {
      toast.error("Adicione pelo menos um antimicrobiano antes de anexar.");
      return false;
    }
    const valid = validEntries();
    if (valid.length !== entries.length) {
      const firstMissing = entries.find(e => missingByEntry[e.id]?.length > 0);
      const fields = firstMissing ? missingByEntry[firstMissing.id].join(', ') : '';
      toast.error("Não é possível anexar: campos obrigatórios em aberto.", {
        description: fields ? `Faltando: ${fields}` : undefined,
      });
      focusFirstInvalid();
      return false;
    }
    onConfirm(valid.map(e => ({
      medication: e.medication, presentation: e.presentation, dose: e.dose, route: e.route, posology: e.posology,
      startDate: e.startDate, plannedDuration: e.plannedDuration, infectionSite: e.infectionSite,
      justification: e.justification, cultureCollected: e.cultureCollected, cultureResult: e.cultureResult,
      reconSolvent: e.reconSolvent, reconVolume: e.reconVolume,
      reconFinalDiluent: e.reconFinalDiluent, reconFinalVolume: e.reconFinalVolume,
      reconInfusionTime: e.reconInfusionTime, reconSource: e.reconSource, reconNotes: e.reconNotes,
      // CCIH: classe/obs da guia emitida — vao para o snapshot da 1a via (#40),
      // para a 2a via sair identica (antes eram descartados na reimpressao).
      ccihApproval: e.ccihApproval, ccihNotes: e.ccihNotes,
    })));
    // Feedback à farmácia: para cada ATB anexado, grava se o médico manteve
    // ou editou a sugestão de reconstituição. Falha silenciosa.
    valid.forEach(e => {
      if (!e.reconSuggestedSnapshot && !(e.reconSolvent || e.reconFinalDiluent)) return;
      logReconstitutionFeedback({
        medication: e.medication,
        patientId,
        suggested: e.reconSuggestedSnapshot,
        prescribed: {
          solvent: e.reconSolvent,
          volumeMl: e.reconVolume,
          finalDiluent: e.reconFinalDiluent,
          finalVolumeMl: e.reconFinalVolume,
          infusionTimeMin: e.reconInfusionTime,
        },
      });
    });
    if (draftKey) localStorage.removeItem(draftKey);
    if (autosaveKey) localStorage.removeItem(autosaveKey);
    if (close) onOpenChange(false);
    return true;
  };

  const handleAttachOnly = () => doAttach(true);
  const handlePrintOnly = async () => { await handlePrint(); };
  const handleAttachAndPrint = async () => {
    // Valida primeiro; só imprime se o anexo for válido — evita imprimir Guia
    // com campos vazios que não vão entrar na prescrição.
    setShowErrors(true);
    if (entries.length === 0) {
      toast.error("Adicione pelo menos um antimicrobiano antes de anexar.");
      return;
    }
    const firstMissing = entries.find(e => getMissingFields(e).length > 0);
    if (firstMissing) {
      const fields = getMissingFields(firstMissing).join(', ');
      toast.error("Complete os campos obrigatórios antes de imprimir + anexar.", {
        description: `Faltando em "${firstMissing.medication || 'item sem nome'}": ${fields}`,
      });
      focusFirstInvalid();
      return;
    }
    await handlePrint();
    doAttach(true);
  };
  const handleSaveDraft = () => {
    if (!draftKey) { toast.error("Sem paciente vinculado para salvar rascunho"); return; }
    try {
      const versioned = JSON.stringify({ v: DRAFT_V, entries });
      localStorage.setItem(draftKey, versioned);
      if (autosaveKey) localStorage.setItem(autosaveKey, versioned);
      const now = format(new Date(), "HH:mm:ss");
      toast.success(`Rascunho da Guia ATM salvo às ${now}`);
      onOpenChange(false);
    } catch { toast.error("Não foi possível salvar rascunho"); }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-5xl w-[96vw] h-[88vh] flex flex-col p-0 gap-0 overflow-hidden">
          <DialogHeader className="px-6 py-3 border-b shrink-0 bg-primary/5">
            <DialogTitle className="flex items-center gap-2 text-base">
              <Shield className="h-5 w-5 text-primary" />
              GUIA DE USO DE ANTIMICROBIANOS — CCIH
            </DialogTitle>
            <DialogDescription className="text-xs">
              Formulário de justificativa e autorização conforme normativa ANVISA / CCIH. Selecione antimicrobianos padronizados ou digite livremente.
            </DialogDescription>
          </DialogHeader>

          {/* === SCROLLABLE BODY === */}
          <ScrollArea className="flex-1 min-h-0">
            <div className="px-6 py-4 space-y-4">
              {/* Patient Summary */}
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
                <div className="grid grid-cols-4 gap-2 text-xs">
                  <div><span className="text-muted-foreground">Paciente:</span> <strong>{patient.name}</strong></div>
                  <div><span className="text-muted-foreground">Leito:</span> <strong>{patient.bed}</strong></div>
                  <div><span className="text-muted-foreground">Prontuário:</span> <strong>{patient.record || "—"}</strong></div>
                  <div><span className="text-muted-foreground">Peso:</span> <strong>{patient.weight ? `${patient.weight}kg` : "—"}</strong></div>
                </div>
                {patient.allergies && (
                  <div className="mt-2 flex items-center gap-1 text-xs text-critical-on-soft">
                    <AlertTriangle className="h-3 w-3" /> Alergias: <strong>{patient.allergies}</strong>
                  </div>
                )}
              </div>

              {/* Checklist obrigatória — só no modo prescribe (anexar à prescrição) */}
              {mode === 'prescribe' && (
                <div className="rounded-lg border border-warning-border bg-warning-soft/60 p-3 text-xs">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 text-warning-on-soft shrink-0 mt-1" />
                    <div className="flex-1">
                      <div className="font-medium text-warning-on-soft mb-1">
                        Para anexar à prescrição é obrigatório preencher:
                      </div>
                      <div className="flex flex-wrap gap-2 text-xs">
                        {Object.values(REQUIRED_LABELS).map(l => (
                          <span key={l} className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-warning-border bg-card text-foreground font-medium">
                            <Req />{l}
                          </span>
                        ))}
                      </div>
                      <div className="text-xs text-warning-on-soft mt-2">
                        Itens marcados com <Req /> são exigidos pela CCIH/ANVISA. O botão "Anexar" só libera quando todos estiverem preenchidos em <strong>cada</strong> antimicrobiano.
                      </div>
                    </div>
                  </div>
                </div>
              )}



              {/* Banner didático: sugestão de reconstituição (1x por sessão) */}
              {reconBannerOpen && (
                <div className="rounded-lg border border-warning-border bg-warning-soft/80 p-3 text-xs relative">
                  <button
                    type="button"
                    onClick={dismissReconBanner}
                    className="absolute top-2 right-2 text-warning-on-soft hover:text-warning-on-soft"
                    aria-label="Dispensar aviso"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <div className="flex items-start gap-2 pr-6">
                    <Beaker className="h-4 w-4 text-warning-on-soft shrink-0 mt-1" />
                    <div className="flex-1 space-y-1">
                      <div className="font-medium text-warning-on-soft">
                        Reconstituição: sugestão revisável
                      </div>
                      <div className="text-xs text-warning-on-soft/90 leading-snug">
                        Antibióticos com evidência convergente (bula ANVISA / Sanford / ASHP) trazem
                        diluente, volume, diluição final e tempo de infusão <strong>pré-preenchidos</strong>.
                        Todos os campos são <strong>editáveis</strong> — confira sempre antes de validar.
                        A fonte aparece junto do bloco. Ajustes feitos pela equipe alimentam o
                        feedback diário à farmácia.
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {entries.map((entry, idx) => {
                const missing = missingByEntry[entry.id] || [];
                const isComplete = missing.length === 0;
                const showThisError = mode === 'prescribe' && (showErrors || highlightId === entry.id);
                const hasRecon = !!entry.reconSuggestedSnapshot;
                const cardCls = cn(
                  "rounded-lg border p-4 space-y-3 transition-all",
                  highlightId === entry.id ? "border-critical ring-2 ring-critical" :
                    showThisError && !isComplete ? "border-warning-border" :
                    isComplete && mode === 'prescribe' ? "border-released-border" :
                    "border-border"
                );
                return (
                <div
                  key={entry.id}
                  ref={(el) => { entryRefs.current[entry.id] = el; }}
                  className={cardCls}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-sm font-medium flex items-center gap-2 min-w-0">
                      <Badge variant="outline" className="text-primary border-primary/40 shrink-0">ATM {idx + 1}</Badge>
                      <span className="truncate">{entry.medication || "Novo antimicrobiano"}</span>
                      {mode === 'prescribe' && (
                        isComplete ? (
                          <Badge variant="outline" className="text-released-on-soft border-released-border bg-released-soft gap-1 text-xs font-normal">
                            <CheckCircle2 className="h-3 w-3" /> Pronto p/ anexar
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-warning-on-soft border-warning-border bg-warning-soft gap-1 text-xs font-normal">
                            <AlertCircle className="h-3 w-3" /> {missing.length === 1 ? "Falta" : "Faltam"} {missing.length} {missing.length === 1 ? "campo" : "campos"}
                          </Badge>
                        )
                      )}
                    </h3>
                    {entries.length > 1 && (
                      <Button variant="ghost" size="sm" onClick={() => removeEntry(entry.id)} className="h-7 text-destructive">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>

                  {showThisError && !isComplete && (
                    <div className="flex items-start gap-2 text-xs text-warning-on-soft bg-warning-soft/70 border border-warning-border rounded-md px-2 py-2">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-1" />
                      <div>
                        <strong>Para anexar este antimicrobiano, preencha:</strong> {missing.join(', ')}.
                      </div>
                    </div>
                  )}
                  {/* Antimicrobial picker (combobox) */}
                  <div className="grid grid-cols-4 gap-2">
                    <div className="col-span-2">
                      <Label className="text-xs">Antimicrobiano (selecionar ou digitar){mode === 'prescribe' && <Req />}</Label>
                      {!catalogReady ? (
                        <div className="h-9 flex items-center px-3 text-xs text-muted-foreground border rounded-md bg-muted/30">
                          Carregando catálogo...
                        </div>
                      ) : (
                        <AntimicrobialCombobox
                          value={entry.medication}
                          onSelectMed={(med) => updateEntryFromMed(entry.id, med)}
                          onChangeText={(text) => updateEntry(entry.id, "medication", text)}
                          options={antimicrobialOptions}
                        />
                      )}
                      {entry.presentation && (
                        <div className="text-xs text-muted-foreground mt-1 truncate">{entry.presentation}</div>
                      )}
                    </div>
                    {/* Fase 1: Dose = Input numérico + Select de unidade (lista fechada) */}
                    <div>
                      <Label className="text-xs">Dose{mode === 'prescribe' && <Req />}</Label>
                      <div className="flex gap-1">
                        <Input
                          value={entry.doseValue}
                          onChange={e => updateDoseField(entry.id, "doseValue", e.target.value)}
                          placeholder="Ex: 1"
                          className="h-8 text-xs flex-1 min-w-0"
                          inputMode="decimal"
                        />
                        <Select value={entry.doseUnit} onValueChange={v => updateDoseField(entry.id, "doseUnit", v)}>
                          <SelectTrigger className="h-8 text-xs w-[90px] shrink-0">
                            <SelectValue placeholder="un." />
                          </SelectTrigger>
                          <SelectContent>
                            {DOSE_UNITS.map(u => (
                              <SelectItem key={u.value} value={u.value} className="text-xs">{u.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div>
                      <Label className="text-xs">Via{mode === 'prescribe' && <Req />}</Label>
                      <Input value={entry.route} onChange={e => updateEntry(entry.id, "route", e.target.value)} className="h-8 text-xs" />
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {/* Fase 2: Posologia = Select com lista canônica (inclui 48/48h, 72/72h) */}
                    <div>
                      <Label className="text-xs">Posologia{mode === 'prescribe' && <Req />}</Label>
                      <Select value={entry.posology} onValueChange={v => updateEntry(entry.id, "posology", v)}>
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue placeholder="Selecionar..." />
                        </SelectTrigger>
                        <SelectContent>
                          {ANTIMICROBIAL_INTERVAL_GROUPS.map(g => (
                            <React.Fragment key={g.key}>
                              <div className="text-xs uppercase tracking-wider text-muted-foreground px-2 pt-2 pb-1">{g.title}</div>
                              {g.items.map(i => (
                                <SelectItem key={i.value} value={i.value} className="text-xs">{i.label}</SelectItem>
                              ))}
                            </React.Fragment>
                          ))}
                          {/* Compatibilidade: se o valor atual não está na lista canônica, mostra para preservar */}
                          {entry.posology && !ANTIMICROBIAL_INTERVAL_VALUES.includes(entry.posology) && (
                            <SelectItem value={entry.posology} className="text-xs italic">
                              {entry.posology} (legado)
                            </SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs">Data de Início{mode === 'prescribe' && <Req />}</Label>
                      <div className="flex items-center gap-1">
                        <Input
                          type="date"
                          value={entry.startDate}
                          onChange={e => updateEntry(entry.id, "startDate", e.target.value)}
                          onClick={e => abrirCalendarioNativo(e.currentTarget)}
                          className="h-8 text-xs cursor-pointer"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-8 w-8 shrink-0"
                          title="Abrir calendário (data de início)"
                          aria-label="Abrir calendário da data de início"
                          onClick={e => {
                            const campo = e.currentTarget.previousElementSibling;
                            if (campo instanceof HTMLInputElement) abrirCalendarioNativo(campo);
                          }}
                        >
                          <CalendarDays className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                    <div>
                      <Label className="text-xs">
                        Duração Prevista (dias){prorrogacaoPendente(entry) !== null && <Req />}
                      </Label>
                      <Input
                        value={entry.plannedDuration}
                        onChange={e => updateEntry(entry.id, "plannedDuration", e.target.value)}
                        placeholder="Ex: 7"
                        className={cn("h-8 text-xs", prorrogacaoPendente(entry) !== null && "border-critical-border")}
                      />
                      {(() => {
                        const diaHoje = prorrogacaoPendente(entry);
                        if (diaHoje === null) return null;
                        return (
                          <div className="text-xs text-critical-on-soft mt-1">
                            Prorrogação: hoje é D{diaHoje}. Informe a nova duração total (mínimo {diaHoje} dias).
                          </div>
                        );
                      })()}
                      {(() => {
                        const end = computeEndDate(entry.startDate, entry.plannedDuration);
                        return end ? (
                          <div className="text-xs text-released-on-soft mt-1">
                            Previsão de fim: <strong>{end}</strong>
                          </div>
                        ) : null;
                      })()}
                    </div>
                    <div>
                      <Label className="text-xs">Classe de Restrição</Label>
                      <Select value={entry.ccihApproval} onValueChange={v => updateEntry(entry.id, "ccihApproval", v)}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {RESTRICTION_CLASSES.map(rc => (
                            <SelectItem key={rc.value} value={rc.value} className="text-xs">
                              <span className={rc.color}>{rc.label}</span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  {(() => {
                    // Continuidade do curso (atbCurso.ts, janela de 48h).
                    const curso = cursoDoAntimicrobiano(cursos, entry.medication);
                    if (entry.cursoContinuado) {
                      const dia = diaDeTerapia(entry.cursoContinuado);
                      // Amarelo enquanto a prorrogacao nao tiver nova duracao.
                      const prevista = duracaoDias(entry.plannedDuration);
                      const passou = prorrogacaoPendente(entry) !== null;
                      return (
                        <div className={cn(
                          "mt-2 flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-xs",
                          passou ? "border-warning-border bg-warning-soft/40" : "border-primary/30 bg-primary/5",
                        )}>
                          <span className={cn("font-medium", !passou && "text-primary")}>
                            Continuação do curso iniciado em {dataBR(entry.cursoContinuado)}{dia && dia > 0 ? ` (hoje D${dia})` : ''}.
                          </span>
                          <span className="text-muted-foreground">
                            {passou
                              ? `O curso já passou da duração prevista (${prevista} dias): para prorrogar, informe a nova duração total; se é um novo tratamento, inicie novo curso.`
                              : 'Ajuste de dose ou reescrita não reinicia a contagem.'}
                          </span>
                          <Button type="button" variant="outline" size="sm" className="ml-auto h-6 text-xs" onClick={() => decidirInicio(entry.id, 'novo')}>
                            Iniciar novo curso (D1)
                          </Button>
                        </div>
                      );
                    }
                    if (curso && entry.inicioDecidido && entry.startDate !== curso.inicio) {
                      return (
                        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-warning-border bg-warning-soft/40 px-3 py-2 text-xs">
                          <span>
                            {curso.ativo ? 'Há um curso deste antimicrobiano em andamento' : 'Este antimicrobiano esteve em uso nas últimas 48h'}, iniciado em <strong>{dataBR(curso.inicio)}</strong>.
                          </span>
                          <Button type="button" variant="outline" size="sm" className="ml-auto h-6 text-xs" onClick={() => decidirInicio(entry.id, 'continuar')}>
                            Continuar curso
                          </Button>
                        </div>
                      );
                    }
                    return null;
                  })()}



                  {/* Fase 3: Setor/Unidade editável (pré-preenchido com o setor atual do paciente) */}
                  <div className="grid grid-cols-4 gap-2">
                    <div className="col-span-2">
                      <Label className="text-xs">
                        Setor / Unidade do paciente
                        {patient?.unit && entry.unit && entry.unit !== patient.unit && (
                          <span className="text-warning-on-soft ml-2 text-xs">
                            (sobrescrito — atual: {patient.unit})
                          </span>
                        )}
                      </Label>
                      <Input
                        value={entry.unit}
                        onChange={e => updateEntry(entry.id, "unit", e.target.value)}
                        placeholder={patient?.unit || "Ex: UTI-A"}
                        className="h-8 text-xs"
                      />
                      <div className="text-xs text-muted-foreground mt-1">
                        Pré-preenchido com o setor atual. Edite só se este ATB seguir o paciente em transferência.
                      </div>
                    </div>
                  </div>

                  {/* ===== Bloco "Sugestão revisável" — Reconstituição & Diluição ===== */}
                  {hasRecon && (
                    <div className="rounded-lg border border-warning-border/70 bg-warning-soft/40 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 min-w-0">
                          <Beaker className="h-3.5 w-3.5 text-warning-on-soft shrink-0" />
                          <span className="text-xs font-medium uppercase tracking-wide text-warning-on-soft">
                            Reconstituição / Diluição
                          </span>
                          <Badge variant="outline" className="border-warning bg-warning-soft/70 text-warning-on-soft text-xs gap-1 px-2">
                            <Info className="h-2.5 w-2.5" /> SUGESTÃO — REVISE
                          </Badge>
                        </div>
                        {entry.reconSource && (
                          <span className="text-xs text-warning-on-soft/80">
                            Fonte: <strong>{entry.reconSource}</strong>
                          </span>
                        )}
                      </div>

                      {(() => {
                        const SOLVENT_OPTS = [
                          { v: 'AD', l: 'AD — Água destilada' },
                          { v: 'SF 0,9%', l: 'SF 0,9%' },
                          { v: 'SG 5%', l: 'SG 5%' },
                          { v: 'próprio diluente', l: 'Próprio diluente do fabricante' },
                        ];
                        const DILUENT_OPTS = [
                          { v: 'sem_diluente', l: 'Sem diluente' },
                          { v: 'Diluente próprio', l: 'Diluente próprio' },
                          { v: 'SF 0,9%', l: 'SF 0,9%' },
                          { v: 'SG 5%', l: 'SG 5%' },
                          { v: 'SG 10%', l: 'SG 10%' },
                          { v: 'Ringer Lactato', l: 'Ringer Lactato' },
                          { v: 'AD', l: 'AD' },
                          { v: 'SF 0,45%', l: 'SF 0,45%' },
                          { v: 'Outro', l: 'Outro' },
                        ];
                        const solventValue = entry.reconSolvent ?? '';
                        const diluentValue = entry.reconFinalDiluent ?? '';
                        const solventExtra = solventValue && !SOLVENT_OPTS.some(o => o.v === solventValue) ? solventValue : null;
                        const diluentExtra = diluentValue && !DILUENT_OPTS.some(o => o.v === diluentValue) ? diluentValue : null;
                        return (
                      <div className="grid grid-cols-5 gap-2">
                        <div>
                          <Label className="text-xs">Solvente (reconstituir em)</Label>
                          <Select
                            value={solventValue}
                            onValueChange={v => updateEntry(entry.id, "reconSolvent", v)}
                          >
                            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="—" /></SelectTrigger>
                            <SelectContent>
                              {solventExtra && (
                                <SelectItem value={solventExtra} className="text-xs italic text-warning-on-soft">
                                  {solventExtra} <span className="text-xs">(sugestão do catálogo)</span>
                                </SelectItem>
                              )}
                              {SOLVENT_OPTS.map(o => (
                                <SelectItem key={o.v} value={o.v} className="text-xs">{o.l}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label className="text-xs">Vol. reconstit. (mL)</Label>
                          <Input
                            value={entry.reconVolume ?? ''}
                            onChange={e => updateEntry(entry.id, "reconVolume", e.target.value)}
                            placeholder="10"
                            className="h-8 text-xs"
                          />
                        </div>
                        <div>
                          <Label className="text-xs">Diluente final</Label>
                          <Select
                            value={diluentValue}
                            onValueChange={v => updateEntry(entry.id, "reconFinalDiluent", v)}
                          >
                            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="—" /></SelectTrigger>
                            <SelectContent>
                              {diluentExtra && (
                                <SelectItem value={diluentExtra} className="text-xs italic text-warning-on-soft">
                                  {diluentExtra} <span className="text-xs">(sugestão do catálogo)</span>
                                </SelectItem>
                              )}
                              {DILUENT_OPTS.map(o => (
                                <SelectItem key={o.v} value={o.v} className="text-xs">{o.l}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label className="text-xs">Vol. final (mL)</Label>
                          <Input
                            value={entry.reconFinalVolume ?? ''}
                            onChange={e => updateEntry(entry.id, "reconFinalVolume", e.target.value)}
                            placeholder="100"
                            className="h-8 text-xs"
                          />
                        </div>
                        <div>
                          <Label className="text-xs">Tempo infusão (min)</Label>
                          <Input
                            value={entry.reconInfusionTime ?? ''}
                            onChange={e => updateEntry(entry.id, "reconInfusionTime", e.target.value)}
                            placeholder="30"
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                        );
                      })()}

                      {entry.reconNotes && (
                        <div className="flex items-start gap-2 text-xs text-warning-on-soft/90 bg-warning-soft/40 border border-warning-border/70 rounded-md px-2 py-2">
                          <AlertCircle className="h-3 w-3 shrink-0 mt-1" />
                          <span>{entry.reconNotes}</span>
                        </div>
                      )}
                    </div>
                  )}



                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-xs">Sítio de Infecção / Indicação Clínica{mode === 'prescribe' && <Req />}</Label>
                      <Select value={entry.infectionSite} onValueChange={v => updateEntry(entry.id, "infectionSite", v)}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Selecione..." /></SelectTrigger>
                        <SelectContent>
                          {INFECTION_SITES.map(site => (
                            <SelectItem key={site} value={site} className="text-xs">{site}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs">Antibiótico Prévio (se troca)</Label>
                      <Input value={entry.previousAntibiotic} onChange={e => updateEntry(entry.id, "previousAntibiotic", e.target.value)} placeholder="Medicamento anterior" className="h-8 text-xs" />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <Label className="text-xs">Cultura Coletada?</Label>
                      <Select value={entry.cultureCollected} onValueChange={v => updateEntry(entry.id, "cultureCollected", v)}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sim" className="text-xs">Sim</SelectItem>
                          <SelectItem value="nao" className="text-xs">Não</SelectItem>
                          <SelectItem value="pendente" className="text-xs">Pendente</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-2">
                      <div className="flex items-center justify-between mb-1">
                        <Label className="text-xs">Resultado da Cultura / Antibiograma</Label>
                        {patientId && (
                          <Button
                            type="button" variant="outline" size="sm"
                            onClick={() => importCultureResults(entry.id)}
                            disabled={!!loadingImport[entry.id] || availableCultures.length === 0}
                            className="h-6 text-xs gap-1 px-2 border-released-border text-released-on-soft hover:bg-released-soft"
                          >
                            {loadingImport[entry.id] === 'cultures' ? <Loader2 className="h-3 w-3 animate-spin" /> : <FlaskConical className="h-3 w-3" />}
                            Importar Culturas ({availableCultures.length})
                          </Button>
                        )}
                      </div>
                      <Input value={entry.cultureResult} onChange={e => updateEntry(entry.id, "cultureResult", e.target.value)} placeholder="Microrganismo / Sensibilidade" className="h-8 text-xs" />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <Label className="text-xs">Justificativa Clínica{mode === 'prescribe' && <Req />}</Label>
                      {patientId && (
                        <div className="flex items-center gap-1">
                          <Button type="button" variant="outline" size="sm" onClick={() => importAdmissionHistory(entry.id)} disabled={!!loadingImport[entry.id]} className="h-6 text-xs gap-1 px-2">
                            {loadingImport[entry.id] === 'history' ? <Loader2 className="h-3 w-3 animate-spin" /> : <FileText className="h-3 w-3" />}
                            Importar Hx Admissional
                          </Button>
                          <Button type="button" variant="outline" size="sm" onClick={() => importEvolution(entry.id)} disabled={!!loadingImport[entry.id]} className="h-6 text-xs gap-1 px-2">
                            {loadingImport[entry.id] === 'evolution' ? <Loader2 className="h-3 w-3 animate-spin" /> : <ClipboardList className="h-3 w-3" />}
                            Importar Evolução
                          </Button>
                        </div>
                      )}
                    </div>
                    <Textarea value={entry.justification} onChange={e => updateEntry(entry.id, "justification", e.target.value)} placeholder="Descreva a indicação clínica para uso deste antimicrobiano..." className="text-xs min-h-[80px] resize-y" />
                  </div>

                  <div>
                    <Label className="text-xs">Observações CCIH</Label>
                    <Textarea value={entry.ccihNotes} onChange={e => updateEntry(entry.id, "ccihNotes", e.target.value)} placeholder="Observações da Comissão de Controle de Infecção Hospitalar..." className="text-xs min-h-[40px] resize-none" />
                  </div>
                </div>
                );
              })}

              <Button variant="outline" size="sm" onClick={addEntry} className="gap-2 w-full text-xs">
                <Plus className="h-3.5 w-3.5" /> Adicionar Antimicrobiano
              </Button>
            </div>
          </ScrollArea>

          {/* === STICKY FOOTER === */}
          <DialogFooter className="px-6 py-3 border-t bg-background shrink-0 flex-row sm:justify-between gap-2">
            <div className="text-xs self-center flex items-center gap-2 flex-wrap">
              {mode === 'prescribe' ? (
                allValid ? (
                  <span className="inline-flex items-center gap-1 text-released-on-soft font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {validCount} de {entries.length} pronto(s) para anexar
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-warning-on-soft">
                    <AlertCircle className="h-3.5 w-3.5" />
                    {validCount} de {entries.length} pronto(s) — complete os campos com <Req /> para liberar
                  </span>
                )
              ) : (
                <span className="text-muted-foreground">{entries.filter(e => e.medication.trim()).length} {entries.filter(e => e.medication.trim()).length === 1 ? "antimicrobiano preenchido" : "antimicrobianos preenchidos"}</span>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
                {mode === 'prescribe' ? 'Cancelar' : 'Fechar'}
              </Button>
              {mode === 'prescribe' && draftKey && (
                <Button variant="ghost" size="sm" onClick={handleSaveDraft} className="gap-2 text-xs">
                  Salvar rascunho
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={handlePrintOnly} className="gap-2">
                <Printer className="h-3.5 w-3.5" /> Imprimir somente a Guia
              </Button>
              {mode === 'prescribe' && onConfirm && (
                <>
                  <Button
                    variant="outline" size="sm"
                    onClick={handleAttachOnly}
                    title={allValid ? "Anexar à prescrição" : "Clique para ver o que falta preencher"}
                    className="gap-2 border-primary/40 text-primary hover:bg-primary/5"
                  >
                    <Shield className="h-3.5 w-3.5" /> Anexar antibióticos à prescrição
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleAttachAndPrint}
                    title={allValid ? "Anexar e imprimir Guia ATM" : "Clique para ver o que falta preencher"}
                    className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground"
                  >
                    <Printer className="h-3.5 w-3.5" /> Anexar + Imprimir Guia
                  </Button>
                </>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </>
  );
}

// === Build HTML body for Norma Zero print ===
function buildAtmBodyHtml({
  patient, entries, doctorName, doctorCrm, today,
}: {
  patient: PatientData; entries: AntimicrobialEntry[]; doctorName: string; doctorCrm: string; today: string;
}) {
  const esc = (s: string | undefined | null) => (s ?? '—').toString().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const restrictionLabel = (v: string) => RESTRICTION_CLASSES.find(r => r.value === v)?.label || 'Pendente';

  return `
    <h2 class="nz-section">1. IDENTIFICAÇÃO DO PACIENTE</h2>
    <table class="nz">
      <tbody>
        <tr>
          <th style="width:14%">Paciente</th><td style="width:36%"><strong>${esc(patient.name)}</strong></td>
          <th style="width:10%">Leito</th><td style="width:14%"><strong>${esc(patient.bed)}</strong></td>
          <th style="width:12%">Prontuário</th><td><strong>${esc(patient.record)}</strong></td>
        </tr>
        <tr>
          <th>Idade</th><td>${esc(patient.age)}</td>
          <th>Peso</th><td>${patient.weight ? esc(patient.weight) + 'kg' : '—'}</td>
          <th>Alergias</th>
          <td><strong style="color:${patient.allergies && !isSemAlergia(patient.allergies) ? '#dc2626' : 'inherit'}">${esc(patient.allergies || 'Sem relato')}</strong></td>
        </tr>
        <tr>
          <th>Data emissão</th><td>${esc(today)}</td>
          <th>Médico</th><td colspan="3">${esc(doctorName)}${doctorCrm ? ` — CRM ${esc(doctorCrm)}` : ''}</td>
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
              <th>Classe</th><td>${esc(restrictionLabel(e.ccihApproval))}</td>
            </tr>
            <tr>
              <th>Sítio Infecção</th><td colspan="3">${esc(e.infectionSite)}</td>
              <th>ATB Prévio</th><td>${esc(e.previousAntibiotic)}</td>
            </tr>
            ${(() => {
              const hasRecon = e.reconSolvent || e.reconVolume || e.reconFinalDiluent || e.reconFinalVolume || e.reconInfusionTime;
              if (!hasRecon) return '';
              const reconLine = [
                (e.reconSolvent && e.reconSolvent !== '—' && e.reconVolume && e.reconVolume !== '—')
                  ? `Reconstituir em ${esc(e.reconVolume)} mL de ${esc(e.reconSolvent)}`
                  : null,
                (e.reconFinalDiluent && e.reconFinalVolume)
                  ? `Diluir em ${esc(e.reconFinalVolume)} mL de ${esc(e.reconFinalDiluent)}`
                  : (e.reconFinalDiluent ? esc(e.reconFinalDiluent) : null),
                e.reconInfusionTime ? `Infundir em ${esc(e.reconInfusionTime)} min` : null,
              ].filter(Boolean).join(' · ');
              const source = e.reconSource ? ` <span style="font-size:8pt;color:#92400e">(fonte: ${esc(e.reconSource)})</span>` : '';
              const notes = e.reconNotes ? `<div style="font-size:8pt;color:#92400e;margin-top:2px">${esc(e.reconNotes)}</div>` : '';
              return `<tr><th>Reconstituição</th><td colspan="5">${reconLine}${source}${notes}</td></tr>`;
            })()}
            <tr>
              <th>Cultura</th>
              <td>${e.cultureCollected === 'sim' ? 'Sim' : e.cultureCollected === 'pendente' ? '⏳ Pendente' : 'Não'}</td>
              <th>Resultado</th><td colspan="3">${esc(e.cultureResult)}</td>
            </tr>
            <tr>
              <th>Justificativa</th>
              <td colspan="5" style="white-space:pre-wrap">${esc(e.justification)}</td>
            </tr>
            ${e.ccihNotes ? `<tr><th>Obs CCIH</th><td colspan="5" style="white-space:pre-wrap">${esc(e.ccihNotes)}</td></tr>` : ''}
          </tbody>
        </table>
      </div>
    `).join('')}
  `;
}
