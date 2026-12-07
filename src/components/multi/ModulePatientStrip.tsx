import type { ReactNode } from "react";
import { PatientIdentityBar } from "@/components/PatientIdentityBar";
import { cn } from "@/lib/utils";

/**
 * Faixa do paciente dos modulos multiprofissionais.
 *
 * Fonte UNICA da identidade: reaproveita o PatientIdentityBar (o mesmo
 * sub-cabecalho do Monitoramento: leito, nome, setor, nascimento, prontuario,
 * atendimento), ancorado em internacao_id.
 *
 * Duas linhas:
 *  1. identidade do paciente, com a largura inteira, e o rotulo do modulo a direita;
 *  2. indicadores do modulo (ex.: peso de referencia, meta do dia, dieta vigente).
 * Antes os indicadores ficavam na mesma linha da identidade, sem encolher; um
 * valor longo (dieta vigente) espremia e quebrava nome, nascimento e prontuario.
 *
 * Regra do card com estado: o indicador so fica ambar/vermelho com acao
 * concreta pendente (tone="warning"/"critical"); o resto e neutro.
 */
export interface StripTile {
  label: string;
  value: string;
  hint?: string;
  tone?: "neutral" | "warning" | "critical";
}

export function ModulePatientStrip({
  patientId,
  moduleLabel,
  tiles = [],
  actions,
}: {
  patientId: string | null;
  moduleLabel: string;
  tiles?: StripTile[];
  actions?: ReactNode;
}) {
  return (
    <div className="print:hidden rounded-lg border border-border bg-card/60 px-3 py-3 space-y-3">
      <PatientIdentityBar
        patientId={patientId}
        inline
        rightSlot={
          <p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground leading-tight">
            {moduleLabel}
          </p>
        }
      />
      {(tiles.length > 0 || actions) && (
        <div className="flex flex-wrap items-stretch gap-2 border-t border-border pt-3">
          {tiles.map((t) => (
            <div
              key={t.label}
              title={t.hint}
              className={cn(
                "min-w-[9rem] max-w-full flex-1 basis-[12rem] rounded-md border px-2.5 py-1.5",
                t.tone === "critical" && "border-critical/40 bg-critical-soft",
                t.tone === "warning" && "border-warning/40 bg-warning-soft",
                (!t.tone || t.tone === "neutral") && "border-border bg-background",
              )}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground leading-tight">{t.label}</div>
              <div className={cn(
                "text-sm font-semibold leading-snug break-words",
                t.tone === "critical" ? "text-critical-on-soft" : t.tone === "warning" ? "text-warning-on-soft" : "text-foreground",
              )}>{t.value}</div>
            </div>
          ))}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
    </div>
  );
}
