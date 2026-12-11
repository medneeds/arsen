import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MedicalResponsibility, MedicalResponsibilityType } from "@/types/patient";
import { X, UsersRound, Check, Search, UserCheck, CalendarClock, Moon, Siren, Stethoscope } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";

const HOSPITAL_SPECIALTIES = [
  "Cardiologia",
  "Cirurgia Geral",
  "Cirurgia Torácica",
  "Cirurgia Vascular",
  "Clínica Médica",
  "Endocrinologia",
  "Gastroenterologia",
  "Geriatria",
  "Ginecologia e Obstetrícia",
  "Hematologia",
  "Infectologia",
  "Medicina Intensiva / UTI",
  "Nefrologia",
  "Neurocirugia",
  "Neurologia",
  "Oncologia",
  "Ortopedia e Traumatologia",
  "Pediatria",
  "Pneumologia",
  "Psiquiatria",
  "Reumatologia",
  "Urologia",
];

interface MedicalResponsibilityDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentResponsibility?: MedicalResponsibility;
  onSave: (responsibility: MedicalResponsibility) => void;
  sectorColor: string;
}

export const MedicalResponsibilityDialog = ({
  open,
  onOpenChange,
  currentResponsibility,
  onSave,
  sectorColor,
}: MedicalResponsibilityDialogProps) => {
  const [type, setType] = useState<MedicalResponsibilityType>(
    currentResponsibility?.type || null
  );

  const [responsibleDoctorId, setResponsibleDoctorId] = useState<string | undefined>(
    currentResponsibility?.responsibleDoctorId
  );
  const [responsibleDoctorName, setResponsibleDoctorName] = useState<string>(
    currentResponsibility?.responsibleDoctorName || ""
  );
  const [responsibleDoctorCrm, setResponsibleDoctorCrm] = useState<string | undefined>(
    currentResponsibility?.responsibleDoctorCrm
  );
  const [selectedSpecialties, setSelectedSpecialties] = useState<string[]>(
    currentResponsibility?.specialties || []
  );
  const [doctorQuery, setDoctorQuery] = useState("");
  const [doctorResults, setDoctorResults] = useState<Array<{ id: string; full_name: string; crm?: string | null }>>([]);
  const [searching, setSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);

  useEffect(() => {
    if (open) {
      setType(currentResponsibility?.type || null);
      setResponsibleDoctorId(currentResponsibility?.responsibleDoctorId);
      setResponsibleDoctorName(currentResponsibility?.responsibleDoctorName || "");
      setResponsibleDoctorCrm(currentResponsibility?.responsibleDoctorCrm);
      setSelectedSpecialties(currentResponsibility?.specialties || []);
    }
  }, [open, currentResponsibility]);

  useEffect(() => {
    if (!doctorQuery || doctorQuery.length < 2) {
      setDoctorResults([]);
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      setSearching(true);
      // A RLS de `profissionais` so libera a propria linha para medico comum,
      // entao o select direto devolvia apenas o proprio usuario. A funcao
      // `diretorio_profissionais` (SECURITY DEFINER) devolve so nome/conselho
      // dos ativos do mesmo hospital, sem CPF/telefone/e-mail.
      type Diretorio = { id: string; nome: string; numero_conselho: string | null };
      const rpc = supabase.rpc.bind(supabase) as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{ data: Diretorio[] | null; error: { message: string } | null }>;
      const { data, error } = await rpc("diretorio_profissionais", {
        _termo: doctorQuery,
        _papel: "medico",
      });
      if (cancelled) return;
      if (error) console.error("[MedicalResponsibilityDialog] busca de medico falhou:", error.message);
      const mapped = (data || []).slice(0, 10).map((p) => ({
        id: p.id,
        full_name: p.nome,
        crm: p.numero_conselho ?? null,
      }));
      setDoctorResults(mapped);
      setSearching(false);
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [doctorQuery]);

  const selectDoctor = (d: { id: string; full_name: string; crm?: string | null }) => {
    setResponsibleDoctorId(d.id);
    setResponsibleDoctorName(d.full_name);
    setResponsibleDoctorCrm(d.crm || undefined);
    setDoctorQuery("");
    setShowResults(false);
  };

  const clearDoctor = () => {
    setResponsibleDoctorId(undefined);
    setResponsibleDoctorName("");
    setResponsibleDoctorCrm(undefined);
  };

  const toggleSpecialty = (sp: string) => {
    setSelectedSpecialties(prev =>
      prev.includes(sp) ? prev.filter(s => s !== sp) : [...prev, sp]
    );
  };

  const handleSave = () => {
    onSave({
      type,
      responsibleDoctorId,
      responsibleDoctorName: responsibleDoctorName || undefined,
      responsibleDoctorCrm,
      specialties: selectedSpecialties.length > 0 ? selectedSpecialties : undefined,
    });
    onOpenChange(false);
  };

  const handleClear = () => {
    setType(null);
    clearDoctor();
    setSelectedSpecialties([]);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto bg-background border-2 backdrop-blur-xl">
        <DialogHeader>
          <DialogTitle className="text-xl flex items-center gap-2" style={{ color: sectorColor }}>
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center backdrop-blur-sm"
              style={{ backgroundColor: `${sectorColor}20` }}
            >
              <UsersRound className="h-5 w-5" style={{ color: sectorColor }} />
            </div>
            Especialidades Envolvidas
          </DialogTitle>
          <DialogDescription className="300">
            Configure o médico responsável, tipo de acompanhamento e especialidades envolvidas
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Médico responsável */}
          <div className="space-y-2 p-3 rounded-lg border-2 border-dashed bg-muted/30">
            <Label className="text-sm font-medium flex items-center gap-2">
              <UserCheck className="h-4 w-4" style={{ color: sectorColor }} />
              Médico Responsável
            </Label>
            {responsibleDoctorName ? (
              <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-background border">
                <div className="flex flex-col min-w-0">
                  <span className="text-sm font-medium uppercase tracking-wider truncate">{responsibleDoctorName}</span>
                  {responsibleDoctorCrm && (
                    <span className="text-xs text-muted-foreground">CRM {responsibleDoctorCrm}</span>
                  )}
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={clearDoctor} className="h-7 px-2 text-xs">
                  <X className="h-3.5 w-3.5 mr-1" /> Trocar
                </Button>
              </div>
            ) : (
              <div className="relative">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={doctorQuery}
                    onChange={(e) => { setDoctorQuery(e.target.value); setShowResults(true); }}
                    onFocus={() => setShowResults(true)}
                    placeholder="Buscar médico (nome) — mínimo 2 caracteres"
                    className="pl-8 h-9 text-xs"
                  />
                </div>
                {showResults && doctorQuery.length >= 2 && (
                  <div className="absolute z-50 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-lg border bg-popover shadow-md">
                    {searching && (
                      <div className="px-3 py-2 text-xs text-muted-foreground">Buscando…</div>
                    )}
                    {!searching && doctorResults.length === 0 && (
                      <div className="px-3 py-2 text-xs text-muted-foreground">Nenhum médico encontrado</div>
                    )}
                    {!searching && doctorResults.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => selectDoctor(d)}
                        className="w-full text-left px-3 py-2 hover:bg-accent border-b last:border-b-0"
                      >
                        <div className="text-xs font-medium uppercase tracking-wider">{d.full_name}</div>
                        {d.crm && <div className="text-xs text-muted-foreground">CRM {d.crm}</div>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <p className="text-xs text-muted-foreground italic">
              Por padrão, é o médico que admitiu. Use a busca para redefinir para o rotineiro do setor.
            </p>
          </div>

          {/* Tipo de acompanhamento */}
          <div className="space-y-3">
            <Label className="text-sm font-medium text-foreground">Tipo de Acompanhamento</Label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {([
                { key: null,              label: 'Nenhum',          sub: '',                  Icon: X },
                { key: 'rotineiro',       label: 'Rotineiro',       sub: 'Diarista do setor', Icon: CalendarClock },
                { key: 'plantonista',     label: 'Plantonista',     sub: 'Plantão fechado',   Icon: Moon },
                { key: 'intercorrencista', label: 'Intercorrencista', sub: 'Sob demanda',      Icon: Siren },
              ] as Array<{ key: MedicalResponsibilityType; label: string; sub: string; Icon: any }>).map(({ key, label, sub, Icon }) => {
                const selected = type === key;
                return (
                  <button
                    key={String(key)}
                    type="button"
                    onClick={() => setType(key)}
                    className={cn(
                      "flex flex-col items-center gap-2 p-3 rounded-lg border-2 transition-all hover:shadow-md animate-fade-in",
                      selected && 'shadow-md',
                      !selected && 'border-border bg-white'
                    )}
                    style={{
                      borderColor: selected && key !== null ? sectorColor : undefined,
                      backgroundColor: selected && key !== null ? `${sectorColor}20` : undefined,
                    }}
                  >
                    <div
                      className="flex items-center justify-center w-10 h-10 rounded-full transition-transform hover:scale-110"
                      style={{ backgroundColor: key === null ? undefined : `${sectorColor}25` }}
                    >
                      <Icon className="h-5 w-5" style={{ color: key === null ? undefined : sectorColor }} />
                    </div>
                    <div className="flex flex-col items-center gap-1">
                      <span className="font-medium text-xs">{label}</span>
                      {sub && (
                        <span className="text-xs text-muted-foreground text-center leading-tight">{sub}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Especialidades envolvidas */}
          <div className="space-y-3 p-3 rounded-lg border-2 border-dashed bg-muted/30">
            <Label className="text-sm font-medium flex items-center gap-2">
              <Stethoscope className="h-4 w-4" style={{ color: sectorColor }} />
              Especialidades Envolvidas
              {selectedSpecialties.length > 0 && (
                <Badge variant="secondary" className="ml-1 text-xs">
                  {selectedSpecialties.length}
                </Badge>
              )}
            </Label>

            {selectedSpecialties.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {selectedSpecialties.map(sp => (
                  <Badge
                    key={sp}
                    variant="outline"
                    className="text-xs cursor-pointer hover:bg-destructive/10 hover:border-destructive/40 hover:text-destructive transition-colors"
                    style={{ borderColor: `${sectorColor}60`, color: sectorColor }}
                    onClick={() => toggleSpecialty(sp)}
                  >
                    {sp}
                    <X className="h-2.5 w-2.5 ml-1" />
                  </Badge>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {HOSPITAL_SPECIALTIES.filter(sp => !selectedSpecialties.includes(sp)).map(sp => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => toggleSpecialty(sp)}
                  className="text-xs px-2 py-1 rounded-md border border-border bg-background hover:border-current hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
                >
                  + {sp}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground italic">
              Selecione todas as especialidades acompanhando este paciente.
            </p>
          </div>
        </div>

        <div className="flex justify-between gap-3 pt-2">
          <Button
            variant="outline"
            onClick={handleClear}
            className="gap-2 hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30 transition-all"
          >
            <X className="h-4 w-4" />
            Limpar
          </Button>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="hover:bg-accent transition-all"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleSave}
              className="gap-2 shadow-sm hover:shadow-md transition-all text-white"
              style={{ backgroundColor: sectorColor }}
            >
              <Check className="h-4 w-4" />
              Salvar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
