import { useQuery } from "@tanstack/react-query";
import { Loader2, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { dietasDaPrescricao, situacaoNutricional, type Situacao } from "@/lib/nutricao";

/**
 * Lista de trabalho da nutricao por setor (C3/ARS-07, prancheta 3).
 * Mesmos leitos do mapa (usePatients, recebidos prontos) + as mesmas fontes da
 * tela do paciente: avaliacoes, monitoramentos, prescricao ativa e entrada da
 * internacao. "Ausencia nao alarma": so acende o que tem acao concreta.
 */
export interface PacienteLista { id: string; bedNumber: string | number | null; name: string; age?: string | number | null }

const TOM: Record<Situacao["tom"], string> = {
  vermelho: "bg-critical-soft text-critical-on-soft",
  laranja: "border border-warning-border bg-warning-soft text-warning-on-soft",
  ambar: "bg-warning-soft text-warning-on-soft",
  azul: "bg-primary/10 text-primary",
  verde: "bg-released-soft text-released-on-soft",
  neutro: "text-muted-foreground",
};

export function NutricaoLista({ pacientes, onAbrir }: { pacientes: PacienteLista[]; onAbrir: (p: PacienteLista) => void }) {
  const ids = pacientes.map((p) => p.id).sort();
  const q = useQuery({
    queryKey: ["nutri-lista", ids.join(",")],
    enabled: ids.length > 0,
    refetchInterval: 60_000,
    queryFn: async () => {
      const desde = new Date(Date.now() - 4 * 86_400_000).toISOString().slice(0, 10);
      // Prescricao vigente = a mais recente nao-rascunho por criado_em (mesma regra
      // de useNutricao). Antes vinham TODAS as prescricoes historicas com itens
      // (~2 MB para 10 leitos, a cada 60 s) para usar so a primeira de cada
      // internacao. Agora: lista leve (sem itens) para achar a vigente, e os itens
      // so dessas.
      const [int, av, mon, prIdx] = await Promise.all([
        supabase.from("internacoes").select("id, data_entrada").in("id", ids),
        supabase.from("avaliacoes_nutricionais").select("internacao_id, data_hora, proxima_reavaliacao, anulado_em").in("internacao_id", ids).is("anulado_em", null).order("data_hora", { ascending: false }),
        supabase.from("monitoramentos_nutricionais").select("internacao_id, data, adequacao_pct, status").in("internacao_id", ids).gte("data", desde).order("data", { ascending: false }),
        supabase.from("prescricoes").select("id, internacao_id, criado_em").in("internacao_id", ids).neq("status", "draft").order("criado_em", { ascending: false }),
      ]);
      for (const r of [int, av, mon, prIdx]) if (r.error) throw r.error;
      const primeiro = <T extends { internacao_id: string }>(rows: T[]) => { const m = new Map<string, T>(); for (const r of rows) if (!m.has(r.internacao_id)) m.set(r.internacao_id, r); return m; };
      const vigentes = [...primeiro((prIdx.data ?? []) as { id: string; internacao_id: string }[]).values()].map((r) => r.id);
      const pr = vigentes.length
        ? await supabase.from("prescricoes").select("internacao_id, itens").in("id", vigentes)
        : { data: [], error: null };
      if (pr.error) throw pr.error;
      return {
        entrada: new Map(((int.data ?? []) as { id: string; data_entrada: string | null }[]).map((r) => [r.id, r.data_entrada])),
        av: primeiro((av.data ?? []) as { internacao_id: string; data_hora: string; proxima_reavaliacao: string | null }[]),
        mon: primeiro(((mon.data ?? []) as { internacao_id: string; data: string; adequacao_pct: number | null; status: string }[])),
        pr: primeiro((pr.data ?? []) as { internacao_id: string; itens: unknown }[]),
      };
    },
  });

  if (q.isLoading) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando lista…</div>;
  if (q.error) return <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">Não foi possível carregar a lista: {String((q.error as Error).message ?? q.error)}</div>;
  const d = q.data!;
  const agora = new Date();
  const linhas = pacientes.map((p) => {
    const dietas = dietasDaPrescricao(d.pr.get(p.id)?.itens);
    const mon = d.mon.get(p.id) ?? null;
    const sit = situacaoNutricional({ agora, entradaIso: d.entrada.get(p.id) ?? null, ultimaAvaliacao: d.av.get(p.id) ?? null, ultimoMonitoramento: mon, dietas });
    return { p, dietas, mon, sit };
  });
  const conta = (k: Situacao["chave"]) => linhas.filter((l) => l.sit.some((s) => s.chave === k)).length;
  const kpis = [
    { l: "Avaliação inicial pendente", v: conta("avaliacao_pendente") },
    { l: "Reavaliações até amanhã", v: conta("reavaliar") },
    { l: "Abaixo de 80% da meta", v: conta("abaixo_meta") },
    { l: "Em jejum (prescrição)", v: conta("jejum") },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.l} className="rounded-lg border border-border bg-card p-3">
            <span className="block text-xs text-muted-foreground">{k.l}</span>
            <span className="text-2xl font-bold tabular-nums">{k.v}</span>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr><th className="px-3 py-2 text-left">Leito</th><th className="px-3 py-2 text-left">Paciente</th><th className="px-3 py-2 text-left">Dieta vigente (prescrição)</th><th className="px-3 py-2 text-left">Último % da meta</th><th className="px-3 py-2 text-left">Situação</th><th /></tr>
          </thead>
          <tbody>
            {linhas.map(({ p, dietas, mon, sit }) => (
              <tr key={p.id} className="cursor-pointer border-t border-border hover:bg-muted/50" onClick={() => onAbrir(p)}>
                <td className="px-3 py-2.5 font-bold">{p.bedNumber}</td>
                <td className="patient-id px-3 py-2.5 font-medium">{p.name}{p.age ? <span className="text-muted-foreground">, {p.age}</span> : null}</td>
                <td className="max-w-[20rem] truncate px-3 py-2.5" title={dietas.map((x) => x.texto).join(" + ")}>{dietas.length ? dietas.map((x) => x.texto.split(" · ").slice(0, 3).join(" · ")).join(" + ") : "—"}</td>
                <td className="px-3 py-2.5 tabular-nums">{mon?.adequacao_pct !== null && mon?.adequacao_pct !== undefined ? `${mon.adequacao_pct}% (${mon.data.slice(8, 10)}/${mon.data.slice(5, 7)})` : "—"}</td>
                <td className="px-3 py-2.5"><div className="flex flex-wrap gap-1">{sit.map((s) => <span key={s.chave} className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", TOM[s.tom])}>{s.texto}</span>)}</div></td>
                <td className="px-3 py-2.5"><button type="button" className="inline-flex items-center text-xs font-semibold text-primary" onClick={(e) => { e.stopPropagation(); onAbrir(p); }}>Abrir <ChevronRight className="h-3.5 w-3.5" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Só acende o que tem ação pendente. Avaliação inicial em até 48 h da internação; reavaliação pelo nível de assistência.</p>
    </div>
  );
}
