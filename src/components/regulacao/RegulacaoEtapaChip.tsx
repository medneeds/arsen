/**
 * C1c/ARS-05: etapa atual da regulacao no card da solicitacao (lado do medico).
 * Le regulacoes pela solicitacao_id; atualiza a cada 60 s para o medico ver o
 * que o NIR registrou (codigo SISREG, vaga, negativa) sem recarregar a tela.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { etapaAtual, lerAcompanhamento } from "@/lib/regulacaoAcompanhamento";

export function RegulacaoEtapaChip({ solicitacaoId }: { solicitacaoId: string }) {
  const { data } = useQuery({
    queryKey: ["regulacao-etapa", solicitacaoId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("regulacoes")
        .select("status, acompanhamento, codigo_sisreg, unidade_destino")
        .eq("solicitacao_id", solicitacaoId)
        .maybeSingle();
      if (error) return null; // falha de leitura nao derruba o card
      return data as { status: string; acompanhamento: unknown; codigo_sisreg: string | null; unidade_destino: string | null } | null;
    },
    refetchInterval: 60_000,
  });
  if (!data) return null;
  const acomp = lerAcompanhamento(data.acompanhamento);
  const etapa = etapaAtual(acomp, data.status);
  const ultimo = acomp[acomp.length - 1];
  const ruim = etapa === "Negada pela Central" || etapa === "Cancelada";
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
      <Badge variant={ruim ? "destructive" : "secondary"} className="text-xs">Regulação: {etapa}</Badge>
      {data.codigo_sisreg && <span className="text-muted-foreground">SISREG {data.codigo_sisreg}</span>}
      {etapa !== "Solicitado" && ultimo?.detalhe && !ultimo.detalhe.startsWith("Código") && (
        <span className="text-muted-foreground">— {ultimo.detalhe}</span>
      )}
    </div>
  );
}
