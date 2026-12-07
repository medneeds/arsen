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
 * Mesma apresentacao do cabecalho das demais telas (ex.: Requisicoes): nome, e
 * abaixo setor, idade, nascimento, prontuario e atendimento; rotulo e subtitulo
 * do modulo a direita. Os indicadores do modulo (ex.: peso de referencia, meta
 * do dia, dieta vigente) ficam numa faixa propria, abaixo da identidade.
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
  moduleSubtitle,
  tiles = [],
  actions,
}: {
  patientId: string | null;
  moduleLabel: string;
  moduleSubtitle?: string;
  tiles?: StripTile[];
  actions?: ReactNode;
}) {
  return (
    <div className="print:hidden rounded-lg border border-border bg-card/60 px-3 py-3 space-y-3">
      <PatientIdentityBar
        patientId={patientId}
        rightSlot={
          <>
            <p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground leading-tight">
              {moduleLabel}
            </p>
            {moduleSubtitle && <p className="text-xs text-muted-foreground mt-1">{moduleSubtitle}</p>}
          </>
        }
      />
      {(tiles.length > 0 || actions) && (
        <div className="flex flex-wrap items-stretch gap-2 border-t border-border pt-3">
          {tiles.map((t) => (
            <div
              key={t.label}
              title={t.hint}
              className={cn(
                "max-w-full rounded-md border px-2.5 py-1.5",
                // Proporcional ao conteudo: valor curto (peso, meta) fica do
                // tamanho do texto; valor longo (dieta vigente) ocupa o resto.
                t.value.length > 24 ? "min-w-[12rem] flex-1" : "min-w-[8rem] flex-none",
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
