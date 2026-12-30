/**
 * Dose programada no card da prescricao (30/12/2026): data da 1a dose
 * (48/48h, 72/72h, 1x/semana, semanas alternadas), dias da semana (semanas
 * alternadas) e calendario de datas exatas (datas programadas), com a
 * situacao do dia clinico (05h -> 05h). Regras em src/lib/doseProgramada.ts.
 */
import { ptBR } from "date-fns/locale";
import { CalendarDays } from "lucide-react";
import { Calendar as CalendarUI } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import {
  DIAS_SEMANA_CURTO, alternarData, dataCurta, estadoProgramadoAgora, modoProgramado,
  normalizarProgramacao, rotuloSituacao, type ProgramacaoDose,
} from "@/lib/doseProgramada";

function paraDate(dia: string): Date {
  const [y, m, d] = dia.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function deDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function ProgramacaoDoseFields({
  posology,
  programacao,
  disabled,
  onChange,
}: {
  posology: string | undefined;
  programacao: unknown;
  disabled?: boolean;
  onChange: (prog: ProgramacaoDose) => void;
}) {
  const modo = modoProgramado(posology);
  if (!modo) return null;
  const prog = normalizarProgramacao(programacao);
  const estado = estadoProgramadoAgora(posology, prog, new Date());
  const tom = estado?.situacao === "dose_hoje"
    ? "border-primary/50 bg-primary/10 text-primary"
    : estado?.situacao === "sem_dose_hoje"
      ? "border-border bg-muted text-foreground"
      : "border-destructive/60 bg-destructive/10 text-destructive";

  return (
    <div className="rounded-md border border-border/60 bg-card px-2 py-2 space-y-2" data-testid="programacao-dose">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
          <CalendarDays className="h-3.5 w-3.5" /> Prescrição programada
        </span>
        <span className={cn("rounded border px-1.5 py-0.5 text-xs font-medium", tom)}>{rotuloSituacao(estado)}</span>
      </div>

      {modo.modo !== "datas" && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-muted-foreground font-medium" htmlFor="prog-inicio">
            {modo.modo === "semanas_alternadas" ? "Semana da 1ª dose — data da 1ª dose" : "Data da 1ª dose"}
          </label>
          <input
            id="prog-inicio"
            type="date"
            disabled={disabled}
            value={prog.inicio ?? ""}
            onChange={(e) => onChange(normalizarProgramacao({ ...prog, inicio: e.target.value || undefined }))}
            className="h-7 rounded-md border border-border bg-card px-2 text-xs"
          />
        </div>
      )}

      {modo.modo === "semanas_alternadas" && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Dias da semana (semana sim, semana não; semana de domingo a sábado):</p>
          <div className="flex flex-wrap gap-1">
            {DIAS_SEMANA_CURTO.map((rot, d) => {
              const ativo = (prog.diasSemana ?? []).includes(d);
              return (
                <button
                  key={rot}
                  type="button"
                  disabled={disabled}
                  aria-pressed={ativo}
                  onClick={() => {
                    const atual = prog.diasSemana ?? [];
                    const nova = ativo ? atual.filter((x) => x !== d) : [...atual, d];
                    onChange(normalizarProgramacao({ ...prog, diasSemana: nova }));
                  }}
                  className={cn(
                    "rounded-md border px-2 py-0.5 text-xs transition-colors",
                    ativo ? "border-primary bg-primary/10 text-primary font-medium" : "border-border/60 hover:bg-muted",
                    disabled && "opacity-60 cursor-not-allowed",
                  )}
                >
                  {rot}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {modo.modo === "datas" && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">
            Clique nas datas em que a dose deve ser dada{prog.datas?.length ? `: ${prog.datas.map((d) => dataCurta(d)).join(", ")}` : "."}
          </p>
          {!disabled && (
            <CalendarUI
              mode="multiple"
              locale={ptBR}
              selected={(prog.datas ?? []).map(paraDate)}
              onDayClick={(d) => onChange(alternarData(prog, deDate(d)))}
              className="p-2 pointer-events-auto rounded-md border border-border/60 w-fit"
            />
          )}
        </div>
      )}
    </div>
  );
}
