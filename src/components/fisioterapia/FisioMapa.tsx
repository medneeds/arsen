import { useMemo } from "react";
import { Loader2, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { TURNOS_FISIO, dispositivosDaEvolucao, viaAerea, turnoDe, rotuloTurno } from "@/lib/fisioterapia";
import { useFisioMapa } from "@/hooks/useFisioterapia";

/**
 * Mapa da fisioterapia do setor (C4/ARS-08): por leito, via aerea e dias de VM
 * (dispositivos da evolucao medica), ultimo modo, evolucao do turno feita ou
 * pendente e o bundle PAV do turno. Mesmos leitos do mapa (usePatients).
 */
export interface PacienteMapa { id: string; bedNumber: string | number | null; name: string; age: string | number | null }

export function FisioMapa({ pacientes, onAbrir }: { pacientes: PacienteMapa[]; onAbrir: (p: PacienteMapa) => void }) {
  const agora = useMemo(() => new Date(), []);
  const { turno, data } = turnoDe(agora);
  const ids = pacientes.map((p) => p.id);
  const q = useFisioMapa(ids, data, turno);

  const linhas = pacientes.map((p) => {
    const m = q.data?.[p.id];
    const via = viaAerea(dispositivosDaEvolucao(m?.devices), agora);
    const doTurno = (m?.evolucoesHoje ?? []).filter((e) => { const t = turnoDe(new Date(e.data_hora)); return t.data === data && t.turno === turno; });
    const ultima = [...(m?.evolucoesHoje ?? [])].sort((a, b) => b.data_hora.localeCompare(a.data_hora))[0] ?? null;
    const b = m?.bundle ?? null;
    return { p, via, evoluido: doTurno.length > 0, modo: ultima?.modo ?? null, suporte: ultima?.suporte ?? null, bundle: b };
  });
  const emVm = linhas.filter((l) => l.via.tipo).length;
  const evPend = linhas.filter((l) => !l.evoluido).length;
  const pavPend = linhas.filter((l) => l.via.tipo && !l.bundle).length;
  const pavN = linhas.filter((l) => l.bundle && l.bundle.conforme < l.bundle.total).length;

  const Kpi = ({ n, t, tom }: { n: number; t: string; tom?: "alerta" }) => (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className={cn("text-2xl font-bold tabular-nums", tom === "alerta" && n > 0 && "text-amber-700 dark:text-amber-400")}>{n}</div>
      <div className="text-xs text-muted-foreground">{t}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Turno atual: <b>{rotuloTurno(turno)}</b> ({TURNOS_FISIO.find((t) => t.key === turno)?.faixa}) de {data.slice(8, 10)}/{data.slice(5, 7)}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi n={emVm} t="Em ventilação mecânica" />
        <Kpi n={evPend} t="Evolução do turno pendente" tom="alerta" />
        <Kpi n={pavPend} t="Bundle PAV do turno pendente" tom="alerta" />
        <Kpi n={pavN} t="Bundle com item não conforme" tom="alerta" />
      </div>
      {q.error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">Não foi possível carregar o mapa: {String((q.error as Error).message ?? q.error)}</div>
      ) : q.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando mapa…</div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr><th className="px-3 py-2 text-left">Leito</th><th className="px-3 py-2 text-left">Paciente</th><th className="px-3 py-2 text-left">Via aérea</th><th className="px-3 py-2 text-left">Suporte · modo</th><th className="px-3 py-2 text-left">Evolução do turno</th><th className="px-3 py-2 text-left">Bundle PAV</th><th /></tr>
            </thead>
            <tbody>
              {linhas.map(({ p, via, evoluido, modo, suporte, bundle }) => (
                <tr key={p.id} className="cursor-pointer border-t border-border hover:bg-muted" onClick={() => onAbrir(p)}>
                  <td className="px-3 py-2 font-bold text-primary">{p.bedNumber}</td>
                  <td className="px-3 py-2"><span className="block font-semibold">{p.name}</span><span className="text-xs text-muted-foreground">{p.age ?? ""}</span></td>
                  <td className="px-3 py-2">{via.tipo ? <><b>{via.tipo === "IOT" ? "TOT" : "TQT"}</b> · D{via.diasVm ?? "—"} de VM</> : <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-3 py-2">{suporte ? `${suporte}${modo ? ` · ${modo}` : ""}` : <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-3 py-2">{evoluido
                    ? <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">Feita</span>
                    : <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">Pendente</span>}</td>
                  <td className="px-3 py-2">{bundle
                    ? <span className={cn("text-xs font-semibold", bundle.conforme < bundle.total ? "text-destructive" : "text-emerald-700 dark:text-emerald-300")}>{bundle.conforme} de {bundle.total}</span>
                    : via.tipo ? <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">Não registrado</span> : <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-3 py-2"><ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
