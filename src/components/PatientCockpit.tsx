import { useState, useEffect, useRef, useMemo } from "react";
import { formatDateBR } from "@/utils/dateUtils";
import { ADMISSION_STATUS } from "@/lib/admissionStatus";
import { useQueryClient } from "@tanstack/react-query";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useIsMobile } from "@/hooks/use-mobile";
import { Patient } from "@/types/patient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TooltipProvider } from "@/components/ui/tooltip";
import { sanitizeRichHtml } from "@/components/ui/rich-text-editor";
import { ScrollText, ChevronUp } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import { parsePendency, setPendencyDone } from "@/lib/pendencyMarker";
import { togglePendencyRemote } from "@/lib/pendenciasRemote";
import { ReceituarioForm } from "./ReceituarioForm";
import { printReceituario } from "@/lib/receituario";
import { useReceituario } from "@/hooks/useReceituario";
import {
  Activity, AlertTriangle, ArrowRight, BedDouble, ChevronLeft, ChevronRight,
  ClipboardList, Copy, Droplet, FileText, FlaskConical, Heart, Pencil, Pill, Route,
  ShieldAlert, Stethoscope, Syringe, TestTubes, TrendingUp, User2, Users
} from "lucide-react";
import { calcDIH } from "@/lib/dihCalc";
import { deviceAlertTone, formatDeviceLabel, DEVICES_CATALOG } from "@/lib/devicesCatalog";
import { differenceInDays, parseISO, isValid, format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { alertasEsquemaAtb } from "@/lib/atbCurso";
import { toast } from "sonner";
import { usePrivacy, maskName } from "@/contexts/PrivacyContext";
import { useNavigate, useLocation } from "react-router-dom";
import { useHospital } from "@/contexts/HospitalContext";
import { useActivePrescription } from "@/hooks/useActivePrescription";
import { usePatientPendingItems } from "@/hooks/usePatientPendingItems";
import { usePatientMovements } from "@/hooks/usePatientMovements";
import { usePatientIdentifiers } from "@/hooks/usePatientIdentifiers";
import { useLatestEvolution } from "@/hooks/useLatestEvolution";
import { usePatientBedWatcher } from "@/hooks/usePatientBedWatcher";
import { useLatestVitalSigns } from "@/hooks/useLatestVitalSigns";
import { useLatestRoundSession } from "@/hooks/useLatestRoundSession";
import { usePatientNirRequest } from "@/hooks/usePatientNirRequest";
import { useBedAllocationRequests } from "@/hooks/useBedAllocationRequests";
import { Check as CheckIcon, Clock as ClockIcon } from "lucide-react";
import { usePatientSpecialRequests } from "@/hooks/usePatientSpecialRequests";
import { usePatientLive } from "@/hooks/usePatientLive";
import { formatDistanceToNow } from "date-fns";
import { usePatientDischargeDocs } from "@/hooks/usePatientDischargeDocs";
import { printDischargeDocument, DISCHARGE_DOC_SHORT } from "@/lib/dischargeDocuments";
import { Skull, FileSignature, ArrowLeftRight } from "lucide-react";
import { MedicalDocumentDialog } from "./MedicalDocumentDialog";
import { CVCChecklistDialog } from "./CVCChecklistDialog";
import { PatientRoundPrintDialog } from "./PatientRoundPrintDialog";
import { MedicalRecordEditDialog } from "./MedicalRecordEditDialog";
import { Printer } from "lucide-react";
import { PatientIdentityHeader } from "./PatientIdentityHeader";
import { parseClinicalList } from "@/lib/clinicalList";
import { SuspendDischargeDialog } from "./SuspendDischargeDialog";
import { CancelTransferSignalDialog } from "./CancelTransferSignalDialog";
import { useSignalingStatus, SignalingStatusPanel } from "@/components/SignalingStatusPanel";
import { Ban } from "lucide-react";
import { sectorLabelFromCode } from "@/lib/hospitalSectors";

interface PatientCockpitProps {
  patient: Patient | null;
  className?: string;
  /** Show as a fixed sidebar (desktop) or as inline content (mobile) */
  variant?: "fixed" | "inline";
}

const RECEITUARIO_TYPE_LABEL: Record<string, string> = {
  alta: "Receituário de Alta",
  ambulatorial: "Receituário Ambulatorial",
  simples: "Receituário Simples",
  controle_especial: "Receituário de Controle Especial",
};

const sectorLabels: Record<string, string> = {
  red: "UTI 1",
  yellow: "UTI 2",
  blue: "UCI 1",
  outside: "UCI 2",
  ucc: "UCC",
};

const clinicalStatusConfig: Record<string, { label: string; dot: string; bg: string }> = {
  gravissimo: { label: "Gravíssimo", dot: "bg-destructive", bg: "bg-destructive/10 text-destructive" },
  grave: { label: "Grave", dot: "bg-destructive", bg: "bg-destructive/10 text-destructive" },
  grave_estavel: { label: "Grave estável", dot: "bg-warning", bg: "bg-warning/15 text-warning" },
  potencialmente_grave: { label: "Potencialmente grave", dot: "bg-warning", bg: "bg-warning/15 text-warning" },
  regular: { label: "Regular", dot: "bg-primary", bg: "bg-primary/10 text-primary" },
  paliativado: { label: "Cuidados paliativos", dot: "bg-accent", bg: "bg-accent/10 text-accent" },
};

const parseList = (value: string | string[] | null | undefined): string[] => {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter(Boolean);
  return value.split("\n").filter((l) => l.trim());
};

function StayDays({ admissionDate }: { admissionDate?: string }) {
  if (!admissionDate) return <span className="text-muted-foreground">—</span>;
  try {
    const d = parseISO(admissionDate);
    if (!isValid(d)) return <span className="text-muted-foreground">—</span>;
    const days = differenceInDays(new Date(), d);
    return (
      <span>
        <strong className="text-foreground">{days}</strong>{" "}
        <span className="text-muted-foreground">{days === 1 ? "dia" : "dias"}</span>
      </span>
    );
  } catch {
    return <span className="text-muted-foreground">—</span>;
  }
}

function formatDate(d?: string): string {
  if (!d) return "—";
  try {
    const date = parseISO(d);
    if (!isValid(date)) return "—";
    return format(date, "dd/MM/yyyy", { locale: ptBR });
  } catch {
    return "—";
  }
}

export function PatientCockpit({ patient: patientProp, className, variant = "fixed" }: PatientCockpitProps) {
  const { namesHidden } = usePrivacy();
  const navigate = useNavigate();
  const { currentHospital } = useHospital();
  const queryClient = useQueryClient();
  const [showFullId, setShowFullId] = useState(false);
  const [recordEditOpen, setRecordEditOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  // Abertura/fechamento SO por clique (pedido HMDM 19/11/2026): a expansao ao
  // passar o mouse abria o painel sem querer. "pinned" = painel aberto.
  const hovering = false;
  const [docDialogOpen, setDocDialogOpen] = useState(false);
  const [roundPrintOpen, setRoundPrintOpen] = useState(false);
  const [receituarioOpen, setReceituarioOpen] = useState(false);
  const [cvcChecklistOpen, setCvcChecklistOpen] = useState(false);
  const isExpanded = variant === "inline" || pinned || hovering;
  const isMobile = useIsMobile();
  // Cockpit fixa só aparece a partir de lg (≥1024px). Abaixo disso (mobile,
  // tablets, monitores verticais, janelas reduzidas) usamos FAB + Sheet.
  const [isBelowLg, setIsBelowLg] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia("(max-width: 1023px)");
    const update = () => setIsBelowLg(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Live patient data — sync sector, bed, allergies, medical responsibility, etc.
  const { patient: livePatient } = usePatientLive(patientProp?.id || null);
  const patient = livePatient || patientProp;
  const { receituarios, save: saveReceituario } = useReceituario(patient?.id ?? null, patient?.name ?? null);

  // Watch for medical responsibility changes from other users
  const lastResponsibilityRef = useRef<string | null>(
    patientProp?.medicalResponsibility?.leaderNames || null,
  );
  useEffect(() => {
    const newResp = livePatient?.medicalResponsibility?.leaderNames || null;
    if (
      newResp &&
      lastResponsibilityRef.current &&
      newResp !== lastResponsibilityRef.current
    ) {
      toast.info("Responsável médico atualizado", {
        description: `Novo responsável: ${newResp}`,
        duration: 6000,
      });
    }
    if (newResp) lastResponsibilityRef.current = newResp;
  }, [livePatient?.medicalResponsibility?.leaderNames]);

  const { prescription } = useActivePrescription(
    patient?.name || null,
    currentHospital?.id || null,
    patient?.id || null,
  );
  const { summary: pendingSummary, items: pendingItems } = usePatientPendingItems(
    patient?.id || null,
    patient?.name || null,
    currentHospital?.id || null,
  );
  const { movements } = usePatientMovements(
    patient?.id || null,
    patient?.name || null,
    currentHospital?.id || null,
  );
  const { prontuario, atendimento, registry } = usePatientIdentifiers(
    patient?.id || null,
    patient?.name || null,
    currentHospital?.id || null,
  );
  const { evolution, lastValidated } = useLatestEvolution(
    patient?.id || null,
    patient?.name || null,
    currentHospital?.id || null,
  );
  const { vitals } = useLatestVitalSigns(patient?.id || null);
  const { round } = useLatestRoundSession(patient?.id || null);
  const { request: nirRequest } = usePatientNirRequest(patient?.id || null);
  const { approveRequest } = useBedAllocationRequests();
  const [approvingBed, setApprovingBed] = useState(false);
  // Tick para refresh do cronômetro a cada 60s
  const [, setNowTick] = useState(0);
  useEffect(() => {
    if (!nirRequest || nirRequest.status !== "pending") return;
    const id = setInterval(() => setNowTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, [nirRequest?.status]);
  const { items: specialItems, summary: specialSummary } = usePatientSpecialRequests(
    patient?.id || null,
    patient?.name || null,
    currentHospital?.id || null,
  );
  usePatientBedWatcher(patient?.id || null, patient?.bedNumber || null, patient?.sector || null);

  // Cards dobráveis do painel: 1º clique expande, 2º clique (card já aberto) navega.
  const [openCards, setOpenCards] = useState<Record<string, boolean>>({});
  const toggleCard = (key: string, open?: boolean) =>
    setOpenCards((prev) => ({ ...prev, [key]: open ?? !prev[key] }));
  // Pendências: override otimista após marcar/desmarcar (zera quando o dado do paciente muda).
  const [pendOverride, setPendOverride] = useState<string[] | null>(null);
  useEffect(() => { setPendOverride(null); }, [patient?.id, patient?.pendencies]);

  if (!patient) {
    return (
      <aside
        className={cn(
          variant === "fixed" && "hidden lg:flex w-80 shrink-0 border-l border-border bg-card",
          variant === "inline" && "w-full bg-card border border-border rounded-lg",
          "flex-col items-center justify-center p-8 text-center",
          className
        )}
      >
        <User2 className="h-10 w-10 text-muted-foreground/40 mb-3" />
        <p className="text-sm text-muted-foreground">
          Selecione um paciente para visualizar o Painel do Paciente.
        </p>
      </aside>
    );
  }

  const status = clinicalStatusConfig[patient.clinicalStatus || "regular"] || clinicalStatusConfig.regular;
  const sector = sectorLabelFromCode(patient.sector);
  const allergies = parseList(patient.utiAllergies);
  const diagnoses = parseClinicalList(patient.diagnoses);
  // Antecedentes: da evolucao (rotina primeiro; a admissao tambem grava em
  // soap.antecedentes). patient.medicalHistory = internacoes.historia_clinica,
  // que guarda a HDA — fica so como reserva quando nenhuma evolucao registrou.
  const medHistory = evolution?.antecedentes?.length
    ? evolution.antecedentes
    : parseClinicalList(patient.medicalHistory);
  const pendencies = pendOverride ?? parseList(patient.pendencies);
  const specialCountsText = [
    specialSummary.hemocomponente > 0 ? `Hemo ${specialSummary.hemocomponente}` : null,
    specialSummary.sat > 0 ? `SAT ${specialSummary.sat}` : null,
    specialSummary.apac > 0 ? `APAC ${specialSummary.apac}` : null,
    specialSummary.cultura > 0 ? `Cult. ${specialSummary.cultura}` : null,
  ].filter(Boolean).join(" · ");
  const pendDoneCount = pendencies.filter((x) => parsePendency(x).done).length;
  const pendOpenCount = pendencies.length - pendDoneCount;

  // Marca/desmarca pela fonte unica (internacoes.pendencias), identificando a pendencia pelo
  // TEXTO e relendo a lista no banco antes de gravar (nao sobrescreve outra tela).
  const togglePendency = async (idx: number, done: boolean) => {
    const prev = pendencies;
    const { text } = parsePendency(prev[idx] ?? "");
    setPendOverride(prev.map((x, i) => (i === idx ? setPendencyDone(x, done) : x)));
    try {
      const saved = await togglePendencyRemote(patient.id, text, done);
      setPendOverride(saved);
    } catch (e) {
      setPendOverride(prev);
      toast.error("Não foi possível salvar a pendência", { description: e instanceof Error ? e.message : undefined });
    }
  };
  // Exames: "Exames complementares" da evolucao de rotina mais recente que os
  // tenha. internacoes.exames_relevantes so recebe os exames da ADMISSAO e nunca
  // era atualizado pela evolucao — fica como reserva.
  const examsFromEvolution = (evolution?.exames?.length ?? 0) > 0;
  const exams = examsFromEvolution ? evolution!.exames : parseList(patient.relevantExams);
  const conducts = parseList(patient.utiDailyConducts);
  const devices = parseList(patient.utiDevices);

  const displayName = maskName(patient.name, namesHidden);

  const location = useLocation();
  const goPatient = (path: string) => {
    const params = new URLSearchParams({
      patientId: patient.id,
      patientName: patient.name,
      patientBed: patient.bedNumber,
      patientSector: patient.sector,
    });
    const liveAge = registry?.age || patient.age;
    if (liveAge) params.set("patientAge", liveAge.toString());
    const target = `${path}?${params.toString()}`;
    if (location.pathname === path) {
      navigate(target, { replace: true });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      navigate(target);
    }
  };

  // Sinalizacao de movimentacao/desfecho: antes abria o PatientMovementDialog
  // (pop-up); agora navega para a pagina /movimentar (aba "Movimentacao"),
  // levando o MESMO objeto `patient` que o dialog recebia como snapshot da
  // escrita (via location.state) + os search params (para abas/cockpit/key).
  // returnTo = tela atual, para voltar aqui ao fechar.
  const goMovimentar = () => {
    const params = new URLSearchParams({
      patientId: patient.id,
      patientName: patient.name,
      patientBed: patient.bedNumber,
      patientSector: patient.sector,
    });
    const liveAge = registry?.age || patient.age;
    if (liveAge) params.set("patientAge", liveAge.toString());
    navigate(`/movimentar?${params.toString()}`, {
      state: { patient, returnTo: location.pathname + location.search },
    });
  };

  // ── Vertical/reduzido (<lg): trilho lateral fino + Sheet ──────────
  if (isBelowLg && variant === "fixed" && patient?.name) {
    // Portal removido (07/08/2026): o motivo original era que o transform
    // do PageTransition (framer-motion y:8→0) quebrava position:fixed.
    // Corrigido removendo a animação y do PageTransition — fixed funciona
    // normalmente, sem risco de stale portals sobrepostos ao remontar.
    const rail = (
      <button
        type="button"
        onClick={() => setMobileSheetOpen(true)}
        aria-label="Abrir painel do paciente"
        className={cn(
          "group fixed right-0 top-28 z-50 print:hidden",
          "w-8 h-auto min-h-[120px]",
          "flex flex-col items-center justify-center gap-2 py-3",
          "rounded-l-lg",
          "border border-r-0 border-primary/30",
          "bg-card",
          "shadow-[-3px_2px_12px_rgba(10,22,56,0.14)]",
          "hover:bg-primary/5",
          "transition-colors duration-150 cursor-pointer"
        )}
      >
        {/* Borda esquerda institucional */}
        <span
          aria-hidden
          className="absolute left-0 top-0 bottom-0 w-[3px] rounded-l-lg pointer-events-none"
          style={{
            background: "linear-gradient(to bottom, #94a3b8 0%, #0f2847 40%, #1a3a5c 70%, #0a1628 100%)"
          }}
        />

        {/* Seta indicando abertura */}
        <ChevronLeft className="h-3 w-3 text-primary/70 group-hover:text-primary shrink-0 transition-colors" />

        {/* Leito — info principal */}
        {patient.bedNumber && (
          <span
            className="text-xs font-semibold text-primary shrink-0 leading-none"
            style={{ writingMode: "vertical-rl" as any, transform: "rotate(180deg)" }}
          >
            {patient.bedNumber}
          </span>
        )}

        {/* Indicador de status */}
        <div className={cn("h-2 w-2 rounded-full shrink-0", status.dot)} title={status.label} />

        {/* Alerta de alergia */}
        {allergies.length > 0 && (
          <span title={`Alergia: ${allergies.join(", ")}`} className="inline-flex shrink-0">
            <ShieldAlert className="h-3 w-3 text-destructive" />
          </span>
        )}

        {/* Label VER */}
        <span
          className="text-xs font-semibold tracking-[0.15em] uppercase text-primary/60 shrink-0"
          style={{ writingMode: "vertical-rl" as any, transform: "rotate(180deg)" }}
        >
          ver
        </span>
      </button>
    );
    return (
      <>
        {rail}
        <Sheet open={mobileSheetOpen} onOpenChange={setMobileSheetOpen}>
          <SheetContent side="right" className="w-full sm:max-w-md p-0 flex flex-col gap-0 h-[100dvh] overflow-hidden">
            <div className="flex-1 min-h-0 overflow-hidden">
              <PatientCockpit patient={patient} variant="inline" className="h-full border-0 rounded-none" />
            </div>
          </SheetContent>
        </Sheet>
      </>
    );
  }

  return (
    <TooltipProvider delayDuration={300}>
      <aside
        className={cn(
          variant === "fixed" && [
            // Sticky: entra no fluxo do documento — sem sobreposição de conteúdo.
            // Gruda no viewport abaixo do header ao rolar, rola junto com a página.
            "hidden lg:flex sticky self-start",
            // ARS-04: abaixo do cabecalho clinico fixo (altura real publicada em
            // --clinical-header-h pelo AppHeader); sem cabecalho fixo, 4.5rem como antes.
            "top-[calc(var(--clinical-header-h,4rem)+0.5rem)]",
            // Altura máxima = viewport menos o header — scroll interno quando expandido
            "max-h-[calc(100dvh-var(--clinical-header-h,4.5rem)-0.5rem)]",
            // Cantos arredondados + overflow-hidden para clipar o conteúdo interno
            "rounded-lg overflow-hidden",
            // Sombra de profundidade multicamadas
            "shadow-[-2px_0_8px_rgba(10,22,56,0.08),_-8px_0_32px_rgba(10,22,56,0.18),_-16px_0_48px_rgba(10,22,56,0.08)]",
            "backdrop-blur-sm",
            "transition-[width] duration-300 ease-out",
            isExpanded ? "w-[min(24rem,85vw)]" : "w-14",
          ],
          // inline precisa de "flex" explicito: so tinha flex-col (sem efeito em display:block),
          // entao o corpo nunca recebia altura limitada e o aside apenas cortava o conteudo.
          variant === "inline" && "flex w-full h-full min-h-0 bg-card border border-primary/20 rounded-lg overflow-hidden",
          "flex-col print:hidden",
          className
        )}
      >
        {/* ══ Barra colapsada — rail alto, conteudo em tamanho natural, sem corte ══ */}
        {variant === "fixed" && !isExpanded && (
          <button
            type="button"
            title="Expandir painel do paciente"
            onClick={() => setPinned(true)}
            className={cn(
              "group relative flex flex-col items-center justify-center w-full",
              // Altura generosa limitada ao viewport: o rail cresce o suficiente para
              // caber leito/setor/nome verticais sem o corte que o flex-1 + h-full
              // causavam. Conteudo centralizado; nada estourando a diagramacao.
              "h-[min(34rem,calc(100vh-6rem))]",
              "gap-4 py-6",
              // Fundo: degrade sutil do cabecalho institucional
              "bg-gradient-to-b from-[#0a1628]/5 via-[#0f2847]/8 to-[#1a3a5c]/5",
              "border border-primary/15 overflow-hidden",
              "hover:bg-gradient-to-b hover:from-[#0a1628]/10 hover:via-[#0f2847]/15 hover:to-[#1a3a5c]/10",
              "transition-all duration-300 ease-out cursor-pointer"
            )}
          >
            {/* Borda esquerda com degrade — replica cabecalho institucional */}
            <span
              aria-hidden
              className="absolute left-0 top-0 bottom-0 w-[3px] pointer-events-none"
              style={{
                background: "linear-gradient(to bottom, #94a3b8 0%, #0f2847 40%, #1a3a5c 70%, #0a1628 100%)"
              }}
            />

            {/* Chevron */}
            <ChevronLeft className="h-4 w-4 text-primary/70 group-hover:text-primary transition-colors shrink-0" />

            {/* Status dot */}
            <div className={cn("h-2.5 w-2.5 rounded-full shrink-0", status.dot)} title={status.label} />

            {/* Conteudo vertical — leito · setor · nome (tamanho natural, sem flex-1) */}
            <div
              className="flex items-center justify-center min-h-0"
              style={{ writingMode: "vertical-rl" as any, transform: "rotate(180deg)" }}
            >
              <div className="flex flex-col items-center gap-3">
                {patient.bedNumber && (
                  <span className="text-xs font-semibold tracking-[0.18em] text-primary group-hover:text-primary">
                    {patient.bedNumber}
                  </span>
                )}
                <span className="text-xs font-semibold tracking-[0.25em] uppercase text-foreground/50 group-hover:text-foreground/80">
                  {sector}
                </span>
                {patient.name && patient.name.trim() !== '' && (
                  <>
                    <span className="w-3 h-px bg-border" />
                    <span className="text-xs font-medium tracking-wide text-foreground/70 group-hover:text-foreground">
                      {patient.name.split(' ').slice(0, 3).join(' ')}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Alergia */}
            {allergies.length > 0 && (
              <span title={`Alergia: ${allergies.join(", ")}`} className="inline-flex shrink-0">
                <ShieldAlert className="h-3.5 w-3.5 text-destructive" />
              </span>
            )}

            {/* Label VER */}
            <span
              className="text-xs font-semibold tracking-[0.2em] uppercase text-primary/50 group-hover:text-primary transition-colors shrink-0"
              style={{ writingMode: "vertical-rl" as any, transform: "rotate(180deg)" }}
            >
              ver
            </span>
          </button>
        )}
        {/* Conteudo expandido: coluna com altura limitada pelo aside. A identidade fica
            FORA da area rolavel (estavel); o corpo abaixo e o UNICO elemento que rola. */}
        <div className={cn(
          "flex flex-col flex-1 min-h-0",
          variant === "fixed" && !isExpanded && "hidden"
        )}>
        {/* ===== ZONA 1: IDENTIDADE (fixa, fora do scroll) ===== */}
        <div className="shrink-0 px-3 sm:px-4 pt-3 sm:pt-4 pb-3 sm:pb-3 border-b border-border bg-primary/5">
          <PatientIdentityHeader
            patientId={patient.id}
            fallbackName={patient.name}
            fallbackBed={patient.bedNumber}
            fallbackSector={patient.sector}
            fallbackAge={patient.age}
            fallbackClinicalStatus={patient.clinicalStatus}
            variant="cockpit"
            // Fixar painel: pino a esquerda do nome (so na cockpit fixa).
            pinControl={variant === "fixed" ? { pinned, onToggle: () => setPinned((v) => !v) } : undefined}
            // Admissao e tempo de internacao: blocos junto da identificacao.
            metaCells={[
              { label: "Admissão", value: formatDate(patient.admissionDate) },
              { label: "Internação", value: <StayDays admissionDate={patient.admissionDate} /> },
            ]}
            // "Ver dados do prontuario" abre o dialogo de ver+editar (centraliza), no
            // lugar do painel inline read-only + botao "Editar" separado.
            onViewFullData={() => setRecordEditOpen(true)}
          />
        </div>

        {/* ===== CORPO ROLAVEL (unico scroll do painel) ===== */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] pb-[max(1.5rem,env(safe-area-inset-bottom))]">

        {/* ===== ZONA 2: AÇÕES PRIMÁRIAS ===== */}
        {/*
          Acao que aponta para a rota ATUAL nao e renderizada.

          Antes, goPatient() detectava o caso (location.pathname === path) e
          respondia navegando para a propria pagina: a URL trocava, a tela nao
          mudava, e o usuario concluia que travou. Botao que nao faz nada
          visivel e pior que botao ausente.

          A regra vale so para acoes que NAVEGAM. "Emitir documento" e
          "Sinalizar" abrem dialogo e funcionam em qualquer pagina, entao
          ficam sempre.

          Efeito colateral desejado no Hub do Paciente: la os cards ja cobrem
          Historico, e "Abrir Atendimento" apontaria para a propria tela — as
          duas somem sozinhas, sem o hub precisar saber disso.
        */}
        <div className="px-3 py-3 border-b border-border space-y-2">
          {/*
            Sinalizar vem PRIMEIRO: e a acao mais buscada do cockpit.
            Peso visual permanece normal, de proposito — alta, transferencia e
            obito sao irreversiveis ou quase, e transformar isso no botao mais
            chamativo da tela convida ao clique acidental em plantao corrido.
            A posicao entrega o ganho de tempo; o destaque so entregaria risco.
          */}
          <DischargeQuickActions
            patientId={patient.id}
            patientName={patient.name}
            admissionStatus={patient.admissionStatus}
            fallback={goMovimentar}
          />

          {(() => {
            const navActions = [
              { path: "/paciente", label: "Abrir Atendimento", Icon: Stethoscope, primary: true },
              { path: "/historico-paciente", label: "Histórico", Icon: FileText, primary: false },
              { path: "/monitoramento", label: "Monitoramento", Icon: Activity, primary: false },
            ].filter((a) => a.path !== location.pathname);

            const dialogActions = [
              { key: "emitir", label: "Emitir documento", Icon: FileSignature, onClick: () => setDocDialogOpen(true) },
            ];

            const todas = [
              ...navActions.map((a) => ({
                key: a.path,
                label: a.label,
                Icon: a.Icon,
                variant: (a.primary ? "default" : "outline") as "default" | "outline",
                onClick: () => goPatient(a.path),
              })),
              ...dialogActions.map((a) => ({
                key: a.key,
                label: a.label,
                Icon: a.Icon,
                variant: "outline" as const,
                onClick: a.onClick,
              })),
            ];

            // Sem acao nenhuma o container ficaria como um retangulo vazio.
            if (todas.length === 0) return null;

            return (
              <div className="grid grid-cols-2 gap-2">
                {todas.map(({ key, label, Icon, variant, onClick }) => (
                  <Button
                    key={key}
                    size="sm"
                    variant={variant}
                    className={cn(
                      "h-8 text-xs gap-2",
                      // Item impar sozinho na ultima linha ocupa a largura toda,
                      // em vez de deixar meia coluna vazia.
                      todas.length % 2 === 1 && key === todas[todas.length - 1].key && "col-span-2",
                    )}
                    onClick={onClick}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </Button>
                ))}
              </div>
            );
          })()}
        </div>

        {/* ===== ZONA 3: ALERTAS CLÍNICOS ===== */}
        <div className="px-3 py-3 border-b border-border space-y-2">
          {/* Fim do esquema ATB (25/12/2026): mesma regra do card da prescricao, da prescricao em vigor. */}
          <AlertasAtbPaciente itens={prescription?.rawItems} onAbrir={() => goPatient("/prescricao")} />
          {allergies.length > 0 ? (
            <AlertChip
              icon={ShieldAlert}
              tone="danger"
              compact
              label="Alergia"
              value={allergies.slice(0, 2).join(" • ")}
              count={allergies.length > 2 ? `+${allergies.length - 2}` : undefined}
            />
          ) : (
            <AlertChip icon={ShieldAlert} tone="muted" compact label="Sem alergias registradas" />
          )}

          <AlertChip
            icon={AlertTriangle}
            tone={patient.clinicalStatus === "gravissimo" || patient.clinicalStatus === "grave" ? "danger" : "warning"}
            compact
            label="Risco TEV"
            value="Alto • Profilaxia ativa"
          />

          {/* DISPOSITIVOS INVASIVOS — sincronizado com a última evolução (fonte primária) ou fallback legado */}
          {(() => {
            const evoDevices = evolution?.devices || [];
            const hasEvoDevices = evoDevices.length > 0;
            const fallbackDevices = hasEvoDevices ? [] : devices;
            const total = hasEvoDevices ? evoDevices.length : fallbackDevices.length;
            if (total === 0) return null;
            return (
              <div className="rounded-md border border-border/70 bg-muted/30 px-2 py-2">
                <div className="flex items-center gap-2 mb-1">
                  <Activity className="h-3 w-3 text-muted-foreground" />
                  <span className="text-xs font-medium text-foreground">
                    Dispositivos invasivos
                  </span>
                  <span className="text-xs text-muted-foreground">({total})</span>
                </div>
                {hasEvoDevices ? (
                  <ul className="space-y-1">
                    {[...evoDevices]
                      .sort((a, b) => {
                        const da = a.insertedAt ? calcDIH(a.insertedAt) ?? -1 : -1;
                        const db = b.insertedAt ? calcDIH(b.insertedAt) ?? -1 : -1;
                        return db - da;
                      })
                      .map((d, idx) => {
                        const days = d.insertedAt ? calcDIH(d.insertedAt) : null;
                        const tone = deviceAlertTone(days);
                        const catalogHint = DEVICES_CATALOG.find((c) => c.id === d.id)?.hint;
                        let insertedBR = "";
                        try {
                          if (d.insertedAt) {
                            const dt = d.insertedAt.includes("/") ? null : parseISO(d.insertedAt);
                            if (dt && isValid(dt)) insertedBR = format(dt, "dd/MM", { locale: ptBR });
                            else if (d.insertedAt.includes("/")) insertedBR = d.insertedAt.slice(0, 5);
                          }
                        } catch { /* ignore */ }
                        return (
                          <li
                            key={`${d.id}-${idx}`}
                            className="flex items-center justify-between gap-2 text-xs py-1"
                          >
                            <div className="flex flex-col min-w-0 flex-1">
                              <span className="truncate font-medium text-foreground leading-tight">{formatDeviceLabel(d) || "—"}</span>
                              {(catalogHint || insertedBR) && (
                                <span className="text-xs text-muted-foreground truncate leading-tight">
                                  {catalogHint}
                                  {catalogHint && insertedBR ? " · " : ""}
                                  {insertedBR && `inserido ${insertedBR}`}
                                </span>
                              )}
                            </div>
                            {days !== null && (
                              <Badge
                                variant="outline"
                                className={cn(
                                  "h-4 px-1 text-xs font-medium border shrink-0",
                                  tone === "ok" && "bg-released/10 text-released-on-soft border-released/30",
                                  tone === "amber" && "bg-warning/10 text-warning-on-soft border-warning/40",
                                  tone === "red" && "bg-critical/10 text-critical-on-soft border-critical/40",
                                )}
                              >
                                D{days}
                              </Badge>
                            )}
                          </li>
                        );
                      })}
                  </ul>
                ) : (
                  <ul className="space-y-1">
                    {fallbackDevices.map((label, idx) => (
                      <li key={idx} className="text-xs text-foreground truncate">{label}</li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })()}

          {pendencies.length > 0 && (
            <FoldCard
              icon={ClipboardList}
              tone="warning"
              open={!!openCards.pend}
              onToggle={(o) => toggleCard("pend", o)}
              onOpenPage={() => goPatient("/evolucao")}
              title="Pendências"
              summary={
                pendOpenCount > 0
                  ? `${pendOpenCount} em aberto${pendDoneCount > 0 ? ` · ${pendDoneCount} concluída${pendDoneCount > 1 ? "s" : ""}` : ""}`
                  : "Todas concluídas"
              }
            >
              <ul className="space-y-1.5">
                {pendencies.map((raw, i) => {
                  const { done, text } = parsePendency(raw);
                  return (
                    <li key={i} className="flex items-start gap-2 text-xs leading-snug">
                      <Checkbox
                        checked={done}
                        onCheckedChange={(v) => togglePendency(i, v === true)}
                        onClick={(e) => e.stopPropagation()}
                        className="mt-0.5 h-3.5 w-3.5"
                        aria-label={done ? "Reabrir pendência" : "Concluir pendência"}
                      />
                      <span className={cn("preserve-case min-w-0 break-words", done && "line-through text-muted-foreground")}>
                        {text}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </FoldCard>
          )}
        </div>

        {/* ===== ZONA 3.5: PRESCRIÇÃO ATIVA (realtime) ===== */}
        {prescription && (
          <div className="mx-3 mt-2 mb-1">
            <FoldCard
              icon={Pill}
              tone="muted"
              open={!!openCards.presc}
              onToggle={(o) => toggleCard("presc", o)}
              onOpenPage={() => goPatient("/prescricao")}
              title="Prescrição"
              marker={<StatusMarker kind={prescriptionMarkerKind(prescription.status)} />}
            >
              {prescription.lines.length === 0 ? (
                <EmptyMsg>Sem itens ativos.</EmptyMsg>
              ) : (
                <ul className="space-y-1">
                  {prescription.lines.slice(0, 8).map((l, i) => (
                    <li key={i} className="text-xs leading-snug text-foreground/90 preserve-case break-words">{l}</li>
                  ))}
                  {prescription.lines.length > 8 && (
                    <li className="text-xs text-muted-foreground">+{prescription.lines.length - 8} itens</li>
                  )}
                </ul>
              )}
            </FoldCard>
          </div>
        )}

        {/* ===== ZONA 3.6: ÚLTIMA EVOLUÇÃO (realtime) ===== */}
        {evolution && (
          <div className="mx-3 mt-1 mb-1">
            <FoldCard
              icon={Pencil}
              tone="muted"
              open={!!openCards.evo}
              onToggle={(o) => toggleCard("evo", o)}
              onOpenPage={() => goPatient("/evolucao")}
              title="Evolução"
              marker={<StatusMarker kind={evolutionMarkerKind(evolution.status, evolution.validatedAt)} />}
            >
              {lastValidated ? (
                <div className="space-y-1">
                  <p className="text-[11px] text-muted-foreground preserve-case">
                    Última validada{lastValidated.createdByName ? ` • ${lastValidated.createdByName}` : ""}
                    {" • "}
                    {(() => {
                      try {
                        return format(new Date(lastValidated.createdAt), "dd/MM HH:mm", { locale: ptBR });
                      } catch {
                        return "—";
                      }
                    })()}
                  </p>
                  <p className="text-xs leading-snug text-foreground/90 whitespace-pre-line preserve-case break-words max-h-48 overflow-y-auto">
                    {lastValidated.fullText || "Sem texto."}
                  </p>
                </div>
              ) : (
                <EmptyMsg>Nenhuma evolução validada ainda.</EmptyMsg>
              )}
            </FoldCard>
          </div>
        )}

        {/* ===== ZONA 3.7: ÚLTIMOS SINAIS VITAIS (realtime) ===== */}
        {vitals && (
          <button
            onClick={() => goPatient("/monitoramento")}
            className="mx-3 mt-1 mb-1 flex items-start justify-between gap-2 rounded-md border border-border bg-muted/40 hover:bg-muted/70 transition px-3 py-2 text-left"
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <Activity className="h-3.5 w-3.5 text-primary shrink-0 mt-1" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-medium text-foreground">Sinais vitais</span>
                  {vitals.news2Risk && <News2Badge risk={vitals.news2Risk} score={vitals.news2Score} />}
                </div>
                <div className="grid grid-cols-3 gap-x-2 gap-y-0 mt-1 text-xs text-foreground/90 tabular-nums">
                  {vitals.systolicBp != null && vitals.diastolicBp != null && (
                    <span>PA <strong>{vitals.systolicBp}/{vitals.diastolicBp}</strong></span>
                  )}
                  {vitals.heartRate != null && <span>FC <strong>{vitals.heartRate}</strong></span>}
                  {vitals.spo2 != null && <span>SpO₂ <strong>{vitals.spo2}%</strong></span>}
                  {vitals.respiratoryRate != null && <span>FR <strong>{vitals.respiratoryRate}</strong></span>}
                  {vitals.temperature != null && <span>T <strong>{vitals.temperature}°</strong></span>}
                  {vitals.lactate != null && (
                    <span className={cn(Number(vitals.lactate) > 4 && "text-destructive font-medium")}>
                      Lac <strong>{vitals.lactate}</strong>
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground leading-tight mt-1 preserve-case">
                  {vitals.recordedByName ? `${vitals.recordedByName} • ` : ""}
                  {(() => {
                    try {
                      return formatDistanceToNow(new Date(vitals.recordedAt), {
                        addSuffix: true,
                        locale: ptBR,
                      });
                    } catch {
                      return "—";
                    }
                  })()}
                </p>
              </div>
            </div>
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-1" />
          </button>
        )}

        {/* ===== ZONA 3.9: SOLICITAÇÃO NIR (realtime, com tracking + autonomia médica) ===== */}
        {nirRequest && (() => {
          const elapsedMin = Math.max(0, Math.floor((Date.now() - new Date(nirRequest.createdAt).getTime()) / 60000));
          const isPending = nirRequest.status === "pending";
          const trackingTone =
            elapsedMin > 180 ? "bg-destructive/10 text-destructive border-destructive/30" :
            elapsedMin > 120 ? "bg-warning/10 text-warning-on-soft border-warning/30" :
            elapsedMin > 60  ? "bg-warning/10 text-warning-on-soft border-warning/30" :
                               "bg-released/10 text-released-on-soft border-released/30";
          const fmtElapsed = elapsedMin < 60
            ? `${elapsedMin}min`
            : `${Math.floor(elapsedMin / 60)}h${String(elapsedMin % 60).padStart(2, "0")}`;

          const handleApproveBed = async (e: React.MouseEvent) => {
            e.stopPropagation();
            if (approvingBed) return;
            setApprovingBed(true);
            const ok = await approveRequest(nirRequest.id);
            setApprovingBed(false);
            if (ok) toast.success("Leito alocado com autonomia médica");
          };

          return (
            <div className="mx-3 mt-1 mb-1 rounded-md border border-border bg-muted/40">
              <button
                onClick={() => goPatient("/nir")}
                className="w-full flex items-start justify-between gap-2 hover:bg-muted/70 transition px-3 py-2 text-left rounded-t-md"
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <BedDouble className="h-3.5 w-3.5 text-primary shrink-0 mt-1" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-medium text-foreground">Solicitação NIR</span>
                      <NirStatusBadge status={nirRequest.status} />
                      {isPending && (
                        <span className={cn("inline-flex items-center gap-1 px-2 py-1 rounded-md border text-xs font-semibold", trackingTone)}>
                          <ClockIcon className="h-2.5 w-2.5" />
                          {fmtElapsed} aguardando
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-foreground/80 leading-tight mt-1 preserve-case">
                      Setor <strong>{sectorLabelFromCode(nirRequest.requestedSector)}</strong>
                      {nirRequest.requestedBed ? ` • Leito ${nirRequest.requestedBed}` : ""}
                    </p>
                    {nirRequest.status === "rejected" && nirRequest.rejectionReason && (
                      <p className="text-xs text-destructive leading-tight mt-1 preserve-case line-clamp-2">
                        {nirRequest.rejectionReason}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground leading-tight mt-1 preserve-case">
                      {nirRequest.requestingDoctorName ? `${nirRequest.requestingDoctorName} • ` : ""}
                      {(() => {
                        try {
                          return formatDistanceToNow(new Date(nirRequest.createdAt), { addSuffix: true, locale: ptBR });
                        } catch { return "—"; }
                      })()}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-1" />
              </button>
              {/* Autonomia médica — aparece em pending após 30min ou imediatamente se >60min */}
              {isPending && (
                <div className="border-t border-border/60 px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    Autonomia médica
                  </span>
                  <Button
                    size="sm"
                    variant="default"
                    className="h-6 text-xs px-2 gap-1"
                    disabled={approvingBed}
                    onClick={handleApproveBed}
                  >
                    <CheckIcon className="h-3 w-3" />
                    {approvingBed ? "Alocando…" : "Aprovar e alocar leito"}
                  </Button>
                </div>
              )}
            </div>
          );
        })()}

        {/* ===== ZONA 3.10: REQUISIÇÕES ESPECIAIS (realtime) ===== */}
        {specialSummary.total > 0 && (
          <div className="mx-3 mt-1 mb-1">
            <FoldCard
              icon={ClipboardList}
              tone={specialSummary.pending > 0 ? "warning" : "muted"}
              open={!!openCards.spec}
              onToggle={(o) => toggleCard("spec", o)}
              onOpenPage={() => {
                const params = new URLSearchParams({
                  patientId: patient.id,
                  patientName: patient.name,
                  patientBed: patient.bedNumber,
                  patientSector: patient.sector,
                });
                navigate(`/requisicoes?${params.toString()}&especial=apac`);
              }}
              title="Requisições especiais"
              marker={
                specialSummary.pending > 0 ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground shrink-0">
                    <span className="h-1.5 w-1.5 rounded-full bg-warning" />
                    {specialSummary.pending} pendente{specialSummary.pending > 1 ? "s" : ""}
                  </span>
                ) : undefined
              }
              summary={specialSummary.pending > 0 ? undefined : specialCountsText}
            >
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground mb-1.5">
                {specialSummary.hemocomponente > 0 && (
                  <span>Hemo <strong className="text-foreground">{specialSummary.hemocomponente}</strong></span>
                )}
                {specialSummary.sat > 0 && (
                  <span>SAT <strong className="text-foreground">{specialSummary.sat}</strong></span>
                )}
                {specialSummary.apac > 0 && (
                  <span>APAC <strong className="text-foreground">{specialSummary.apac}</strong></span>
                )}
                {specialSummary.cultura > 0 && (
                  <span>Cult. <strong className="text-foreground">{specialSummary.cultura}</strong></span>
                )}
              </div>
              <ul className="space-y-1">
                {specialItems.slice(0, 3).map((it) => (
                  <li key={`${it.kind}-${it.id}`} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 min-w-0">
                      <SpecialKindDot kind={it.kind} />
                      <span className="truncate text-foreground preserve-case">{it.label}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground shrink-0">
                      <span className={cn("h-1.5 w-1.5 rounded-full", it.status === "completed" ? "bg-released" : "bg-warning")} />
                      {it.status === "completed" ? "Concluída" : "Pendente"}
                    </span>
                  </li>
                ))}
                {specialSummary.total > 3 && (
                  <li className="text-xs text-muted-foreground">+ {specialSummary.total - 3} requisições</li>
                )}
              </ul>
            </FoldCard>
          </div>
        )}

        {/* ===== ZONA 3.8: ROUND MULTIPROFISSIONAL (realtime) ===== */}
        {round ? (
          <div className="mx-3 mt-1 mb-1 flex items-stretch gap-1 rounded-md border border-border bg-muted/40 hover:bg-muted/70 transition overflow-hidden">
            <button
              onClick={() => goPatient("/round")}
              className="flex items-start justify-between gap-2 px-3 py-2 text-left flex-1 min-w-0"
            >
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <Users className="h-3.5 w-3.5 text-primary shrink-0 mt-1" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-medium text-foreground">Round multiprofissional</span>
                    <span className="inline-flex items-center gap-1 rounded-md px-2 py-0 text-xs font-medium bg-primary/10 text-primary">
                      {formatDate(round.roundDate)}
                    </span>
                  </div>
                  <p className="text-xs text-foreground/80 leading-tight mt-1 tabular-nums">
                    {round.responsesCount} {round.responsesCount === 1 ? "resposta" : "respostas"} • {round.goalsCount} {round.goalsCount === 1 ? "meta" : "metas"}
                  </p>
                  <p className="text-xs text-muted-foreground leading-tight mt-1">
                    {(() => {
                      try {
                        return `Atualizado ${formatDistanceToNow(new Date(round.updatedAt), { addSuffix: true, locale: ptBR })}`;
                      } catch { return "—"; }
                    })()}
                  </p>
                </div>
              </div>
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-1" />
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setRoundPrintOpen(true); }}
              title="Imprimir round (em branco ou preenchido)"
              className="px-2 border-l border-border hover:bg-primary/10 text-primary transition flex items-center justify-center"
            >
              <Printer className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setRoundPrintOpen(true)}
            className="mx-3 mt-1 mb-1 flex items-center gap-2 rounded-md border border-dashed border-border bg-muted/20 hover:bg-muted/50 transition px-3 py-2 text-left w-[calc(100%-1.5rem)]"
          >
            <Printer className="h-3.5 w-3.5 text-primary shrink-0" />
            <span className="text-xs font-medium text-foreground">Imprimir folha do Round</span>
            <span className="text-xs text-muted-foreground ml-auto">em branco</span>
          </button>
        )}

        {roundPrintOpen && (
          <PatientRoundPrintDialog
            open={roundPrintOpen}
            onOpenChange={setRoundPrintOpen}
            patientId={patient.id}
            patientName={patient.name}
            patientSector={sector}
            patientBed={patient.bedNumber}
            patientAge={registry?.age || patient.age}
          />
        )}

        <Tabs defaultValue="resumo" className="flex flex-col">
          <TabsList className="mx-2 sm:mx-3 mt-2 grid grid-cols-4 h-9 sm:h-8 p-1 shrink-0">
            <TabsTrigger value="resumo" className="text-xs h-8 sm:h-7 px-1">Resumo</TabsTrigger>
            <TabsTrigger value="exames" className="text-xs h-8 sm:h-7 px-1">Exames</TabsTrigger>
            <TabsTrigger value="condutas" className="text-xs h-8 sm:h-7 px-1">Condutas</TabsTrigger>
            <TabsTrigger value="trajeto" className="text-xs h-8 sm:h-7 px-1">Trajeto</TabsTrigger>
          </TabsList>

          <div className="mt-1 pb-3">
            {/* ABA RESUMO: diagnósticos + antecedentes. "Responsável médico" retirado por ora: nao ha fonte
                confiavel e central do medico responsavel; reintroduzir quando houver. */}
            <TabsContent value="resumo" className="px-3 sm:px-3 pb-3 space-y-3 mt-2 data-[state=inactive]:hidden">
              <CockpitSection icon={Stethoscope} title="Diagnósticos" count={diagnoses.length}>
                <ItemList items={diagnoses} emptyMsg="Sem diagnósticos registrados." />
              </CockpitSection>
              <CockpitSection icon={FileText} title="Antecedentes" count={medHistory.length}>
                <ItemList items={medHistory} emptyMsg="Nenhum antecedente registrado." />
              </CockpitSection>
            </TabsContent>

            {/* ABA EXAMES: realtime + relevantes + dispositivos */}
            <TabsContent value="exames" className="px-3 sm:px-3 pb-3 space-y-3 mt-2 data-[state=inactive]:hidden">
              <CockpitSection icon={TestTubes} title="Atividade em tempo real">
                <div className="grid grid-cols-2 gap-2 mb-2">
                  <PendingStat label="Exames pendentes" value={pendingSummary.pendingExams} tone="warning" />
                  <PendingStat label="Exames concluídos" value={pendingSummary.completedExams} tone="success" />
                  <PendingStat label="Culturas pendentes" value={pendingSummary.pendingCultures} tone="warning" />
                  <PendingStat label="Culturas positivas" value={pendingSummary.positiveCultures} tone="danger" />
                </div>
                {pendingItems.length === 0 ? (
                  <EmptyMsg>Nenhum exame ou cultura registrado.</EmptyMsg>
                ) : (
                  <ul className="space-y-1">
                    {pendingItems.slice(0, 5).map((it) => (
                      <li
                        key={`${it.kind}-${it.id}`}
                        className="flex items-center justify-between gap-2 text-xs py-1 border-b border-border/50 last:border-0"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {it.kind === "culture" ? (
                            <ShieldAlert className={cn("h-3 w-3 shrink-0", it.critical ? "text-destructive" : "text-muted-foreground")} />
                          ) : (
                            <TestTubes className="h-3 w-3 shrink-0 text-muted-foreground" />
                          )}
                          <span className="truncate preserve-case">{it.label}</span>
                        </div>
                        <span className={cn(
                          "text-xs uppercase font-medium px-1 rounded-md shrink-0",
                          it.status === "completed" && "text-released-on-soft",
                          it.status === "pending" && "text-warning",
                          it.critical && "text-destructive",
                        )}>
                          {it.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CockpitSection>
              <CockpitSection icon={TestTubes} title={examsFromEvolution ? "Exames complementares (evolução de rotina)" : "Exames relevantes (admissão)"} count={exams.length}>
                <ItemList items={exams} emptyMsg="Sem exames destacados." />
              </CockpitSection>
              {/* Dispositivos invasivos foi promovido p/ a zona de alertas (após Risco TEV). */}
              {evolution && evolution.culturesHtml && (
                <CockpitSection icon={FlaskConical} title="Culturas (evolução de rotina)" count={0}>
                  {evolution.culturesFrom && (evolution.culturesFrom.createdByName || evolution.culturesFrom.at) && (
                    <p className="text-xs text-muted-foreground mb-2 preserve-case">
                      {(() => {
                        const from = evolution.culturesFrom!;
                        try {
                          const dt = from.at ? parseISO(from.at) : null;
                          if (dt && isValid(dt)) {
                            return `Registrado em ${format(dt, "dd/MM 'às' HH:mm", { locale: ptBR })}${from.createdByName ? ` · ${from.createdByName}` : ""}`;
                          }
                        } catch { /* ignore */ }
                        return from.createdByName ? `Por ${from.createdByName}` : "";
                      })()}
                    </p>
                  )}
                  <div
                    className="text-xs leading-snug text-foreground/90 prose-sm max-w-none [&_p]:my-1 [&_strong]:font-medium"
                    dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(evolution.culturesHtml) }}
                  />
                </CockpitSection>
              )}
            </TabsContent>

            {/* ABA CONDUTAS: condutas do dia + pendências */}
            <TabsContent value="condutas" className="px-3 sm:px-3 pb-3 space-y-3 mt-2 data-[state=inactive]:hidden">
              <CockpitSection icon={Heart} title="Condutas do dia" count={conducts.length}>
                <ItemList items={conducts} emptyMsg="Nenhuma conduta lançada." />
              </CockpitSection>
              <CockpitSection icon={ClipboardList} title="Pendências" count={pendencies.length}>
                <ItemList items={pendencies} emptyMsg="Sem pendências." />
              </CockpitSection>
            </TabsContent>

            {/* ABA TRAJETO: previsão de alta + movimentações realtime */}
            <TabsContent value="trajeto" className="px-3 sm:px-3 pb-3 space-y-3 mt-2 data-[state=inactive]:hidden">
              <CockpitSection icon={TrendingUp} title="Previsão de alta">
                <div className="text-xs text-foreground preserve-case">
                  {patient.utiDischargePrediction && patient.utiDischargePrediction.length > 0
                    ? patient.utiDischargePrediction.map(formatDateBR).join(" • ")
                    : <EmptyMsg>Sem previsão definida.</EmptyMsg>}
                </div>
              </CockpitSection>

              <CockpitSection icon={Route} title="Movimentações" count={movements.length}>
                {movements.length === 0 ? (
                  <EmptyMsg>Nenhuma movimentação registrada.</EmptyMsg>
                ) : (
                  <ul className="space-y-2">
                    {movements.slice(0, 5).map((m) => {
                      const origin = [m.patientSector, m.patientBed].filter(Boolean).join(" · ");
                      const released = m.releaseStatus === "released";
                      return (
                        <li key={m.id} className="text-xs border-b border-border/40 last:border-0 pb-2 last:pb-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-foreground uppercase tracking-wide text-xs">
                              {m.movementType.replace(/_/g, " ")}
                            </span>
                            {/* Suspensao nao aguarda liberacao de leito — nao exibe
                                pendente/liberado; marca como "suspensa". */}
                            {m.isSuspension ? (
                              <span className="text-xs uppercase font-medium px-1 rounded-md text-critical-on-soft">
                                suspensa
                              </span>
                            ) : (
                              <span className={cn(
                                "text-xs uppercase font-medium px-1 rounded-md",
                                released ? "text-released-on-soft" : "text-warning",
                              )}>
                                {released ? "liberado" : "pendente"}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 text-muted-foreground preserve-case mt-1">
                            <span className="truncate">{origin || "—"}</span>
                            {m.destination && (
                              <>
                                <ArrowRight className="h-2.5 w-2.5 shrink-0" />
                                <span className="truncate text-foreground">{m.destination}</span>
                              </>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground mt-1">
                            {(() => {
                              try {
                                return formatDistanceToNow(new Date(m.createdAt), { addSuffix: true, locale: ptBR });
                              } catch { return "—"; }
                            })()}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CockpitSection>

              <DischargeQuickActions patientId={patient.id} patientName={patient.name} admissionStatus={patient.admissionStatus} fallback={goMovimentar} />
            </TabsContent>
          </div>
        </Tabs>
        </div>{/* /corpo rolavel */}
        </div>
      </aside>
      <MedicalDocumentDialog
        open={docDialogOpen}
        onOpenChange={setDocDialogOpen}
        patientId={patient.id}
        patientName={patient.name}
        patientBed={patient.bedNumber}
        patientSector={patient.sector}
        onOpenCvc={() => setCvcChecklistOpen(true)}
      />
      <MedicalRecordEditDialog
        open={recordEditOpen}
        onOpenChange={setRecordEditOpen}
        patientId={patient.id}
        patientName={patient.name}
      />
      {/* Receituário ambulatorial */}
      <Dialog open={receituarioOpen} onOpenChange={setReceituarioOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm flex items-center gap-2">
              <ScrollText className="h-4 w-4" />
              Receituário Ambulatorial
            </DialogTitle>
          </DialogHeader>

          {/* Histórico — todos os receituários já emitidos para este paciente
              (ambulatorial, alta, simples e controle especial), com opção de
              reimprimir. Antes disso não existia nenhum jeito de consultar o
              que já tinha sido preenchido. */}
          {receituarios.length > 0 && (
            <div className="rounded-lg border border-border/60 bg-muted/20 p-3 space-y-2">
              <p className="text-xs font-medium text-muted-foreground px-1">
                Histórico ({receituarios.length})
              </p>
              <div className="max-h-32 overflow-y-auto space-y-1">
                {receituarios.map((r) => {
                  const itemCount = Array.isArray(r.items) ? r.items.length : 0;
                  const typeLabel = RECEITUARIO_TYPE_LABEL[r.type] || "Receituário";
                  return (
                    <div
                      key={r.id}
                      className="flex items-center gap-2 px-2 py-2 rounded-md bg-background/80 border border-border/40 text-xs"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-foreground/90 truncate">
                          {typeLabel}
                          {itemCount > 0 && <span className="text-muted-foreground font-normal"> · {itemCount} {itemCount === 1 ? "item" : "itens"}</span>}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {r.created_at ? format(new Date(r.created_at), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR }) : ""}
                          {r.signed_by_name ? ` · ${r.signed_by_name}` : ""}
                        </p>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 shrink-0"
                        title="Reimprimir"
                        onClick={() => printReceituario(r, currentHospital?.name)}
                      >
                        <Printer className="h-3 w-3" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {patient?.name && (
            <ReceituarioForm
              type="ambulatorial"
              patientName={patient.name}
              patientId={patient.id}
              patientBed={patient.bedNumber}
              patientSector={patient.sector}
              onSave={async (data) => {
                const id = await saveReceituario(data);
                if (id) setReceituarioOpen(false);
                return !!id;
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <CVCChecklistDialog
        open={cvcChecklistOpen}
        onOpenChange={setCvcChecklistOpen}
        patientId={patient.id}
        patientName={patient.name}
        patientBed={patient.bedNumber}
        patientSector={patient.sector}
      />
    </TooltipProvider>
  );
}

/* ===== Subcomponentes ===== */

function DischargeQuickActions({ patientId, patientName, admissionStatus, fallback }: { patientId: string; patientName: string; admissionStatus?: string; fallback: () => void }) {
  // Painel e textos vem de SignalingStatusPanel — a MESMA fonte que o dialogo
  // de movimentacao usa. Antes so o cockpit sabia explicar o que uma
  // sinalizacao ativa significa, e o dialogo contava outra historia sobre o
  // mesmo paciente.
  const status = useSignalingStatus(patientId, patientName, admissionStatus);

  if (status.kind) {
    return (
      <SignalingStatusPanel
        status={status}
        patientId={patientId}
        patientName={patientName}
        density="compact"
        onChangeDestination={status.kind === "transfer" ? fallback : undefined}
      />
    );
  }

  return (
    <Button
      size="sm"
      variant="outline"
      onClick={fallback}
      title="Sinalizar movimentação interna, transferência, alta ou óbito"
      className={cn(
        "group w-full h-9 text-xs font-medium gap-2",
        // Destaque MODERADO: e a acao mais buscada do cockpit, mas alta,
        // transferencia e obito sao irreversiveis ou quase. Realce de borda e
        // fundo sutil, sem virar botao primario cheio — chamar demais a
        // atencao convidaria ao clique acidental em plantao corrido.
        "border-primary/40 text-foreground",
        "hover:bg-primary/5 hover:border-primary hover:shadow-sm",
        "transition-all duration-200",
      )}
    >
      <ArrowLeftRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
      Movimentações ou Desfechos
    </Button>
  );
}


function SpecialKindDot({ kind }: { kind: "hemocomponente" | "sat" | "apac" | "cultura" }) {
  const map: Record<string, string> = {
    hemocomponente: "bg-critical",
    sat: "bg-warning",
    apac: "bg-primary",
    cultura: "bg-released",
  };
  return <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", map[kind])} />;
}

/**
 * Faixa "Atencao neste paciente" com os antimicrobianos no fim do esquema.
 * Recalcula a cada 5 min (a situacao muda na virada do dia clinico, 05h) e a
 * cada mudanca da prescricao (realtime do useActivePrescription).
 */
function AlertasAtbPaciente({ itens, onAbrir }: { itens: unknown[] | undefined; onAbrir: () => void }) {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setAgora(new Date()), 5 * 60_000);
    return () => clearInterval(id);
  }, []);
  const alertas = useMemo(() => alertasEsquemaAtb(itens, agora), [itens, agora]);
  if (!alertas.length) return null;
  const critico = alertas.some((a) => a.nivel === "critico");
  return (
    <button
      type="button"
      onClick={onAbrir}
      title="Abrir a prescrição"
      role={critico ? "alert" : undefined}
      className={cn(
        "w-full text-left rounded-md border px-2 py-2 transition-colors",
        critico ? "border-critical/60 bg-critical/10 hover:bg-critical/15 border-l-[4px] border-l-critical" : "border-warning/50 bg-warning/10 hover:bg-warning/15",
      )}
    >
      <div className={cn("flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide", critico ? "text-critical-on-soft" : "text-warning-on-soft")}>
        <AlertTriangle className={cn("h-3.5 w-3.5 shrink-0", critico && "animate-pulse")} />
        Atenção neste paciente · antimicrobianos
      </div>
      <ul className="mt-1 space-y-0.5">
        {alertas.map((a, i) => (
          <li key={`${a.nome}-${i}`} className={cn("flex items-start gap-1.5 text-xs", a.nivel === "critico" ? "text-critical-on-soft font-semibold" : "text-warning-on-soft")}>
            <span aria-hidden className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", a.nivel === "critico" ? "bg-critical" : "bg-warning")} />
            <span><b>{a.nome}</b> — {a.texto}</span>
          </li>
        ))}
      </ul>
    </button>
  );
}

interface AlertChipProps {
  icon: React.ComponentType<{ className?: string }>;
  tone: "danger" | "warning" | "success" | "muted";
  label: string;
  value?: string;
  count?: string;
  /** Linha única: rótulo e valor lado a lado. */
  compact?: boolean;
}

function AlertChip({ icon: Icon, tone, label, value, count, compact }: AlertChipProps) {
  const toneStyles = {
    danger: { wrap: "border-l-destructive/70", icon: "text-destructive", count: "text-destructive" },
    warning: { wrap: "border-l-warning/70", icon: "text-warning", count: "text-warning" },
    success: { wrap: "border-l-emerald-500/70", icon: "text-released-on-soft", count: "text-released-on-soft" },
    muted: { wrap: "border-l-border", icon: "text-muted-foreground", count: "text-muted-foreground" },
  }[tone];

  if (compact) {
    return (
      <div
        title={value ? `${label}: ${value}` : label}
        className={cn(
          "flex items-center gap-2 px-3 py-1.5 rounded-md border border-border/60 bg-muted/30 border-l-2",
          toneStyles.wrap,
        )}
      >
        <Icon className={cn("h-3.5 w-3.5 shrink-0", toneStyles.icon)} />
        <span className="text-xs font-medium text-foreground shrink-0">{label}</span>
        {value && <span className="text-xs text-muted-foreground truncate preserve-case min-w-0">{value}</span>}
        {count && <span className={cn("text-xs font-semibold shrink-0 ml-auto", toneStyles.count)}>{count}</span>}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex items-start gap-2 px-3 py-2 rounded-md border border-border/60 bg-muted/30 border-l-2",
        toneStyles.wrap,
      )}
    >
      <Icon className={cn("h-3.5 w-3.5 mt-1 shrink-0", toneStyles.icon)} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium leading-tight text-foreground">{label}</span>
          {count && <span className={cn("text-xs font-semibold", toneStyles.count)}>{count}</span>}
        </div>
        {value && (
          <p className="text-xs leading-snug text-muted-foreground truncate preserve-case mt-1">{value}</p>
        )}
      </div>
    </div>
  );
}

interface FoldCardProps {
  icon: React.ComponentType<{ className?: string }>;
  tone: "warning" | "muted";
  title: string;
  summary?: string;
  marker?: React.ReactNode;
  open: boolean;
  /** open=true/false: expandir/recolher. */
  onToggle: (open: boolean) => void;
  /** Chamado no clique do cabeçalho com o card já aberto. */
  onOpenPage: () => void;
  children: React.ReactNode;
}

/** Card dobrável: compacto por padrão; 1º clique expande, 2º clique abre a página. */
function FoldCard({ icon: Icon, tone, title, summary, marker, open, onToggle, onOpenPage, children }: FoldCardProps) {
  return (
    <div
      className={cn(
        "rounded-md border border-border/60 bg-muted/30 border-l-2",
        tone === "warning" ? "border-l-warning/70" : "border-l-border",
      )}
    >
      <div className="flex items-center gap-2 px-3 py-1.5">
        <button
          type="button"
          onClick={() => (open ? onOpenPage() : onToggle(true))}
          title={open ? `Abrir ${title}` : `Expandir ${title}`}
          className="flex flex-1 min-w-0 items-center gap-2 text-left"
        >
          <Icon className={cn("h-3.5 w-3.5 shrink-0", tone === "warning" ? "text-warning" : "text-primary")} />
          <span className="text-xs font-medium text-foreground shrink-0">{title}</span>
          {marker}
          {summary && <span className="text-xs text-muted-foreground truncate preserve-case min-w-0">{summary}</span>}
        </button>
        {open ? (
          <button
            type="button"
            onClick={() => onToggle(false)}
            aria-label={`Recolher ${title}`}
            className="shrink-0 text-muted-foreground hover:text-foreground"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        )}
      </div>
      {open && <div className="px-3 pb-2 pt-0.5 border-t border-border/40">{children}</div>}
    </div>
  );
}

type MarkerKind = "validated" | "pending" | "suspended";

/** Marcador discreto de status (bolinha + rótulo): só Validada / Pendente (Suspensa é caso clínico distinto). */
function StatusMarker({ kind }: { kind: MarkerKind }) {
  const cfg = {
    validated: { label: "Validada", dot: "bg-released" },
    pending: { label: "Pendente", dot: "bg-warning" },
    suspended: { label: "Suspensa", dot: "bg-destructive" },
  }[kind];
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground shrink-0">
      <span className={cn("h-1.5 w-1.5 rounded-full", cfg.dot)} />
      {cfg.label}
    </span>
  );
}

const prescriptionMarkerKind = (status: string): MarkerKind =>
  status === "validated" || status === "signed" || status === "finalized"
    ? "validated"
    : status === "suspended"
      ? "suspended"
      : "pending";

const evolutionMarkerKind = (status: string, validatedAt: string | null): MarkerKind =>
  status === "suspended" ? "suspended" : validatedAt || status === "validated" ? "validated" : "pending";

interface CockpitSectionProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  count?: number;
  children: React.ReactNode;
}

function CockpitSection({ icon: Icon, title, count, children }: CockpitSectionProps) {
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2 text-xs font-medium text-foreground">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
        <span>{title}</span>
        {count !== undefined && count > 0 && (
          <Badge variant="secondary" className="h-4 px-2 text-xs font-medium">
            {count}
          </Badge>
        )}
      </div>
      <div className="pl-1">{children}</div>
    </section>
  );
}

function ItemList({ items, emptyMsg }: { items: string[]; emptyMsg: string }) {
  if (items.length === 0) return <EmptyMsg>{emptyMsg}</EmptyMsg>;
  return (
    <ul className="space-y-2">
      {items.map((item, i) => (
        <li key={i} className="text-xs text-foreground leading-snug flex gap-2">
          <ChevronRight className="h-3 w-3 mt-1 text-muted-foreground shrink-0" />
          <span className="preserve-case">{item}</span>
        </li>
      ))}
    </ul>
  );
}

function EmptyMsg({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-muted-foreground italic preserve-case">{children}</p>;
}

function News2Badge({ risk, score }: { risk: string; score: number | null }) {
  const cfg =
    risk === "high"
      ? { label: `NEWS2 ${score ?? "?"}`, className: "bg-destructive/15 text-destructive" }
      : risk === "medium"
        ? { label: `NEWS2 ${score ?? "?"}`, className: "bg-warning/15 text-warning" }
        : { label: `NEWS2 ${score ?? "?"}`, className: "bg-released/10 text-released-on-soft" };
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0 text-xs font-medium", cfg.className)}>
      {cfg.label}
    </span>
  );
}

function NirStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; className: string }> = {
    pending: { label: "Pendente", className: "bg-warning/15 text-warning" },
    discussing: { label: "Em discussão", className: "bg-primary/10 text-primary" },
    approved: { label: "Aprovada", className: "bg-released/10 text-released-on-soft" },
    rejected: { label: "Rejeitada", className: "bg-destructive/10 text-destructive" },
  };
  const cfg = map[status] || map.pending;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0 text-xs font-medium", cfg.className)}>
      {cfg.label}
    </span>
  );
}

function PendingStat({ label, value, tone }: { label: string; value: number; tone: "warning" | "success" | "danger" }) {
  const toneClasses = {
    warning: "bg-warning/10 text-warning border-warning/20",
    success: "bg-released/10 text-released-on-soft border-released/20",
    danger: "bg-destructive/10 text-destructive border-destructive/20",
  }[tone];
  return (
    <div className={cn("rounded-md border px-2 py-1 flex items-center justify-between gap-1", toneClasses)}>
      <span className="text-xs font-medium leading-tight uppercase tracking-tight">{label}</span>
      <span className="text-sm font-semibold tabular-nums">{value}</span>
    </div>
  );
}

/* ===== Identity rows ===== */

function IdRow({ label, value, mono }: { label: string; value?: string | null; mono?: boolean }) {
  const display = value || "—";
  const handleCopy = () => {
    if (!value) return;
    navigator.clipboard.writeText(value).then(
      () => toast.success(`${label} copiado`),
      () => toast.error("Não foi possível copiar"),
    );
  };
  return (
    <div className="flex items-center justify-between gap-2 text-xs group">
      <span className="text-muted-foreground uppercase tracking-wide text-xs font-medium">
        {label}
      </span>
      <div className="flex items-center gap-1 min-w-0">
        <span
          className={cn(
            "text-foreground font-medium truncate",
            mono && "font-mono",
            !value && "text-muted-foreground italic font-normal",
          )}
          title={display}
        >
          {display}
        </span>
        {value && (
          <button
            type="button"
            onClick={handleCopy}
            className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground"
            aria-label={`Copiar ${label}`}
          >
            <Copy className="h-2.5 w-2.5" />
          </button>
        )}
      </div>
    </div>
  );
}

function FullIdRow({ label, value, mono }: { label: string; value?: string | null; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-2 text-xs preserve-case">
      <span className="text-muted-foreground shrink-0">{label}:</span>
      <span
        className={cn(
          "text-foreground text-right truncate",
          mono && "font-mono",
          !value && "text-muted-foreground italic",
        )}
        title={value || ""}
      >
        {value || "—"}
      </span>
    </div>
  );
}
