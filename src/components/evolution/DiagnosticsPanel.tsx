import { useState, useEffect } from "react";
import { CalendarClock, HeartHandshake, ShieldAlert, Plus, X, Check, RotateCcw, CalendarIcon, Hospital, Activity, Stethoscope, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CidSearchInput } from "@/components/CidSearchInput";
import { cn } from "@/lib/utils";
import { format, parseISO, isValid as isValidDate } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ItemListEditor } from "@/components/ItemListEditor";
import { hasActivePrecaution } from "@/lib/internacaoDiagnosticContext";

export interface DiagnosticsPanelProps {
  cidPrimary?: string;
  cidSecondary?: string[];
  onCidPrimaryChange?: (value: string) => void;
  onCidSecondaryChange?: (values: string[]) => void;

  /** ISO yyyy-MM-dd (preferido). Strings legadas livres ainda são tratadas. */
  utiDischargePrediction?: string;
  onUtiDischargePredictionChange?: (value: string) => void;

  hospitalDischargePrediction?: string;
  onHospitalDischargePredictionChange?: (value: string) => void;

  isPalliative?: boolean;
  onPalliativeChange?: (value: boolean) => void;

  isolationPrecautions?: string;
  onIsolationChange?: (value: string) => void;


  /** Texto livre de hipóteses diagnósticas (uma por linha). Sincroniza com o painel clínico. */
  diagnosticHypotheses?: string | string[];
  onDiagnosticHypothesesChange?: (value: string | string[]) => void;
  /** Antecedentes clínicos — novo campo por itens */
  antecedentes?: string[];
  onAntecedentesChange?: (items: string[]) => void;

  /** Quando true, exibe também o calendário de alta da UTI (setores UTI/UCI). */
  showUtiPrediction?: boolean;
  /**
   * Rotulo da alta do SETOR ("Alta da UTI 2", "Alta do setor (Neuro 01)").
   * Quando informado, o campo aparece em TODOS os setores (decisao 11/12/2026:
   * sempre alta do setor + alta hospitalar), alinhado com a caixa da validacao.
   */
  sectorPredictionLabel?: string;

  /** Pré-disposição: callback para limpar todos os campos (replicação anterior). */
  onClearAll?: () => void;
  /** Indica que o conteúdo veio replicado de uma evolução anterior. */
  replicated?: boolean;

  /** Modo de render — permite segmentar o painel em seções separadas (igual a
   *  admissao): "all" (tudo, padrao), "main" (CID + previsao + paliativo +
   *  isolamento, sem hipoteses/antecedentes), "hypotheses" (so hipoteses),
   *  "antecedentes" (so antecedentes). */
  render?: "all" | "main" | "hypotheses" | "antecedentes";

  className?: string;
}

const PRECAUTION_PRESETS = [
  "Contato",
  "Gotículas",
  "Aerossóis",
  "Contato + Gotículas",
  "Contato + Aerossóis",
  "Reverso (Imunossuprimido)",
];

const QUICK_DATE_OFFSETS = [
  { label: "Hoje", offset: 0 },
  { label: "+1d", offset: 1 },
  { label: "+2d", offset: 2 },
  { label: "+3d", offset: 3 },
  { label: "+7d", offset: 7 },
];

/* ---------- Helpers ---------- */
const toDateOrNull = (value: string): Date | null => {
  if (!value) return null;
  // ISO yyyy-MM-dd
  const iso = parseISO(value);
  if (isValidDate(iso)) return iso;
  // dd/MM/yyyy fallback
  const m = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) {
    const [_, d, mo, y] = m;
    const dt = new Date(Number(y), Number(mo) - 1, Number(d));
    if (isValidDate(dt)) return dt;
  }
  return null;
};

const toIso = (d: Date | undefined | null): string => {
  if (!d || !isValidDate(d)) return "";
  return format(d, "yyyy-MM-dd");
};

const formatDisplay = (value: string): string => {
  const d = toDateOrNull(value);
  if (d) return format(d, "dd/MM/yyyy", { locale: ptBR });
  return value || "";
};

/** Retorna true se a data estiver dentro das próximas 24 horas (hoje ou amanhã). */
const isWithin24h = (value: string): boolean => {
  const d = toDateOrNull(value);
  if (!d) return false;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrowEnd = new Date(todayStart);
  tomorrowEnd.setDate(tomorrowEnd.getDate() + 2); // até o fim de amanhã
  return d >= todayStart && d < tomorrowEnd;
};

export function DiagnosticsPanel({
  cidPrimary,
  cidSecondary = [],
  onCidPrimaryChange,
  onCidSecondaryChange,
  utiDischargePrediction,
  onUtiDischargePredictionChange,
  hospitalDischargePrediction,
  onHospitalDischargePredictionChange,
  isPalliative,
  onPalliativeChange,
  isolationPrecautions,
  onIsolationChange,
  diagnosticHypotheses = "",
  onDiagnosticHypothesesChange,
  antecedentes = [],
  onAntecedentesChange,
  showUtiPrediction = false,
  sectorPredictionLabel,
  onClearAll,
  replicated = false,
  render = "all",
  className,
}: DiagnosticsPanelProps) {
  // Estado local para resposta imediata ao usuário (evita lag de propagação prop→pai→filho)
  const [localIsolation, setLocalIsolation] = useState(isolationPrecautions);

  // Sincroniza quando o valor externo muda (ex: outro usuário ou realtime)
  useEffect(() => {
    setLocalIsolation(isolationPrecautions);
  }, [isolationPrecautions]);

  const handleIsolationChange = (value: string) => {
    setLocalIsolation(value);
    onIsolationChange(value);
  };

  // "Sem precaução" registra ausencia: nao vira selo nem destaque de isolamento.
  const hasIsolation = hasActivePrecaution(isolationPrecautions);
  const hasAnyPrediction = !!(utiDischargePrediction?.trim() || hospitalDischargePrediction?.trim());
  const [predictionEnabled, setPredictionEnabled] = useState<boolean>(hasAnyPrediction);

  // Sync switch state when async data loads — useState only runs once at mount,
  // so if data arrives after mount (empty → non-empty), we need to re-enable.
  useEffect(() => {
    if (utiDischargePrediction?.trim() || hospitalDischargePrediction?.trim()) {
      setPredictionEnabled(true);
    }
  }, [utiDischargePrediction, hospitalDischargePrediction]);

  const handleTogglePrediction = (on: boolean) => {
    setPredictionEnabled(on);
    if (!on) {
      // Clear both predictions when turning off
      if (utiDischargePrediction) onUtiDischargePredictionChange("");
      if (hospitalDischargePrediction) onHospitalDischargePredictionChange("");
    }
  };

  // Blocos extraidos para reuso entre o modo "all" e os modos segmentados.
  const hypothesesBlock = onDiagnosticHypothesesChange ? (() => {
    const hypoItems: string[] = Array.isArray(diagnosticHypotheses)
      ? diagnosticHypotheses as string[]
      : (diagnosticHypotheses as string).split("\n").filter(Boolean);
    return (
      <div className="rounded-md border border-border/60 bg-background/40 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-xs uppercase tracking-wide text-muted-foreground font-medium flex items-center gap-2">
            <Stethoscope className="h-3 w-3" />
            Hipóteses / Diagnósticos
            <span className="text-xs normal-case tracking-normal text-muted-foreground/60">(prioridade = ordem)</span>
          </Label>
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-foreground px-2 py-1 text-xs font-medium">
            <Lock className="h-2.5 w-2.5" />
            Sincroniza com o painel
          </span>
        </div>
        <ItemListEditor
          items={hypoItems.length > 0 ? hypoItems : [""]}
          onChange={(arr) => onDiagnosticHypothesesChange(arr)}
          placeholder="Ex: Sepse de foco pulmonar..."
          addLabel="+ Hipótese"
          numbered
          numberColor="text-primary"
          showReorder
        />
        <p className="text-xs text-muted-foreground leading-tight">
          O item no topo é a hipótese principal. A ordem define prioridade no painel clínico.
        </p>
      </div>
    );
  })() : null;

  const antecedentesBlock = onAntecedentesChange ? (
    <div className="rounded-md border border-border/60 bg-background/40 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs uppercase tracking-wide text-muted-foreground font-medium flex items-center gap-2">
          <Stethoscope className="h-3 w-3 text-muted-foreground" />
          Antecedentes Clínicos
        </Label>
        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-foreground px-2 py-1 text-xs font-medium">
          <Lock className="h-2.5 w-2.5" />
          Sincroniza com o painel
        </span>
      </div>
      <ItemListEditor
        items={antecedentes.length > 0 ? antecedentes : [""]}
        onChange={onAntecedentesChange}
        placeholder="Ex: HAS, DM2, Tabagismo..."
        addLabel="+ Antecedente"
        showReorder={false}
        numberColor="text-foreground"
      />
    </div>
  ) : null;

  // Modos segmentados: renderizam apenas o bloco pedido (mesmo markup/estado).
  if (render === "hypotheses") {
    return <section className={cn("space-y-3", className)}>{hypothesesBlock}</section>;
  }
  if (render === "antecedentes") {
    return <section className={cn("space-y-3", className)}>{antecedentesBlock}</section>;
  }

  return (
    <section className={cn("space-y-3", className)}>
      {/* Replicated banner */}
      {replicated && onClearAll && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-border/30 bg-primary/5 px-3 py-2">
          <div className="flex items-center gap-2 text-xs text-foreground">
            <RotateCcw className="h-3 w-3" />
            <span className="font-medium">Diagnósticos replicados da evolução anterior</span>
            <span className="text-foreground/70">— revise e ajuste</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 text-xs gap-1 text-foreground hover:text-foreground hover:bg-primary/10"
            onClick={onClearAll}
          >
            <X className="h-3 w-3" /> Limpar
          </Button>
        </div>
      )}

      {/* Status badges */}
      {(isPalliative || hasIsolation) && (
        <div className="flex items-center gap-2 flex-wrap">
          {isPalliative && (
            <Badge className="h-5 text-xs gap-1 bg-primary/15 text-foreground border border-border/30">
              <HeartHandshake className="h-3 w-3" />
              Paliativo
            </Badge>
          )}
          {hasIsolation && (
            <Badge className="h-5 text-xs gap-1 bg-warning/15 text-warning-on-soft border border-warning/30">
              <ShieldAlert className="h-3 w-3" />
              {isolationPrecautions}
            </Badge>
          )}
        </div>
      )}

      {/* CID chips line */}
      <div className="space-y-1">
        <Label className="text-xs uppercase tracking-wide text-muted-foreground font-medium">
          CID-10
        </Label>
        <div className="flex items-center gap-2 flex-wrap">
          <CidChip
            label="P"
            value={cidPrimary}
            onChange={onCidPrimaryChange}
            tone="primary"
            placeholder="Primário"
          />
          {cidSecondary.map((cid, idx) => (
            <CidChip
              key={`${cid}-${idx}`}
              value={cid}
              onChange={(v) => {
                if (!onCidSecondaryChange) return;
                const next = [...cidSecondary];
                if (!v) next.splice(idx, 1);
                else next[idx] = v;
                onCidSecondaryChange(next);
              }}
              tone="muted"
            />
          ))}
          {onCidSecondaryChange && cidSecondary.length < 5 && (
            <CidChip
              tone="ghost"
              icon={<Plus className="h-3 w-3" />}
              placeholder="+ Secundário"
              onChange={(v) => {
                if (v) onCidSecondaryChange([...cidSecondary, v]);
              }}
            />
          )}
        </div>

        {/* Descritivo dos CIDs selecionados — campos bem visiveis (read-only).
            Os chips acima sao compactos/truncados; aqui o codigo E a descricao
            completa aparecem por extenso, para conferencia rapida. */}
        {(!!cidPrimary || cidSecondary.some(Boolean)) && (
          <div className="mt-2 space-y-1 rounded-md border border-border/50 bg-muted/30 p-2.5">
            {cidPrimary && (() => {
              const { code, desc } = parseCidValue(cidPrimary);
              return (
                <div className="flex items-start gap-2 text-xs leading-snug">
                  <span className="mt-0.5 inline-flex h-4 shrink-0 items-center rounded bg-primary/15 px-1.5 font-semibold uppercase tracking-wide text-primary">
                    Primário
                  </span>
                  <span className="min-w-0 text-foreground">
                    <span className="font-mono font-semibold">{code}</span>
                    {desc && <span className="text-muted-foreground"> — {desc}</span>}
                  </span>
                </div>
              );
            })()}
            {cidSecondary.filter(Boolean).map((cid, idx) => {
              const { code, desc } = parseCidValue(cid);
              return (
                <div key={`${cid}-${idx}`} className="flex items-start gap-2 text-xs leading-snug">
                  <span className="mt-0.5 inline-flex h-4 shrink-0 items-center rounded bg-muted px-1.5 font-semibold uppercase tracking-wide text-muted-foreground">
                    Sec. {idx + 1}
                  </span>
                  <span className="min-w-0 text-foreground">
                    <span className="font-mono font-semibold">{code}</span>
                    {desc && <span className="text-muted-foreground"> — {desc}</span>}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Hipóteses e Antecedentes — seções separadas (igual à admissão). No modo
          "all" renderizam aqui; nos modos segmentados saem por fora (early return). */}
      {render === "all" && hypothesesBlock}
      {render === "all" && antecedentesBlock}

      <div className="rounded-md border border-border/60 bg-background/40 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarClock className={cn("h-3.5 w-3.5", predictionEnabled ? "text-primary" : "text-muted-foreground")} />
            <div className="leading-tight">
              <p className="text-xs font-medium text-foreground">Tem previsão de alta?</p>
              <p className="text-xs text-muted-foreground">
                {sectorPredictionLabel ? "Registra alta do setor e/ou alta hospitalar" : showUtiPrediction ? "Registra alta da UTI/UCI e/ou alta hospitalar" : "Registra previsão de alta hospitalar"}
              </p>
            </div>
          </div>
          <Switch
            checked={predictionEnabled}
            onCheckedChange={handleTogglePrediction}
          />
        </div>

        {predictionEnabled && (
          <>
            <div className={cn("grid gap-2", (showUtiPrediction || sectorPredictionLabel) ? "md:grid-cols-2" : "md:grid-cols-1")}>
              {(showUtiPrediction || sectorPredictionLabel) && (
                <DatePredictionField
                  icon={<Activity className="h-3 w-3" />}
                  label={sectorPredictionLabel || "Alta da UTI/UCI"}
                  value={utiDischargePrediction}
                  onChange={onUtiDischargePredictionChange}
                  accent="emerald"
                />
              )}
              <DatePredictionField
                icon={<Hospital className="h-3 w-3" />}
                label="Alta Hospitalar"
                value={hospitalDischargePrediction}
                onChange={onHospitalDischargePredictionChange}
                accent="primary"
              />
            </div>

            {/* Alerta 24h — mostra apenas o setor onde o paciente está */}
            {(() => {
              // Se showUtiPrediction=true → paciente está na UTI/UCI → alerta só para UTI/UCI
              // Se showUtiPrediction=false → paciente está em enfermaria → alerta só para Alta Hospitalar
              const alertDate = showUtiPrediction
                ? (isWithin24h(utiDischargePrediction) ? utiDischargePrediction : null)
                : (isWithin24h(hospitalDischargePrediction) ? hospitalDischargePrediction : null);
              if (!alertDate) return null;
              const sectorLabel = showUtiPrediction ? "UTI/UCI" : "hospitalar";
              return (
                <div className="flex items-start gap-3 rounded-md border border-warning/50 border-l-[3px] border-l-amber-500 bg-warning-soft px-3 py-2">
                  <CalendarClock className="h-4 w-4 text-warning-on-soft shrink-0 mt-1" />
                  <div className="leading-tight">
                    <p className="text-xs font-medium text-warning-on-soft">
                      Alta {sectorLabel} programada nas próximas 24h
                    </p>
                    <p className="text-xs text-warning-on-soft mt-1">
                      Prevista para <strong>{formatDisplay(alertDate)}</strong> — verifique pendências antes de finalizar a evolução.
                    </p>
                  </div>
                </div>
              );
            })()}
          </>
        )}
      </div>

      {/* Paliativo + Precaução grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {/* Paliativo */}
        <div className="flex items-center justify-between rounded-md border border-border/60 bg-background/40 px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <HeartHandshake className={cn("h-3.5 w-3.5 shrink-0", isPalliative ? "text-muted-foreground" : "text-muted-foreground")} />
            <div className="leading-tight">
              <p className="text-xs font-medium text-foreground">Cuidados Paliativos</p>
              <p className="text-xs text-muted-foreground">Manejo focado em conforto</p>
            </div>
          </div>
          <Switch
            checked={isPalliative}
            onCheckedChange={onPalliativeChange}
            className="data-[state=checked]:bg-primary"
          />
        </div>

        {/* Precaução / Isolamento */}
        <div className="rounded-md border border-border/60 bg-background/40 px-3 py-2 space-y-1">
          <div className="flex items-center justify-between">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground font-medium flex items-center gap-1">
              <ShieldAlert className="h-3 w-3" /> Precaução / Isolamento
            </Label>
            <PrecautionPicker value={localIsolation} onSelect={handleIsolationChange} />
          </div>
          <Input
            value={localIsolation}
            onChange={(e) => handleIsolationChange(e.target.value)}
            placeholder="Ex: Contato, Gotículas, Reverso… ou nenhuma"
            className={cn(
              "h-7 text-xs",
              hasIsolation && "border-warning/40 bg-warning/5",
            )}
          />
        </div>
      </div>
    </section>
  );
}

/* ---------- Date Prediction Field with Calendar + Quick Buttons ---------- */
interface DatePredictionFieldProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  onChange: (iso: string) => void;
  accent?: "primary" | "emerald";
}

function DatePredictionField({ icon, label, value, onChange, accent = "primary" }: DatePredictionFieldProps) {
  const [open, setOpen] = useState(false);
  const date = toDateOrNull(value);
  const displayValue = date ? format(date, "dd/MM/yyyy", { locale: ptBR }) : "";
  const accentClass = accent === "emerald" ? "text-released-on-soft" : "text-primary";

  return (
    <div className="space-y-1">
      <Label className={cn("text-xs uppercase tracking-wide font-medium flex items-center gap-1", accentClass)}>
        {icon} {label}
      </Label>
      <div className="flex items-center gap-1">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className={cn(
                "h-7 px-2 flex-1 justify-start text-xs font-normal gap-2",
                !displayValue && "text-muted-foreground",
              )}
            >
              <CalendarIcon className="h-3 w-3 shrink-0 opacity-70" />
              {displayValue || <span>Escolher data…</span>}
              {displayValue && (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => { e.stopPropagation(); onChange(""); }}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); onChange(""); } }}
                  className="ml-auto -mr-1 h-4 w-4 inline-flex items-center justify-center rounded-md hover:bg-muted text-muted-foreground hover:text-destructive cursor-pointer"
                  title="Limpar"
                >
                  <X className="h-3 w-3" />
                </span>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={date ?? undefined}
              onSelect={(d) => { onChange(toIso(d)); setOpen(false); }}
              initialFocus
              locale={ptBR}
              className={cn("p-3 pointer-events-auto")}
            />
          </PopoverContent>
        </Popover>
      </div>
      <div className="flex items-center gap-1 flex-wrap">
        {QUICK_DATE_OFFSETS.map(q => (
          <button
            key={q.label}
            type="button"
            onClick={() => {
              const d = new Date();
              d.setDate(d.getDate() + q.offset);
              onChange(toIso(d));
            }}
            className="text-xs px-2 h-5 rounded-md border border-border/60 bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            title={`Em ${q.offset} ${(q.offset) === 1 ? 'dia' : 'dias'}`}
          >
            {q.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- CID chip ---------- */
interface CidChipProps {
  value?: string;
  onChange?: (value: string) => void;
  label?: string;
  tone?: "primary" | "muted" | "ghost";
  placeholder?: string;
  icon?: React.ReactNode;
}

/**
 * Separa o valor "codigo - descricao" (formato do CidSearchInput) em code/desc.
 * Sem o separador " - ", trata tudo como codigo e desc vazio — evita o bug do
 * substring(indexOf+3) quando nao ha separador.
 */
function parseCidValue(raw: string): { code: string; desc: string } {
  if (!raw) return { code: "", desc: "" };
  const sep = raw.indexOf(" - ");
  if (sep < 0) return { code: raw, desc: "" };
  return { code: raw.slice(0, sep), desc: raw.slice(sep + 3) };
}

function CidChip({ value, onChange, label, tone = "muted", placeholder, icon }: CidChipProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const { code, desc } = parseCidValue(value ?? "");
  const isReadOnly = !onChange;

  const toneClass =
    tone === "primary"
      ? "bg-primary/10 text-primary border-primary/30 hover:bg-primary/15"
      : tone === "ghost"
      ? "bg-transparent text-muted-foreground border-dashed border-border hover:bg-muted/50"
      : "bg-muted text-foreground border-border hover:bg-muted/80";

  if (!value) {
    if (isReadOnly) return null;
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              "inline-flex items-center gap-1 px-2 h-6 rounded-md border text-xs font-medium transition-colors",
              toneClass,
            )}
          >
            {icon}
            {label && <span className="text-xs opacity-70 font-semibold">{label}</span>}
            <span>{placeholder ?? "Adicionar"}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-80 p-3" align="start">
          <p className="text-xs uppercase tracking-wide text-muted-foreground font-medium mb-2">
            Selecionar CID-10
          </p>
          <CidSearchInput
            value={draft}
            onChange={(v) => {
              if (v) {
                onChange?.(v);
                setOpen(false);
                setDraft("");
              }
            }}
            placeholder="Buscar por código ou descrição…"
          />
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={value}
          className={cn(
            "inline-flex items-center gap-1 px-2 h-6 rounded-md border text-xs font-mono transition-colors max-w-[200px]",
            toneClass,
            isReadOnly && "cursor-default hover:bg-muted",
          )}
        >
          {label && <span className="text-xs opacity-70 font-semibold font-sans">{label}</span>}
          <span className="font-medium">{code}</span>
          {desc && (
            <span className="font-sans truncate opacity-80 max-w-[140px]">· {desc}</span>
          )}
        </button>
      </PopoverTrigger>
      {!isReadOnly && (
        <PopoverContent className="w-80 p-3" align="start">
          <p className="text-xs uppercase tracking-wide text-muted-foreground font-medium mb-2">
            Alterar CID-10
          </p>
          <CidSearchInput
            value={draft}
            onChange={(v) => {
              if (v) {
                onChange?.(v);
                setOpen(false);
                setDraft("");
              }
            }}
            placeholder="Buscar por código ou descrição…"
          />
          <button
            type="button"
            onClick={() => { onChange?.(""); setOpen(false); }}
            className="w-full mt-2 inline-flex items-center justify-center gap-2 text-xs text-destructive hover:bg-destructive/10 rounded-md py-2 transition-colors"
          >
            <X className="h-3 w-3" /> Remover CID
          </button>
        </PopoverContent>
      )}
    </Popover>
  );
}

/* ---------- Precaution picker ---------- */
function PrecautionPicker({
  value, onSelect,
}: { value: string; onSelect: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="text-xs px-2 h-5 rounded-md border border-border/60 bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
        >
          Sugestões
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-2" align="end">
        <div className="space-y-1">
          {PRECAUTION_PRESETS.map(p => (
            <button
              key={p}
              type="button"
              onClick={() => { onSelect(p); setOpen(false); }}
              className={cn(
                "w-full text-left text-xs px-2 py-2 rounded-md hover:bg-muted/70 flex items-center justify-between",
                value === p && "bg-warning/10 text-warning-on-soft",
              )}
            >
              <span>{p}</span>
              {value === p && <Check className="h-3 w-3" />}
            </button>
          ))}
          <div className="border-t border-border/60 my-1" />
          <button
            type="button"
            onClick={() => { onSelect("Sem precaução"); setOpen(false); }}
            className={cn(
              "w-full text-left text-xs px-2 py-2 rounded-md flex items-center justify-between gap-1",
              value === "Sem precaução"
                ? "bg-critical/10 text-critical-on-soft"
                : "hover:bg-destructive/10 text-destructive"
            )}
          >
            <span className="flex items-center gap-1">
              <X className="h-3 w-3" /> Sem precaução
            </span>
            {value === "Sem precaução" && <Check className="h-3 w-3" />}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
