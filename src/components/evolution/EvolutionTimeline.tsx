import React, { useState, useMemo, useEffect } from "react";
import { format, differenceInCalendarDays, startOfDay } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  ChevronDown, ChevronUp, Copy, Trash2, ShieldCheck, ShieldOff,
  Clock, FileText, AlertTriangle, Loader2, Calendar, Search, Filter, X, Star, Zap, Printer, CheckCircle2,
  User as UserIcon,
} from "lucide-react";
import { printEvolution } from "@/lib/printEvolution";
import { PostValidationPrintDialog } from "@/components/PostValidationPrintDialog";
import { resolvePatientHeader, resolveCurrentBedSector } from "@/lib/resolvePatientHeader";
import { useHospital } from "@/contexts/HospitalContext";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { RichTextEditor, richHtmlToPlainText } from "@/components/ui/rich-text-editor";
import { diffPendencyToggles } from "@/lib/pendenciasSync";
import { togglePendencyRemote } from "@/lib/pendenciasRemote";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { EvolutionRecord } from "@/hooks/useEvolutions";
import { EvolutionForm } from "./EvolutionForm";
import { useAuth } from "@/contexts/AuthContext";
import { usePatientDiagnosticContext } from "@/hooks/usePatientDiagnosticContext";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PasswordConfirmDialog } from "@/components/PasswordConfirmDialog";
import { PrevisaoAltaDialog, type PrevisaoAltaValores } from "@/components/evolution/PrevisaoAltaDialog";
import { ehEvolucaoDeRotina, rotuloAltaSetor } from "@/lib/previsaoAltaSetor";
import { supabase as supabaseClient } from "@/integrations/supabase/client";
import { buildDiagnosticsSlots, toHypothesesList } from "@/components/evolution/diagnosticsSlots";
import { toEditableList } from "@/lib/internacaoDiagnosticContext";

/**
 * Data valida ou null. Blinda contra created_at/validated_at/admissionDate nulos
 * ou nao parseaveis: sem isso, `format` do date-fns lanca RangeError "Invalid
 * time value" e a ErrorBoundary derruba a timeline INTEIRA (um registro ruim
 * some com todas as evolucoes do paciente).
 */
const toValidDate = (v: unknown): Date | null => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
};

/** format date-fns seguro: devolve `fallback` quando a data e invalida. */
const safeFormat = (v: unknown, pattern: string, fallback = "—"): string => {
  const d = toValidDate(v);
  return d ? format(d, pattern, { locale: ptBR }) : fallback;
};

interface DayGroup {
  dayLabel: string;
  dayNumber: number;
  date: string;
  evolutions: EvolutionRecord[];
}

interface EvolutionTimelineProps {
  evolutions: EvolutionRecord[];
  admissionDate?: string;
  patientRecord?: string;
  cidPrimary?: string;
  cidSecondary?: string;
  /** ID do paciente — usado para resolver identidade canônica antes de imprimir */
  patientId?: string | null;
  /** Painel Diagnósticos (CID-10, previsão de alta, paliativo, isolamento) — injetado
   *  como 1ª seção colapsável do EvolutionForm ao editar rascunho na Timeline.
   *  Sem isso, a Revisão lista "Definir CID-10 primário" mas o campo não aparece. */
  diagnosticsSlot?: React.ReactNode;
  /** Alergias vivas do paciente (string já formatada) — repassada ao EvolutionForm. */
  allergiesOverride?: string;
  /** Exibe a seção Dispositivos/Culturas/ATB (só UTI/UCI nas evoluções de rotina). */
  showDevices?: boolean;
  /** Setor UTI/UCI/monitorado: exibe tambem a previsao de alta da UTI (igual a evolucao nova). */
  showUtiPrediction?: boolean;
  /** Codigo do setor (ja resolvido) e rotulo de exibicao — rotulam a alta do setor na caixa de previsao. */
  sectorCode?: string;
  sectorLabel?: string;
  onUpdate: (id: string, updates: any) => Promise<boolean>;
  onValidate: (id: string) => Promise<boolean>;
  onSuspend: (id: string, reason: string) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
  onDuplicate: (evolution: EvolutionRecord) => void;
  /** Chamado quando localEdits muda — comunica dirty state ao EvolucaoPage */
  onLocalDirtyChange?: (dirty: boolean) => void;
}


const STATUS_CONFIG = {
  draft: { label: "Rascunho", color: "bg-warning/10 text-warning-on-soft border-warning/30", icon: Clock },
  validated: { label: "Validada", color: "bg-released/10 text-released-on-soft border-released/30", icon: ShieldCheck },
  suspended: { label: "Suspensa", color: "bg-critical/10 text-critical-on-soft border-critical/30", icon: ShieldOff },
};

export const EvolutionTimeline: React.FC<EvolutionTimelineProps> = ({
  evolutions, admissionDate, patientRecord, cidPrimary, cidSecondary, patientId, diagnosticsSlot, showDevices = true, showUtiPrediction = false, sectorCode, sectorLabel, onUpdate, onValidate, onSuspend, onDelete, onDuplicate, onLocalDirtyChange,
}) => {
  const { user } = useAuth();
  const { currentHospital } = useHospital();
  const diagCtx = usePatientDiagnosticContext(patientId || null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [collapsedDays, setCollapsedDays] = useState<Set<number>>(new Set());
  const [savingId, setSavingId] = useState<string | null>(null);
  const [localEdits, setLocalEdits] = useState<Record<string, { soap: any; vitals: any; exam: any }>>({});

  // Propaga dirty state para EvolucaoPage sempre que localEdits muda
  useEffect(() => {
    const hasPending = Object.keys(localEdits).length > 0;
    onLocalDirtyChange?.(hasPending);
  }, [localEdits, onLocalDirtyChange]);
  const [suspendDialogId, setSuspendDialogId] = useState<string | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [deleteDialogId, setDeleteDialogId] = useState<string | null>(null);
  const [validateDialogId, setValidateDialogId] = useState<string | null>(null);
  // Caixa de previsao de alta: abre ANTES da senha, so na evolucao de rotina.
  const [previsaoDialogId, setPrevisaoDialogId] = useState<string | null>(null);
  const [justValidatedEvo, setJustValidatedEvo] = useState<EvolutionRecord | null>(null);

  // Filters
  const [filterStatus, setFilterStatus] = useState<"all" | "draft" | "validated" | "suspended">("all");
  const [filterAuthor, setFilterAuthor] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  // Unique authors list
  const authors = useMemo(() => {
    const map = new Map<string, string>();
    evolutions.forEach(e => {
      if (e.created_by && e.created_by_name) map.set(e.created_by, e.created_by_name);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [evolutions]);

  // Apply filters
  const filteredEvolutions = useMemo(() => {
    return evolutions.filter(evo => {
      if (filterStatus !== "all" && evo.status !== filterStatus) return false;
      if (filterAuthor !== "all" && evo.created_by !== filterAuthor) return false;
      if (searchTerm.trim()) {
        const haystack = [
          evo.soap_data.subjective, evo.soap_data.objective,
          evo.soap_data.assessment, evo.soap_data.plan,
          evo.created_by_name,
        ].join(" ").toLowerCase();
        if (!haystack.includes(searchTerm.toLowerCase())) return false;
      }
      return true;
    });
  }, [evolutions, filterStatus, filterAuthor, searchTerm]);

  const activeFilterCount = (filterStatus !== "all" ? 1 : 0) + (filterAuthor !== "all" ? 1 : 0) + (searchTerm.trim() ? 1 : 0);

  const clearFilters = () => {
    setFilterStatus("all");
    setFilterAuthor("all");
    setSearchTerm("");
  };

  const toggleExpand = (id: string) => {
    setExpandedIds(prev => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  const getLocalOrOriginal = (evo: EvolutionRecord) => {
    const local = localEdits[evo.id];
    return {
      soap: local?.soap || evo.soap_data,
      vitals: local?.vitals || evo.vital_signs,
      exam: local?.exam || evo.physical_exam,
    };
  };

  const updateLocal = (id: string, field: "soap" | "vitals" | "exam", key: string, value: any) => {
    setLocalEdits(prev => {
      const evo = evolutions.find(e => e.id === id);
      if (!evo) return prev;
      const current = prev[id] || { soap: { ...evo.soap_data }, vitals: { ...evo.vital_signs }, exam: { ...evo.physical_exam } };
      return { ...prev, [id]: { ...current, [field]: { ...current[field], [key]: value } } };
    });
  };

  // Edicao guarda as listas cruas (linhas vazias do "+ Hipotese"); ao gravar,
  // normaliza hipoteses/antecedentes para nao salvar itens em branco.
  const cleanSoap = (soap: any) => {
    if (!soap || typeof soap !== "object") return soap;
    const out = { ...soap };
    if (Array.isArray(out.diagnosticHypotheses)) out.diagnosticHypotheses = toHypothesesList(out.diagnosticHypotheses);
    if (Array.isArray(out.antecedentes)) out.antecedentes = toHypothesesList(out.antecedentes);
    return out;
  };

  const handleSave = async (id: string) => {
    const local = localEdits[id];
    if (!local) return;
    setSavingId(id);
    await onUpdate(id, {
      soap_data: cleanSoap(local.soap),
      vital_signs: local.vitals,
      physical_exam: local.exam,
    });
    setLocalEdits(prev => { const n = { ...prev }; delete n[id]; return n; });
    setSavingId(null);
  };

  /**
   * Clique em "Validar e Assinar". Evolucao de rotina passa primeiro pela caixa
   * de previsao de alta (setor + hospitalar); as demais vao direto para a senha.
   * Grava o que estava no debounce do painel antes de mostrar os valores atuais.
   */
  const iniciarValidacao = async (evo: EvolutionRecord) => {
    const tipo = (evo.soap_data as { type?: unknown } | undefined)?.type ?? evo.evolution_type;
    if (!patientId || !ehEvolucaoDeRotina(tipo)) { setValidateDialogId(evo.id); return; }
    await diagCtx.flush();
    setPrevisaoDialogId(evo.id);
  };

  /** Grava previsoes e precaucao juntas na internacao (mesmas colunas do painel e
   *  do mapa, que escuta internacoes em tempo real); falha mantem a caixa aberta. */
  const confirmarPrevisao = async (v: PrevisaoAltaValores): Promise<boolean> => {
    const id = previsaoDialogId;
    if (!id || !patientId) return false;
    const { error } = await supabaseClient
      .from("internacoes")
      .update({
        previsao_alta: v.setor || null,
        previsao_alta_hospitalar: v.hospitalar || null,
        precaucao_isolamento: v.precaucao.trim() || null,
      } as never)
      .eq("id", patientId);
    if (error) {
      console.error("[EvolutionTimeline] previsao de alta nao gravada:", error);
      toast.error("Não foi possível salvar previsão de alta e precaução", { description: error.message });
      return false;
    }
    await diagCtx.refresh();
    setPrevisaoDialogId(null);
    setValidateDialogId(id);
    return true;
  };

  const handleValidate = async () => {
    if (!validateDialogId) return;
    const local = localEdits[validateDialogId];
    if (local) {
      await onUpdate(validateDialogId, {
        soap_data: cleanSoap(local.soap),
        vital_signs: local.vitals,
        physical_exam: local.exam,
      });
      setLocalEdits(prev => { const n = { ...prev }; delete n[validateDialogId!]; return n; });
    }
    // Previsoes/precaucao/paliativo gravam com debounce: garante que o que acabou
    // de ser digitado esta no banco antes do snapshot da assinatura.
    await diagCtx.flush();
    const success = await onValidate(validateDialogId);
    const validatedId = validateDialogId;
    setValidateDialogId(null);
    if (success !== false) {
      // Busca o evo atualizado diretamente do banco após validação
      // para garantir que validated_at e validated_by_name estão corretos.
      // Sem isso: o evo em memória ainda tem os campos vazios (banco não respondeu).
      try {
        const { supabase } = await import("@/integrations/supabase/client");
        const { mapEvolution } = await import("@/hooks/useEvolutions");
        // MIGRAÇÃO: clinical_evolutions → evolucoes (colunas pt-BR).
        const { data: freshEvoRow } = await supabase
          .from("evolucoes")
          .select("*")
          .eq("id", validatedId)
          .maybeSingle();
        const freshEvo = freshEvoRow ? mapEvolution(freshEvoRow) : null;
        if (freshEvo) {
          setJustValidatedEvo(freshEvo as unknown as EvolutionRecord);
        } else {
          // Fallback: usa o evo em memória se banco não respondeu
          const evo = evolutions.find(e => e.id === validatedId);
          if (evo) setJustValidatedEvo(evo);
        }
      } catch {
        const evo = evolutions.find(e => e.id === validatedId);
        if (evo) setJustValidatedEvo(evo);
      }
    }
  };

  const handlePrintEvolution = async (evo: EvolutionRecord) => {
    // Abrir janela ANTES de qualquer await — popup blocker bloqueia
    // window.open chamado após awaits fora do tick do clique do usuário.
    const printWin1 = window.open("", "_blank", "width=1024,height=768");
    if (printWin1) printWin1.document.write("<html><body style='font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;color:#475569'>Preparando evolução…</body></html>");
    try {
      let fallbackName: string | null = evo.patient_name || null;
      if ((!fallbackName || !fallbackName.trim()) && patientId) {
        // MIGRAÇÃO: patients morto → nome via internacoes → pacientes.
        const { supabase } = await import("@/integrations/supabase/client");
        const { data: iRow } = await supabase
          .from("internacoes")
          .select("paciente:pacientes(nome_completo, nome_social)")
          .eq("id", patientId)
          .maybeSingle();
        const pac: any = (iRow as any)?.paciente;
        const nm = pac?.nome_social || pac?.nome_completo;
        if (nm?.trim()) fallbackName = nm.trim();
      }
      const resolved = await resolvePatientHeader(
        patientId || null,
        fallbackName,
        currentHospital?.id || null,
        (evo as any).patient_registry_id || null,
      );
      // MIGRAÇÃO: leito/setor ATUAIS via resolveCurrentBedSector
      // (internacoes → leitos/setores); antes patients.bed_number/sector.
      let currentBed = evo.patient_bed || undefined;
      let currentSector = evo.patient_sector || undefined;
      if (patientId) {
        const live = await resolveCurrentBedSector(patientId);
        if (live.bed) currentBed = live.bed;
        if (live.sector) currentSector = live.sector;
      }
      await printEvolution(evo, {
        patientName: resolved.name || evo.patient_name,
        patientBed: currentBed,
        patientSector: currentSector,
        patientRecord: resolved.prontuario || patientRecord || undefined,
        patientAtendimento: resolved.atendimento || undefined,
        patientSocialName: resolved.socialName || undefined,
        patientCpf: resolved.cpf || undefined,
        patientCns: resolved.cns || undefined,
        patientBirthDate: resolved.birthDate || undefined,
        cidPrimary,
        cidSecondary,
      }, printWin1);
    } catch (err) {
      console.error("Falha ao resolver identidade — imprimindo com dados do evo:", err);
      // Fallback: imprimir com os dados disponíveis no objeto da evolução
      try {
        await printEvolution(evo, {
          patientName: evo.patient_name || "Paciente",
          patientBed: evo.patient_bed || undefined,
          patientSector: evo.patient_sector || undefined,
          // Preserva CID mesmo no fallback — sem isso o impresso saía sem CID
          cidPrimary,
          cidSecondary,
        }, printWin1);
      } catch (e2) {
        console.error("Falha no fallback de impressão:", e2);
        toast.error("Não foi possível gerar o PDF da evolução");
      }
    }
  };


  const handleSuspend = async () => {
    if (!suspendDialogId) return;
    await onSuspend(suspendDialogId, suspendReason);
    setSuspendDialogId(null);
    setSuspendReason("");
  };

  const handleDelete = async () => {
    if (!deleteDialogId) return;
    await onDelete(deleteDialogId);
    setDeleteDialogId(null);
  };

  type ComplementaryKind = 'intercurrence' | 'vespertina' | 'noturna';
  /**
   * Tipo de evolucao complementar.
   *
   * Vespertina, noturna e intercorrencia dizem QUANDO a evolucao foi escrita —
   * sao turno, nao estado clinico. Cada uma tinha uma familia de cor propria
   * (ambar, laranja, indigo), o que gastava o vocabulario de alerta em
   * informacao que o icone e o rotulo ja entregam. Numa linha do tempo com
   * varias evolucoes, isso virava listra colorida sem leitura possivel.
   *
   * Agora sao neutras. A UNICA que mantem cor e a intercorrencia, porque ela
   * sinaliza algo que fugiu do previsto e merece ser achada rapido — e e
   * atencao, nao critico: a intercorrencia ja aconteceu e esta registrada.
   */
  const COMPLEMENTARY_BADGE: Record<ComplementaryKind, { label: string; badgeClass: string; borderClass: string; bgClass: string; iconColor: string }> = {
    intercurrence: { label: 'Intercorrência', badgeClass: 'bg-warning-soft text-warning-on-soft border-warning-border', borderClass: 'border-warning-border', bgClass: 'bg-warning-soft/40', iconColor: 'text-warning' },
    vespertina:    { label: 'Vespertina',     badgeClass: 'bg-muted text-muted-foreground border-border', borderClass: 'border-border', bgClass: '', iconColor: 'text-muted-foreground' },
    noturna:       { label: 'Noturna',        badgeClass: 'bg-muted text-muted-foreground border-border', borderClass: 'border-border', bgClass: '', iconColor: 'text-muted-foreground' },
  };
  const getComplementaryKind = (evo: EvolutionRecord): ComplementaryKind | null => {
    const t = (evo.soap_data as any)?.type;
    if (t === 'intercurrence' || t === 'vespertina' || t === 'noturna') return t;
    return null;
  };
  const isIntercurrence = (evo: EvolutionRecord) => getComplementaryKind(evo) !== null;

  const buildSummary = (evo: EvolutionRecord) => {
    const s = evo.soap_data;
    const subj = richHtmlToPlainText(s.subjective);
    const ass = richHtmlToPlainText(s.assessment);
    const plan = richHtmlToPlainText(s.plan);
    const kind = getComplementaryKind(evo);
    if (kind) {
      const label = COMPLEMENTARY_BADGE[kind].label;
      return subj ? `${label}: ${subj.slice(0, 120)}` : `${label} sem descrição`;
    }
    const evolucao = [subj, ass].filter(Boolean).join(" — ");
    const parts: string[] = [];
    if (evolucao) parts.push(`Evolução: ${evolucao.slice(0, 100)}`);
    if (plan) parts.push(`Plano: ${plan.slice(0, 60)}`);
    return parts.length > 0 ? parts.join(" | ") : "Evolução sem conteúdo";
  };

  const toggleDayCollapse = (dayNumber: number) => {
    setCollapsedDays(prev => {
      const n = new Set(prev);
      n.has(dayNumber) ? n.delete(dayNumber) : n.add(dayNumber);
      return n;
    });
  };

  // Group evolutions by internment day
  const dayGroups = useMemo((): DayGroup[] => {
    const admParsed = toValidDate(admissionDate);
    const admDate = admParsed ? startOfDay(admParsed) : null;
    const groups = new Map<number, DayGroup>();

    filteredEvolutions.forEach(evo => {
      // created_at invalido/nulo nao pode derrubar o agrupamento: cai em D0.
      const evoParsed = toValidDate(evo.created_at);
      const evoDate = evoParsed ? startOfDay(evoParsed) : null;
      const dayNumber = admDate && evoDate ? differenceInCalendarDays(evoDate, admDate) : 0;
      const dayNum = Math.max(0, dayNumber);

      if (!groups.has(dayNum)) {
        groups.set(dayNum, {
          dayLabel: `D${dayNum}`,
          dayNumber: dayNum,
          date: evoDate ? format(evoDate, "dd/MM/yyyy", { locale: ptBR }) : "—",
          evolutions: [],
        });
      }
      groups.get(dayNum)!.evolutions.push(evo);
    });

    return Array.from(groups.values()).sort((a, b) => b.dayNumber - a.dayNumber);
  }, [filteredEvolutions, admissionDate]);

  // ID of the most recent validated evolution → marked as "Atual"
  const currentEvolutionId = useMemo(() => {
    const validated = evolutions
      .filter(e => e.status === "validated")
      .sort((a, b) => new Date(b.validated_at || b.created_at).getTime() - new Date(a.validated_at || a.created_at).getTime());
    return validated[0]?.id || null;
  }, [evolutions]);

  // Auto-collapse all days except the most recent one (only on first render with data)
  const [didAutoCollapse, setDidAutoCollapse] = useState(false);
  React.useEffect(() => {
    if (!didAutoCollapse && dayGroups.length > 1) {
      const olderDays = dayGroups.slice(1).map(g => g.dayNumber);
      setCollapsedDays(new Set(olderDays));
      setDidAutoCollapse(true);
    }
  }, [dayGroups, didAutoCollapse]);

  if (evolutions.length === 0) return null;

  return (
    <>
      <div className="space-y-3">
        {/* Toolbar: title + filters */}
        <div className="flex items-center gap-2 flex-wrap">
          <FileText className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium text-foreground">
            Timeline
          </span>
          <div className="ml-auto flex items-center gap-2">
            <div className="relative">
              <Search className="h-3 w-3 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Buscar..."
                className="h-7 pl-6 pr-2 text-xs w-36"
              />
            </div>
            <Button
              variant={showFilters || activeFilterCount > 0 ? "default" : "outline"}
              size="sm"
              className="h-7 gap-1 text-xs"
              onClick={() => setShowFilters(v => !v)}
            >
              <Filter className="h-3 w-3" />
              Filtros
              {activeFilterCount > 0 && (
                <Badge variant="secondary" className="ml-1 h-4 px-1 text-xs">{activeFilterCount}</Badge>
              )}
            </Button>
            {activeFilterCount > 0 && (
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1" onClick={clearFilters}>
                <X className="h-3 w-3" /> Limpar
              </Button>
            )}
          </div>
        </div>

        {/* Filter row */}
        {showFilters && (
          <div className="flex items-center gap-2 flex-wrap p-2 rounded-lg border border-border bg-muted/20">
            <Select value={filterStatus} onValueChange={(v: any) => setFilterStatus(v)}>
              <SelectTrigger className="h-7 w-36 text-xs"><SelectValue placeholder="Status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">Todos status</SelectItem>
                <SelectItem value="draft" className="text-xs">Rascunhos</SelectItem>
                <SelectItem value="validated" className="text-xs">Validadas</SelectItem>
                <SelectItem value="suspended" className="text-xs">Suspensas</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterAuthor} onValueChange={setFilterAuthor}>
              <SelectTrigger className="h-7 w-44 text-xs"><SelectValue placeholder="Autor" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">Todos autores</SelectItem>
                {authors.map(a => (
                  <SelectItem key={a.id} value={a.id} className="text-xs">{a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {/* Etapa pós-validação — explícita, sem expirar sozinha */}
        <PostValidationPrintDialog
          open={!!justValidatedEvo}
          onOpenChange={(v) => { if (!v) setJustValidatedEvo(null); }}
          documentLabel="Evolução"
          validatedByName={justValidatedEvo?.validated_by_name ?? null}
          validatedAt={justValidatedEvo?.validated_at ?? null}
          onPrint={() => { if (justValidatedEvo) handlePrintEvolution(justValidatedEvo); }}
        />

        {filteredEvolutions.length === 0 && (
          <div className="rounded-lg border border-dashed border-border p-6 text-center">
            <p className="text-xs text-muted-foreground">Nenhuma evolução encontrada com os filtros atuais.</p>
          </div>
        )}

        {dayGroups.map(group => {
          const isDayCollapsed = collapsedDays.has(group.dayNumber);
          return (
            <div key={group.dayNumber} className="space-y-2">
              {/* Day header */}
              <button
                type="button"
                onClick={() => toggleDayCollapse(group.dayNumber)}
                className={cn(
                  "w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left transition-colors",
                  "bg-primary/5 hover:bg-primary/10 border border-primary/15"
                )}
              >
                <Calendar className="h-4 w-4 text-primary" />
                <span className="text-xs font-semibold text-primary">{group.dayLabel}</span>
                <span className="text-xs text-muted-foreground">— {group.date}</span>
                <span className="text-xs text-muted-foreground ml-auto">
                  {group.evolutions.length} {group.evolutions.length === 1 ? "evolução" : "evoluções"}
                </span>
                {isDayCollapsed ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />}
              </button>

              {/* Evolutions in this day */}
              {!isDayCollapsed && group.evolutions.map(evo => {
          const isExpanded = expandedIds.has(evo.id);
          const config = STATUS_CONFIG[evo.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.draft;
          const StatusIcon = config.icon;
          const isAdmission = (evo as any).evolution_type === "admission";
          const isVirtualAdmission = isAdmission && evo.id.startsWith("admission:");
          const isAuthor = user?.id === evo.created_by;
          const isEditable = isAuthor && evo.status === "draft" && !isAdmission;
          const data = getLocalOrOriginal(evo);
          const hasUnsaved = !!localEdits[evo.id];
          const isCurrent = evo.id === currentEvolutionId;

          return (
            <div key={evo.id} className={cn(
              "rounded-lg border bg-card transition-all",
              evo.status === "suspended" && "opacity-60",
              isCurrent && !isExpanded && "border-primary/50 shadow-sm shadow-md",
              isExpanded ? "border-primary/30" : !isCurrent && "border-border"
            )}>
              {/* Collapsed header */}
              <button
                type="button"
                className="w-full flex items-center gap-2 px-3 py-3 text-left hover:bg-muted/30 transition-colors"
                onClick={() => toggleExpand(evo.id)}
              >
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <div className="flex flex-col items-center gap-1">
                    <div className="w-2 h-2 rounded-full bg-primary" />
                    <div className="w-px h-3 bg-border" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-medium text-foreground">
                        {safeFormat(evo.created_at, "dd/MM/yyyy")}
                      </span>
                      {isCurrent && (
                        <Badge className="text-xs px-2 py-0 h-4 bg-primary text-primary-foreground gap-1">
                          <Star className="h-2.5 w-2.5 fill-current" />
                          Atual
                        </Badge>
                      )}
                      {/* Validada: so a VALIDACAO (quem validou e quando), nunca a
                          criacao. Rascunho: so a criacao (por fulano). */}
                      {evo.status === "validated" ? (
                        <>
                          {evo.validated_at && safeFormat(evo.validated_at, "dd/MM/yyyy HH:mm", "") && (
                            <span className="text-xs text-muted-foreground">
                              Validada em {safeFormat(evo.validated_at, "dd/MM/yyyy HH:mm")}
                            </span>
                          )}
                          {evo.validated_by_name && (
                            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                              <UserIcon className="h-2.5 w-2.5" />
                              validada por <strong className="text-foreground">{evo.validated_by_name}</strong>
                            </span>
                          )}
                        </>
                      ) : (
                        evo.created_by_name && (
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <UserIcon className="h-2.5 w-2.5" />
                            por <strong className="text-foreground">{evo.created_by_name}</strong>
                          </span>
                        )
                      )}
                      {isAdmission && (
                        <Badge className="text-xs px-2 py-0 h-4 bg-released text-white gap-1 uppercase tracking-wider">
                          {group.dayLabel} — Admissão Hospitalar
                        </Badge>
                      )}
                      <Badge variant="outline" className={cn("text-xs px-2 py-0", config.color)}>
                        <StatusIcon className="h-2.5 w-2.5 mr-1" />
                        {config.label}
                      </Badge>
                      {(() => {
                        const k = getComplementaryKind(evo);
                        if (!k) {
                          // Evolucao PADRAO (rotina/diurna): recebe a marcacao "Rotina"
                          // com a MESMA identidade visual de Noturna/Vespertina. A
                          // admissao ja tem badge proprio (acima) e NAO recebe "Rotina".
                          if (isAdmission) return null;
                          return (
                            <Badge variant="outline" className={cn("text-xs px-2 py-0 gap-1", "bg-muted text-muted-foreground border-border")}>
                              <Zap className="h-2.5 w-2.5" />
                              Rotina
                            </Badge>
                          );
                        }
                        const m = COMPLEMENTARY_BADGE[k];
                        return (
                          <Badge variant="outline" className={cn("text-xs px-2 py-0 gap-1", m.badgeClass)}>
                            <Zap className="h-2.5 w-2.5" />
                            {m.label}
                          </Badge>
                        );
                      })()}
                      {hasUnsaved && (
                        <Badge variant="outline" className="text-xs px-2 py-0 bg-warning/10 text-warning-on-soft border-warning/30">
                          Não salvo
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate mt-1">
                      {buildSummary(evo)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost" size="icon" className="h-6 w-6"
                    onClick={e => { e.stopPropagation(); onDuplicate(evo); }}
                    title="Duplicar como base para nova evolução"
                  >
                    <Copy className="h-3 w-3" />
                  </Button>
                  {evo.status === "validated" && (
                    <Button
                      variant="ghost" size="icon" className="h-6 w-6"
                      onClick={async e => {
                        e.stopPropagation();
                        // Abrir janela ANTES de qualquer await — popup blocker
                        const printWinBtn = window.open("", "_blank", "width=1024,height=768");
                        if (printWinBtn) printWinBtn.document.write("<html><body style='font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;color:#475569'>Preparando evolução…</body></html>");
                        // Resolve identidade canônica (registry + guarda anti-NI)
                        try {
                          // Fallback: garantir nome antes de resolver header
                          let fallbackName: string | null = evo.patient_name || null;
                          if ((!fallbackName || !fallbackName.trim()) && patientId) {
                            // MIGRAÇÃO: patients morto → nome via internacoes → pacientes.
                            const { supabase } = await import("@/integrations/supabase/client");
                            const { data: iRow } = await supabase
                              .from("internacoes")
                              .select("paciente:pacientes(nome_completo, nome_social)")
                              .eq("id", patientId)
                              .maybeSingle();
                            const pac: any = (iRow as any)?.paciente;
                            const nm = pac?.nome_social || pac?.nome_completo;
                            if (nm?.trim()) fallbackName = nm.trim();
                          }
                          const resolved = await resolvePatientHeader(
                            patientId || null,
                            fallbackName,
                            currentHospital?.id || null,
                            (evo as any).patient_registry_id || null,
                          );
                          // MIGRAÇÃO: leito/setor ATUAIS via resolveCurrentBedSector
                          // (internacoes → leitos/setores), não o snapshot de evo.patient_bed.
                          let currentBed = evo.patient_bed || undefined;
                          let currentSector = evo.patient_sector || undefined;
                          if (patientId) {
                            const live = await resolveCurrentBedSector(patientId);
                            if (live.bed) currentBed = live.bed;
                            if (live.sector) currentSector = live.sector;
                          }
                          await printEvolution(evo, {
                            patientName: resolved.name || evo.patient_name,
                            patientBed: currentBed,
                            patientSector: currentSector,
                            patientRecord: resolved.prontuario || patientRecord || undefined,
                            patientAtendimento: resolved.atendimento || undefined,
                            patientSocialName: resolved.socialName || undefined,
                            patientCpf: resolved.cpf || undefined,
                            patientCns: resolved.cns || undefined,
                            cidPrimary,
                            cidSecondary,
                          }, printWinBtn);
                        } catch (err) {
                          console.error("Falha ao resolver identidade — fallback:", err);
                          // Fallback: imprimir com dados básicos do evo
                          try {
                            await printEvolution(evo, {
                              patientName: evo.patient_name || "Paciente",
                              patientBed: evo.patient_bed || undefined,
                              patientSector: evo.patient_sector || undefined,
                              cidPrimary,
                              cidSecondary,
                            }, printWinBtn);
                          } catch (e2) {
                            toast.error("Não foi possível gerar o PDF da evolução");
                          }
                        }
                      }}
                      title="Imprimir (timbrado Norma Zero)"
                    >
                      <Printer className="h-3 w-3" />
                    </Button>
                  )}
                  {isEditable && (
                    <Button
                      variant="ghost" size="icon" className="h-6 w-6 text-destructive"
                      onClick={e => { e.stopPropagation(); setDeleteDialogId(evo.id); }}
                      title="Excluir rascunho"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  )}
                  {evo.status === "validated" && isAuthor && !isAdmission && (
                    <Button
                      variant="ghost" size="icon" className="h-6 w-6 text-destructive"
                      onClick={e => { e.stopPropagation(); setSuspendDialogId(evo.id); }}
                      title="Suspender evolução"
                    >
                      <ShieldOff className="h-3 w-3" />
                    </Button>
                  )}
                  {isExpanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                </div>
              </button>

              {/* Expanded content */}
              {isExpanded && (
                <div className="px-3 pb-3 border-t border-border/50">
                  {evo.status === "suspended" && evo.suspension_reason && (
                    <div className="flex items-center gap-2 bg-critical/5 rounded-lg p-2 mt-2 mb-2">
                      <AlertTriangle className="h-3.5 w-3.5 text-critical" />
                      <span className="text-xs text-critical-on-soft">Motivo da suspensão: {evo.suspension_reason}</span>
                    </div>
                  )}
                  <div className="mt-2">
                    {isIntercurrence(evo) ? (() => {
                      const k = getComplementaryKind(evo)!;
                      const m = COMPLEMENTARY_BADGE[k];
                      return (
                      <div className={cn("space-y-2 rounded-lg border p-3", m.borderClass, m.bgClass)}>
                        <div className="flex items-center gap-2">
                          <Zap className={cn("h-3.5 w-3.5", m.iconColor)} />
                          <span className="text-xs font-medium text-foreground">Descritivo — {m.label}</span>
                        </div>
                        <RichTextEditor
                          value={data.soap.subjective || ""}
                          onChange={(html) => updateLocal(evo.id, "soap", "subjective", html)}
                          placeholder={`Descreva a evolução (${m.label.toLowerCase()})...`}
                          minHeight={120}
                          disabled={!isEditable}
                        />
                        {isEditable && (
                          <div className="flex items-center justify-end gap-2">
                            {hasUnsaved && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs gap-2"
                                onClick={() => handleSave(evo.id)}
                                disabled={savingId === evo.id}
                              >
                                {savingId === evo.id ? (
                                  <><Loader2 className="h-3 w-3 animate-spin" /> Salvando...</>
                                ) : "Salvar rascunho"}
                              </Button>
                            )}
                            <Button
                              size="sm"
                              className="h-7 text-xs gap-2 bg-released hover:bg-released"
                              onClick={() => { void iniciarValidacao(evo); }}
                              disabled={savingId === evo.id}
                            >
                              <ShieldCheck className="h-3 w-3" /> Validar e Assinar
                            </Button>
                          </div>
                        )}
                      </div>
                      );
                    })() : (() => {
                      // CID desta evolucao: snapshot no soap; sem snapshot, o do paciente.
                      // Mesmo valor no campo e no check (antes o check lia so o do paciente).
                      const evoCidPrimary = ((data.soap as any).__cid_primary as string) || cidPrimary || "";
                      const evoCidSecondary: string[] = (() => {
                        const s = (data.soap as any).__cid_secondary;
                        return Array.isArray(s) ? s : (typeof s === "string" && s ? [s] : []);
                      })();
                      // Normalizadas: leitura/revisao. Editaveis (cruas): o editor de itens,
                      // senao a linha nova do "+ Hipotese"/"+ Antecedente" some na hora.
                      const evoHypotheses = toHypothesesList((data.soap as any).diagnosticHypotheses);
                      const evoAntecedentes = toHypothesesList((data.soap as any).antecedentes);
                      const evoHypothesesEdit = toEditableList((data.soap as any).diagnosticHypotheses);
                      const evoAntecedentesEdit = toEditableList((data.soap as any).antecedentes);
                      // Mesma segmentacao da evolucao nova (buildDiagnosticsSlots): Diagnosticos,
                      // Hipoteses e Antecedentes em secoes proprias; Revisao com o painel completo.
                      // CID/hipoteses/antecedentes gravam no soap DESTA evolucao (handleSave ->
                      // updateEvolution); previsoes/paliativo/precaucao gravam na internacao.
                      const localSlots = isEditable ? buildDiagnosticsSlots({
                        cidPrimary: evoCidPrimary,
                        cidSecondary: evoCidSecondary,
                        onCidPrimaryChange: (v) => updateLocal(evo.id, "soap", "__cid_primary", v),
                        onCidSecondaryChange: (vals) => updateLocal(evo.id, "soap", "__cid_secondary", vals),
                        diagnosticHypotheses: evoHypothesesEdit,
                        onDiagnosticHypothesesChange: (v) =>
                          updateLocal(evo.id, "soap", "diagnosticHypotheses", toEditableList(v)),
                        antecedentes: evoAntecedentesEdit,
                        onAntecedentesChange: (items) => updateLocal(evo.id, "soap", "antecedentes", items),
                        hospitalDischargePrediction: diagCtx.hospitalDischargePrediction,
                        onHospitalDischargePredictionChange: diagCtx.updateHospitalDischargePrediction,
                        utiDischargePrediction: diagCtx.utiDischargePrediction,
                        onUtiDischargePredictionChange: diagCtx.updateUtiDischargePrediction,
                        isPalliative: diagCtx.isPalliative,
                        onPalliativeChange: diagCtx.updateIsPalliative,
                        isolationPrecautions: diagCtx.isolationPrecautions,
                        onIsolationChange: diagCtx.updateIsolationPrecautions,
                        showUtiPrediction,
                        sectorPredictionLabel: rotuloAltaSetor(sectorCode, sectorLabel),
                      }) : null;
                      return (
                        <EvolutionForm
                          hidePlan={isIntercurrence(evo)}
                          showDevices={showDevices}
                          soap={data.soap}
                          vitals={data.vitals}
                          physicalExam={data.exam}
                          onSOAPChange={(k, v) => updateLocal(evo.id, "soap", k, v)}
                          onVitalsChange={(k, v) => updateLocal(evo.id, "vitals", k, v)}
                          onPhysicalExamChange={(k, v) => updateLocal(evo.id, "exam", k, v)}
                          onSave={() => handleSave(evo.id)}
                          onValidate={isEditable ? () => { void iniciarValidacao(evo); } : undefined}
                          saving={savingId === evo.id}
                          readOnly={!isEditable}
                          isValidated={evo.status === "validated"}
                          autoSave={isEditable}
                          hasUnsaved={hasUnsaved}
                          devices={Array.isArray((data.soap as any).devices) ? (data.soap as any).devices : []}
                          onDevicesChange={(next) => updateLocal(evo.id, "soap", "devices", next)}
                          culturesHtml={typeof (data.soap as any).culturesHtml === "string" ? (data.soap as any).culturesHtml : ""}
                          onCulturesChange={(html) => updateLocal(evo.id, "soap", "culturesHtml", html)}
                          antibioticosHtml={typeof (data.soap as Record<string, unknown>).antibioticos === "string" ? (data.soap as Record<string, unknown>).antibioticos as string : ""}
                          onAntibioticosChange={(html) => updateLocal(evo.id, "soap", "antibioticos", html)}
                          especialidadesHtml={typeof (data.soap as Record<string, unknown>).especialidades === "string" ? (data.soap as Record<string, unknown>).especialidades as string : ""}
                          onEspecialidadesChange={(html) => updateLocal(evo.id, "soap", "especialidades", html)}
                          admissionDate={admissionDate || null}
                          evo={evo}
                          patientId={patientId || null}
                          patientRecord={patientRecord || null}
                          cidPrimary={isEditable ? evoCidPrimary || null : cidPrimary || null}
                          cidSecondary={cidSecondary || null}
                          diagnosticsSlot={localSlots ? localSlots.diagnosticsSlot : diagnosticsSlot}
                          hypothesesSlot={localSlots?.hypothesesSlot}
                          antecedentesSlot={localSlots?.antecedentesSlot}
                          diagnosticsReviewSlot={localSlots ? localSlots.diagnosticsReviewSlot : diagnosticsSlot}
                          diagnosticHypotheses={evoHypotheses}
                          antecedentes={evoAntecedentes}
                          liveDiagnosticContext={{
                            utiDischargePrediction: diagCtx.utiDischargePrediction,
                            hospitalDischargePrediction: diagCtx.hospitalDischargePrediction,
                            isPalliative: diagCtx.isPalliative,
                            isolationPrecautions: diagCtx.isolationPrecautions,
                          }}
                          planItems={Array.isArray((data.soap as any).planItems) ? (data.soap as any).planItems : []}
                          onPlanItemsChange={(items) => updateLocal(evo.id, "soap", "planItems", items)}
                          pendenciasItems={Array.isArray((data.soap as any).pendenciasItems) ? (data.soap as any).pendenciasItems : []}
                          onPendenciasItemsChange={(items) => {
                            // marcar/desmarcar grava na fonte unica (internacoes.pendencias) na hora
                            if (patientId) {
                              const rawPrev = (data.soap as { pendenciasItems?: unknown }).pendenciasItems;
                              const prevItems: string[] = Array.isArray(rawPrev) ? (rawPrev as string[]) : [];
                              for (const t of diffPendencyToggles(prevItems, items)) {
                                togglePendencyRemote(patientId, t.text, t.done).catch((e) => {
                                  toast.error("Não foi possível sincronizar a pendência", { description: e instanceof Error ? e.message : undefined });
                                });
                              }
                            }
                            updateLocal(evo.id, "soap", "pendenciasItems", items);
                          }}
                        />
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>
          );
        })}
            </div>
          );
        })}
      </div>

      {/* Previsao de alta (setor + hospitalar) — antes da senha, so na evolucao de rotina */}
      <PrevisaoAltaDialog
        open={!!previsaoDialogId}
        rotuloSetor={rotuloAltaSetor(sectorCode, sectorLabel)}
        atual={{
          setor: diagCtx.utiDischargePrediction,
          hospitalar: diagCtx.hospitalDischargePrediction,
          precaucao: diagCtx.isolationPrecautions,
        }}
        onCancel={() => setPrevisaoDialogId(null)}
        onConfirm={confirmarPrevisao}
      />

      {/* Validate dialog — exige senha do médico */}
      <PasswordConfirmDialog
        open={!!validateDialogId}
        onOpenChange={(o) => { if (!o) setValidateDialogId(null); }}
        title="Validar e Assinar Evolução"
        description="Confirme com sua senha. Após a validação, esta evolução não poderá ser excluída."
        actionLabel="Validar e Assinar"
        onConfirmed={handleValidate}
      />

      {/* Suspend dialog */}
      <AlertDialog open={!!suspendDialogId} onOpenChange={() => { setSuspendDialogId(null); setSuspendReason(""); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Suspender Evolução</AlertDialogTitle>
            <AlertDialogDescription>
              Informe o motivo da suspensão. A evolução ficará marcada como suspensa.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={suspendReason}
            onChange={e => setSuspendReason(e.target.value)}
            placeholder="Motivo da suspensão..."
            className="min-h-[80px] text-sm"
          />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleSuspend}
              disabled={!suspendReason.trim()}
              className="bg-critical hover:bg-critical"
            >
              Suspender
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete dialog */}
      <AlertDialog open={!!deleteDialogId} onOpenChange={() => setDeleteDialogId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir Rascunho</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir este rascunho? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-critical hover:bg-critical">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
