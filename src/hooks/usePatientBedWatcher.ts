import { useEffect, useRef } from "react";
import { toast } from "sonner";

/**
 * Avisa quem esta com a tela do paciente aberta quando o leito ou o setor muda
 * (transferencia feita por outro usuario), para evitar prescricao no leito errado.
 *
 * Fonte: os proprios valores de leito/setor do view-model do paciente. O
 * usePatientLive ja escuta o realtime de "internacoes" e refaz a consulta a cada
 * mudanca, entao basta comparar o valor novo com o anterior do MESMO paciente.
 * (A versao anterior escutava a tabela "patients", que nao existe neste banco, e
 * o aviso nunca disparava.)
 */
export function usePatientBedWatcher(
  patientId: string | null,
  bed: string | null | undefined,
  sector: string | null | undefined,
) {
  const last = useRef<{ id: string | null; bed: string | null; sector: string | null }>({
    id: null,
    bed: null,
    sector: null,
  });

  useEffect(() => {
    const novoLeito = bed ?? null;
    const novoSetor = sector ?? null;
    const anterior = last.current;
    last.current = { id: patientId, bed: novoLeito, sector: novoSetor };

    // Troca de paciente, primeira carga ou valor ainda nao carregado: nao avisa.
    if (!patientId || anterior.id !== patientId) return;
    const leitoMudou = !!anterior.bed && !!novoLeito && anterior.bed !== novoLeito;
    const setorMudou = !!anterior.sector && !!novoSetor && anterior.sector !== novoSetor;
    if (!leitoMudou && !setorMudou) return;

    toast.warning("Paciente transferido", {
      description: `Novo local: ${novoSetor || "—"} • Leito ${novoLeito || "—"}`,
      duration: 8000,
    });
  }, [patientId, bed, sector]);
}
