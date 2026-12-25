import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, AlertTriangle } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useDepartment } from "@/contexts/DepartmentContext";
import { usePrivacy, maskName } from "@/contexts/PrivacyContext";
import { useAtbAlertasSetor } from "@/hooks/useAtbAlertasSetor";
import { chaveVisto, contagemSelo, type AlertaPaciente } from "@/lib/atbAlertasSetor";

const CHAVE_VISTOS = "arsen.notificacoes.atb.vistos";

function lerVistos(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_VISTOS) || "[]");
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/**
 * Sino de notificacoes do cabecalho (25/12/2026). Por ora: antimicrobianos no
 * fim do esquema dos pacientes do setor selecionado. Vermelho (critico:
 * concluido aguardando decisao ou ultimo dia) fica ate o medico decidir; os
 * de atencao (termina amanha, sem duracao) saem do selo depois de vistos e
 * voltam no dia clinico seguinte. "Visto" fica neste navegador.
 */
export function NotificacoesCabecalho({ escuro = false }: { escuro?: boolean }) {
  const { role } = useAuth();
  const { currentSectorCode } = useDepartment();
  const { namesHidden } = usePrivacy();
  const navigate = useNavigate();
  const perfil = typeof window !== "undefined" ? localStorage.getItem("access_profile") || "medico" : "medico";
  const medico = role === "medico" || role === "admin" || perfil === "medico";
  const { lista, agora, carregando, erro } = useAtbAlertasSetor(currentSectorCode, medico);
  const [vistos, setVistos] = useState<Set<string>>(lerVistos);
  const [aberto, setAberto] = useState(false);
  const selo = useMemo(() => contagemSelo(lista, vistos, agora), [lista, vistos, agora]);

  const marcarVistos = useCallback(() => {
    const atuais = lista.flatMap((p) => p.alertas.filter((a) => a.nivel === "atencao").map((a) => chaveVisto(p.internacaoId, a, agora)));
    if (!atuais.length) return;
    // So guarda as chaves vigentes: chaves de dias anteriores caem sozinhas.
    const novo = new Set(atuais);
    try { localStorage.setItem(CHAVE_VISTOS, JSON.stringify([...novo])); } catch { /* armazenamento cheio/bloqueado: so nao lembra */ }
    setVistos(novo);
  }, [lista, agora]);

  const abrirPrescricao = (p: AlertaPaciente) => {
    const params = new URLSearchParams({ patientId: p.internacaoId, patientName: p.nome, patientBed: p.leito, patientSector: p.setorCodigo });
    setAberto(false);
    navigate(`/prescricao?${params.toString()}`);
  };

  if (!medico) return null;
  const critico = selo.criticos > 0;

  return (
    <Popover open={aberto} onOpenChange={(o) => { setAberto(o); if (!o) marcarVistos(); }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={selo.total ? `Notificações: ${selo.total} pendente(s)` : "Notificações"}
          className={cn(
            "relative inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-md flex-shrink-0 transition-colors",
            escuro ? "text-primary-foreground hover:bg-white/10" : "text-muted-foreground hover:text-foreground hover:bg-muted",
          )}
        >
          <Bell className={cn("h-4 w-4", critico && "animate-pulse")} />
          {selo.total > 0 && (
            <span
              className={cn(
                "absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold leading-4 text-center",
                critico ? "bg-critical text-critical-foreground" : "bg-warning text-warning-foreground",
              )}
            >
              {selo.total > 99 ? "99+" : selo.total}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] max-w-[calc(100vw-1rem)] p-0">
        <div className="px-3 py-2 border-b border-border">
          <p className="text-sm font-semibold text-foreground">Notificações do setor</p>
          <p className="text-xs text-muted-foreground">Antimicrobianos no fim do esquema · prescrição em vigor</p>
        </div>
        <div className="max-h-[60vh] overflow-y-auto">
          {erro && <p className="px-3 py-3 text-xs text-critical-on-soft">Não foi possível carregar as notificações agora. Confira na prescrição de cada paciente.</p>}
          {!erro && carregando && <p className="px-3 py-3 text-xs text-muted-foreground">Carregando…</p>}
          {!erro && !carregando && lista.length === 0 && <p className="px-3 py-3 text-xs text-muted-foreground">Nenhum antimicrobiano no fim do esquema neste setor.</p>}
          {lista.map((p) => (
            <button
              key={p.internacaoId}
              type="button"
              onClick={() => abrirPrescricao(p)}
              className={cn(
                "w-full text-left px-3 py-2 border-b border-border last:border-b-0 hover:bg-muted/60 transition-colors",
                p.critico && "border-l-[4px] border-l-critical bg-critical/5",
              )}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                {p.critico && <AlertTriangle className="h-3.5 w-3.5 text-critical shrink-0" />}
                <span>Leito {p.leito || "—"}</span>
                <span className="text-muted-foreground font-normal truncate">· {maskName(p.nome, namesHidden)}</span>
              </div>
              <ul className="mt-0.5 space-y-0.5">
                {p.alertas.map((a, i) => {
                  const novo = a.nivel === "atencao" && !vistos.has(chaveVisto(p.internacaoId, a, agora));
                  return (
                    <li key={`${a.nome}-${i}`} className={cn("flex items-start gap-1.5 text-xs", a.nivel === "critico" ? "text-critical-on-soft font-semibold" : "text-warning-on-soft")}>
                      <span aria-hidden className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", a.nivel === "critico" ? "bg-critical" : "bg-warning")} />
                      <span><b>{a.nome}</b> — {a.texto}{novo && <span className="ml-1 text-[10px] uppercase font-bold">novo</span>}</span>
                    </li>
                  );
                })}
              </ul>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
