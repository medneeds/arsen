import { useState } from "react";
import { sectorLabelFromCode } from "@/lib/hospitalSectors";
import { supabase } from "@/integrations/supabase/client";
import { useHospital } from "@/contexts/HospitalContext";
import { useAuth } from "@/contexts/AuthContext";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { CheckCircle2, XCircle, Clock, Plus, Loader2, History } from "lucide-react";
import {
  aplicarEvento, lerAcompanhamento, proximasAcoes, ENCERRAMENTOS,
  type EventoRegulacao,
} from "@/lib/regulacaoAcompanhamento";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SlaBadge } from "@/components/sla/SlaBadge";

interface Props {
  requests: any[];
  typeFilter?: string;
  defaultRequestType?: string;
}

const REQUEST_TYPES = [
  { value: "interna", label: "Regulação interna" },
  { value: "externa_sisreg", label: "Externa · SISREG" },
  { value: "solicitacao_vaga", label: "Solicitação de vaga" },
  { value: "transferencia_interunidade", label: "Transferência interunidade" },
  { value: "alta_administrativa", label: "Alta administrativa" },
  { value: "bloqueio_interdicao", label: "Bloqueio / interdição" },
  { value: "parecer_regulatorio", label: "Parecer regulatório" },
];

const PRIORITIES = [
  { value: "verde", label: "Verde" },
  { value: "amarela", label: "Amarela" },
  { value: "vermelha", label: "Vermelha" },
];

export function NirRequestActions({ requests, typeFilter, defaultRequestType }: Props) {
  const { currentHospital, currentState } = useHospital();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    request_type: defaultRequestType || typeFilter || "interna",
    patient_name: "",
    patient_age: "",
    patient_record: "",
    origin_sector: "",
    destination_sector: "",
    priority: "amarela",
    reason: "",
    clinical_summary: "",
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["nir-regulation-requests"] });
    qc.invalidateQueries({ queryKey: ["nir-regulation-requests-all"] });
  };

  // MIGRAÇÃO: regulation_requests → regulacoes. A tabela nova exige `internacao_id`
  // NOT NULL e NÃO tem colunas para paciente avulso digitado à mão (patient_name,
  // patient_age, patient_record, origin_sector, reason, clinical_summary, department,
  // hospital_unit_id, state_id, requested_by_name). O cadastro manual de uma
  // solicitação sem internação vinculada é, portanto, INCOMPATÍVEL com o schema novo →
  // criação DEGRADADA (bloqueada com aviso). As regulações passam a nascer do fluxo
  // clínico (a partir de uma internação real). Ver MIGRACAO_DEGRADACOES.md.
  const create = async () => {
    toast({
      title: "Cadastro manual indisponível",
      description:
        "No schema novo, uma regulação é vinculada a uma internação existente. Abra a regulação a partir do paciente internado (não há mais cadastro avulso por nome).",
      variant: "destructive",
    });
  };

  // C1c/ARS-05: transicoes pela linha do tempo (regulacoes.acompanhamento).
  // Antes gravava so o status e usava "em_analise"/"negada", que o CHECK do banco
  // recusa (os botoes "Em análise" e "Negar" falhavam). Agora cada acao acrescenta
  // um evento datado com autor e grava so status validos; codigo SISREG e unidade
  // de destino vao nas colunas proprias. Leitura fresca + trava otimista em
  // atualizado_em evitam que dois operadores sobrescrevam a linha do tempo.
  type ReqNir = { id: string; patient_name?: string; codigo_sisreg?: string | null; destination_sector?: string | null };
  type LinhaReg = { acompanhamento: unknown; status: string; codigo_sisreg: string | null; unidade_destino: string | null; atualizado_em: string };
  const [acao, setAcao] = useState<{ req: ReqNir; evento: EventoRegulacao } | null>(null);
  const [dados, setDados] = useState({ codigoSisreg: "", unidadeDestino: "", motivo: "" });
  const [verHist, setVerHist] = useState<string | null>(null);

  const abrirAcao = (req: ReqNir, evento: EventoRegulacao) => {
    setDados({ codigoSisreg: req.codigo_sisreg ?? "", unidadeDestino: req.destination_sector ?? "", motivo: "" });
    setAcao({ req, evento });
  };

  const registrar = async () => {
    if (!acao || busy) return;
    setBusy(true);
    try {
      const { data: atual, error: e1 } = await supabase
        .from("regulacoes")
        .select("acompanhamento, status, codigo_sisreg, unidade_destino, atualizado_em")
        .eq("id", acao.req.id)
        .maybeSingle();
      if (e1 || !atual) throw new Error(e1?.message ?? "Regulação não encontrada");
      const linha = atual as unknown as LinhaReg;
      let por: string | null = null;
      if (user?.id) {
        const { data: prof } = await supabase.from("profissionais").select("nome").eq("user_id", user.id).maybeSingle();
        por = (prof as { nome?: string } | null)?.nome ?? user.email ?? null;
      }
      const r = aplicarEvento(linha, acao.evento, { ...dados, por, agora: new Date() });
      if (!r.update) {
        toast({ title: "Não registrado", description: r.erros.join("; "), variant: "destructive" });
        return;
      }
      const { data: gravado, error } = await supabase
        .from("regulacoes")
        .update(r.update as unknown as Record<string, never>)
        .eq("id", acao.req.id)
        .eq("atualizado_em", linha.atualizado_em)
        .select("id");
      if (error) throw new Error(error.message);
      if (!gravado || gravado.length === 0) {
        toast({ title: "Regulação alterada por outro operador", description: "A lista foi atualizada; confira e registre de novo.", variant: "destructive" });
        refresh();
        return;
      }
      toast({ title: `Registrado: ${acao.evento}` });
      setAcao(null);
      refresh();
    } catch (e) {
      toast({ title: "Erro ao registrar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const fmt = (iso: string) => {
    const d = new Date(iso);
    return isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  };

  return (
    <>
      <div className="flex items-center justify-end mb-2">
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5 mr-2" /> Nova solicitação
        </Button>
      </div>

      <div className="space-y-2">
        {requests.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground text-sm">
              Nenhuma solicitação. Clique em "Nova solicitação" para registrar.
            </CardContent>
          </Card>
        ) : (
          requests.map((req) => (
            <Card key={req.id} className="hover:shadow-sm transition-shadow-sm">
              <CardContent className="py-3 px-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="patient-id text-sm font-medium text-foreground truncate">{req.patient_name}</p>
                      <Badge variant="outline" className="text-xs">{req.priority}</Badge>
                      <Badge
                        variant={
                          req.status === "pendente" ? "secondary" :
                          req.status === "aprovada" || req.status === "concluida" ? "default" :
                          req.status === "negada" || req.status === "cancelada" ? "destructive" : "outline"
                        }
                        className="text-xs"
                      >
                        {req.status}
                      </Badge>
                      {(req.status === "pendente" || req.status === "em_analise") && (
                        <SlaBadge startAt={req.created_at} thresholds={[60, 120, 180]} compact />
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground flex-wrap">
                      {req.origin_sector && <span>De: {sectorLabelFromCode(req.origin_sector)}</span>}
                      {req.destination_sector && <span>→ {req.destination_sector}</span>}
                      {req.cid_primary && <span>· CID {req.cid_primary}</span>}
                      {req.codigo_sisreg && <span>· SISREG {req.codigo_sisreg}</span>}
                      {req.etapa && <span>· Etapa: {req.etapa}</span>}
                    </div>
                    {req.reason && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{req.reason}</p>}
                    {req.clinical_summary && (
                      <p className="text-xs text-muted-foreground/80 mt-1 italic line-clamp-2">{req.clinical_summary}</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-2 shrink-0">
                    {proximasAcoes(lerAcompanhamento(req.acompanhamento), req.db_status).map((ev) => {
                      const fim = (ENCERRAMENTOS as readonly string[]).includes(ev);
                      return (
                        <Button key={ev} size="sm" className="h-7 text-xs"
                          variant={ev === "Cancelada" ? "outline" : fim ? "destructive" : "default"}
                          onClick={() => abrirAcao(req, ev)}>
                          {fim ? <XCircle className="h-3 w-3 mr-1" /> : ev === "Recebido pelo NIR" ? <Clock className="h-3 w-3 mr-1" /> : <CheckCircle2 className="h-3 w-3 mr-1" />}
                          {ev}
                        </Button>
                      );
                    })}
                    <Button size="sm" variant="ghost" className="h-7 text-xs"
                      onClick={() => setVerHist(verHist === req.id ? null : req.id)}>
                      <History className="h-3 w-3 mr-1" /> Linha do tempo
                    </Button>
                  </div>
                </div>
                {verHist === req.id && (
                  <ol className="mt-3 border-l border-border pl-3 space-y-1">
                    {lerAcompanhamento(req.acompanhamento).length === 0 ? (
                      <li className="text-xs text-muted-foreground">Sem eventos registrados (regulação anterior ao acompanhamento).</li>
                    ) : lerAcompanhamento(req.acompanhamento).map((a, i) => (
                      <li key={i} className="text-xs">
                        <span className="tabular-nums text-muted-foreground">{fmt(a.data_hora)}</span>{" "}
                        <span className="font-medium">{a.evento}</span>
                        {a.detalhe && <span className="text-muted-foreground"> — {a.detalhe}</span>}
                        {a.por && <span className="text-muted-foreground"> · {a.por}</span>}
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* Dialog de criação */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Nova solicitação de regulação</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            <div className="col-span-2">
              <Label className="text-xs">Tipo</Label>
              <Select value={form.request_type} onValueChange={(v) => setForm({ ...form, request_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {REQUEST_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Paciente</Label>
              <Input value={form.patient_name} onChange={(e) => setForm({ ...form, patient_name: e.target.value.toUpperCase() })} placeholder="NOME COMPLETO" />
            </div>
            <div>
              <Label className="text-xs">Idade</Label>
              <Input value={form.patient_age} onChange={(e) => setForm({ ...form, patient_age: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Prontuário</Label>
              <Input value={form.patient_record} onChange={(e) => setForm({ ...form, patient_record: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Setor de origem</Label>
              <Input value={form.origin_sector} onChange={(e) => setForm({ ...form, origin_sector: e.target.value })} placeholder="ex.: sala_vermelha" />
            </div>
            <div>
              <Label className="text-xs">Setor de destino</Label>
              <Input value={form.destination_sector} onChange={(e) => setForm({ ...form, destination_sector: e.target.value })} placeholder="ex.: red, ucc" />
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Prioridade</Label>
              <Select value={form.priority} onValueChange={(v) => setForm({ ...form, priority: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PRIORITIES.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Motivo</Label>
              <Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Resumo clínico</Label>
              <Textarea
                value={form.clinical_summary}
                onChange={(e) => setForm({ ...form, clinical_summary: e.target.value })}
                className="min-h-[70px]"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={create} disabled={busy}>
              {busy && <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" />} Criar solicitação
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Registro de etapa do acompanhamento */}
      <Dialog open={!!acao} onOpenChange={(o) => { if (!o) setAcao(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{acao?.evento}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground"><span className="patient-id">{acao?.req.patient_name}</span></p>
            {acao?.evento === "Inserido na CRLM/SISREG" && (
              <div>
                <Label className="text-xs">Código SISREG / CRLM</Label>
                <Input value={dados.codigoSisreg} onChange={(e) => setDados({ ...dados, codigoSisreg: e.target.value })} autoFocus />
              </div>
            )}
            {acao?.evento === "Vaga autorizada" && (
              <div>
                <Label className="text-xs">Unidade de destino</Label>
                <Input value={dados.unidadeDestino} onChange={(e) => setDados({ ...dados, unidadeDestino: e.target.value })} autoFocus />
              </div>
            )}
            {acao && (ENCERRAMENTOS as readonly string[]).includes(acao.evento) && (
              <div>
                <Label className="text-xs">Motivo</Label>
                <Textarea value={dados.motivo} onChange={(e) => setDados({ ...dados, motivo: e.target.value })} className="min-h-[70px]" autoFocus />
              </div>
            )}
            {acao && !["Inserido na CRLM/SISREG", "Vaga autorizada", ...ENCERRAMENTOS].includes(acao.evento) && (
              <p className="text-xs text-muted-foreground">Será registrado com data, hora e seu nome na linha do tempo.</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAcao(null)}>Voltar</Button>
            <Button onClick={registrar} disabled={busy}>
              {busy && <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" />} Registrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

