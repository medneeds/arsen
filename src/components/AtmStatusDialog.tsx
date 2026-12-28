// AtmStatusDialog — Pop-up de acompanhamento da Guia ATM.
// 2 abas: STATUS (antibióticos em curso, com dia de terapia auto-calculado)
//        e NOVA (acréscimo vs troca → abre AntimicrobialGuideDialog do zero).
// Não edita guias autorizadas; apenas permite suspender e iniciar nova.
import React, { useMemo, useState } from "react";
import { format, parseISO, differenceInHours } from "date-fns";
import { dataBR, dataTermino, diaDeTerapia } from "@/lib/atbCurso";
import { ptBR } from "date-fns/locale";
import { Shield, Activity, Plus, AlertTriangle, Clock, Ban, ChevronRight, CalendarDays, Timer, Printer, CalendarPlus } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { AtmPrintEntry } from "@/lib/printAtmGuide";
import type { EdicaoGuiaAtm, NovosValoresGuia } from "@/lib/atbAtualizacao";
import { AtmAtualizarDialog, type TipoAtualizacaoGuia } from "@/components/AtmAtualizarDialog";

export interface AtmStatusItem {
  id: string;
  name: string;
  presentation?: string;
  dose: string;
  quantity?: string;
  quantityUnit?: string;
  route: string;
  posology: string;
  status: 'active' | 'suspended' | string;
  atbStartDate?: string;
  atbPlannedDays?: string;
  atbInfectionSite?: string;
  atbJustification?: string;
  atbCultureCollected?: string;
  atbCultureResult?: string;
  /** Snapshot imutavel da 1a via emitida — usado verbatim na reimpressao (2a via). */
  atbGuideSnapshot?: AtmPrintEntry;
  /** Historico de atualizacoes (edicao/extensao) da guia. */
  atbEdicoes?: EdicaoGuiaAtm[];
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeItems: AtmStatusItem[];
  onSuspendItem?: (itemId: string) => void;
  /**
   * Reimpressão (2ª via) da Guia ATM de um antibiótico já validado e em curso.
   * Usa dados preservados no item; campos não persistidos saem em branco.
   */
  onReprintItem?: (item: AtmStatusItem) => void;
  /**
   * Reimpressão consolidada — gera UMA Guia ATM contendo TODOS os antibióticos
   * em curso (cada um como um bloco "ATM N"). Útil quando o paciente tem 2+
   * antibióticos validados e a farmácia/CCIH precisa do conjunto completo.
   */
  onReprintAll?: (items: AtmStatusItem[]) => void;
  /**
   * Dispara o fluxo de nova ATB. Recebe o modo escolhido e os ids selecionados
   * para suspensão (apenas em modo 'troca').
   */
  onStartNew: (mode: 'acrescimo' | 'troca' | 'inicial', suspendIds: string[]) => void;
  /**
   * Estende a duração de um ATB em curso sem criar novo episódio.
   * Atualiza apenas atbPlannedDays do item existente.
   */
  onExtendItem?: (itemId: string, newPlannedDays: number, justification: string) => void;
  /**
   * "Atualizar" (28/12/2026): extensao ou edicao (com senha) da guia, aplicada
   * no item da prescricao com historico. Quando presente, substitui o Estender.
   */
  onUpdateGuide?: (itemId: string, novos: NovosValoresGuia, motivo: string, tipo: TipoAtualizacaoGuia, senhaConfirmada: boolean) => void;
  /** Imprime a guia de um item com o carimbo GUIA ATUALIZADA (opcional: via para assinatura manual). */
  onPrintUpdated?: (itemId: string, opcoes?: { assinaturaManual?: boolean }) => void;
}

// Fonte única (atbCurso, 14/12/2026): D e término em data civil de Fortaleza,
// mesma conta da prescrição, do impresso e da regulação.
function dayOfTherapy(startDate?: string): number | null {
  return diaDeTerapia(startDate);
}

function endDate(startDate?: string, plannedDays?: string): string | null {
  const fim = dataTermino(startDate, plannedDays);
  return fim ? dataBR(fim) : null;
}

export function AtmStatusDialog({
  open, onOpenChange, activeItems, onSuspendItem, onReprintItem, onReprintAll, onStartNew, onExtendItem,
  onUpdateGuide, onPrintUpdated,
}: Props) {
  // Atualizar: id do item (lido ao vivo de activeItems para o historico refletir a confirmacao).
  const [atualizarId, setAtualizarId] = useState<string | null>(null);
  const atualizarItem = atualizarId ? activeItems.find((i) => i.id === atualizarId) ?? null : null;
  const [tab, setTab] = useState<'status' | 'nova'>('status');
  const [novaMode, setNovaMode] = useState<'acrescimo' | 'troca'>('acrescimo');
  const [trocaIds, setTrocaIds] = useState<Set<string>>(new Set());

  // Mini-modal de extensão de tratamento
  const [extendItem, setExtendItem] = useState<AtmStatusItem | null>(null);
  const [extendDays, setExtendDays] = useState('');
  const [extendJustification, setExtendJustification] = useState('');

  const currentDays = extendItem ? parseInt(extendItem.atbPlannedDays || '0', 10) : 0;
  const newDays = parseInt(extendDays, 10);
  const extendValid = Number.isFinite(newDays) && newDays > currentDays;

  const handleConfirmExtend = () => {
    if (!extendItem || !extendValid || !onExtendItem) return;
    onExtendItem(extendItem.id, newDays, extendJustification.trim());
    setExtendItem(null);
    setExtendDays('');
    setExtendJustification('');
  };

  const hasActive = activeItems.length > 0;

  // Reset ao abrir — se não há ATB ativa, já abre direto na aba "Nova ATB"
  // (evita o usuário cair numa tela vazia e não saber como prosseguir)
  React.useEffect(() => {
    if (open) {
      setTab(activeItems.length > 0 ? 'status' : 'nova');
      setNovaMode('acrescimo');
      setTrocaIds(new Set());
    }
  }, [open, activeItems.length]);

  const novaModeEffective: 'acrescimo' | 'troca' | 'inicial' = useMemo(() => {
    if (!hasActive) return 'inicial';
    return novaMode;
  }, [hasActive, novaMode]);

  const handleProceed = () => {
    const suspendIds = novaModeEffective === 'troca' ? Array.from(trocaIds) : [];
    if (novaModeEffective === 'troca' && suspendIds.length === 0) {
      // sem seleção: ainda assim sinaliza troca para que a guia já abra com aviso
    }
    // IMPORTANTE: dispara onStartNew ANTES de fechar — assim o pai pode usar
    // pendingAntimicrobialMed (vindo da busca) para semear a guia antes do
    // cleanup do onOpenChange limpar esse estado.
    onStartNew(novaModeEffective, suspendIds);
    onOpenChange(false);
  };

  return (
  <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[88vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-4 py-3 border-b bg-[hsl(217,55%,96%)]/50">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Shield className="h-5 w-5 text-[hsl(217,70%,40%)]" />
            Guia ATM — Antimicrobianos
          </DialogTitle>
          <DialogDescription className="text-xs">
            Acompanhe os antibióticos em curso ou inicie uma nova solicitação.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(v) => setTab(v as any)} className="flex-1 flex flex-col min-h-0">
          <TabsList className="mx-4 mt-3 grid grid-cols-2 w-auto self-start">
            <TabsTrigger value="status" className="text-xs gap-2 data-[state=active]:text-[hsl(217,72%,36%)] data-[state=active]:border-b-2 data-[state=active]:border-[hsl(217,65%,45%)]">
              <Activity className="h-3.5 w-3.5" /> Status ({activeItems.length})
            </TabsTrigger>
            <TabsTrigger value="nova" className="text-xs gap-2 data-[state=active]:text-[hsl(217,72%,36%)] data-[state=active]:border-b-2 data-[state=active]:border-[hsl(217,65%,45%)]">
              <Plus className="h-3.5 w-3.5" /> Nova ATB
            </TabsTrigger>
          </TabsList>

          {/* === STATUS === */}
          <TabsContent value="status" className="flex-1 min-h-0 m-0 px-4 py-3">
            {!hasActive ? (
              <div className="text-center text-sm text-muted-foreground py-8 border border-dashed rounded-lg">
                <Shield className="h-8 w-8 mx-auto mb-2 opacity-40" />
                Nenhum antimicrobiano em curso.<br />
                Use a aba <strong>Nova ATB</strong> para iniciar uma solicitação.
              </div>
            ) : (
              <ScrollArea className="h-[420px] pr-2">
                {onReprintAll && activeItems.length >= 2 && (
                  <div className="mb-3 flex items-center justify-between gap-2 rounded-md border border-[hsl(217,55%,82%)]/70 bg-[hsl(217,55%,96%)]/50 px-3 py-2">
                    <div className="text-xs text-[hsl(217,72%,36%)]">
                      <strong>Guia consolidada:</strong> imprime uma única Guia ATM com todos os {activeItems.length} antibióticos em curso (1 bloco por item).
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onReprintAll(activeItems)}
                      className="h-7 text-xs gap-1 border-[hsl(217,55%,72%)] text-[hsl(217,72%,36%)] hover:bg-[hsl(217,55%,90%)] shrink-0"
                      title="Gera uma única Guia ATM contendo todos os antibióticos validados em curso"
                    >
                      <Printer className="h-3 w-3" /> Reimprimir todas ({activeItems.length})
                    </Button>
                  </div>
                )}
                <div className="space-y-3">
                  {activeItems.map((it) => {
                    const dot = dayOfTherapy(it.atbStartDate);
                    const total = parseInt(it.atbPlannedDays || '', 10);
                    const totalValid = Number.isFinite(total) && total > 0;
                    const end = endDate(it.atbStartDate, it.atbPlannedDays);
                    const overdue = dot !== null && totalValid && dot > total;
                    const remaining = totalValid && dot !== null ? total - dot : null;
                    const pct = totalValid && dot !== null ? Math.min(100, Math.round((dot / total) * 100)) : null;

                    // Tempo desde início (horas para <24h, dias depois)
                    let sinceLabel: string | null = null;
                    if (it.atbStartDate) {
                      try {
                        const start = parseISO(it.atbStartDate);
                        const hoursSince = differenceInHours(new Date(), start);
                        if (hoursSince < 24 && hoursSince >= 0) sinceLabel = `Iniciado há ${hoursSince}h`;
                      } catch {}
                    }

                    return (
                      <div
                        key={it.id}
                        className={cn(
                          "rounded-lg border p-3 bg-card transition-colors",
                          overdue
                            ? "border-critical-border bg-critical-soft/40"
                            : "border-[hsl(217,55%,82%)]/70 hover:border-[hsl(217,55%,72%)]",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-medium truncate">{it.name}</span>
                              <Badge variant="outline" className="text-xs gap-1 border-released text-released-on-soft">
                                <span className="h-1.5 w-1.5 rounded-full bg-released inline-block" /> Em curso
                              </Badge>
                              {overdue && (
                                <Badge variant="outline" className="text-xs gap-1 border-critical text-critical-on-soft">
                                  <AlertTriangle className="h-2.5 w-2.5" /> Excedeu duração planejada
                                </Badge>
                              )}
                              {sinceLabel && !overdue && (
                                <Badge variant="outline" className="text-xs gap-1 border-[hsl(217,55%,72%)] text-[hsl(217,72%,36%)]">
                                  <Timer className="h-2.5 w-2.5" /> {sinceLabel}
                                </Badge>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground mt-1">
                              {it.dose} · {it.route} · {it.posology}
                            </div>
                            {it.atbInfectionSite && (
                              <div className="text-xs text-muted-foreground mt-1">
                                Sítio: <strong className="text-foreground/80">{it.atbInfectionSite}</strong>
                              </div>
                            )}

                            {/* Linha de progresso (Dia X / Y + barra) */}
                            {dot !== null && (
                              <div className="mt-2">
                                <div className="flex items-center justify-between gap-2 text-xs mb-1">
                                  <span className="inline-flex items-center gap-1 font-medium text-[hsl(217,72%,36%)]">
                                    <Clock className="h-3 w-3" /> Dia {dot}{totalValid ? ` de ${total}` : ''}
                                  </span>
                                  {totalValid && remaining !== null && (
                                    <span className={cn(
                                      "font-medium",
                                      remaining < 0 ? "text-critical-on-soft" : remaining <= 1 ? "text-warning-on-soft" : "text-muted-foreground"
                                    )}>
                                      {remaining > 0 ? `Faltam ${remaining} dia${remaining === 1 ? '' : 's'}` : remaining === 0 ? 'Último dia' : `Excedeu há ${Math.abs(remaining)} dia${Math.abs(remaining) === 1 ? '' : 's'}`}
                                    </span>
                                  )}
                                </div>
                                {pct !== null && (
                                  <div className="h-1.5 w-full rounded-full bg-[hsl(217,55%,90%)]/30 overflow-hidden">
                                    <div
                                      className={cn(
                                        "h-full rounded-full transition-all",
                                        overdue ? "bg-critical" : pct >= 80 ? "bg-warning" : "bg-[hsl(217,65%,45%)]"
                                      )}
                                      style={{ width: `${overdue ? 100 : pct}%` }}
                                    />
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Janela de tratamento */}
                            {(it.atbStartDate || end) && (
                              <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
                                <CalendarDays className="h-2.5 w-2.5" />
                                {it.atbStartDate && (
                                  <span>Início <strong className="text-foreground/70">{format(parseISO(it.atbStartDate), 'dd/MM/yyyy', { locale: ptBR })}</strong></span>
                                )}
                                {end && (
                                  <>
                                    <span className="text-muted-foreground/50">→</span>
                                    <span>Previsão fim <strong className="text-foreground/70">{end}</strong></span>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="flex flex-col gap-1 items-end shrink-0">
                            {onUpdateGuide && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setAtualizarId(it.id)}
                                className="h-7 text-xs gap-1 text-released-on-soft hover:bg-released-soft"
                                title="Atualizar a guia: estender a duração ou editar início, término e dados (com justificativa e senha)"
                              >
                                <CalendarPlus className="h-3 w-3" /> Atualizar{it.atbEdicoes?.length ? ` (${it.atbEdicoes.length})` : ''}
                              </Button>
                            )}
                            {!onUpdateGuide && onExtendItem && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setExtendItem(it);
                                  setExtendDays(it.atbPlannedDays || '');
                                  setExtendJustification('');
                                }}
                                className="h-7 text-xs gap-1 text-released-on-soft hover:bg-released-soft"
                                title="Estender duração do tratamento sem criar novo episódio"
                              >
                                <CalendarPlus className="h-3 w-3" /> Estender
                              </Button>
                            )}
                            {onReprintItem && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => onReprintItem(it)}
                                className="h-7 text-xs gap-1 text-[hsl(217,72%,36%)] hover:bg-[hsl(217,55%,96%)]"
                                title="Reimprimir 2ª via da Guia ATM já validada"
                              >
                                <Printer className="h-3 w-3" /> Reimprimir
                              </Button>
                            )}
                            {onSuspendItem && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => onSuspendItem(it.id)}
                                className="h-7 text-xs gap-1 text-critical-on-soft hover:bg-critical-soft"
                              >
                                <Ban className="h-3 w-3" /> Suspender
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 p-2 rounded-md bg-muted/40 text-xs text-muted-foreground">
                  <strong>Importante:</strong> {onUpdateGuide
                    ? <>use <strong>Atualizar</strong> para estender a duração ou editar início/término (com justificativa e senha; fica no histórico e atualiza a prescrição), <strong>Reimprimir</strong> para 2ª via, ou a aba <strong>Nova ATB</strong> para acréscimo/troca.</>
                    : <>guias já autorizadas não são editadas aqui — use <strong>Reimprimir</strong> para gerar 2ª via, ou a aba <strong>Nova ATB</strong> para acréscimo/troca.</>}
                </div>
              </ScrollArea>
            )}
          </TabsContent>

          {/* === NOVA === */}
          <TabsContent value="nova" className="flex-1 min-h-0 m-0 px-4 py-3">
            <div className="space-y-4">
              {!hasActive ? (
                <div className="rounded-lg border border-dashed p-4 bg-muted/20 text-xs">
                  <div className="font-medium flex items-center gap-2 mb-1">
                    <Plus className="h-3.5 w-3.5 text-[hsl(217,70%,40%)]" />
                    Início de antibioticoterapia
                  </div>
                  <div className="text-muted-foreground">
                    Não há antibiótico ativo. Será aberta a Guia ATM em branco para o primeiro
                    antimicrobiano deste paciente.
                  </div>
                </div>
              ) : (
                <>
                  <div className="text-xs font-medium">Esta nova prescrição é:</div>
                  <RadioGroup value={novaMode} onValueChange={(v) => setNovaMode(v as any)} className="space-y-2">
                    <label className={cn(
                      "flex items-start gap-3 rounded-lg border p-3 cursor-pointer hover:bg-muted/30",
                      novaMode === 'acrescimo' && "border-[hsl(217,60%,60%)] bg-[hsl(217,55%,96%)]/50"
                    )}>
                      <RadioGroupItem value="acrescimo" className="mt-1" />
                      <div className="text-xs">
                        <div className="font-medium">Acréscimo</div>
                        <div className="text-muted-foreground">
                          Adicionar novo antibiótico mantendo os atuais (sinergismo, expansão de cobertura).
                        </div>
                      </div>
                    </label>
                    <label className={cn(
                      "flex items-start gap-3 rounded-lg border p-3 cursor-pointer hover:bg-muted/30",
                      novaMode === 'troca' && "border-critical bg-critical-soft/50"
                    )}>
                      <RadioGroupItem value="troca" className="mt-1" />
                      <div className="text-xs flex-1">
                        <div className="font-medium">Troca / Escalonamento</div>
                        <div className="text-muted-foreground">
                          Substituir antibiótico atual (falência terapêutica, antibiograma, descalonamento).
                        </div>
                        {novaMode === 'troca' && (
                          <div className="mt-2 space-y-2">
                            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                              Selecione qual(is) suspender:
                            </div>
                            {activeItems.map(it => (
                              <label key={it.id} className="flex items-center gap-2 text-xs cursor-pointer">
                                <Checkbox
                                  checked={trocaIds.has(it.id)}
                                  onCheckedChange={(v) => {
                                    setTrocaIds(prev => {
                                      const next = new Set(prev);
                                      if (v) next.add(it.id); else next.delete(it.id);
                                      return next;
                                    });
                                  }}
                                />
                                <span>{it.name} · {it.dose}</span>
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                    </label>
                  </RadioGroup>
                </>
              )}

              <div className="rounded-md bg-muted/60 border border-border p-3 text-xs text-foreground">
                Ao continuar, abriremos a <strong>Guia ATM</strong> com formulário em branco para o
                novo antibiótico. Os itens em curso permanecem inalterados (a menos que você
                selecione a opção de Troca).
              </div>
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter className="px-4 py-3 border-t bg-background flex-row sm:justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
          {tab === 'nova' && (
            <Button
              size="sm"
              onClick={handleProceed}
              className="gap-2 bg-[hsl(217,70%,40%)] hover:bg-[hsl(217,72%,36%)] text-white"
            >
              {novaModeEffective === 'inicial' ? 'Abrir Guia ATM' : novaModeEffective === 'troca' ? 'Continuar com Troca' : 'Continuar com Acréscimo'}
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          )}
          {tab === 'status' && hasActive && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setTab('nova')}
              className="gap-2"
            >
              <Plus className="h-3.5 w-3.5" /> Iniciar nova ATB
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {onUpdateGuide && (
      <AtmAtualizarDialog
        item={atualizarItem}
        onOpenChange={(o) => { if (!o) setAtualizarId(null); }}
        onAplicar={onUpdateGuide}
        onImprimirAtualizada={onPrintUpdated}
      />
    )}

    {/* ── Mini-modal: Estender tratamento ── */}
    <Dialog open={!!extendItem} onOpenChange={(o) => { if (!o) { setExtendItem(null); setExtendDays(''); setExtendJustification(''); } }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm">
            <CalendarPlus className="h-4 w-4 text-released-on-soft" />
            Estender tratamento
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {extendItem?.name} — mantém o mesmo episódio terapêutico, apenas amplia a duração planejada.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          {/* Duração atual */}
          <div className="rounded-md bg-muted/50 border border-border/60 px-3 py-2 text-xs">
            <span className="text-muted-foreground">Duração atual: </span>
            <strong>{currentDays > 0 ? `${currentDays} dias` : 'não definida'}</strong>
            {extendItem?.atbStartDate && currentDays > 0 && (() => {
              const end = endDate(extendItem.atbStartDate, extendItem.atbPlannedDays);
              return end ? <span className="text-muted-foreground"> · previsão {end}</span> : null;
            })()}
          </div>

          {/* Nova duração */}
          <div className="space-y-1">
            <Label className="text-xs font-medium">Nova duração total (dias)</Label>
            <Input
              type="number"
              min={currentDays + 1}
              value={extendDays}
              onChange={e => setExtendDays(e.target.value)}
              placeholder={`Mínimo ${currentDays + 1} dias`}
              className="h-8 text-sm"
            />
            {extendDays && !extendValid && (
              <p className="text-xs text-destructive">
                A nova duração deve ser maior que a atual ({currentDays} dias).
              </p>
            )}
            {extendValid && extendItem?.atbStartDate && (() => {
              const newEnd = endDate(extendItem.atbStartDate, String(newDays));
              return newEnd ? (
                <p className="text-xs text-released-on-soft">
                  Nova previsão de término: <strong>{newEnd}</strong>
                </p>
              ) : null;
            })()}
          </div>

          {/* Justificativa */}
          <div className="space-y-1">
            <Label className="text-xs font-medium">Justificativa da extensão</Label>
            <Textarea
              value={extendJustification}
              onChange={e => setExtendJustification(e.target.value)}
              placeholder="Ex.: aguardar resultado de cultura; má resposta clínica; manutenção por orientação da CCIH..."
              className="text-xs min-h-[64px] resize-none"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => { setExtendItem(null); setExtendDays(''); setExtendJustification(''); }}>
            Cancelar
          </Button>
          <Button
            size="sm"
            disabled={!extendValid || !extendJustification.trim()}
            onClick={handleConfirmExtend}
            className="gap-2 bg-released hover:bg-released text-white"
          >
            <CalendarPlus className="h-3.5 w-3.5" /> Confirmar extensão
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>
  );
}
