// AtmAtualizarDialog — "Atualizar" da Guia ATM (Direcao Clinica, 28/12/2026).
// Duas abas:
//  - Estender: so aumenta a duracao (justificativa obrigatoria).
//  - Editar: inicio, duracao/termino, sitio, justificativa clinica e cultura,
//    com justificativa da edicao e confirmacao por senha.
// Mostra o historico de atualizacoes do item e, depois de confirmar, oferece
// imprimir a guia atualizada. A regra mora em src/lib/atbAtualizacao.ts.
import React, { useEffect, useMemo, useState } from "react";
import { CalendarPlus, History, Pencil, Printer, ShieldCheck, AlertTriangle, FileDown } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PasswordConfirmDialog } from "@/components/PasswordConfirmDialog";
import { dataBR, dataTermino, duracaoDias, diaDeTerapia } from "@/lib/atbCurso";
import {
  MOTIVO_MINIMO, ROTULO_CAMPO_GUIA, mudancasGuia, validarEdicaoGuia,
  type CampoGuiaAtm, type EdicaoGuiaAtm, type ItemGuiaAtm, type NovosValoresGuia,
} from "@/lib/atbAtualizacao";

export type TipoAtualizacaoGuia = "extensao" | "edicao";

interface Props {
  /** Item em atualizacao (lido ao vivo do pai: o historico atualiza ao confirmar). */
  item: (ItemGuiaAtm & { name: string; dose?: string; route?: string; posology?: string }) | null;
  /** Aba inicial ao abrir. */
  abaInicial?: TipoAtualizacaoGuia;
  onOpenChange: (open: boolean) => void;
  /** Aplica no item da prescricao. `senhaConfirmada` so e true na edicao. */
  onAplicar: (itemId: string, novos: NovosValoresGuia, motivo: string, tipo: TipoAtualizacaoGuia, senhaConfirmada: boolean) => void;
  /**
   * Imprime a guia deste item com o carimbo GUIA ATUALIZADA. `assinaturaManual`:
   * via para imprimir/salvar em PDF e assinar a mao (aviso e campo de data).
   */
  onImprimirAtualizada?: (itemId: string, opcoes?: { assinaturaManual?: boolean }) => void;
}

const CULTURA = [
  { v: "sim", r: "Sim" },
  { v: "nao", r: "Não" },
  { v: "pendente", r: "Pendente" },
];

const valorLegivel = (campo: CampoGuiaAtm, v: string) => {
  if (!v) return "—";
  if (campo === "atbStartDate") return dataBR(v) || v;
  if (campo === "atbCultureCollected") return CULTURA.find((c) => c.v === v)?.r ?? v;
  return v;
};

const fmtQuando = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};

/** Duracao em dias a partir de inicio e ultimo dia (inclusivo). */
function diasEntre(inicio: string, fim: string): string {
  const d = diaDeTerapia(inicio, fim);
  return d && d > 0 ? String(d) : "";
}

export function AtmAtualizarDialog({ item, abaInicial = "extensao", onOpenChange, onAplicar, onImprimirAtualizada }: Props) {
  const [aba, setAba] = useState<TipoAtualizacaoGuia>(abaInicial);
  // Estender
  const [extDias, setExtDias] = useState("");
  const [extMotivo, setExtMotivo] = useState("");
  // Editar
  const [inicio, setInicio] = useState("");
  const [dias, setDias] = useState("");
  const [sitio, setSitio] = useState("");
  const [justClinica, setJustClinica] = useState("");
  const [culturaColhida, setCulturaColhida] = useState("");
  const [culturaResultado, setCulturaResultado] = useState("");
  const [motivoEdicao, setMotivoEdicao] = useState("");
  const [senhaAberta, setSenhaAberta] = useState(false);
  /** Depois de confirmar: oferece imprimir. */
  const [confirmado, setConfirmado] = useState<TipoAtualizacaoGuia | null>(null);

  const itemId = item?.id ?? null;
  useEffect(() => {
    if (!item) return;
    setAba(abaInicial);
    setExtDias(item.atbPlannedDays || "");
    setExtMotivo("");
    setInicio(item.atbStartDate || "");
    setDias(item.atbPlannedDays || "");
    setSitio(item.atbInfectionSite || "");
    setJustClinica(item.atbJustification || "");
    setCulturaColhida(item.atbCultureCollected || "");
    setCulturaResultado(item.atbCultureResult || "");
    setMotivoEdicao("");
    setConfirmado(null);
    // Reabre so quando troca de item (nao a cada atualizacao do proprio item).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId, abaInicial]);

  const novosEdicao: NovosValoresGuia = useMemo(() => ({
    atbStartDate: inicio,
    atbPlannedDays: dias,
    atbInfectionSite: sitio,
    atbJustification: justClinica,
    atbCultureCollected: culturaColhida,
    atbCultureResult: culturaResultado,
  }), [inicio, dias, sitio, justClinica, culturaColhida, culturaResultado]);

  if (!item) return null;

  const valExt = validarEdicaoGuia(item, { atbPlannedDays: extDias }, extMotivo, "extensao");
  const valEd = validarEdicaoGuia(item, novosEdicao, motivoEdicao, "edicao");
  const mudancasEd = mudancasGuia(item, novosEdicao);
  const fimAtual = dataTermino(item.atbStartDate, item.atbPlannedDays);
  const fimEd = dataTermino(inicio, dias);
  const fimExt = dataTermino(item.atbStartDate, extDias);
  const historico = [...(item.atbEdicoes ?? [])].reverse();

  const fechar = () => onOpenChange(false);

  const confirmarExtensao = () => {
    if (valExt.erro) return;
    onAplicar(item.id, { atbPlannedDays: String(duracaoDias(extDias)) }, extMotivo.trim(), "extensao", false);
    setConfirmado("extensao");
  };

  const confirmarEdicao = async () => {
    if (valEd.erro) return;
    const soMudancas: NovosValoresGuia = {};
    for (const m of mudancasEd) soMudancas[m.campo] = novosEdicao[m.campo];
    onAplicar(item.id, soMudancas, motivoEdicao.trim(), "edicao", true);
    setConfirmado("edicao");
  };

  const Avisos = ({ erro, avisos, mostrarErro }: { erro: string | null; avisos: string[]; mostrarErro: boolean }) => (
    <>
      {mostrarErro && erro && <p className="text-xs text-destructive">{erro}</p>}
      {!erro && avisos.map((a) => (
        <p key={a} className="text-xs text-warning-on-soft flex items-start gap-1">
          <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" /> {a}
        </p>
      ))}
    </>
  );

  return (
    <>
      <Dialog open={!!item} onOpenChange={(o) => { if (!o) fechar(); }}>
        <DialogContent className="max-w-lg max-h-[90dvh] flex flex-col gap-0 p-0 overflow-hidden">
          <DialogHeader className="px-4 py-3 border-b">
            <DialogTitle className="flex items-center gap-2 text-sm">
              <Pencil className="h-4 w-4 text-[hsl(217,70%,40%)]" /> Atualizar Guia ATM
            </DialogTitle>
            <DialogDescription className="text-xs">
              {item.name}{item.dose ? ` · ${item.dose}` : ""} — atual: início <strong>{dataBR(item.atbStartDate) || "—"}</strong>,
              {" "}{item.atbPlannedDays ? `${item.atbPlannedDays} dias` : "duração não definida"}
              {fimAtual ? <>, término previsto <strong>{dataBR(fimAtual)}</strong></> : null}.
              A atualização vale para o item da prescrição e para o impresso.
            </DialogDescription>
          </DialogHeader>

          {confirmado ? (
            <div className="px-4 py-5 space-y-3">
              <div className="rounded-md border border-released-border bg-released-soft/40 p-3 text-xs">
                <div className="font-medium flex items-center gap-1 mb-1">
                  <ShieldCheck className="h-3.5 w-3.5" /> {confirmado === "edicao" ? "Edição registrada" : "Extensão registrada"}
                </div>
                Início <strong>{dataBR(item.atbStartDate) || "—"}</strong> · {item.atbPlannedDays || "—"} dias
                {fimAtual ? <> · término previsto <strong>{dataBR(fimAtual)}</strong></> : null}.
                <div className="mt-1 text-muted-foreground">
                  Vai para o banco ao salvar ou validar a prescrição, junto com o registro de auditoria.
                </div>
              </div>
              {onImprimirAtualizada && (
                <div className="rounded-md border p-3 text-xs space-y-1">
                  <div className="font-medium">Assinatura manual</div>
                  <div className="text-muted-foreground">
                    "Gerar PDF para assinar" abre a guia atualizada com aviso de assinatura manual e campo de data.
                    Na janela que abrir, escolha a impressora ou <strong>Salvar como PDF</strong>; depois assine e carimbe.
                  </div>
                </div>
              )}
            </div>
          ) : (
            <Tabs value={aba} onValueChange={(v) => setAba(v as TipoAtualizacaoGuia)} className="flex-1 min-h-0 flex flex-col">
              <TabsList className="mx-4 mt-3 grid grid-cols-2 w-auto self-start">
                <TabsTrigger value="extensao" className="text-xs gap-1"><CalendarPlus className="h-3.5 w-3.5" /> Estender</TabsTrigger>
                <TabsTrigger value="edicao" className="text-xs gap-1"><Pencil className="h-3.5 w-3.5" /> Editar</TabsTrigger>
              </TabsList>
              {/* Rolagem nativa (30/12/2026): o ScrollArea do Radix com so max-h
                  nao tem altura definida; o viewport crescia com o conteudo e a
                  raiz (overflow-hidden) cortava a justificativa sem barra de
                  rolagem. flex-1 + min-h-0 dentro do DialogContent (max-h 90vh)
                  rola e mantem o rodape com o botao de confirmar sempre visivel. */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
                <TabsContent value="extensao" className="m-0 px-4 py-3 space-y-3">
                  <p className="text-xs text-muted-foreground">Mantém o início e amplia a duração planejada.</p>
                  <div className="space-y-1">
                    <Label className="text-xs font-medium">Nova duração total (dias)</Label>
                    <Input type="number" min={(duracaoDias(item.atbPlannedDays) ?? 0) + 1} value={extDias} onChange={(e) => setExtDias(e.target.value)} className="h-8 text-sm w-32" />
                    {fimExt && !valExt.erro && <p className="text-xs text-released-on-soft">Nova previsão de término: <strong>{dataBR(fimExt)}</strong></p>}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-medium">Justificativa da extensão (mín. {MOTIVO_MINIMO} caracteres)</Label>
                    <Textarea value={extMotivo} onChange={(e) => setExtMotivo(e.target.value)} placeholder="Ex.: aguardar cultura; resposta clínica parcial; orientação da CCIH…" className="text-xs min-h-[64px] resize-none" />
                  </div>
                  <Avisos erro={valExt.erro} avisos={valExt.avisos} mostrarErro={extDias !== (item.atbPlannedDays || "") || extMotivo.length > 0} />
                </TabsContent>

                <TabsContent value="edicao" className="m-0 px-4 py-3 space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Para corrigir início (ex.: antibiótico indisponível no hospital), término ou dados da guia. Exige justificativa e senha.
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs font-medium">Início</Label>
                      <Input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} className="h-8 text-xs" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-medium">Duração (dias)</Label>
                      <Input type="number" min={1} value={dias} onChange={(e) => setDias(e.target.value)} className="h-8 text-xs" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-medium">Término previsto</Label>
                      <Input
                        type="date"
                        value={fimEd ?? ""}
                        min={inicio || undefined}
                        onChange={(e) => { const n = diasEntre(inicio, e.target.value); if (n) setDias(n); }}
                        className="h-8 text-xs"
                        title="Último dia de tratamento; ajusta a duração"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-medium">Sítio de infecção</Label>
                    <Input value={sitio} onChange={(e) => setSitio(e.target.value)} className="h-8 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-medium">Justificativa clínica (sai na guia)</Label>
                    <Textarea value={justClinica} onChange={(e) => setJustClinica(e.target.value)} className="text-xs min-h-[56px]" />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs font-medium">Cultura colhida</Label>
                      <Select value={culturaColhida || undefined} onValueChange={setCulturaColhida}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="—" /></SelectTrigger>
                        <SelectContent>{CULTURA.map((c) => <SelectItem key={c.v} value={c.v} className="text-xs">{c.r}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1 col-span-2">
                      <Label className="text-xs font-medium">Resultado de cultura</Label>
                      <Input value={culturaResultado} onChange={(e) => setCulturaResultado(e.target.value)} className="h-8 text-xs" />
                    </div>
                  </div>
                  {mudancasEd.length > 0 && (
                    <div className="rounded-md border bg-muted/40 p-2 text-xs space-y-0.5">
                      <div className="font-medium">O que muda:</div>
                      {mudancasEd.map((m) => (
                        <div key={m.campo}>
                          {ROTULO_CAMPO_GUIA[m.campo]}: <span className="line-through text-muted-foreground">{valorLegivel(m.campo, m.antes)}</span> → <strong>{valorLegivel(m.campo, m.depois)}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="space-y-1">
                    <Label className="text-xs font-medium">Justificativa da edição (mín. {MOTIVO_MINIMO} caracteres)</Label>
                    <Textarea value={motivoEdicao} onChange={(e) => setMotivoEdicao(e.target.value)} placeholder="Ex.: antibiótico indisponível na farmácia; início real em …" className="text-xs min-h-[56px] resize-none" />
                  </div>
                  <Avisos erro={valEd.erro} avisos={valEd.avisos} mostrarErro={mudancasEd.length > 0 || motivoEdicao.length > 0} />
                </TabsContent>

                <div className="px-4 pb-3">
                  <div className="text-xs font-medium flex items-center gap-1 mb-1 text-muted-foreground">
                    <History className="h-3.5 w-3.5" /> Histórico de atualizações ({historico.length})
                  </div>
                  {historico.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Nenhuma atualização registrada nesta guia.</p>
                  ) : (
                    <div className="space-y-2">
                      {historico.map((e: EdicaoGuiaAtm) => (
                        <div key={e.id} className="rounded-md border p-2 text-xs">
                          <div className="flex flex-wrap gap-x-2">
                            <strong>{e.tipo === "edicao" ? "Edição" : "Extensão"}</strong>
                            <span>{fmtQuando(e.em)}</span>
                            <span className="text-muted-foreground">{e.por.nome}{e.por.crm ? ` · CRM ${e.por.crm}` : ""}</span>
                            {e.senhaConfirmada && <span className="text-released-on-soft inline-flex items-center gap-0.5"><ShieldCheck className="h-3 w-3" /> senha</span>}
                          </div>
                          {e.mudancas.map((m) => (
                            <div key={m.campo}>{ROTULO_CAMPO_GUIA[m.campo]}: {valorLegivel(m.campo, m.antes)} → {valorLegivel(m.campo, m.depois)}</div>
                          ))}
                          <div className="text-muted-foreground">Justificativa: {e.motivo}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </Tabs>
          )}

          <DialogFooter className="px-4 py-3 border-t gap-2">
            <Button variant="outline" size="sm" onClick={fechar}>{confirmado ? "Fechar" : "Cancelar"}</Button>
            {confirmado ? (
              onImprimirAtualizada && (
                <>
                  <Button size="sm" variant="outline" onClick={() => onImprimirAtualizada(item.id)} className="gap-1">
                    <Printer className="h-3.5 w-3.5" /> Imprimir
                  </Button>
                  <Button size="sm" onClick={() => onImprimirAtualizada(item.id, { assinaturaManual: true })} className="gap-1 bg-[hsl(217,70%,40%)] hover:bg-[hsl(217,72%,36%)] text-white">
                    <FileDown className="h-3.5 w-3.5" /> Gerar PDF para assinar
                  </Button>
                </>
              )
            ) : aba === "extensao" ? (
              <Button size="sm" disabled={!!valExt.erro} onClick={confirmarExtensao} className="gap-1 bg-released hover:bg-released text-white">
                <CalendarPlus className="h-3.5 w-3.5" /> Confirmar extensão
              </Button>
            ) : (
              <Button size="sm" disabled={!!valEd.erro} onClick={() => setSenhaAberta(true)} className="gap-1 bg-[hsl(217,70%,40%)] hover:bg-[hsl(217,72%,36%)] text-white">
                <ShieldCheck className="h-3.5 w-3.5" /> Confirmar com senha
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PasswordConfirmDialog
        open={senhaAberta}
        onOpenChange={setSenhaAberta}
        title="Confirmar edição da Guia ATM"
        description="Digite sua senha para registrar a edição da guia de antimicrobiano."
        actionLabel="Confirmar edição"
        onConfirmed={async () => { await confirmarEdicao(); setSenhaAberta(false); }}
      />
    </>
  );
}
