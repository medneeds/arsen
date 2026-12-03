import { useState } from "react";
import { ClipboardList, Loader2, Plus, Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { CUIDADOS_SUGERIDOS, FREQUENCIAS_ENF, validarPrescricaoEnf, type NovaPrescricaoEnf, type PrescricaoEnfermagemRow } from "@/lib/prescricaoEnfermagem";
import { fortalezaParts } from "@/lib/docPrefixes";

const pad = (n: number) => String(n).padStart(2, "0");
const fmt = (iso: string) => { const p = fortalezaParts(new Date(iso)); return `${pad(p.day)}/${pad(p.month)} ${pad(p.hour)}:${pad(p.minute)}`; };
const VAZIA: NovaPrescricaoEnf = { diagnostico: "", cuidado: "", frequencia: "", observacao: "" };

/**
 * Prescricao de enfermagem (etapa 4e): o enfermeiro prescreve cuidados; os
 * que tem horario entram em "A aprazar" e sao checados como os demais itens.
 * Conteudo imutavel: corrigir = suspender (com motivo) e prescrever de novo.
 */
export function PrescricaoEnfermagemCard({
  linhas, semTabela, podePrescrever, onPrescrever, prescrevendo, onSuspender, suspendendo,
}: {
  linhas: PrescricaoEnfermagemRow[]; semTabela: boolean; podePrescrever: boolean;
  onPrescrever: (p: NovaPrescricaoEnf, ok: () => void) => void; prescrevendo: boolean;
  onSuspender: (id: string, motivo: string, ok: () => void) => void; suspendendo: boolean;
}) {
  const [nova, setNova] = useState<NovaPrescricaoEnf>(VAZIA);
  const [abrindo, setAbrindo] = useState(false);
  const [suspendendoId, setSuspendendoId] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [mostrarSuspensos, setMostrarSuspensos] = useState(false);
  const erros = validarPrescricaoEnf(nova);
  const ativos = linhas.filter((l) => !l.suspenso_em);
  const suspensos = linhas.filter((l) => l.suspenso_em);
  const alvoSusp = linhas.find((l) => l.id === suspendendoId) ?? null;

  if (semTabela) return null;

  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <ClipboardList className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold text-foreground">Prescrição de enfermagem ({ativos.length})</h2>
        <span className="text-xs text-muted-foreground">Cuidados com horário entram em “A aprazar” e são checados como os demais itens.</span>
        {podePrescrever && <Button size="sm" variant="outline" className="ml-auto gap-2" onClick={() => { setNova(VAZIA); setAbrindo(true); }}><Plus className="h-4 w-4" /> Prescrever cuidado</Button>}
      </header>
      {ativos.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">Nenhum cuidado prescrito pela enfermagem nesta internação.</p>
      ) : (
        <ul className="divide-y divide-border">
          {ativos.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <div className="min-w-[14rem] flex-1 text-sm">
                <span className="font-semibold">{l.cuidado}</span> <span className="text-xs text-muted-foreground">· {l.frequencia}</span>
                <span className="block text-xs text-muted-foreground">
                  {[l.diagnostico ? `Dx: ${l.diagnostico}` : "", l.observacao ?? "", `${l.prescrito_por_nome ?? "—"} em ${fmt(l.criado_em)}`].filter(Boolean).join(" · ")}
                </span>
              </div>
              {podePrescrever && <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={() => { setSuspendendoId(l.id); setMotivo(""); }}><Ban className="h-3.5 w-3.5" /> Suspender</Button>}
            </li>
          ))}
        </ul>
      )}
      {suspensos.length > 0 && (
        <div className="border-t border-border px-4 py-2">
          <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={() => setMostrarSuspensos((v) => !v)}>
            {mostrarSuspensos ? "Ocultar" : "Ver"} {suspensos.length} cuidado(s) suspenso(s)
          </button>
          {mostrarSuspensos && (
            <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
              {suspensos.map((l) => (
                <li key={l.id}><span className="line-through">{l.cuidado} · {l.frequencia}</span> — suspenso por {l.suspenso_por_nome ?? "—"} em {fmt(l.suspenso_em as string)}: {l.motivo_suspensao}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <Dialog open={abrindo} onOpenChange={(o) => !o && setAbrindo(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Prescrever cuidado de enfermagem</DialogTitle>
            <DialogDescription>Medicamento e dose são prescrição médica. Para corrigir depois, suspenda e prescreva de novo.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="penf-dx">Diagnóstico de enfermagem (opcional)</Label>
              <Input id="penf-dx" value={nova.diagnostico} onChange={(e) => setNova({ ...nova, diagnostico: e.target.value })} placeholder="Ex.: Risco de lesão por pressão" />
            </div>
            <div>
              <Label htmlFor="penf-cuidado">Cuidado</Label>
              <Input id="penf-cuidado" list="penf-sugestoes" value={nova.cuidado} onChange={(e) => setNova({ ...nova, cuidado: e.target.value })} maxLength={200} />
              <datalist id="penf-sugestoes">{CUIDADOS_SUGERIDOS.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
            <div>
              <Label htmlFor="penf-freq">Frequência</Label>
              <Select value={nova.frequencia} onValueChange={(v) => setNova({ ...nova, frequencia: v })}>
                <SelectTrigger id="penf-freq"><SelectValue placeholder="Escolha" /></SelectTrigger>
                <SelectContent>{FREQUENCIAS_ENF.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="penf-obs">Observação (opcional)</Label>
              <Textarea id="penf-obs" rows={2} value={nova.observacao} onChange={(e) => setNova({ ...nova, observacao: e.target.value })} />
            </div>
            {nova.cuidado.trim().length >= 3 && nova.frequencia && erros.length > 0 && <p className="text-xs font-medium text-destructive">{erros.join("; ")}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAbrindo(false)}>Cancelar</Button>
            <Button disabled={erros.length > 0 || prescrevendo} onClick={() => onPrescrever(nova, () => setAbrindo(false))}>
              {prescrevendo && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Prescrever
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!alvoSusp} onOpenChange={(o) => !o && setSuspendendoId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspender cuidado</DialogTitle>
            <DialogDescription>{alvoSusp ? `${alvoSusp.cuidado} · ${alvoSusp.frequencia}. Os horários futuros aparecem no aviso para serem riscados.` : ""}</DialogDescription>
          </DialogHeader>
          <Textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (obrigatório)" aria-label="Motivo da suspensão" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendendoId(null)}>Voltar</Button>
            <Button variant="destructive" disabled={motivo.trim().length < 3 || suspendendo} onClick={() => alvoSusp && onSuspender(alvoSusp.id, motivo, () => setSuspendendoId(null))}>Suspender</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
