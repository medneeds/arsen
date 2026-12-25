/**
 * Passo de aprazamento automatico depois da senha de validacao (TEMPORARIO —
 * ver lib/aprazamentoMedico.ts). O medico confere; "Pular" mantem o fluxo de
 * antes (impresso com a coluna em branco). Nos dois casos segue para a etapa
 * de impressao de sempre.
 */
import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, Droplets, History, Loader2, Pencil, Pill, RefreshCw, Repeat, RotateCcw, ShieldAlert, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { fortalezaParts } from "@/lib/docPrefixes";
import { choquesDeHorario, formatarHoraAprazamento, gruposDeFrequencia, horasDaLinha, iniciaNaValidacao, proximaOpcao, type LinhaAprazamento, type ModoChecagem, type OrigemAprazamento, type PlanoAprazamento } from "@/lib/aprazamentoMedico";

const ORIGEM: Record<OrigemAprazamento, { label: string; cls: string; Icon: React.ElementType }> = {
  anterior: { label: "Mantido da anterior", cls: "bg-primary/10 text-primary border-primary/20", Icon: History },
  recalculado: { label: "Posologia mudou", cls: "bg-warning/10 text-warning-on-soft border-warning/30", Icon: RefreshCw },
  grade: { label: "Novo · grade HMDM", cls: "bg-released/10 text-released-on-soft border-released/30", Icon: Sparkles },
  atb_novo: { label: "ATB novo · 1ª dose agora", cls: "bg-critical/10 text-critical-on-soft border-critical/30", Icon: Pill },
  hidratacao_nova: { label: "Hidratação nova · 1ª fase agora", cls: "bg-critical/10 text-critical-on-soft border-critical/30", Icon: Droplets },
  sem_horario: { label: "Sem horário fixo", cls: "bg-muted text-muted-foreground border-border", Icon: CalendarClock },
  medico: { label: "Horário avulso", cls: "bg-primary/15 text-primary border-primary/40", Icon: Pencil },
};

/** Vigencia 12h -> 12h, com a dose das 12h no fim (12h do dia seguinte): 13h ... 12h. */
const HORAS_DA_VIGENCIA = Array.from({ length: 24 }, (_, i) => (i + 13) % 24);

/**
 * Seletor de horarios avulsos (hora cheia): 24 botoes na ordem da vigencia.
 * Cada clique aplica na hora; a linha mostra o resultado e os avisos.
 */
function SeletorHorasAvulsas({ linha, plano, disabled, onDefinir, onRestaurar }: {
  linha: LinhaAprazamento;
  plano: PlanoAprazamento;
  disabled: boolean;
  onDefinir: (horas: number[]) => void;
  onRestaurar: () => void;
}) {
  const marcadas = new Set(horasDaLinha(linha));
  const desde = plano.agora.getTime() > plano.janela.start.getTime() ? plano.agora : plano.janela.start;
  const pDesde = fortalezaParts(desde);
  // Horas que ja passaram na validacao (exceto a hora em curso, que vale como "agora").
  const posDesde = (pDesde.hour - 12 + 24) % 24;
  // 12h nunca "passou": vai para as 12h do dia seguinte, ja nesta prescricao.
  const passou = (h: number) => h !== 12 && desde.getTime() > plano.janela.start.getTime() && (h - 12 + 24) % 24 < posDesde;
  const alternar = (h: number) => {
    const next = new Set(marcadas);
    if (next.has(h)) next.delete(h); else next.add(h);
    onDefinir([...next]);
  };
  const semHorarioFixo = linha.origem === "sem_horario";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled} className={cn("h-7 gap-1 px-2 text-[11px]", semHorarioFixo && "border-dashed")}>
          <Clock className="h-3 w-3" />{semHorarioFixo ? "Definir horários" : "Horários avulsos"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[300px] p-3 space-y-2">
        <div className="text-xs font-semibold">{linha.nome}</div>
        <div className="text-[11px] text-muted-foreground">
          Toque nas horas para marcar ou desmarcar. Vigência 12h → 12h; as 12h ficam no fim (dia seguinte).{linha.intervaloH ? ` Posologia: intervalo de ${linha.intervaloH}h.` : ""}
        </div>
        <div className="grid grid-cols-6 gap-1">
          {HORAS_DA_VIGENCIA.map((h) => {
            const on = marcadas.has(h);
            const prox = passou(h);
            return (
              <button
                key={h}
                type="button"
                onClick={() => alternar(h)}
                title={prox ? "Já passou: fica para a próxima prescrição" : h === pDesde.hour && desde > plano.janela.start ? "Hora em curso: dose agora" : h === 12 ? "12h do dia seguinte, já nesta prescrição" : undefined}
                className={cn(
                  "h-8 rounded-md border text-xs font-semibold tabular-nums transition-colors",
                  on && !prox && "border-primary bg-primary text-primary-foreground",
                  on && prox && "border-dashed border-primary text-primary bg-primary/10",
                  !on && !prox && "border-border bg-background hover:bg-muted",
                  !on && prox && "border-dashed border-border text-muted-foreground/70 hover:bg-muted",
                )}
              >{String(h).padStart(2, "0")}h</button>
            );
          })}
        </div>
        <div className="text-[10px] text-muted-foreground">Tracejado = hora que já passou nesta vigência (vai para a próxima prescrição).</div>
        {linha.aviso && linha.origem === "medico" && (
          <div className="flex items-start gap-1 text-[11px] text-warning-on-soft"><AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />{linha.aviso}</div>
        )}
        <div className="flex justify-between gap-2 pt-1">
          <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => onDefinir([])} disabled={marcadas.size === 0}>Limpar</Button>
          {linha.origem === "medico" && linha.sugestao && (
            <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-[11px]" onClick={onRestaurar}><RotateCcw className="h-3 w-3" />Voltar à sugestão</Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Campo de volume de uma etapa: grava ao sair do campo ou com Enter. */
function CampoVolume({ hora, ml, disabled, onSalvar }: { hora: number; ml: number | undefined; disabled: boolean; onSalvar: (ml: number) => void }) {
  const [txt, setTxt] = useState<string | null>(null);
  const salvar = () => {
    if (txt == null) return;
    const n = Number(txt.replace(",", "."));
    if (Number.isFinite(n) && n >= 1 && n <= 5000) onSalvar(Math.round(n));
    setTxt(null);
  };
  return (
    <label className="inline-flex flex-col items-center gap-0.5">
      <span className="text-[10px] font-semibold tabular-nums text-muted-foreground">{String(hora).padStart(2, "0")}h</span>
      <input
        type="text"
        inputMode="numeric"
        aria-label={`Volume das ${String(hora).padStart(2, "0")}h em mL`}
        disabled={disabled}
        value={txt ?? (ml != null ? String(ml) : "")}
        onChange={(e) => setTxt(e.target.value.replace(/[^\d]/g, "").slice(0, 4))}
        onBlur={salvar}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); salvar(); } }}
        className="h-7 w-14 rounded-md border border-border bg-background px-1 text-center text-xs font-semibold tabular-nums"
      />
    </label>
  );
}

/**
 * Dieta/agua (25/12/2026): volume de cada horario (editavel) e o modo de
 * checagem no impresso: "Horários" (hora com o volume embaixo) ou "Por volume"
 * (so o volume, a equipe marca ao administrar).
 */
function ControlesNutricao({ linha, disabled, onModo, onVolume, onRedistribuir }: {
  linha: LinhaAprazamento;
  disabled: boolean;
  onModo: (m: ModoChecagem) => void;
  onVolume: (hora: number, ml: number) => void;
  onRedistribuir: () => void;
}) {
  const n = linha.nutricao;
  const horas = horasDaLinha(linha);
  if (!n || !horas.length) return null;
  const total = horas.reduce((t, h) => t + (n.volumes[h] ?? 0), 0);
  return (
    <div className="mt-1.5 space-y-1.5 rounded-md border border-border/70 bg-muted/30 p-2">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="font-semibold text-muted-foreground">No impresso:</span>
        {(["horario", "volume"] as const).map((m) => (
          <button
            key={m}
            type="button"
            disabled={disabled}
            aria-pressed={n.modo === m}
            onClick={() => onModo(m)}
            className={cn(
              "h-6 rounded-md border px-2 font-semibold transition-colors",
              n.modo === m ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted",
            )}
          >{m === "horario" ? "Horários" : "Checar por volume"}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-1.5">
        {horas.map((h) => (
          <CampoVolume key={`${h}-${n.volumes[h] ?? ""}`} hora={h} ml={n.volumes[h]} disabled={disabled} onSalvar={(ml) => onVolume(h, ml)} />
        ))}
        <span className="pb-1 text-[11px] text-muted-foreground tabular-nums">= {total.toLocaleString("pt-BR")} mL{n.base?.tipo === "dia" ? ` de ${Math.round(n.base.total).toLocaleString("pt-BR")} mL/dia` : ""}</span>
        {n.ajustado && n.base?.tipo === "dia" && (
          <Button variant="ghost" size="sm" className="h-6 gap-1 px-1.5 text-[11px]" disabled={disabled} onClick={onRedistribuir}><RotateCcw className="h-3 w-3" />Dividir igual</Button>
        )}
      </div>
      <div className="text-[10px] text-muted-foreground">
        {n.modo === "volume"
          ? `Impresso: ${horas.map((h) => `☐ ${n.volumes[h] ?? "—"}`).join("   ")} (sem hora; a equipe anota ao administrar)`
          : `Impresso: hora com o volume embaixo (${horas.map((h) => `${String(h).padStart(2, "0")}h/${n.volumes[h] ?? "—"}`).join(" · ")})`}
      </div>
      {n.aviso && <div className="flex items-center gap-1 text-[11px] text-warning-on-soft"><AlertTriangle className="h-3 w-3 shrink-0" />{n.aviso}</div>}
    </div>
  );
}

const dataHora = (d: Date) => {
  const p = fortalezaParts(d);
  return `${String(p.day).padStart(2, "0")}/${String(p.month).padStart(2, "0")} ${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
};

function rotuloSemHorario(l: LinhaAprazamento): string {
  if (l.tipo === "continuo") return "Contínuo";
  if (l.tipo === "orientacao") return "Orientação";
  if (l.tipo === "manual") return "Aprazar à mão";
  return "Se necessário";
}

interface Props {
  open: boolean;
  /** null enquanto carrega o historico. */
  plano: PlanoAprazamento | null;
  erro?: string | null;
  salvando: boolean;
  /** Gravacao da validacao ainda em curso (ou falhou): so o Confirmar fica travado. */
  confirmarBloqueado?: boolean;
  /** "validacao": aberto sozinho apos a senha. "manual": pelo botao Aprazar da barra. */
  modo?: "validacao" | "manual";
  onTrocarOpcao: (itemId: string, opcaoKey: string) => void;
  /** Passa todos os itens da frequencia (na grade) para a proxima opcao. */
  onAlternarFrequencia?: (intervaloH: number) => void;
  onDefinirHoras: (itemId: string, horas: number[]) => void;
  onRestaurar: (itemId: string) => void;
  /** Dieta/agua: modo de checagem no impresso e volume por horario. */
  onModoChecagem?: (itemId: string, modo: ModoChecagem) => void;
  onVolumeEtapa?: (itemId: string, hora: number, ml: number) => void;
  onRedistribuir?: (itemId: string) => void;
  onConfirmar: () => void;
  onPular: () => void;
}

export function AprazamentoMedicoDialog({ open, plano, erro, salvando, confirmarBloqueado, modo = "validacao", onTrocarOpcao, onAlternarFrequencia, onDefinirHoras, onRestaurar, onModoChecagem, onVolumeEtapa, onRedistribuir, onConfirmar, onPular }: Props) {
  const aprazados = useMemo(() => plano?.linhas.filter((l) => l.horarios.length > 0 || l.proximas.length > 0).length ?? 0, [plano]);
  const ajustados = useMemo(() => plano?.linhas.some((l) => l.origem === "medico") ?? false, [plano]);
  const total = plano?.linhas.length ?? 0;
  const grupos = useMemo(() => (plano ? gruposDeFrequencia(plano) : []), [plano]);
  const choques = useMemo(() => (plano ? choquesDeHorario(plano) : new Map<string, string>()), [plano]);

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !salvando) onPular(); }}>
      <DialogContent className="max-w-5xl p-0 gap-0 overflow-hidden print:hidden">
        <DialogHeader className="px-6 pt-5 pb-3 border-b border-border space-y-2 text-left">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <CalendarClock className="h-5 w-5 text-primary" /> Aprazamento automático
            <Badge variant="outline" className="border-warning/40 bg-warning/10 text-warning-on-soft text-[10px] uppercase tracking-wide">teste temporário</Badge>
          </DialogTitle>
          <DialogDescription className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
            {plano ? (
              <>
                <span>Vigência <b className="text-foreground">{dataHora(plano.janela.start)} → {dataHora(plano.janela.end)}</b></span>
                <span>Horários pela grade HMDM e pela prescrição anterior. O horário cadastrado no catálogo não é usado.</span>
              </>
            ) : <span>Calculando a partir da prescrição anterior…</span>}
          </DialogDescription>
          <div className="flex items-center gap-2 rounded-md border border-released/30 bg-released/10 px-3 py-1.5 text-xs text-released-on-soft">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {modo === "manual"
              ? "Prescrição validada. Confira ou ajuste os horários; para fora da grade, use “Horários avulsos” em cada item."
              : "Prescrição validada. Confira os horários — para fora da grade, use “Horários avulsos”. A impressão continua disponível com ou sem aprazamento."}
          </div>
        </DialogHeader>

        <div className="max-h-[60vh] overflow-y-auto">
          {!plano && !erro && (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando histórico…</div>
          )}
          {erro && (
            <div className="m-6 rounded-md border border-critical/30 bg-critical/10 p-3 text-sm text-critical-on-soft">{erro}</div>
          )}
          {plano && onAlternarFrequencia && grupos.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-muted/30 px-6 py-2 text-[11px]">
              <span className="font-semibold text-muted-foreground">Alternar todos da grade:</span>
              {grupos.map((g) => (
                <Button
                  key={g.intervaloH}
                  variant="outline"
                  size="sm"
                  disabled={salvando}
                  className="h-7 gap-1 px-2 text-[11px]"
                  title={`Passa os ${g.itens} itens de ${g.rotulo} na grade para a próxima opção. Itens "como na anterior" e horários avulsos não mudam.`}
                  onClick={() => onAlternarFrequencia(g.intervaloH)}
                >
                  <Repeat className="h-3 w-3" />{g.rotulo} · {g.opcaoLabel}<span className="text-muted-foreground">({g.itens})</span>
                </Button>
              ))}
            </div>
          )}
          {plano && (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background z-10 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="py-2 pl-6 pr-2">Item</th>
                  <th className="py-2 pr-2 w-[190px]">Origem do horário</th>
                  <th className="py-2 pr-2">Horários na vigência</th>
                  <th className="py-2 pr-6 w-[230px]">Grade / avulso</th>
                </tr>
              </thead>
              <tbody>
                {plano.linhas.map((l) => {
                  const o = ORIGEM[l.origem];
                  return (
                    <tr key={l.itemId} className="border-b border-border/60 align-top">
                      <td className="py-2 pl-6 pr-2">
                        <div className="font-semibold flex items-center gap-1.5">
                          {l.nome}
                          {l.mav && <Badge className="h-4 px-1 text-[9px] bg-critical text-critical-foreground hover:bg-critical"><ShieldAlert className="h-2.5 w-2.5 mr-0.5" />MAV</Badge>}
                        </div>
                        <div className="text-xs text-muted-foreground">{l.resumo}</div>
                      </td>
                      <td className="py-2 pr-2">
                        <span className={cn("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold", o.cls)}>
                          <o.Icon className="h-3 w-3" />{l.origem === "sem_horario" ? rotuloSemHorario(l) : o.label}
                        </span>
                      </td>
                      <td className="py-2 pr-2">
                        {l.horarios.length > 0 || l.proximas.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {l.horarios.map((d, idx) => {
                              const primeira = idx === 0 && iniciaNaValidacao(l.origem);
                              const diaSeguinte = d.getTime() === plano.janela.end.getTime();
                              return (
                                <span key={d.toISOString()} className={cn(
                                  "inline-flex items-center rounded-md border px-1.5 py-0.5 text-xs font-semibold tabular-nums",
                                  primeira ? "border-critical/40 bg-critical/10 text-critical-on-soft" : "border-border bg-background text-foreground",
                                )} title={diaSeguinte ? "12h do dia seguinte, já prevista nesta prescrição" : undefined}>{formatarHoraAprazamento(d)}{primeira ? " · 1ª" : ""}{diaSeguinte ? " · dia seg." : ""}</span>
                              );
                            })}
                            {l.proximas.map((h) => (
                              <span key={`p${h}`} className="inline-flex items-center rounded-md border border-dashed border-border px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground">{String(h).padStart(2, "0")}h → próxima</span>
                            ))}
                          </div>
                        ) : <span className="text-xs text-muted-foreground">{l.semHorario}</span>}
                        {l.nota && (l.horarios.length > 0 || l.proximas.length > 0) && <div className="mt-1 text-[11px] text-muted-foreground">{l.nota}</div>}
                        {l.aviso && <div className="mt-1 flex items-center gap-1 text-[11px] text-warning-on-soft"><AlertTriangle className="h-3 w-3 shrink-0" />{l.aviso}</div>}
                        {choques.get(l.itemId) && <div className="mt-1 flex items-center gap-1 text-[11px] text-warning-on-soft"><AlertTriangle className="h-3 w-3 shrink-0" />Mesmo horário: {choques.get(l.itemId)}</div>}
                        {l.nutricao && onModoChecagem && onVolumeEtapa && (
                          <ControlesNutricao
                            linha={l}
                            disabled={salvando}
                            onModo={(m) => onModoChecagem(l.itemId, m)}
                            onVolume={(h, ml) => onVolumeEtapa(l.itemId, h, ml)}
                            onRedistribuir={() => onRedistribuir?.(l.itemId)}
                          />
                        )}
                      </td>
                      <td className="py-2 pr-6 space-y-1.5">
                        {(l.origem === "medico" ? (l.sugestao?.opcoes.length ?? 0) > 0 : l.opcoes.length > 0 && (l.horarios.length > 0 || l.proximas.length > 0)) && (
                          <div className="flex gap-1">
                          <Select key={`${l.itemId}-${l.opcaoKey ?? "avulso"}`} value={l.opcaoKey ?? undefined} onValueChange={(v) => onTrocarOpcao(l.itemId, v)} disabled={salvando}>
                            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Avulso · trocar por grade" /></SelectTrigger>
                            <SelectContent>
                              {(l.origem === "medico" && l.sugestao ? l.sugestao.opcoes : l.opcoes).map((op) => (
                                <SelectItem key={op.key} value={op.key} className="text-xs">
                                  {op.key === "anterior" ? op.label : `${op.label} · ${op.hours.map((h) => String(h).padStart(2, "0")).join("-")}`}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {(() => {
                            const prox = proximaOpcao(l);
                            if (!prox) return null;
                            return (
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-8 w-8 shrink-0"
                                disabled={salvando}
                                title="Alternar para a próxima opção de horário"
                                aria-label="Alternar para a próxima opção de horário"
                                onClick={() => onTrocarOpcao(l.itemId, prox)}
                              ><Repeat className="h-3.5 w-3.5" /></Button>
                            );
                          })()}
                          </div>
                        )}
                        {plano && (
                          <SeletorHorasAvulsas
                            linha={l}
                            plano={plano}
                            disabled={salvando}
                            onDefinir={(horas) => onDefinirHoras(l.itemId, horas)}
                            onRestaurar={() => onRestaurar(l.itemId)}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <DialogFooter className="px-6 py-3 border-t border-border bg-muted/40 sm:justify-between items-center gap-3">
          <p className="text-xs text-muted-foreground max-w-[520px]">
            {plano ? `${aprazados} ${aprazados === 1 ? "item aprazado" : "itens aprazados"} · ${total - aprazados} sem horário fixo. ` : ""}
            Ao confirmar, os horários ficam gravados nesta prescrição, em seu nome, e saem na coluna “Aprazamento / Checagem” do impresso. Item editado depois volta em branco.
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onPular} disabled={salvando}>{modo === "manual" ? "Fechar sem gravar" : "Pular — enfermagem apraza"}</Button>
            <Button onClick={onConfirmar} disabled={!plano || (aprazados === 0 && !ajustados) || salvando || confirmarBloqueado} className="gap-1.5">
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />} Confirmar aprazamento
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
