import React, { useState, useMemo, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useUnsavedClinical } from "@/contexts/UnsavedPrescriptionContext";
import { ClinicalHeader } from "@/components/ClinicalHeader";
import { SapsPendingAlert } from "@/components/SapsPendingAlert";
import { PatientIdentityBar } from "@/components/PatientIdentityBar";
import { SectionLoader } from "@/components/SectionLoader";


import { PatientCockpit } from "@/components/PatientCockpit";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { NormaZeroPrintFooter, generatePrintDocCode, getNormaZeroMissingFields, NormaZeroBlockedDocument } from "@/components/NormaZeroPrintHeader";
import { DocumentHeader } from "@/components/DocumentHeader";
import {
  NotebookPen, Plus, Loader2, AlertTriangle, ChevronDown, Sun, Moon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuLabel, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { RichTextEditor, richHtmlToPlainText } from "@/components/ui/rich-text-editor";
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogFooter,
  AlertDialogTitle, AlertDialogDescription, AlertDialogAction, AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useHospital } from "@/contexts/HospitalContext";
import { useEvolutions, EvolutionRecord } from "@/hooks/useEvolutions";
import { buildDiagnosticsSlots, toHypothesesList } from "@/components/evolution/diagnosticsSlots";
import { toEditableList } from "@/lib/internacaoDiagnosticContext";
import { usePesoReferencia } from "@/hooks/usePesoReferencia";
import { usePatientCid } from "@/hooks/usePatientCid";
import { usePatientLive } from "@/hooks/usePatientLive";
import { mergeLiveIntoLocal, diffPendencyToggles, pendencyKeys } from "@/lib/pendenciasSync";
import { pruneStaleDonePendencies } from "@/lib/pendencyMarker";
import { togglePendencyRemote } from "@/lib/pendenciasRemote";
import { usePatientIdentifiers } from "@/hooks/usePatientIdentifiers";
import { usePatientDiagnosticContext } from "@/hooks/usePatientDiagnosticContext";
import { isWithin24h } from "@/hooks/useDischargeAlert";
import { EvolutionForm } from "@/components/evolution/EvolutionForm";
import { EvolutionTimeline } from "@/components/evolution/EvolutionTimeline";
import type { Patient } from "@/types/patient";
import { getEffectiveAdmissionDate } from "@/lib/dihCalc";
import { isSemAlergia } from "@/lib/allergyStatus";
import { normalizeAdmissionSoap } from "@/lib/admissionSoapNormalizer";
import { supabase } from "@/integrations/supabase/client";
import { calcDIH } from "@/lib/dihCalc";
import { formatDeviceLabel, deviceAlertTone, type EvolutionDevice } from "@/lib/devicesCatalog";
import { resolveSectorCode } from "@/config/sectorCoverage";
import { rotuloAltaSetor } from "@/lib/previsaoAltaSetor";
interface PatientHeader {
  name: string;
  birthDate: string;
  age: string;
  sex: string;
  bed: string;
  unit: string;
  record: string;
  admissionDate: string;
  weight: string;
  allergies: string;
}

const EvolucaoPage = () => {
  const { user } = useAuth();
  const { currentHospital } = useHospital();
  const [searchParams] = useSearchParams();

  // ─── Parâmetros da URL — reativos, atualizados a cada troca de paciente ───
  const initialPatientName   = searchParams.get("patientName")   || "";
  const initialPatientBed    = searchParams.get("patientBed")    || "";
  const initialPatientSector = searchParams.get("patientSector") || "";
  const initialPatientId     = searchParams.get("patientId")     || "";

  const sectorMap: Record<string, string> = {
    red: "UTI 1", yellow: "UTI 2", blue: "UCI 1", outside: "UCI 2",
  };

  // ─── FIX: cabeçalho dessincronizado ao alternar pacientes ──────────────────
  // ANTES: useState(() => {...}) executa UMA VEZ na montagem — ao trocar o
  //   paciente via URL, searchParams muda mas `patient` permanecia stale,
  //   causando o cabeçalho superior mostrar o novo paciente enquanto o corpo
  //   da evolução ainda exibia o anterior.
  //
  // DEPOIS: useMemo reavalia toda vez que qualquer searchParam muda, mantendo
  //   cabeçalho superior e corpo SEMPRE sincronizados com o paciente ativo.
  //
  //  CRÍTICO: nunca usar dados-demo (L09/L10/L11 = "Maria das Graças")
  //   quando há patientId real na URL — esse override era a causa do PDF de
  //   evolução vir com cabeçalho de outro paciente em UTI 2 leito 10.
  const patient = useMemo<PatientHeader>(() => {
    const hasRealPatient = !!initialPatientId;
    const demoPatients: Record<string, Omit<PatientHeader, "bed" | "unit">> = {
      L09: { name: "Iglesio Ferreira da Silva", birthDate: "1953-07-14", age: "72 anos", sex: "Masculino", record: "PRN-2024-08451", admissionDate: "2026-03-15", weight: "78", allergies: "Dipirona, Sulfa" },
      L10: { name: "Maria das Graças Oliveira", birthDate: "1948-02-22", age: "78 anos", sex: "Feminino", record: "PRN-2024-09102", admissionDate: "2026-03-14", weight: "62", allergies: "NDAM" },
      L11: { name: "José Carlos Mendes", birthDate: "1960-11-03", age: "65 anos", sex: "Masculino", record: "PRN-2024-07833", admissionDate: "2026-03-16", weight: "85", allergies: "Penicilina, AAS" },
    };
    const demo = !hasRealPatient && demoPatients[initialPatientBed]
      ? demoPatients[initialPatientBed]
      : { name: "", birthDate: "", age: "", sex: "", record: "", admissionDate: "", weight: "", allergies: "" };
    return {
      ...demo,
      name: hasRealPatient ? initialPatientName : (demo.name || initialPatientName),
      bed: initialPatientBed,
      unit: sectorMap[initialPatientSector] || initialPatientSector,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPatientId, initialPatientName, initialPatientBed, initialPatientSector]);

  const {
    evolutions, loading,
    createEvolution, updateEvolution, validateEvolution,
    suspendEvolution, deleteEvolution, duplicateEvolution,
  } = useEvolutions(initialPatientId || null, {
    patientName: patient.name,
    patientBed: patient.bed,
    patientSector: patient.unit,
  });

  const ids = usePatientIdentifiers(initialPatientId || null, patient.name || null, currentHospital?.id || null);
  const prontuarioReal = ids.prontuario || patient.record;

  // New evolution form state
  const [showNewForm, setShowNewForm] = useState(false);
  // Evoluções complementares (campo único): intercorrência | vespertina | noturna
  type ComplementaryKind = 'intercurrence' | 'vespertina' | 'noturna';
  const [complementaryKind, setComplementaryKind] = useState<ComplementaryKind | null>(null);
  const [intercurrenceText, setIntercurrenceText] = useState("");
  const [savingIntercurrence, setSavingIntercurrence] = useState(false);
  const showIntercurrenceForm = complementaryKind !== null;
  const COMPLEMENTARY_META: Record<ComplementaryKind, {
    label: string; shortLabel: string; placeholder: string;
    Icon: React.ComponentType<{ className?: string }>;
    badgeClass: string; borderClass: string; bgClass: string; iconColor: string;
  }> = {
    intercurrence: {
      label: 'Intercorrência', shortLabel: 'Intercorrência', Icon: AlertTriangle,
      placeholder: 'Descreva a intercorrência (ex.: queda da própria altura às 14h, sem perda de consciência; novo episódio de hipotensão, PA 80x40 às 03h; dessaturação após mobilização...)',
      // Unica complementar que mantem cor: sinaliza algo fora do previsto.
      badgeClass: 'bg-warning-soft text-warning-on-soft border-warning-border',
      borderClass: 'border-warning-border', bgClass: 'bg-warning-soft/40', iconColor: 'text-warning',
    },
    vespertina: {
      label: 'Evolução Vespertina', shortLabel: 'Vespertina', Icon: Sun,
      placeholder: 'Evolução vespertina — registre o que mudou desde a manhã (sinais vitais, condutas, exames recebidos, intercorrências leves, plano para a noite...)',
      // Turno, nao estado clinico: o icone e o rotulo ja dizem tudo.
      badgeClass: 'bg-muted text-muted-foreground border-border',
      borderClass: 'border-border', bgClass: '', iconColor: 'text-muted-foreground',
    },
    noturna: {
      label: 'Evolução Noturna', shortLabel: 'Noturna', Icon: Moon,
      placeholder: 'Evolução noturna — descreva o estado clínico do plantão noturno (sono, dor, sinais vitais, intercorrências, condutas executadas, transmissão para a manhã...)',
      badgeClass: 'bg-muted text-muted-foreground border-border',
      borderClass: 'border-border', bgClass: '', iconColor: 'text-muted-foreground',
    },
  };
  const currentComplementary = complementaryKind ? COMPLEMENTARY_META[complementaryKind] : null;
  const CompIcon = currentComplementary?.Icon ?? AlertTriangle;
  const [newSoap, setNewSoap] = useState({ subjective: "", objective: "", assessment: "", plan: "" });
  const [newVitals, setNewVitals] = useState({ pa: "", fc: "", fr: "", temp: "", spo2: "", glasgow: "", diurese: "", dor: "" });
  const [newExam, setNewExam] = useState({ general: "", cardiovascular: "", respiratory: "", abdomen: "", neurological: "", extremities: "", skin: "", other: "" });
  const [newDevices, setNewDevices] = useState<import("@/lib/devicesCatalog").EvolutionDevice[]>([]);
  const [newCulturesHtml, setNewCulturesHtml] = useState("");
  const [newAntibioticos, setNewAntibioticos] = useState("");
  const [newEspecialidades, setNewEspecialidades] = useState("");
  const [creating, setCreating] = useState(false);
  const [diagnosticsReplicated, setDiagnosticsReplicated] = useState(false);
  const [diagnosticHypotheses, setDiagnosticHypotheses] = useState<string[]>([]);
  const [antecedentes, setAntecedentes] = useState<string[]>([]);
  const [planItems, setPlanItems] = useState<string[]>([]);
  const [pendenciasItems, setPendenciasItems] = useState<string[]>([]);
  const [pendingDuplicate, setPendingDuplicate] = useState<EvolutionRecord | null>(null);

  // ── Dirty state da Evolução ──────────────────────────────────────────────
  // Compara estado atual do formulário com a baseline (vazio = formulário não aberto).
  // isDirty = true apenas quando há conteúdo real diferente do baseline.
  const { setDirty, registerSaveDraft } = useUnsavedClinical('evolucao');
  const isDirtyRef = useRef(false);

  const serializeForm = (pendOverride?: string[]) => JSON.stringify({
    soap: newSoap, vitals: newVitals, exam: newExam,
    devices: newDevices, culturesHtml: newCulturesHtml, antibioticos: newAntibioticos,
    especialidades: newEspecialidades,
    diagnosticHypotheses, antecedentes, planItems, pendenciasItems: pendOverride ?? pendenciasItems,
  });

  const baselineRef = useRef<string>('');

  // Quando o formulário de nova evolução abre, registra a baseline
  useEffect(() => {
    if (showNewForm) {
      baselineRef.current = serializeForm();
    } else {
      // Formulário fechado — limpa dirty
      isDirtyRef.current = false;
      setDirty(false);
      baselineRef.current = '';
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showNewForm]);

  // Atualiza isDirty sempre que o formulário muda
  useEffect(() => {
    if (!showNewForm) return;
    const dirty = serializeForm() !== baselineRef.current;
    isDirtyRef.current = dirty;
    setDirty(dirty);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newSoap, newVitals, newExam, newDevices, newCulturesHtml, newAntibioticos, newEspecialidades,
      diagnosticHypotheses, antecedentes, planItems, pendenciasItems, showNewForm]);

  // Registra callback de salvar rascunho para o sidebar usar
  useEffect(() => {
    if (!showNewForm) {
      // Mesmo sem o formulário de nova evolução aberto, pode haver rascunhos
      // sendo editados inline na timeline — o callback salva via onLocalDirtyChange
      registerSaveDraft(null);
      return;
    }
    registerSaveDraft(async () => {
      if (isDirtyRef.current) await handleSaveDraftEvolution();
    });
    return () => registerSaveDraft(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showNewForm, newSoap, newVitals, newExam,
      diagnosticHypotheses, antecedentes, planItems, pendenciasItems]);

  // Limpa dirty ao desmontar
  useEffect(() => () => { setDirty(false); }, [setDirty]);

  // beforeunload — fechar aba com evolução em edição
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (isDirtyRef.current) { e.preventDefault(); e.returnValue = ''; }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  // CID state — persisted to admission_histories via usePatientCid
  const {
    cidPrimary, cidSecondary,
    updatePrimary: updateCidPrimary,
    updateSecondary: updateCidSecondary,
  } = usePatientCid(initialPatientId || null);

  // Discharge prediction (UTI + Hospitalar) + palliative + isolation — synced with admission
  const {
    utiDischargePrediction, hospitalDischargePrediction,
    isPalliative, isolationPrecautions,
    updateUtiDischargePrediction, updateHospitalDischargePrediction,
    updateIsPalliative, updateIsolationPrecautions,
    refresh: refreshDiagnosticContext,
  } = usePatientDiagnosticContext(initialPatientId || null);

  // Live patient row (realtime sync with Painel Clínico)
  const { patient: livePatient, loading: livePatientLoading } = usePatientLive(initialPatientId || null);

  // ── Pendencias: fonte unica = internacoes.pendencias ────────────────────────
  // A lista do formulario e semeada/atualizada a partir da fonte (tempo real) e a
  // marcacao de uma caixa grava NA HORA na fonte (identificando a pendencia pelo
  // texto), para Evolucao, painel lateral e Painel Clinico mostrarem sempre o mesmo.
  // Texto novo/editado/removido continua sendo gravado ao salvar a evolucao.
  const livePendenciesKey = (livePatient?.pendencies ?? []).join("\n");
  const seenLivePendenciesRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!showNewForm) { seenLivePendenciesRef.current = new Set(); return; }
    const live = (livePatient?.pendencies ?? []).filter(Boolean);
    const merged = mergeLiveIntoLocal(pendenciasItems, live, seenLivePendenciesRef.current);
    seenLivePendenciesRef.current = new Set([...seenLivePendenciesRef.current, ...pendencyKeys(live)]);
    if (merged === pendenciasItems) return;
    // Se o formulario estava limpo, a baseline acompanha (senao abrir o formulario ja o marcaria como "alterado").
    const wasClean = serializeForm() === baselineRef.current;
    if (wasClean) baselineRef.current = serializeForm(merged);
    setPendenciasItems(merged);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showNewForm, livePendenciesKey]);

  /** Marcar/desmarcar grava na fonte unica na hora; o restante da lista fica no formulario. */
  const syncPendencyToggles = (prev: string[], next: string[]) => {
    if (!initialPatientId) return;
    for (const t of diffPendencyToggles(prev, next)) {
      togglePendencyRemote(initialPatientId, t.text, t.done).catch((e) => {
        toast.error("Não foi possível sincronizar a pendência", { description: e instanceof Error ? e.message : undefined });
      });
    }
  };
  const handlePendenciasItemsChange = (next: string[]) => {
    syncPendencyToggles(pendenciasItems, next);
    setPendenciasItems(next);
  };

  //  BUGFIX (07/08/2026): `usePatientLive` não mapeia peso (`uti_weight_kg`),
  // e o `patient` (useMemo acima) só popula sexo/nascimento/idade/admissão/
  // alergias/peso/prontuário para os pacientes DEMO (L09/L10/L11) — para
  // paciente real, esses campos ficavam SEMPRE vazios no cabeçalho impresso,
  // não só às vezes. Busca dedicada de peso, mesmo padrão do
  // PrescricaoPage.tsx (patients.uti_weight_kg).
  // Peso: fonte unica internacoes.peso_kg (mesma da prescricao e dos impressos),
  // via usePesoReferencia — antes ficava degradado (sempre "") desde a migracao.
  const { peso: pesoRef, loading: pesoLoading } = usePesoReferencia(initialPatientId || null);
  const utiWeightKg = pesoRef.kg != null ? String(pesoRef.kg).replace(".", ",") : "";
  const weightLoaded = !initialPatientId || !pesoLoading;

  // hasPatient ancora no patientId (fonte da verdade), nao so no patientName da
  // URL: uma navegacao que passa patientId sem patientName (ou com o nome ainda
  // resolvendo via livePatient) NAO deve cair na tela "Nenhum paciente
  // selecionado". O nome aparece quando livePatient/ids resolverem.
  const hasPatient = !!initialPatientId || patient.name.trim() !== "";

  // Setor monitorizado (UTI/UCI ou Sala Laranja)? Liga o enquadramento de
  // previsao de alta / monitorado. A Sala Laranja e semi-UTI (pacientes
  // monitorizados), entao reusa o mesmo fluxo de evolucao da UTI. Checa pelo
  // CODIGO do setor (robusto) e, por seguranca, tambem pelo rotulo.
  // Setor ATUAL (livePatient acompanha transferencia; a URL pode estar velha):
  // rotula a alta do setor no painel e na caixa de previsao da validacao.
  const sectorCodeAtual = resolveSectorCode(livePatient?.sector) || resolveSectorCode(initialPatientSector) || initialPatientSector;
  const sectorLabelAtual = livePatient?.sector || patient.unit;

  const isUtiSector = useMemo(() => {
    const u = (patient.unit || "").toUpperCase();
    const monitoredCode = initialPatientSector === "sala_laranja";
    return monitoredCode || u.includes("UTI") || u.includes("UCI") || u.includes("LARANJA");
  }, [patient.unit, initialPatientSector]);


  const resetNewForm = () => {
    setNewSoap({ subjective: "", objective: "", assessment: "", plan: "" });
    setNewVitals({ pa: "", fc: "", fr: "", temp: "", spo2: "", glasgow: "", diurese: "", dor: "" });
    setNewExam({ general: "", cardiovascular: "", respiratory: "", abdomen: "", neurological: "", extremities: "", skin: "", other: "" });
    setNewDevices([]);
    setNewCulturesHtml("");
    setNewAntibioticos("");
    setNewEspecialidades("");
    setDiagnosticsReplicated(false);
    setDiagnosticHypotheses([]);
    // Resetar campos por item — sem isso persistem entre evoluções
    setPlanItems([]);
    setPendenciasItems([]);
    setAntecedentes([]);
  };

  /**
   * Nova Evolução: abre SEMPRE em branco. Sem prefill de hipóteses, dispositivos,
   * culturas ou SOAP. O médico escreve do zero. Apenas marca o banner de "replicado"
   * quando o paciente já possui contexto diagnóstico vindo da admissão (CIDs,
   * previsão de alta, paliativo, isolamento) — esses campos pertencem ao paciente,
   * não à evolução, e continuam aparecendo como hoje.
   */
  const handleOpenNewEvolution = () => {
    resetNewForm();
    setShowNewForm(true);
    const hasContext = !!(cidPrimary || cidSecondary?.length || utiDischargePrediction || hospitalDischargePrediction || isPalliative || isolationPrecautions);
    if (hasContext) {
      setDiagnosticsReplicated(true);
    }
  };

  const handleClearDiagnostics = () => {
    if (cidPrimary) updateCidPrimary("");
    if (cidSecondary?.length) updateCidSecondary([]);
    // Previsoes, paliativo e precaucao NAO sao limpos aqui: sao estado da
    // internacao (internacoes.*, lidos pelo mapa de leitos), nao conteudo
    // replicado da evolucao anterior. Limpar daqui apagaria, por exemplo, a
    // precaucao de contato do paciente no mapa. Alteram-se nos proprios campos.
    setDiagnosticHypotheses([]);
    setDiagnosticsReplicated(false);
  };

  /** Salva a evolução como rascunho sem fechar o formulário.
   *  Chamado pelo callback do sidebar ao sair com alterações. */
  const handleSaveDraftEvolution = async () => {
    const soapWithExtras = {
      ...newSoap, devices: newDevices, culturesHtml: newCulturesHtml, antibioticos: newAntibioticos,
      especialidades: newEspecialidades,
    } as any;
    const hypoStr = Array.isArray(diagnosticHypotheses)
      ? diagnosticHypotheses.filter(Boolean).join("\n")
      : diagnosticHypotheses;
    if (planItems.filter(Boolean).length > 0) soapWithExtras.plan = "";
    await createEvolution(
      patient.name, patient.bed, patient.unit,
      soapWithExtras, newVitals, newExam, hypoStr,
      cidPrimary || null,
      Array.isArray(cidSecondary) && cidSecondary.length > 0 ? cidSecondary : null,
      antecedentes.filter(Boolean),
      planItems.filter(Boolean),
      pendenciasItems.filter(Boolean),
      // So substitui a fonte (inclusive com lista vazia) quando a lista foi
      // carregada dela; sem isso, salvar antes do carregamento apagaria tudo.
      { syncPendencias: !!livePatient },
    );
    // Reseta baseline após salvar para que isDirty volte a false
    baselineRef.current = serializeForm();
    isDirtyRef.current = false;
    setDirty(false);
  };

  const handleCreateEvolution = async () => {
    setCreating(true);
    // Estende soap_data com devices + culturesHtml (JSONB preserva chaves extras)
    const soapWithExtras = {
      ...newSoap,
      devices: newDevices,
      culturesHtml: newCulturesHtml,
      antibioticos: newAntibioticos,
      especialidades: newEspecialidades,
    } as any;
    const hypoStr = Array.isArray(diagnosticHypotheses)
      ? diagnosticHypotheses.filter(Boolean).join("\n")
      : diagnosticHypotheses;
    // Se planItems tem itens, limpar soap.plan para não mostrar legado
    if (planItems.filter(Boolean).length > 0) {
      soapWithExtras.plan = "";
    }
    const result = await createEvolution(
      patient.name, patient.bed, patient.unit,
      soapWithExtras, newVitals, newExam,
      hypoStr,
      cidPrimary || null,
      Array.isArray(cidSecondary) && cidSecondary.length > 0 ? cidSecondary : null,
      antecedentes.filter(Boolean),
      planItems.filter(Boolean),
      pendenciasItems.filter(Boolean),
      // So substitui a fonte (inclusive com lista vazia) quando a lista foi
      // carregada dela; sem isso, salvar antes do carregamento apagaria tudo.
      { syncPendencias: !!livePatient },
    );
    setCreating(false);
    if (result) {
      setShowNewForm(false);
      resetNewForm();

      // MIGRAÇÃO: a sincronização com patients.uti_devices foi DEGRADADA —
      // o bloco uti_* não tem coluna equivalente no schema novo. Os
      // dispositivos ficam preservados dentro do JSON `soap` da própria
      // evolução (soap.devices, via useEvolutions), fonte usada pelo impresso.
    }
  };

  const handleCreateIntercurrence = async () => {
    const text = intercurrenceText;
    if (!richHtmlToPlainText(text) || !complementaryKind) return;
    setSavingIntercurrence(true);
    const result = await createEvolution(
      patient.name, patient.bed, patient.unit,
      { subjective: text, objective: "", assessment: "", plan: "", type: complementaryKind } as any,
      undefined,
      undefined
    );
    setSavingIntercurrence(false);
    if (result) {
      setIntercurrenceText("");
      setComplementaryKind(null);
    }
  };

  /** Aplica a duplicação real (sem confirmação). Mantém o comportamento original:
   *  copia SOAP, sinais vitais, exame físico, dispositivos, culturas e hipóteses da fonte. */
  const performDuplicate = async (source: EvolutionRecord) => {
    // Limpa qualquer estado sujo de interações anteriores antes de popular.
    resetNewForm();

    const srcSoap: any = source.soap_data || {};
    const isAdmissionSource = source.evolution_type === "admission";
    const { devices: srcDevices, culturesHtml: srcCulturesHtml, antibioticos: srcAntibioticos,
            especialidades: srcEspecialidades,
            planItems: srcPlanItems, pendenciasItems: srcPendencias,
            antecedentes: srcAntecSoap,
            diagnosticHypotheses: srcSoapHypo,
            ...soapBase } = srcSoap;

    // APROVEITAMENTO: a admissao (sobretudo registros ANTIGOS) guarda CID, hipoteses,
    // HDA, antecedentes e plano como TEXTO em subjective/assessment/plan. O normalizador
    // extrai esses campos (de estruturado OU do texto) para caírem no arcabouço novo.
    const norm = isAdmissionSource ? normalizeAdmissionSoap(srcSoap) : null;

    // Fallback da HDA: se o soap da admissao nao traz a historia (subjective vazio/sem
    // o texto), busca de internacoes.historia_clinica. source.patient_id = internacao_id.
    let hdaFallback = "";
    if (norm && !norm.hda && source.patient_id) {
      try {
        const { data } = await supabase
          .from("internacoes")
          .select("historia_clinica, queixa_principal")
          .eq("id", source.patient_id)
          .maybeSingle();
        const r = data as { historia_clinica?: string | null; queixa_principal?: string | null } | null;
        hdaFallback = (r?.historia_clinica || r?.queixa_principal || "").trim();
      } catch { /* best-effort: segue sem fallback */ }
    }

    // CID — restaura no contexto do paciente.
    if (norm) {
      if (norm.cidPrimary) updateCidPrimary(norm.cidPrimary);
      if (norm.cidSecondary.length > 0) updateCidSecondary(norm.cidSecondary);
    } else {
      const srcCidPrimary = (source as any).cid_primary;
      const srcCidSecondary = (source as any).cid_secondary;
      if (typeof srcCidPrimary === "string" && srcCidPrimary.trim()) updateCidPrimary(srcCidPrimary);
      if (Array.isArray(srcCidSecondary) && srcCidSecondary.length > 0) updateCidSecondary(srcCidSecondary);
    }

    // Campo "Evolucao" — da admissao recebe SO a HDA (assessment/objective zerados para
    // nao arrastar o que nao evolui); de uma evolucao, copia o SOAP base como esta.
    if (isAdmissionSource) {
      setNewSoap({ subjective: norm!.hda || hdaFallback, objective: "", assessment: "", plan: "" });
    } else {
      setNewSoap({ ...soapBase });
    }

    setNewVitals({ ...source.vital_signs });
    setNewExam({ ...source.physical_exam });
    setNewDevices(Array.isArray(srcDevices) ? srcDevices : []);
    setNewCulturesHtml(typeof srcCulturesHtml === "string" ? srcCulturesHtml : "");
    setNewAntibioticos(typeof srcAntibioticos === "string" ? srcAntibioticos : "");
    setNewEspecialidades(typeof srcEspecialidades === "string" ? srcEspecialidades : "");

    // Plano — da admissao: itens estruturados ou quebrados do texto (via normalizador).
    setPlanItems(norm ? norm.planItems : (Array.isArray(srcPlanItems) ? srcPlanItems.filter(Boolean) : []));
    // Pendencias: a fonte unica e internacoes.pendencias (livePatient, ja sem as
    // concluidas em dia anterior). Copiar a lista da evolucao de ONTEM trazia de
    // volta as concluidas e as excluidas depois dela — era o que as fazia voltar
    // todo dia. Sem a fonte carregada, cai na lista da origem, tambem podada.
    setPendenciasItems(
      livePatient
        ? (livePatient.pendencies ?? []).filter(Boolean)
        : Array.isArray(srcPendencias) ? pruneStaleDonePendencies(srcPendencias) : [],
    );

    // Hipóteses diagnósticas.
    if (norm) {
      setDiagnosticHypotheses(norm.hypotheses);
    } else {
      const rootHypo = (source as any).diagnostic_hypotheses;
      const resolvedHypo: string[] = Array.isArray(srcSoapHypo) && srcSoapHypo.length > 0
        ? srcSoapHypo.filter(Boolean)
        : typeof rootHypo === "string" && rootHypo.trim()
          ? rootHypo.split("\n").filter(Boolean)
          : [];
      setDiagnosticHypotheses(resolvedHypo as any);
    }

    // Antecedentes.
    if (norm) {
      setAntecedentes(norm.antecedentes);
    } else {
      const rootAntec = (source as any).antecedentes;
      const resolvedAntec: string[] = Array.isArray(srcAntecSoap) && srcAntecSoap.length > 0
        ? srcAntecSoap.filter(Boolean)
        : Array.isArray(rootAntec) && rootAntec.length > 0
          ? rootAntec.filter(Boolean)
          : typeof rootAntec === "string" && rootAntec.trim()
            ? rootAntec.split("\n").filter(Boolean)
            : [];
      setAntecedentes(resolvedAntec);
    }
    // Previsoes de alta (UTI/UCI e hospitalar), paliativo e precaucao NAO vem da
    // fonte duplicada: sao estado da internacao, lidos de internacoes.* pelo
    // usePatientDiagnosticContext (ao montar e por realtime). Inclui a previsao
    // gravada na admissao. Recarrega aqui para refletir o banco no momento da copia.
    void refreshDiagnosticContext();
    setShowNewForm(true);
    setDiagnosticsReplicated(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };


  /** Confirmação leve antes de duplicar — evita cópia acidental sobre rascunho em andamento. */
  const handleDuplicate = async (source: EvolutionRecord) => {
    setPendingDuplicate(source);
  };

  // Adapt PatientHeader → minimal Patient for cockpit (must run before any early return)
  const cockpitPatient: Patient = useMemo(() => {
    const cidDiagnoses: string[] = [];
    if (cidPrimary) cidDiagnoses.push(`[Primário] ${cidPrimary}`);
    cidSecondary.forEach(c => c && cidDiagnoses.push(c));

    if (livePatient) {
      const stored = livePatient.diagnoses || [];
      const merged = [...cidDiagnoses, ...stored.filter(d => !cidDiagnoses.includes(d))];
      return { ...livePatient, diagnoses: merged };
    }

    return {
      id: initialPatientId || "evolucao-stub",
      bedNumber: patient.bed,
      name: patient.name,
      age: typeof patient.age === "string" ? patient.age.replace(/\s*anos?$/i, "") : patient.age,
      sector: (initialPatientSector as Patient["sector"]) || "outside",
      diagnoses: cidDiagnoses,
      medicalHistory: [],
      relevantExams: [],
      pendencies: [],
      schedule: [],
      admissionHistory: "",
      admissionDate: patient.admissionDate,
      utiAllergies: (patient.allergies ?? "").split(/[,\n;]/).map(s => s.trim()).filter(Boolean),
      clinicalStatus: "regular",
    };
  }, [livePatient, patient, initialPatientId, initialPatientSector, cidPrimary, cidSecondary]);

  if (!hasPatient) {
    return (
      <div className="p-6 space-y-6">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <NotebookPen className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-foreground">Evolução Clínica</h1>
            <p className="text-sm text-muted-foreground">Selecione um paciente pelo mapa de leitos ou painel clínico</p>
          </div>
        </div>
        <div className="rounded-lg border border-dashed border-border bg-muted/20 p-8 text-center">
          <NotebookPen className="h-12 w-12 mx-auto mb-4 text-muted-foreground/30" />
          <p className="text-lg font-medium text-muted-foreground">Nenhum paciente selecionado</p>
          <p className="text-sm text-muted-foreground/70 mt-1">Acesse pela sidebar do paciente ou painel clínico</p>
        </div>
      </div>
    );
  }

  // Painel Diagnósticos SEGMENTADO (igual à admissão) — fonte unica em
  // buildDiagnosticsSlots, a mesma usada pelo rascunho reaberto na linha do tempo.
  const { diagnosticsSlot, hypothesesSlot, antecedentesSlot, diagnosticsReviewSlot } = buildDiagnosticsSlots({
    cidPrimary,
    cidSecondary,
    onCidPrimaryChange: updateCidPrimary,
    onCidSecondaryChange: updateCidSecondary,
    utiDischargePrediction,
    onUtiDischargePredictionChange: updateUtiDischargePrediction,
    hospitalDischargePrediction,
    onHospitalDischargePredictionChange: updateHospitalDischargePrediction,
    isPalliative,
    onPalliativeChange: updateIsPalliative,
    isolationPrecautions,
    onIsolationChange: updateIsolationPrecautions,
    diagnosticHypotheses,
    // Cru durante a edicao (toEditableList): normalizar aqui apagava a linha nova
    // do "+ Hipotese". O save ja filtra vazios (hypoStr).
    onDiagnosticHypothesesChange: (v) => setDiagnosticHypotheses(toEditableList(v)),
    antecedentes,
    onAntecedentesChange: setAntecedentes,
    showUtiPrediction: isUtiSector,
    sectorPredictionLabel: rotuloAltaSetor(sectorCodeAtual, sectorLabelAtual),
    replicated: diagnosticsReplicated,
    onClearAll: handleClearDiagnostics,
  });

  // Banner de alerta quando alta prevista está nas próximas 24h
  const dischargeAlert = isWithin24h(utiDischargePrediction) && (
    <div className="mx-4 mt-3 mb-0 flex items-start gap-3 rounded-lg border-2 border-warning/50 bg-warning-soft p-3 print:hidden">
      <span className="text-lg"></span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-warning-on-soft">
          Alta prevista para as próximas 24h
        </p>
        <p className="text-xs text-warning-on-soft mt-1">
          Previsão atual: <strong>{utiDischargePrediction}</strong>.
          Confirme no campo de Diagnósticos se a alta continua programada ou atualize a data.
        </p>
      </div>
    </div>
  );

  //  Aviso visível SÓ EM TELA (print:hidden) enquanto os dados do
  // cabeçalho impresso ainda carregam. Diferente da Prescrição, esta tela
  // não tem botão "Imprimir" próprio — a impressão depende do Ctrl+P nativo
  // do navegador, que o código não intercepta. Não é possível bloquear o
  // print em si, então este aviso é a mitigação disponível: reduz a chance
  // de imprimir no instante exato em que sexo/nascimento/idade/peso/
  // alergias ainda não chegaram do banco.
  const headerDataLoading = hasPatient && (ids.loading || livePatientLoading || !weightLoaded);
  const headerLoadingWarning = headerDataLoading && (
    <div className="mx-4 mt-2 mb-0 flex items-center gap-2 rounded-md border border-border/60 bg-muted px-3 py-2 print:hidden">
      <Loader2 className="h-3.5 w-3.5 animate-spin text-foreground shrink-0" />
      <p className="text-xs text-foreground">
        Carregando dados do paciente (sexo, nascimento, peso, alergias) — aguarde antes de imprimir.
      </p>
    </div>
  );

  return (
    <div className="print:p-2">
      {dischargeAlert}
      {headerLoadingWarning}
      <ClinicalHeader moduleLabel="Evolução Clínica" sticky />

      <div className="flex print:hidden">
        <div className="flex-1 min-w-0 p-3 sm:p-4 space-y-3 sm:space-y-4">
          <SapsPendingAlert
            patientId={initialPatientId}
            patientName={initialPatientName}
            patientBed={initialPatientBed}
            patientSector={initialPatientSector}
          />
        {/* SAPS pending alert removed */}
        {/* Page Header — title + patient identity inline */}
        <div className="space-y-2">
          {/* Sub-cabecalho padrao de identidade (componente compartilhado): mesmo bloco
              das demais abas (Admissao, Prescricao, Requisicoes, Monitoramento, Docs). */}
          <PatientIdentityBar
            patientId={initialPatientId || null}
            className="print:hidden rounded-lg border border-border bg-card/60 px-3 py-3"
            rightSlot={
              <p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground leading-tight">EVOLUÇÃO CLÍNICA</p>
            }
          />
          {/* Acoes da aba: abaixo do bloco, a direita. */}
          <div className="flex items-center justify-end gap-2 w-full">
            {/* Ponto de entrada unico: o botao azul "Nova Evolucao" agora e um menu
                com Rotina (form SOAP completo) + as 3 complementares (form compacto). */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  className="gap-2 text-xs flex-1 sm:flex-none h-8"
                  disabled={showNewForm || showIntercurrenceForm}
                >
                  <Plus className="h-3.5 w-3.5" /> Nova Evolução
                  <ChevronDown className="h-3 w-3 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem
                  onClick={handleOpenNewEvolution}
                  className="gap-2 text-xs"
                >
                  <Plus className="h-3.5 w-3.5 text-primary" />
                  Rotina
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs uppercase tracking-wider text-muted-foreground">
                  Complementar — campo único
                </DropdownMenuLabel>
                {(['vespertina', 'noturna', 'intercurrence'] as const).map(kind => {
                  const meta = COMPLEMENTARY_META[kind];
                  const Icon = meta.Icon;
                  return (
                    <DropdownMenuItem
                      key={kind}
                      onClick={() => { setComplementaryKind(kind); setIntercurrenceText(""); }}
                      className="gap-2 text-xs"
                    >
                      <Icon className={cn("h-3.5 w-3.5", meta.iconColor)} />
                      {meta.label}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Complementary evolution form (compact, single field) — Intercorrência | Vespertina | Noturna */}
        {showIntercurrenceForm && currentComplementary && (
          <div className={cn("rounded-lg border-2 p-3 sm:p-4 space-y-3", currentComplementary.borderClass, currentComplementary.bgClass)}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CompIcon className={cn("h-4 w-4", currentComplementary.iconColor)} />
                <span className="text-sm font-medium text-foreground">{currentComplementary.label}</span>
                <span className="text-xs text-muted-foreground">
                  {format(new Date(), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                </span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="text-xs"
                onClick={() => { setComplementaryKind(null); setIntercurrenceText(""); }}
              >
                Cancelar
              </Button>
            </div>
            <RichTextEditor
              value={intercurrenceText}
              onChange={setIntercurrenceText}
              placeholder={currentComplementary.placeholder}
              minHeight={140}
              autoFocus
            />
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground">
                Registro rápido — fica no prontuário como rascunho até validação.
              </p>
              <Button
                size="sm"
                className="gap-2 text-xs"
                onClick={handleCreateIntercurrence}
                disabled={savingIntercurrence || !richHtmlToPlainText(intercurrenceText)}
              >
                {savingIntercurrence ? (
                  <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Salvando...</>
                ) : (
                  <><CompIcon className="h-3.5 w-3.5" /> Registrar {currentComplementary.shortLabel}</>
                )}
              </Button>
            </div>
          </div>
        )}

        {/* New Evolution Form (with Diagnósticos as 1st collapsible section) */}
        {showNewForm && (
          <div className="rounded-lg border-2 border-primary/30 bg-card p-3 sm:p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Plus className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium text-foreground">Nova Evolução</span>
                <span className="text-xs text-muted-foreground">
                  {format(new Date(), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                </span>
              </div>
              <Button variant="ghost" size="sm" className="text-xs" onClick={() => { setShowNewForm(false); resetNewForm(); }}>
                Cancelar
              </Button>
            </div>
            <EvolutionForm
              soap={newSoap}
              vitals={newVitals}
              physicalExam={newExam}
              onSOAPChange={(k, v) => setNewSoap(prev => ({ ...prev, [k]: v }))}
              onVitalsChange={(k, v) => setNewVitals(prev => ({ ...prev, [k]: v }))}
              onPhysicalExamChange={(k, v) => setNewExam(prev => ({ ...prev, [k]: v }))}
              onSave={handleCreateEvolution}
              saving={creating}
              diagnosticsSlot={diagnosticsSlot}
              hypothesesSlot={hypothesesSlot}
              antecedentesSlot={antecedentesSlot}
              diagnosticsReviewSlot={diagnosticsReviewSlot}
              diagnosticHypotheses={diagnosticHypotheses}
              antecedentes={antecedentes}
              showDevices={isUtiSector}
              planItems={planItems}
              onPlanItemsChange={setPlanItems}
              pendenciasItems={pendenciasItems}
              onPendenciasItemsChange={handlePendenciasItemsChange}
              cidPrimary={cidPrimary}
              cidSecondary={cidSecondary}
              patientId={initialPatientId || null}
              devices={newDevices}
              onDevicesChange={setNewDevices}
              culturesHtml={newCulturesHtml}
              onCulturesChange={setNewCulturesHtml}
              antibioticosHtml={newAntibioticos}
              onAntibioticosChange={setNewAntibioticos}
              especialidadesHtml={newEspecialidades}
              onEspecialidadesChange={setNewEspecialidades}
              admissionDate={
                getEffectiveAdmissionDate({
                  utiAdmissionDate: livePatient?.utiAdmissionDate,
                  admittedAt: livePatient?.admittedAt,
                  admissionDate: livePatient?.admissionDate || patient.admissionDate,
                  sector: livePatient?.sector || initialPatientSector,
                }) || patient.admissionDate
              }
              allergiesOverride={
                livePatient?.utiAllergies?.filter(Boolean).join(" • ") ||
                (patient as any).allergies ||
                undefined
              }
            />

          </div>
        )}

        {/* Loading — SectionLoader cobre toda a área até evoluções estarem prontas */}
        {loading && (
          <SectionLoader
            message="Carregando evoluções"
            subMessage="Buscando registros clínicos do paciente"
          />
        )}

        {/* Timeline */}
        {!loading && (
          <EvolutionTimeline
            evolutions={evolutions}
            admissionDate={getEffectiveAdmissionDate({
              utiAdmissionDate: livePatient?.utiAdmissionDate,
              admittedAt: livePatient?.admittedAt,
              admissionDate: livePatient?.admissionDate || patient.admissionDate,
              sector: livePatient?.sector || initialPatientSector,
            }) || patient.admissionDate}
            patientRecord={prontuarioReal}
            patientId={initialPatientId || null}
            cidPrimary={cidPrimary}
            cidSecondary={Array.isArray(cidSecondary) ? cidSecondary.join(", ") : cidSecondary}
            diagnosticsSlot={diagnosticsReviewSlot}
            showUtiPrediction={isUtiSector}
            showDevices={isUtiSector}
            // Setor ATUAL (livePatient acompanha transferencia; a URL pode estar velha)
            // — rotula a alta do setor na caixa de previsao da validacao.
            sectorCode={sectorCodeAtual}
            sectorLabel={sectorLabelAtual}
            onUpdate={updateEvolution}
            onValidate={validateEvolution}
            onSuspend={suspendEvolution}
            onDelete={deleteEvolution}
            onDuplicate={handleDuplicate}
            allergiesOverride={
              livePatient?.utiAllergies?.filter(Boolean).join(" • ") ||
              (patient as any).allergies ||
              undefined
            }
            onLocalDirtyChange={(dirty) => {
              isDirtyRef.current = dirty;
              setDirty(dirty);
            }}
          />
        )}

        {/* Empty state */}
        {!loading && evolutions.length === 0 && !showNewForm && (
          <div className="rounded-lg border border-dashed border-border bg-muted/20 p-8 text-center">
            <NotebookPen className="h-10 w-10 mx-auto mb-3 text-muted-foreground/30" />
            <p className="text-sm font-medium text-muted-foreground">Nenhuma evolução registrada</p>
            <p className="text-xs text-muted-foreground/70 mt-1">Clique em "Nova Evolução" para criar a primeira</p>
          </div>
        )}
        </div>

        {/* Patient Cockpit — fixed right sidebar */}
        <PatientCockpit patient={cockpitPatient} />
      </div>

      {/* Print layout */}
      {/* ═══ IMPRESSÃO / PDF — Evolução Clínica ═══
           Layout idêntico ao da Prescrição: NormaZeroPrintHeader institucional
           + tabela de 3 linhas com todos os dados do paciente bem distribuídos.
           Nunca mostrado na tela (hidden print:block). */}
      <div className="hidden print:block" style={{ fontFamily: '"Helvetica Neue", "Segoe UI", Inter, Arial, sans-serif', color: '#1e293b', width: '186mm', margin: '0 auto', lineHeight: 1.3 }}>
        {(() => {
          const printDate = format(new Date(), "dd/MM/yyyy HH:mm", { locale: ptBR });

          const fmt = (d?: string) => {
            if (!d) return '—';
            try { return format(new Date(d + 'T12:00:00'), 'dd/MM/yyyy'); } catch { return d; }
          };

          //  BUGFIX (07/08/2026): `patient` (useMemo no topo do componente)
          // só popula sexo/nascimento/idade/admissão/alergias/peso/prontuário
          // para os pacientes DEMO (L09/L10/L11) — para paciente real, esses
          // campos vinham SEMPRE vazios do objeto `patient`, não só às vezes.
          // Aqui mesclamos com as fontes reais já buscadas na tela
          // (usePatientIdentifiers → registry; usePatientLive → dados vivos;
          // fetch dedicado de peso acima), na mesma ordem de prioridade usada
          // em PrescricaoPage.tsx.
          const headerSex = patient.sex || ids.registry?.sex || '';
          const headerBirthDate = patient.birthDate || ids.registry?.birthDate || '';
          const headerAge = ids.registry?.age || patient.age || livePatient?.age || '';
          const headerAdmissionDate = patient.admissionDate || livePatient?.admissionDate || '';
          const headerAllergies =
            patient.allergies ||
            (livePatient?.utiAllergies?.length ? livePatient.utiAllergies.join(', ') : '') ||
            ids.registry?.allergies ||
            '';
          const headerRecord = patient.record || ids.prontuario || '';
          const headerWeight = patient.weight || utiWeightKg || '';

          // Norma Zero — bloqueia a geração do layout impresso se a
          // identificação do paciente estiver incompleta. Usa os mesmos
          // valores já mesclados (registry + dados vivos) que a tabela
          // abaixo realmente exibe, não os campos brutos de `patient`.
          const missingFields = getNormaZeroMissingFields({
            name: patient.name,
            birthDate: headerBirthDate,
            sex: headerSex,
            record: headerRecord,
          });
          if (missingFields.length > 0) {
            return <NormaZeroBlockedDocument missingFields={missingFields} width="186mm" />;
          }

          return (
            <>
              {/* Cabeçalho padronizado (modelo assistencial) */}
              <DocumentHeader
                model="assistencial"
                title="Evolução clínica"
                emission={printDate}
                width="186mm"
                patient={{
                  name: patient.name,
                  socialName: ids.registry?.socialName,
                  bed: patient.bed,
                  sector: patient.unit,
                  record: headerRecord,
                  atendimento: ids.atendimento,
                  birthDate: fmt(headerBirthDate),
                  age: headerAge,
                  sex: headerSex,
                  weight: headerWeight ? `${headerWeight}kg` : '',
                  sectorAdmission: fmt(headerAdmissionDate),
                  allergies: headerAllergies,
                  motherName: ids.registry?.motherName,
                }}
              />
            </>
          );
        })()}

        {/* Dispositivos invasivos — BUGFIX (07/08/2026): ausentes da pré-visualização.
            Usa os mesmos dados e lógica de printEvolution.ts (formatDeviceLabel + calcDIH
            + deviceAlertTone) para garantir que tela e papel mostrem o mesmo conteúdo. */}
        {newDevices.length > 0 && (() => {
          const itens = newDevices
            .filter((d: EvolutionDevice) => typeof d.label === 'string' && d.label.trim())
            .map((d: EvolutionDevice) => {
              const rotulo = formatDeviceLabel({ label: d.label, detail: d.detail, obs: d.obs });
              const dias = d.insertedAt ? calcDIH(d.insertedAt) : null;
              const tom = deviceAlertTone(dias);
              const cor = tom === 'red' ? '#b91c1c' : tom === 'amber' ? '#b45309' : '#047857';
              const dataFmt = d.insertedAt
                ? (() => { try { return format(new Date(d.insertedAt.split('/').reverse().join('-') + 'T12:00:00'), 'dd/MM', { locale: ptBR }); } catch { return d.insertedAt; } })()
                : '';
              return { rotulo, dias, cor, dataFmt };
            });
          if (itens.length === 0) return null;
          return (
            <div style={{ marginBottom: '8px', pageBreakInside: 'avoid' }}>
              <div style={{ fontSize: '7.5pt', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '3px', borderBottom: '0.5px solid #cbd5e1', paddingBottom: '2px' }}>
                Dispositivos Invasivos
              </div>
              <div style={{ padding: '4pt 6pt', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '3pt', fontSize: '8pt', lineHeight: 1.6, display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                {itens.map((it, i) => (
                  <span key={i} style={{ whiteSpace: 'nowrap' }}>
                    {it.rotulo}
                    {it.dataFmt && <span style={{ color: '#64748b', marginLeft: '3px' }}>{it.dataFmt}</span>}
                    {it.dias !== null && <strong style={{ color: it.cor, marginLeft: '3px' }}>D{it.dias}</strong>}
                    {i < itens.length - 1 && <span style={{ color: '#cbd5e1', marginLeft: '4px' }}>·</span>}
                  </span>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Rodapé de assinatura */}
        <div style={{ marginTop: '32px', paddingTop: '12px', borderTop: '0.8px solid #1e293b', display: 'flex', justifyContent: 'space-between', fontSize: '7.5pt', color: '#1e293b' }}>
          <div style={{ textAlign: 'center', flex: 1 }}>
            <div style={{ borderTop: '0.8px solid #94a3b8', width: '160px', margin: '0 auto 4px' }}/>
            <div>Médico responsável</div>
            <div style={{ color: '#475569', fontSize: '7pt' }}>Nome · CRM</div>
          </div>
          <div style={{ textAlign: 'center', flex: 1 }}>
            <div style={{ borderTop: '0.8px solid #94a3b8', width: '160px', margin: '0 auto 4px' }}/>
            <div>Enfermeiro(a) responsável</div>
            <div style={{ color: '#475569', fontSize: '7pt' }}>Nome · COREN</div>
          </div>
        </div>
        <NormaZeroPrintFooter width="186mm" documentCode={generatePrintDocCode('EVOL')} />
      </div>

      {/* Confirmação leve antes de duplicar uma evolução */}
      <AlertDialog open={!!pendingDuplicate} onOpenChange={(open) => { if (!open) setPendingDuplicate(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>DUPLICAR ESTA EVOLUÇÃO?</AlertDialogTitle>
            <AlertDialogDescription>
              Será aberta uma nova evolução com os dados desta (S/O/A/P, sinais vitais, exame físico,
              dispositivos, culturas e hipóteses). Você poderá editar tudo antes de salvar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDuplicate) void performDuplicate(pendingDuplicate);
                setPendingDuplicate(null);
              }}
            >
              Duplicar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default EvolucaoPage;
