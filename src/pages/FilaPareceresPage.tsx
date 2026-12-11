import { useCallback, useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { UserCheck, Printer, MessageSquareText, RefreshCw, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { resolveSectorCode } from "@/config/sectorCoverage";
import { getSectorDisplayLabel } from "@/utils/bedNaming";
import { PlatformHeader } from "@/components/layout/PlatformHeader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { sanitizeRichHtml } from "@/components/ui/rich-text-editor";
import { useMinhasEspecialidades } from "@/hooks/useMinhasEspecialidades";
import { diretorioPorIds, type ProfissionalDiretorio } from "@/lib/especialidadesDb";
import { normalizeSolicitacao, applyAuthor } from "@/lib/solicitacaoNormalize";
import { printRequisitionGuideWithGasometriaPrompt } from "@/lib/printRequisitionWithGasometriaPrompt";
import {
  aplicarResposta,
  autoriaResposta,
  DIAS_FILA_PADRAO,
  inicioDaJanela,
  ordenarFila,
  pedidoNaMinhaFila,
  pendentesParaMim,
  respostasDoPedido,
  especialidadesDoPedido,
  type EspecialidadePedida,
} from "@/lib/parecerResposta";

/**
 * Fila "Pareceres da minha especialidade".
 *
 * Mostra os pedidos de parecer (solicitacoes_exame, categoria 'parecer') dos
 * ultimos 7 dias cuja especialidade bate com as cadastradas pelo admin para o
 * profissional logado. Responder grava em resultado_dados.pareceres (uma
 * resposta por especialidade) e consolida resultado_texto. A guia impressa traz
 * a resposta do sistema e mantem o quadro em branco para resposta a mao.
 */

const SELECT = `
  id, internacao_id, categoria, itens, prioridade, status, indicacao_clinica,
  observacoes, resultado_texto, resultado_dados, concluido_em, solicitado_por,
  criado_em, atualizado_em,
  internacao:internacoes!solicitacoes_exame_internacao_id_fkey(
    status,
    paciente:pacientes(nome_completo, nome_social),
    leito:leitos(numero),
    setor:setores(nome)
  )
`;

interface LinhaParecer {
  id: string;
  internacao_id: string;
  categoria: string;
  itens: unknown;
  prioridade: string | null;
  status: string;
  indicacao_clinica: string | null;
  observacoes: string | null;
  resultado_texto: string | null;
  resultado_dados: unknown;
  concluido_em: string | null;
  solicitado_por: string | null;
  criado_em: string;
  atualizado_em: string;
  internacao?: {
    status?: string | null;
    paciente?: { nome_completo?: string | null; nome_social?: string | null } | null;
    leito?: { numero?: string | null } | null;
    setor?: { nome?: string | null } | null;
  } | null;
}

const DIAS_RESPONDIDOS = 30;

function nomePaciente(l: LinhaParecer): string {
  const p = l.internacao?.paciente;
  return p?.nome_social || p?.nome_completo || "Paciente";
}

function localPaciente(l: LinhaParecer): string {
  const setor = l.internacao?.setor?.nome || "";
  const leito = l.internacao?.leito?.numero || "";
  return [setor, leito ? `Leito ${leito}` : ""].filter(Boolean).join(" · ");
}

function dataHora(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : format(d, "dd/MM HH:mm", { locale: ptBR });
}

export default function FilaPareceresPage() {
  const eu = useMinhasEspecialidades();
  const minhas = useMemo(() => eu.especialidades.map((e) => e.especialidade), [eu.especialidades]);

  const [linhas, setLinhas] = useState<LinhaParecer[]>([]);
  const [respondidas, setRespondidas] = useState<LinhaParecer[]>([]);
  const [diretorio, setDiretorio] = useState<Map<string, ProfissionalDiretorio>>(new Map());
  const [carregando, setCarregando] = useState(false);
  const [aberto, setAberto] = useState<{ linha: LinhaParecer; alvo: EspecialidadePedida; opcoes: EspecialidadePedida[] } | null>(null);
  const [texto, setTexto] = useState("");
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    if (minhas.length === 0) { setLinhas([]); setRespondidas([]); return; }
    setCarregando(true);
    try {
      const agora = new Date();
      const [pend, resp] = await Promise.all([
        supabase
          .from("solicitacoes_exame")
          .select(SELECT)
          .eq("categoria", "parecer")
          .in("status", ["pendente", "em_andamento"])
          .gte("criado_em", inicioDaJanela(agora))
          .order("criado_em", { ascending: true })
          .limit(500),
        supabase
          .from("solicitacoes_exame")
          .select(SELECT)
          .eq("categoria", "parecer")
          .in("status", ["em_andamento", "concluido"])
          .gte("atualizado_em", inicioDaJanela(agora, DIAS_RESPONDIDOS))
          .order("atualizado_em", { ascending: false })
          .limit(500),
      ]);
      if (pend.error) throw pend.error;
      if (resp.error) throw resp.error;
      const pendentes = ordenarFila(
        ((pend.data ?? []) as unknown as LinhaParecer[]).filter((l) => pedidoNaMinhaFila(l, minhas, agora)),
      );
      const minhasRespostas = ((resp.data ?? []) as unknown as LinhaParecer[]).filter((l) =>
        Object.values(respostasDoPedido(l.resultado_dados)).some((r) => r.por_id === eu.profissionalId),
      );
      setLinhas(pendentes);
      setRespondidas(minhasRespostas);
      const ids = [...pendentes, ...minhasRespostas].map((l) => l.solicitado_por).filter((x): x is string => !!x);
      setDiretorio(await diretorioPorIds(ids));
    } catch (e) {
      console.error("[FilaPareceres] carregar falhou:", e);
      toast.error("Não foi possível carregar os pareceres.");
    } finally {
      setCarregando(false);
    }
  }, [minhas, eu.profissionalId]);

  useEffect(() => { void carregar(); }, [carregar]);

  // Card com estado do banco nasce com o gatilho de atualizacao (CLAUDE.md).
  useEffect(() => {
    if (minhas.length === 0) return;
    const ch = supabase
      .channel("fila-pareceres")
      .on("postgres_changes", { event: "*", schema: "public", table: "solicitacoes_exame" }, () => { void carregar(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [carregar, minhas.length]);

  const abrirResposta = (linha: LinhaParecer) => {
    const opcoes = pendentesParaMim(linha, minhas);
    if (opcoes.length === 0) { toast.info("Este parecer já foi respondido."); return; }
    setTexto("");
    setAberto({ linha, alvo: opcoes[0], opcoes });
  };

  const salvar = async () => {
    if (!aberto || !eu.profissionalId) return;
    if (!texto.trim()) { toast.error("Escreva a resposta do parecer."); return; }
    setSalvando(true);
    try {
      // Le o estado atual e grava com trava otimista (atualizado_em): se outra
      // especialidade respondeu no meio tempo, rele e reaplica — nenhuma resposta
      // sobrescreve a outra.
      for (let tentativa = 0; tentativa < 3; tentativa++) {
        const { data: atual, error: errLe } = await supabase
          .from("solicitacoes_exame")
          .select("id, itens, status, resultado_dados, atualizado_em")
          .eq("id", aberto.linha.id)
          .maybeSingle();
        if (errLe) throw errLe;
        if (!atual) throw new Error("Pedido não encontrado.");
        if (atual.status === "cancelado") throw new Error("Este pedido foi cancelado pelo solicitante.");
        if (respostasDoPedido(atual.resultado_dados)[aberto.alvo.chave]) {
          throw new Error(`${aberto.alvo.canonica ?? aberto.alvo.original} já foi respondido por outro profissional.`);
        }
        const upd = aplicarResposta(atual, aberto.alvo.chave, {
          texto,
          por_id: eu.profissionalId,
          por_nome: eu.nome,
          por_conselho: eu.conselho,
          em: new Date().toISOString(),
        });
        const { data: gravado, error: errGrava } = await supabase
          .from("solicitacoes_exame")
          .update({
            status: upd.status,
            resultado_texto: upd.resultado_texto,
            resultado_dados: upd.resultado_dados as never,
            ...(upd.completo ? { concluido_em: new Date().toISOString(), concluido_por: eu.profissionalId } : {}),
          })
          .eq("id", aberto.linha.id)
          .eq("atualizado_em", atual.atualizado_em)
          .select("id");
        if (errGrava) throw errGrava;
        if (gravado && gravado.length > 0) {
          toast.success(upd.completo ? "Parecer respondido." : "Resposta registrada; aguardando as demais especialidades.");
          setAberto(null);
          setTexto("");
          void carregar();
          return;
        }
        // zero linhas: mudou no meio tempo (ou RLS bloqueou) — tenta de novo
      }
      throw new Error("Não foi possível gravar: o pedido mudou ou você não tem permissão. Recarregue e tente de novo.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Erro ao salvar";
      console.error("[FilaPareceres] salvar falhou:", e);
      toast.error(msg);
    } finally {
      setSalvando(false);
    }
  };

  const imprimir = async (l: LinhaParecer) => {
    try {
      const sol = l.solicitado_por ? diretorio.get(l.solicitado_por) : undefined;
      const req = applyAuthor(
        {
          ...normalizeSolicitacao(l, {
            patientName: nomePaciente(l),
            patientBed: l.internacao?.leito?.numero || "",
            patientSector: resolveSectorCode(l.internacao?.setor?.nome) || l.internacao?.setor?.nome || "",
          }),
        },
        sol ? { id: sol.id, nome: sol.nome, crm: sol.numero_conselho } : null,
      );
      await printRequisitionGuideWithGasometriaPrompt(req, (s) => getSectorDisplayLabel(s));
    } catch (e) {
      console.error("[FilaPareceres] impressao falhou:", e);
      toast.error("Não foi possível preparar a guia.");
    }
  };

  const Cartao = ({ l, modo }: { l: LinhaParecer; modo: "pendente" | "respondido" }) => {
    const sol = l.solicitado_por ? diretorio.get(l.solicitado_por) : undefined;
    const minhasPend = pendentesParaMim(l, minhas);
    const respostas = respostasDoPedido(l.resultado_dados);
    const todas = especialidadesDoPedido(l.itens);
    const internacaoEncerrada = l.internacao?.status && l.internacao.status !== "ativa";
    return (
      <Card className="border">
        <CardContent className="p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {l.prioridade === "urgente" && <Badge variant="destructive">Urgente</Badge>}
            {todas.map((e) => (
              <Badge key={e.chave} variant={respostas[e.chave] ? "secondary" : "outline"}>
                {e.canonica ?? e.original}{respostas[e.chave] ? " ✓" : ""}
              </Badge>
            ))}
            {internacaoEncerrada && <Badge variant="outline">Internação: {l.internacao?.status}</Badge>}
            <span className="ml-auto text-xs text-muted-foreground">Pedido em {dataHora(l.criado_em)}</span>
          </div>
          <div>
            <div className="text-sm font-semibold uppercase tracking-wide">{nomePaciente(l)}</div>
            <div className="text-xs text-muted-foreground">
              {localPaciente(l) || "Local não informado"} · Solicitante: {sol ? `${sol.nome}${sol.numero_conselho ? ` (CRM ${sol.numero_conselho})` : ""}` : "—"}
            </div>
          </div>
          {l.indicacao_clinica && (
            <div
              className="text-sm rounded-md bg-muted/40 p-2 max-h-40 overflow-y-auto"
              dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(l.indicacao_clinica) }}
            />
          )}
          {Object.values(respostas).map((r) => (
            <div key={r.especialidade + r.em} className="text-sm rounded-md border-l-2 border-primary pl-2">
              <div className="text-xs text-muted-foreground">{r.especialidade} — {autoriaResposta(r)}</div>
              <div className="whitespace-pre-wrap">{r.texto}</div>
            </div>
          ))}
          <div className="flex flex-wrap gap-2 justify-end">
            <Button size="sm" variant="outline" onClick={() => void imprimir(l)}>
              <Printer className="h-4 w-4 mr-1" /> Imprimir guia
            </Button>
            {modo === "pendente" && minhasPend.length > 0 && (
              <Button size="sm" onClick={() => abrirResposta(l)}>
                <MessageSquareText className="h-4 w-4 mr-1" /> Responder
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-4 p-4 max-w-4xl mx-auto">
      <PlatformHeader
        variant="institutional"
        eyebrow="Pareceres"
        title="Pareceres da minha especialidade"
        icon={UserCheck}
        subtitle={minhas.length ? minhas.join(" · ") : undefined}
        actions={
          <Button size="sm" variant="outline" onClick={() => void carregar()} disabled={carregando}>
            {carregando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          </Button>
        }
      />

      {eu.loading ? (
        <div className="text-sm text-muted-foreground">Carregando…</div>
      ) : eu.erro ? (
        <div className="text-sm text-destructive">Não foi possível carregar suas especialidades: {eu.erro}</div>
      ) : minhas.length === 0 ? (
        <Card><CardContent className="p-4 text-sm">
          Nenhuma especialidade cadastrada para você. A especialidade (e o RQE) é cadastrada pelo
          administrador do hospital em Gestão de Usuários. Depois disso, os pedidos de parecer da sua
          especialidade aparecem aqui.
        </CardContent></Card>
      ) : (
        <Tabs defaultValue="pendentes">
          <TabsList>
            <TabsTrigger value="pendentes">Pendentes ({linhas.length})</TabsTrigger>
            <TabsTrigger value="respondidos">Respondidos por mim ({respondidas.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="pendentes" className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Pedidos dos últimos {DIAS_FILA_PADRAO} dias ainda sem resposta da sua especialidade. Urgentes primeiro.
              A guia impressa continua valendo para resposta à mão.
            </p>
            {linhas.length === 0 && !carregando && (
              <div className="text-sm text-muted-foreground">Nenhum parecer pendente.</div>
            )}
            {linhas.map((l) => <Cartao key={l.id} l={l} modo="pendente" />)}
          </TabsContent>
          <TabsContent value="respondidos" className="space-y-2">
            <p className="text-xs text-muted-foreground">Últimos {DIAS_RESPONDIDOS} dias.</p>
            {respondidas.length === 0 && !carregando && (
              <div className="text-sm text-muted-foreground">Nenhuma resposta sua no período.</div>
            )}
            {respondidas.map((l) => <Cartao key={l.id} l={l} modo="respondido" />)}
          </TabsContent>
        </Tabs>
      )}

      <Dialog open={!!aberto} onOpenChange={(o) => { if (!o && !salvando) setAberto(null); }}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Responder parecer</DialogTitle>
            <DialogDescription>
              {aberto ? `${nomePaciente(aberto.linha)} · ${localPaciente(aberto.linha)}` : ""}
            </DialogDescription>
          </DialogHeader>
          {aberto && aberto.opcoes.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {aberto.opcoes.map((o) => (
                <Button
                  key={o.chave}
                  size="sm"
                  variant={o.chave === aberto.alvo.chave ? "default" : "outline"}
                  onClick={() => setAberto({ ...aberto, alvo: o })}
                >
                  {o.canonica ?? o.original}
                </Button>
              ))}
            </div>
          )}
          {aberto && (
            <div className="text-xs text-muted-foreground">
              Respondendo como <strong>{aberto.alvo.canonica ?? aberto.alvo.original}</strong> — {eu.nome}
              {eu.conselho ? ` (CRM ${eu.conselho})` : ""}
            </div>
          )}
          <Textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={10}
            placeholder="Avaliação, conduta sugerida e seguimento."
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setAberto(null)} disabled={salvando}>Cancelar</Button>
            <Button onClick={() => void salvar()} disabled={salvando || !texto.trim()}>
              {salvando && <Loader2 className="h-4 w-4 mr-1 animate-spin" />} Salvar resposta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
