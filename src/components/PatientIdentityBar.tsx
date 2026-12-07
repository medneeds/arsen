import type { ReactNode } from "react";
import { useHospital } from "@/contexts/HospitalContext";
import { usePatientLive } from "@/hooks/usePatientLive";
import { usePatientIdentifiers } from "@/hooks/usePatientIdentifiers";
import { usePatientRegistryIdentity } from "@/hooks/usePatientRegistryIdentity";
import { cn } from "@/lib/utils";
import { formatAgeLabel } from "@/lib/ageLabel";

/**
 * Sub-cabecalho PADRAO de identidade do paciente, compartilhado por todos os
 * modulos do guarda-chuva clinico (Admissao, Prescricao, Evolucao, Requisicao,
 * Monitoramento, Docs, Historico, Movimentacao).
 *
 * ESQUERDA: leito, nome, SETOR (rotulo), idade, data de nascimento, prontuario.
 * DIREITA: `rightSlot` custom por modulo (ex.: "Prescricao Medica Diaria" + data).
 *
 * Fonte unica, ancorada em internacao_id (patientId):
 *  - usePatientLive  -> leito, nome, setor (= setores.nome, JA e rotulo — por isso
 *    o setor NUNCA aparece como codigo cru "red"/"yellow"/"outside" aqui), idade.
 *  - usePatientIdentifiers -> prontuario e data de nascimento.
 * Antes, cada pagina copiava esse bloco inline e divergia (campos faltando, setor
 * em codigo). Este componente centraliza e corrige de uma vez.
 *
 * Apresentacao: no escopo de atendimento os dados saem com rotulo por extenso
 * ("Data de nascimento:", "Prontuário:", "Atendimento:"), idade "42 anos" e numeros
 * em destaque na fonte normal do sistema. O escopo "registry" (Historico) e
 * intencionalmente diferente e mantem a apresentacao anterior.
 */

interface PatientIdentityBarProps {
  /** internacao_id (patientId da URL). */
  patientId: string | null;
  /** pacientes.id (a PESSOA). Usado quando NAO ha atendimento ativo (patientId
   *  ausente): a identidade vem direto do cadastro, sem leito/setor. */
  patientRegistryId?: string | null;
  /** Conteudo do lado direito — titulo do modulo, data, badges etc. */
  rightSlot?: ReactNode;
  className?: string;
  /**
   * Escopo da identidade exibida:
   *  - "encounter" (padrao): leito + setor + identidade permanente (modulos de atendimento).
   *  - "registry": identidade permanente do PRONTUARIO (nome, idade, nascimento,
   *    prontuario), SEM leito/setor — usado no Historico, que mostra o prontuario
   *    da pessoa atraves dos atendimentos (leito/setor mudam com realocacao).
   */
  scope?: "encounter" | "registry";
  /**
   * Nome e dados (setor, idade, nascimento, prontuario, atendimento) numa linha
   * so, quebrando apenas se faltar largura. Usado pela faixa dos modulos multi,
   * que poe os indicadores do modulo numa segunda linha.
   */
  inline?: boolean;
}

function formatBirth(bd: string | null | undefined): string {
  if (!bd) return "";
  try {
    const d = new Date(`${bd}T12:00:00`);
    return isNaN(d.getTime())
      ? bd
      : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  } catch {
    return bd;
  }
}

export function PatientIdentityBar({ patientId, patientRegistryId, rightSlot, className, scope = "encounter", inline = false }: PatientIdentityBarProps) {
  const { patient } = usePatientLive(patientId || null);
  const { currentHospital } = useHospital();
  const ids = usePatientIdentifiers(patientId || null, patient?.name || null, currentHospital?.id || null);
  // Sem atendimento ativo (sem patientId): identidade direto do cadastro da pessoa.
  const reg = usePatientRegistryIdentity(patientId ? null : (patientRegistryId || null));

  const registryOnly = scope === "registry";
  const bed = patient?.bedNumber || "—";
  const name = patient?.name || reg?.name || "Paciente não identificado";
  const sector = patient?.sector || ""; // setores.nome = rotulo
  const age = patient?.age || ids.registry?.age || reg?.age || "";
  const birthDate = ids.registry?.birthDate || reg?.birthDate || null;
  const prontuario = ids.prontuario || reg?.prontuario || null;
  // Numero de atendimento (internacoes.numero_atendimento), resolvido de forma
  // tolerante por usePatientIdentifiers. So aparece no escopo de atendimento
  // (nao no historico, que e nivel de prontuario) e quando disponivel.
  const atendimento = ids.atendimento || null;
  const ageLabel = formatAgeLabel(age);

  return (
    <div className={cn("hidden sm:flex items-center justify-between gap-4", className)}>
      {/* ESQUERDA: identidade do paciente */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {!registryOnly && (
          <div className="flex flex-col items-center justify-center h-12 w-12 rounded-lg bg-primary/15 border border-primary/20 shrink-0">
            <span className="text-[9px] font-normal uppercase tracking-wide text-primary/60 leading-none">Leito</span>
            <span className="text-xl font-bold text-primary leading-none mt-0.5">{bed}</span>
          </div>
        )}
        <div className={cn("min-w-0", inline && "flex flex-wrap items-center gap-y-1")}>
          <p className={cn(
            "text-base font-semibold text-foreground uppercase tracking-wide leading-tight",
            inline ? "pr-3" : "truncate",
          )}>
            {name}
          </p>
          {/* Informacoes separadas por divisores finos (mesmo estilo da linha de abas
              do cabecalho): sem caixinhas e sem "·". Cada item e um segmento. */}
          <div className={cn("flex items-stretch flex-wrap gap-y-1", inline ? "border-l border-border" : "mt-1.5")}>
            {(registryOnly
              ? [
                  age && <span key="age" className="text-xs font-semibold text-foreground">{age}</span>,
                  birthDate && <span key="birth" className="text-xs text-foreground">{formatBirth(birthDate)}</span>,
                  prontuario && <span key="pront" className="text-xs text-muted-foreground font-mono">Pront. {prontuario}</span>,
                ]
              : [
                  sector && <span key="sector" className="text-xs font-semibold text-foreground">{sector}</span>,
                  ageLabel && <span key="age" className="text-xs font-semibold text-foreground">{ageLabel}</span>,
                  birthDate && <LabeledValue key="birth" label="Data de nascimento" value={formatBirth(birthDate)} />,
                  prontuario && <LabeledValue key="pront" label="Prontuário" value={prontuario} />,
                  atendimento && <LabeledValue key="atend" label="Atendimento" value={atendimento} />,
                ]
            )
              .filter(Boolean)
              .map((seg, i) => (
                <div
                  key={i}
                  className={cn("flex items-center px-3", i === 0 ? (inline ? "" : "pl-0") : "border-l border-border")}
                >
                  {seg}
                </div>
              ))}
          </div>
        </div>
      </div>

      {/* DIREITA: conteudo custom do modulo */}
      {rightSlot && <div className="text-right shrink-0">{rightSlot}</div>}
    </div>
  );
}

/** Rotulo em cinza + valor em destaque, na fonte normal do sistema (digitos de largura uniforme). */
function LabeledValue({ label, value }: { label: string; value: string }) {
  return (
    <span className="text-xs text-muted-foreground preserve-case">
      {label}: <span className="font-medium text-foreground tabular-nums">{value}</span>
    </span>
  );
}

export default PatientIdentityBar;
