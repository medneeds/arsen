import { pruneStaleDonePendencies } from "@/lib/pendencyMarker";
import { useState, useEffect } from "react";
import { resolveSectorCode } from "@/config/sectorCoverage";
import { MainLayout } from "@/components/MainLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { ClinicalNavTabs } from "@/components/ClinicalNavTabs";
import { BreadcrumbBar } from "@/components/BreadcrumbBar";
import {
  AlertTriangle,
  BedDouble,
  Clock,
  Activity,
  RefreshCw,
  Search,
  Stethoscope,
  ArrowRight,
  ChevronDown,
  Eye,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatAge } from "@/lib/patientAge";
import { useHospital } from "@/contexts/HospitalContext";
import { useNavigate } from "react-router-dom";
import { useDepartment } from "@/contexts/DepartmentContext";
import { useAuth } from "@/contexts/AuthContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { motion, AnimatePresence } from "framer-motion";
import { safeSetItem } from "@/lib/safeStorage";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

// Emergency sectors config
const EMERGENCY_SECTORS = [
  { key: "sala_vermelha", label: "Sala Vermelha", color: "bg-critical", description: "Estabilização" },
  { key: "sala_laranja", label: "Sala Laranja", color: "bg-warning", description: "Observação clínica completa" },
  // D1 (03/12/2026): os setores da urgencia que existem no banco. UE Vertical
  // esta fora do escopo e UE Horizontal e agrupamento, nao setor com leitos.
  { key: "internacao_ue", label: "Posto de Internação", color: "bg-primary", description: "Internação da urgência" },
];

// Sectors with full clinical logic (like UTI)
const FULL_LOGIC_SECTORS = ["sala_laranja"];

interface EmergencyPatient {
  id: string;
  name: string;
  bed_number: string;
  sector: string;
  age?: string;
  diagnoses?: string;
  medical_history?: string;
  relevant_exams?: string;
  pendencies?: string;
  schedule?: string;
  admission_date?: string;
  admission_history?: string;
  clinical_status?: string;
  medical_record?: string;
  is_vacant?: boolean;
}

function EmergencyHeader({ activeSector, onSectorChange, onRefresh, isRefreshing }: {
  activeSector: string;
  onSectorChange: (s: string) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
}) {
  const { state } = useSidebar();
  const isMobile = useIsMobile();
  const sectorConfig = EMERGENCY_SECTORS.find(s => s.key === activeSector);

  return (
    <header
      className="border-b border-white/10 bg-gradient-to-r from-[#1a0a0a] via-[#2d1515] to-[#3a1c1c] backdrop-blur-xl fixed top-0 right-0 z-50 shadow-md transition-[left] duration-200 ease-linear"
      style={{
        left: isMobile ? 0 : (state === "collapsed" ? "var(--sidebar-width-icon)" : "var(--sidebar-width)"),
      }}
    >
      <div className="absolute inset-x-0 bottom-0 h-px bg-transparent" />
      <div className="container mx-auto px-2 sm:px-4 py-2 sm:py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <SidebarTrigger className="flex-shrink-0 text-white hover:text-white hover:bg-white/25 border-white/30 hover:border-white/50 transition-all duration-200" />
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <span className="text-xs sm:text-sm font-semibold text-white/90 whitespace-nowrap">Emergência</span>
              <span className="text-white/30 text-xs">/</span>
              <Select value={activeSector} onValueChange={onSectorChange}>
                <SelectTrigger className="h-7 w-auto gap-1 bg-white/10 border-white/20 text-xs text-white font-medium px-3 focus:ring-0 focus:ring-offset-0 hover:bg-white/20 transition-colors [&>svg]:h-3 [&>svg]:w-3 [&>svg]:text-white/60 rounded-md">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EMERGENCY_SECTORS.map(s => (
                    <SelectItem key={s.key} value={s.key} className="text-xs font-medium">{s.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-white/30 text-xs">/</span>
              <ClinicalNavTabs variant="dark" />
            </div>
          </div>
          <Button
            variant="outline"
            size="icon"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="h-8 w-8 bg-white/10 border-white/20 text-white hover:bg-white/20 hover:text-white hover:border-white/40 transition-all"
          >
            <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} />
          </Button>
        </div>
      </div>
    </header>
  );
}

// ── Simplified Patient Card (Sala Vermelha, UE Vertical, UE Horizontal) ──
function SimplifiedPatientCard({ patient, onView, onAdmit, onEvolve }: { patient: EmergencyPatient; onView: () => void; onAdmit?: () => void; onEvolve?: () => void }) {
  const diagnoses = patient.diagnoses?.split("\n").filter(Boolean) || [];
  const pendencies = patient.pendencies?.split("\n").filter(Boolean) || [];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="border border-border rounded-lg bg-card hover:shadow-md transition-all duration-200"
    >
      <div className="p-3 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs font-semibold px-2 py-1 bg-primary/10 text-primary border-primary/30">
              {patient.bed_number}
            </Badge>
            <span className="patient-id text-xs font-medium text-foreground truncate max-w-[180px]">
              {patient.is_vacant ? "— Vago —" : patient.name}
            </span>
          </div>
          {!patient.is_vacant && (
            <div className="flex items-center gap-1">
              {patient.age && <span className="text-xs text-muted-foreground">{patient.age}a</span>}
              {onAdmit && (
                <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={onAdmit}>Admitir</Button>
              )}
              {onEvolve && (
                <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={onEvolve}>Evoluir</Button>
              )}
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={onView}>
                <Eye className="h-3 w-3" />
              </Button>
            </div>
          )}
        </div>

        {!patient.is_vacant && (
          <>
            {diagnoses.length > 0 && (
              <div>
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Diagnósticos</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {diagnoses.slice(0, 3).map((d, i) => (
                    <Badge key={i} variant="secondary" className="text-xs py-0 px-2 font-normal">{d}</Badge>
                  ))}
                </div>
              </div>
            )}

            {patient.clinical_status && (
              <Badge
                className={cn("text-xs py-0 px-2", {
                  "bg-critical/20 text-critical-on-soft border-critical/30": patient.clinical_status === "gravissimo" || patient.clinical_status === "grave",
                  "bg-warning/20 text-warning-on-soft border-warning/30": patient.clinical_status === "grave_estavel" || patient.clinical_status === "potencialmente_grave",
                  "bg-released/20 text-released-on-soft border-released/30": patient.clinical_status === "regular",
                  "bg-primary/20 text-foreground border-border/30": patient.clinical_status === "paliativado",
                })}
                variant="outline"
              >
                {patient.clinical_status === "gravissimo" ? "Gravíssimo" :
                 patient.clinical_status === "grave" ? "Grave" :
                 patient.clinical_status === "grave_estavel" ? "Grave/Estável" :
                 patient.clinical_status === "potencialmente_grave" ? "Pot. Grave" :
                 patient.clinical_status === "regular" ? "Regular" : "Paliativado"}
              </Badge>
            )}

            {pendencies.length > 0 && (
              <div>
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Pendências</span>
                <ul className="mt-1 space-y-1">
                  {pendencies.slice(0, 2).map((p, i) => (
                    <li key={i} className="text-xs text-foreground flex items-start gap-1">
                      <ArrowRight className="h-2.5 w-2.5 mt-1 text-primary flex-shrink-0" />
                      <span className="line-clamp-1">{p}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {patient.admission_date && (
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="h-2.5 w-2.5" />
                {formatDistanceToNow(new Date(patient.admission_date), { locale: ptBR, addSuffix: true })}
              </div>
            )}
          </>
        )}
      </div>
    </motion.div>
  );
}

// ── Full Patient Card (Obs. Laranja — same detail level as UTI/UCI) ──
function FullPatientCard({ patient, onView, onAdmit, onEvolve }: { patient: EmergencyPatient; onView: () => void; onAdmit?: () => void; onEvolve?: () => void }) {
  const diagnoses = patient.diagnoses?.split("\n").filter(Boolean) || [];
  const history = patient.medical_history?.split("\n").filter(Boolean) || [];
  const exams = patient.relevant_exams?.split("\n").filter(Boolean) || [];
  const pendencies = patient.pendencies?.split("\n").filter(Boolean) || [];
  const schedule = patient.schedule?.split("\n").filter(Boolean) || [];
  const [isOpen, setIsOpen] = useState(true);

  if (patient.is_vacant) {
    return (
      <div className="border border-dashed border-border/50 rounded-lg bg-muted/20 p-3 flex items-center justify-center min-h-[60px]">
        <div className="flex items-center gap-2">
          <BedDouble className="h-4 w-4 text-muted-foreground/50" />
          <span className="text-xs text-muted-foreground/60 font-medium">{patient.bed_number} — Vago</span>
        </div>
      </div>
    );
  }

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="border border-border rounded-lg bg-card hover:shadow-md transition-all duration-200"
      >
        <CollapsibleTrigger className="w-full">
          <div className="p-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-xs font-semibold px-2 py-1 bg-warning/10 text-warning-on-soft border-warning/30">
                {patient.bed_number}
              </Badge>
              <span className="patient-id text-xs font-medium text-foreground">{patient.name}</span>
              {patient.age && <span className="text-xs text-muted-foreground">({patient.age}a)</span>}
              {patient.clinical_status && (
                <Badge
                  className={cn("text-xs py-0 px-2", {
                    "bg-critical/20 text-critical-on-soft": patient.clinical_status === "gravissimo" || patient.clinical_status === "grave",
                    "bg-warning/20 text-warning-on-soft": patient.clinical_status === "grave_estavel",
                    "bg-released/20 text-released-on-soft": patient.clinical_status === "regular",
                  })}
                  variant="outline"
                >
                  {patient.clinical_status === "gravissimo" ? "Gravíssimo" :
                   patient.clinical_status === "grave" ? "Grave" :
                   patient.clinical_status === "grave_estavel" ? "Grave/Estável" :
                   patient.clinical_status === "potencialmente_grave" ? "Pot. Grave" :
                   patient.clinical_status === "regular" ? "Regular" : "Paliativado"}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-1">
              {onAdmit && (
                <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={(e) => { e.stopPropagation(); onAdmit(); }}>Admitir</Button>
              )}
              {onEvolve && (
                <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={(e) => { e.stopPropagation(); onEvolve(); }}>Evoluir</Button>
              )}
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => { e.stopPropagation(); onView(); }}>
                <Eye className="h-3 w-3" />
              </Button>
              <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
            </div>
          </div>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="px-3 pb-3 space-y-2 border-t border-border/50 pt-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Diagnoses */}
              {diagnoses.length > 0 && (
                <div>
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Hipóteses / Diagnósticos</span>
                  <ul className="mt-1 space-y-1">
                    {diagnoses.map((d, i) => (
                      <li key={i} className="text-xs text-foreground flex items-start gap-1">
                        <Stethoscope className="h-2.5 w-2.5 mt-1 text-primary flex-shrink-0" />
                        {d}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {/* History */}
              {history.length > 0 && (
                <div>
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Antecedentes</span>
                  <ul className="mt-1 space-y-1">
                    {history.map((h, i) => (
                      <li key={i} className="text-xs text-foreground">{h}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Exams */}
              {exams.length > 0 && (
                <div>
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Exames Relevantes</span>
                  <ul className="mt-1 space-y-1">
                    {exams.map((e, i) => (
                      <li key={i} className="text-xs text-foreground">{e}</li>
                    ))}
                  </ul>
                </div>
              )}
              {/* Pendencies */}
              {pendencies.length > 0 && (
                <div>
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Pendências</span>
                  <ul className="mt-1 space-y-1">
                    {pendencies.map((p, i) => (
                      <li key={i} className="text-xs text-foreground flex items-start gap-1">
                        <AlertTriangle className="h-2.5 w-2.5 mt-1 text-warning flex-shrink-0" />
                        {p}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            {/* Schedule */}
            {schedule.length > 0 && (
              <div>
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Programações</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {schedule.map((s, i) => (
                    <Badge key={i} variant="outline" className="text-xs py-0 px-2 font-normal">{s}</Badge>
                  ))}
                </div>
              </div>
            )}
            {patient.admission_date && (
              <div className="flex items-center gap-1 text-xs text-muted-foreground pt-1">
                <Clock className="h-2.5 w-2.5" />
                Admitido {formatDistanceToNow(new Date(patient.admission_date), { locale: ptBR, addSuffix: true })}
              </div>
            )}
          </div>
        </CollapsibleContent>
      </motion.div>
    </Collapsible>
  );
}

// ── Patient Detail Dialog ──
function PatientDetailDialog({ patient, open, onClose }: { patient: EmergencyPatient | null; open: boolean; onClose: () => void }) {
  if (!patient) return null;
  const diagnoses = patient.diagnoses?.split("\n").filter(Boolean) || [];
  const history = patient.medical_history?.split("\n").filter(Boolean) || [];
  const exams = patient.relevant_exams?.split("\n").filter(Boolean) || [];
  const pendencies = patient.pendencies?.split("\n").filter(Boolean) || [];

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="patient-id flex items-center gap-2 text-sm">
            <Badge variant="outline" className="text-xs">{patient.bed_number}</Badge>
            {patient.name}
            {patient.age && <span className="preserve-case text-muted-foreground font-normal">({patient.age}a)</span>}
          </DialogTitle>
        </DialogHeader>
        <ScrollArea className="max-h-[60vh]">
          <div className="space-y-4 pr-2">
            {patient.admission_history && (
              <div>
                <Label className="text-xs font-medium">História da Admissão</Label>
                <p className="text-xs text-muted-foreground mt-1">{patient.admission_history}</p>
              </div>
            )}
            {diagnoses.length > 0 && (
              <div>
                <Label className="text-xs font-medium">Diagnósticos</Label>
                <ul className="mt-1 space-y-1">
                  {diagnoses.map((d, i) => <li key={i} className="text-xs">{d}</li>)}
                </ul>
              </div>
            )}
            {history.length > 0 && (
              <div>
                <Label className="text-xs font-medium">Antecedentes</Label>
                <ul className="mt-1 space-y-1">
                  {history.map((h, i) => <li key={i} className="text-xs">{h}</li>)}
                </ul>
              </div>
            )}
            {exams.length > 0 && (
              <div>
                <Label className="text-xs font-medium">Exames Relevantes</Label>
                <ul className="mt-1 space-y-1">
                  {exams.map((e, i) => <li key={i} className="text-xs">{e}</li>)}
                </ul>
              </div>
            )}
            {pendencies.length > 0 && (
              <div>
                <Label className="text-xs font-medium">Pendências</Label>
                <ul className="mt-1 space-y-1">
                  {pendencies.map((p, i) => <li key={i} className="text-xs">{p}</li>)}
                </ul>
              </div>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Page ──
export default function EmergenciaSectorPage() {
  const { currentHospital, currentState } = useHospital();
  const { currentDepartment } = useDepartment();
  const navigate = useNavigate();
  const { user, role } = useAuth();
  // D1: enfermeiro e NIR veem a lista; Admitir/Evoluir abrem documentos medicos.
  const semAtoMedico = ["enfermeiro", "tecnico", "nir", "regulador"].includes(role ?? "");
  const isMobile = useIsMobile();

  const [activeSector, setActiveSector] = useState<string>(() => {
    const stored = localStorage.getItem("selected_emergency_sector");
    return stored && EMERGENCY_SECTORS.some(s => s.key === stored) ? stored : "sala_vermelha";
  });
  const [patients, setPatients] = useState<EmergencyPatient[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<EmergencyPatient | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [search, setSearch] = useState("");

  const isFullLogic = FULL_LOGIC_SECTORS.includes(activeSector);
  const sectorConfig = EMERGENCY_SECTORS.find(s => s.key === activeSector);

  const handleSectorChange = (sector: string) => {
    setActiveSector(sector);
    safeSetItem("selected_emergency_sector", sector);
  };

  const fetchPatients = async () => {
    if (!currentHospital || !currentState) return;
    try {
      // MIGRAÇÃO (Wave3): patients (mega-tabela leito+paciente) morta. A lista é
      // montada de leitos do setor (setores.tipo == activeSector) + a internação
      // ATIVA (data_alta IS NULL) de cada leito + pacientes. Escopo por hospital
      // via setores→alas.hospital_id. DEGRADADOS (sem coluna no schema novo):
      //   - filtro `department` (URGÊNCIA…) removido — setores.tipo já escopa o setor.
      //   - `display_order` inexistente → ordenação por número do leito.
      //   - admission_history / clinical_status → sem coluna (omitidos).
      //   - idade ao vivo agora vem de pacientes.data_nascimento (registry morto).
      const { data, error } = await supabase
        .from("leitos")
        .select(`
          id, numero, status,
          setor:setores!inner(tipo, nome, ala:alas!inner(hospital_id)),
          internacoes(
            id, status, data_entrada, data_alta,
            hipotese_diagnostica, historia_clinica, exames_relevantes, pendencias, agenda,
            paciente:pacientes(nome_completo, nome_social, data_nascimento, prontuario)
          )
        `)
        .eq("setor.ala.hospital_id", currentHospital.id);

      if (error) throw error;

      const rows = ((data as any[]) || []).filter((l: any) => resolveSectorCode(l.setor?.nome) === activeSector);
      const mapped: EmergencyPatient[] = rows.map((l: any) => {
        const internacoes = Array.isArray(l.internacoes) ? l.internacoes : [];
        const active = internacoes.find((i: any) => !i.data_alta) || null;
        if (!active) {
          return { id: l.id, name: "", bed_number: l.numero, sector: activeSector, is_vacant: true };
        }
        const pac = active.paciente || {};
        return {
          id: active.id,
          name: pac.nome_social || pac.nome_completo || "",
          bed_number: l.numero,
          sector: activeSector,
          age: formatAge(pac.data_nascimento) || undefined,
          diagnoses: active.hipotese_diagnostica || "",
          medical_history: active.historia_clinica || "",
          relevant_exams: active.exames_relevantes || "",
          // Concluidas em dia anterior somem (regra do dia seguinte, ver pendencyMarker).
          pendencies: pruneStaleDonePendencies((active.pendencias || "").split("\n").filter(Boolean)).join("\n"),
          schedule: active.agenda || "",
          admission_date: active.data_entrada || undefined,
          medical_record: pac.prontuario || undefined,
          is_vacant: false,
        };
      });
      // MIGRAÇÃO: sem display_order no schema novo → ordena por número do leito.
      mapped.sort((a, b) => a.bed_number.localeCompare(b.bed_number, undefined, { numeric: true }));
      setPatients(mapped);
    } catch (err) {
      console.error("Error fetching emergency patients:", err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    setIsLoading(true);
    fetchPatients();
  }, [activeSector, currentHospital, currentState]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    fetchPatients();
  };

  const handleViewPatient = (patient: EmergencyPatient) => {
    setSelectedPatient(patient);
    setDetailOpen(true);
  };

  // Atalhos "Admitir"/"Evoluir" a partir do card da emergencia — mesmo contrato
  // de navegacao das demais telas (searchParams com patientSector = CODIGO do
  // setor + state{patient}). patient.id = internacao_id quando ocupado.
  const openModule = (modulo: "admissao" | "evolucao", patient: EmergencyPatient) => {
    if (patient.is_vacant) return;
    const params = new URLSearchParams({
      patientId: patient.id,
      patientName: patient.name,
      patientBed: patient.bed_number,
      patientSector: patient.sector,
    });
    if (patient.age) params.set("patientAge", String(patient.age));
    navigate(`/${modulo}?${params.toString()}`, {
      state: {
        patient: {
          id: patient.id,
          name: patient.name,
          bed: patient.bed_number,
          sector: patient.sector,
          age: patient.age,
          department: currentDepartment || undefined,
        },
      },
    });
  };

  const filteredPatients = search
    ? patients.filter(p =>
        p.name?.toLowerCase().includes(search.toLowerCase()) ||
        p.bed_number?.toLowerCase().includes(search.toLowerCase()) ||
        p.diagnoses?.toLowerCase().includes(search.toLowerCase())
      )
    : patients;

  const occupied = filteredPatients.filter(p => !p.is_vacant && p.name?.trim()).length;
  const total = filteredPatients.length;
  const vacant = total - occupied;

  return (
    <MainLayout>
      <main className="container mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
        <BreadcrumbBar
          variant="institutional"
          actions={
            <>
              <Select value={activeSector} onValueChange={handleSectorChange}>
                <SelectTrigger className="h-8 w-auto gap-1 text-xs font-medium border-destructive/30 bg-destructive/5 text-destructive hover:bg-destructive/10 [&>svg]:h-3 [&>svg]:w-3">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EMERGENCY_SECTORS.map(s => (
                    <SelectItem key={s.key} value={s.key} className="text-xs font-medium">{s.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="icon"
                onClick={handleRefresh}
                disabled={isRefreshing}
                className="h-8 w-8"
              >
                <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} />
              </Button>
            </>
          }
        />
        <AnimatePresence mode="wait">
          {isLoading ? (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center justify-center h-[60vh]">
              <div className="flex flex-col items-center gap-3">
                <Activity className="h-8 w-8 text-primary animate-pulse" />
                <p className="text-sm text-muted-foreground">Carregando setor...</p>
              </div>
            </motion.div>
          ) : (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
              {/* KPI Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                <Card className="bg-card/80">
                  <CardContent className="p-3">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Setor Ativo</p>
                    <p className="text-lg font-semibold text-foreground mt-1">{sectorConfig?.label}</p>
                    <p className="text-xs text-muted-foreground">{sectorConfig?.description}</p>
                  </CardContent>
                </Card>
                <Card className="bg-card/80">
                  <CardContent className="p-3">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Ocupação</p>
                    <p className="text-2xl font-semibold text-foreground mt-1">{total > 0 ? Math.round((occupied / total) * 100) : 0}%</p>
                    <p className="text-xs text-muted-foreground">{occupied}/{total} leitos</p>
                  </CardContent>
                </Card>
                <Card className="bg-card/80">
                  <CardContent className="p-3">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Ocupados</p>
                    <p className="text-2xl font-semibold text-primary mt-1">{occupied}</p>
                  </CardContent>
                </Card>
                <Card className="bg-card/80">
                  <CardContent className="p-3">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Vagos</p>
                    <p className="text-2xl font-semibold text-released-on-soft mt-1">{vacant}</p>
                  </CardContent>
                </Card>
              </div>

              {/* Search */}
              <div className="relative mb-4 max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Buscar paciente, leito, diagnóstico..."
                  className="pl-8 h-9 text-xs"
                />
              </div>

              {/* Patient Grid */}
              {filteredPatients.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                  <BedDouble className="h-12 w-12 text-muted-foreground/30 mb-3" />
                  <h3 className="text-sm font-medium text-muted-foreground">Nenhum paciente neste setor</h3>
                  <p className="text-xs text-muted-foreground/60 mt-1">
                    Pacientes serão exibidos aqui quando forem admitidos em {sectorConfig?.label}
                  </p>
                </div>
              ) : isFullLogic ? (
                // Full clinical cards for Obs. Laranja
                <div className="space-y-3">
                  {filteredPatients.map(patient => (
                    <FullPatientCard key={patient.id} patient={patient} onView={() => handleViewPatient(patient)} onAdmit={semAtoMedico ? undefined : () => openModule("admissao", patient)} onEvolve={semAtoMedico ? undefined : () => openModule("evolucao", patient)} />
                  ))}
                </div>
              ) : (
                // Simplified grid for Sala Vermelha, UE Vertical/Horizontal
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {filteredPatients.map(patient => (
                    <SimplifiedPatientCard key={patient.id} patient={patient} onView={() => handleViewPatient(patient)} onAdmit={semAtoMedico ? undefined : () => openModule("admissao", patient)} onEvolve={semAtoMedico ? undefined : () => openModule("evolucao", patient)} />
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <PatientDetailDialog patient={selectedPatient} open={detailOpen} onClose={() => setDetailOpen(false)} />
    </MainLayout>
  );
}
