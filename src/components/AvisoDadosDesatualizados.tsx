import { AlertTriangle, RefreshCw } from "lucide-react";

/**
 * Aviso de dados possivelmente desatualizados (24/12/2026): a ultima recarga
 * do mapa falhou e a lista exibida e anterior a ela. Antes a falha de recarga
 * de fundo era so registrada no console e a tela seguia como se estivesse
 * atual. Nao bloqueia a tela; oferece tentar de novo.
 */
export function AvisoDadosDesatualizados({ ativo, atualizadoEm, onTentar }: {
  ativo: boolean;
  atualizadoEm: Date | null;
  onTentar?: () => void;
}) {
  if (!ativo) return null;
  const hora = atualizadoEm ? atualizadoEm.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <div role="status" className="print:hidden flex items-center gap-2 rounded-md border border-warning-border bg-warning/10 px-3 py-1.5 text-xs text-warning-on-soft">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      <span>
        Não foi possível atualizar agora. Os dados exibidos podem estar desatualizados
        {hora ? ` (última atualização às ${hora})` : ""}.
      </span>
      {onTentar && (
        <button type="button" onClick={onTentar} className="ml-auto inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline">
          <RefreshCw className="h-3 w-3" /> Tentar novamente
        </button>
      )}
    </div>
  );
}
