import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, RefreshCw, ChevronDown, ChevronRight } from "lucide-react";
import { toast } from "sonner";

/**
 * Erros capturados na tela (tipo_evento 'erro_front') e relatos dos
 * profissionais ('relato_usuario'), gravados por src/lib/relatoErros.ts.
 */
interface Linha {
  id: string;
  tipo_evento: string;
  motivo: string | null;
  dados_novos: Record<string, unknown> | null;
  email_ator: string | null;
  criado_em: string;
}

type Filtro = "todos" | "erro_front" | "relato_usuario";

export function ErrosRelatosTab() {
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [abertos, setAbertos] = useState<Set<string>>(new Set());

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const tipos = filtro === "todos" ? ["erro_front", "relato_usuario"] : [filtro];
      const { data, error } = await supabase
        .from("logs_auditoria")
        .select("id, tipo_evento, motivo, dados_novos, email_ator, criado_em")
        .in("tipo_evento", tipos)
        .order("criado_em", { ascending: false })
        .limit(200);
      if (error) throw error;
      setLinhas((data ?? []) as unknown as Linha[]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao carregar registros");
    } finally {
      setCarregando(false);
    }
  }, [filtro]);

  useEffect(() => { void carregar(); }, [carregar]);

  const alternar = (id: string) =>
    setAbertos((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });

  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          {(["todos", "relato_usuario", "erro_front"] as Filtro[]).map((f) => (
            <Button key={f} size="sm" variant={filtro === f ? "default" : "outline"} onClick={() => setFiltro(f)}>
              {f === "todos" ? "Todos" : f === "relato_usuario" ? "Relatos" : "Erros da tela"}
            </Button>
          ))}
          <Button size="sm" variant="ghost" onClick={() => void carregar()} className="ml-auto gap-2">
            <RefreshCw className="h-4 w-4" /> Atualizar
          </Button>
        </div>
        {carregando ? (
          <div className="py-8 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : linhas.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">Nenhum registro.</p>
        ) : (
          <div className="divide-y divide-border/50">
            {linhas.map((l) => {
              const d = l.dados_novos ?? {};
              const aberto = abertos.has(l.id);
              return (
                <div key={l.id} className="py-2">
                  <button type="button" className="w-full text-left flex items-start gap-2" onClick={() => alternar(l.id)}>
                    {aberto ? <ChevronDown className="h-4 w-4 mt-0.5" /> : <ChevronRight className="h-4 w-4 mt-0.5" />}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant={l.tipo_evento === "relato_usuario" ? "default" : "destructive"} className="text-xs">
                          {l.tipo_evento === "relato_usuario" ? "Relato" : "Erro"}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {new Date(l.criado_em).toLocaleString("pt-BR", { timeZone: "America/Fortaleza" })}
                        </span>
                        <span className="text-xs text-muted-foreground">{String(d.rota ?? "")}</span>
                        {d.setor ? <span className="text-xs text-muted-foreground">· {String(d.setor)}</span> : null}
                        <span className="text-xs text-muted-foreground">· {l.email_ator ?? "—"}</span>
                      </div>
                      <p className="text-sm mt-1 whitespace-pre-wrap break-words">{l.motivo}</p>
                    </div>
                  </button>
                  {aberto && (
                    <pre className="mt-2 ml-6 text-xs bg-muted/50 rounded p-2 overflow-x-auto whitespace-pre-wrap break-all">
                      {JSON.stringify(d, null, 2)}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
