/**
 * Fim do esquema antimicrobiano (Direcao Clinica, 25/12/2026).
 *
 * Regra: nenhum antimicrobiano continua depois do ultimo dia previsto sem
 * decisao explicita do medico. Aparece:
 *  - ao validar, se houver esquema CONCLUIDO (passou do ultimo dia: obrigatorio
 *    Estender ou Encerrar) ou no ULTIMO DIA (ciencia de que nao sera renovado
 *    amanha sem extensao);
 *  - pelo botao "Decidir" no card do item.
 * As contas vem de atbCurso.situacaoEsquemaAtb (dia clinico 05h -> 05h).
 */
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AlertOctagon, CalendarClock, CalendarPlus, CircleStop } from "lucide-react";
import { cn } from "@/lib/utils";
import { dataBR, erroExtensaoEsquema, type EsquemaAtb } from "@/lib/atbCurso";

export interface ItemFimEsquema {
  id: string;
  nome: string;
  resumo: string;
  esquema: EsquemaAtb;
}

function LinhaItem({ item, disabled, onEstender, onEncerrar }: {
  item: ItemFimEsquema;
  disabled: boolean;
  onEstender: (dias: number, justificativa: string) => void;
  onEncerrar: () => void;
}) {
  const [estendendo, setEstendendo] = useState(false);
  const [dias, setDias] = useState("");
  const [just, setJust] = useState("");
  const [tentou, setTentou] = useState(false);
  const { esquema } = item;
  const concluido = esquema.situacao === "concluido";
  const erro = erroExtensaoEsquema(esquema, dias, just);
  return (
    <div className={cn("rounded-md border p-3 space-y-2", concluido ? "border-critical/50 bg-critical/5" : "border-warning/50 bg-warning/5")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">{item.nome}</div>
          <div className="text-xs text-muted-foreground">{item.resumo}</div>
          <div className={cn("mt-1 text-xs font-semibold", concluido ? "text-critical-on-soft" : "text-warning-on-soft")}>
            {concluido
              ? `Esquema concluído: último dia foi ${dataBR(esquema.termino)} (${esquema.total} dias). Hoje seria D${esquema.dia}.`
              : `ÚLTIMO DIA hoje (D${esquema.dia}/${esquema.total}). Amanhã não será renovado sem extensão.`}
          </div>
        </div>
        {!estendendo && (
          <div className="flex gap-1.5">
            <Button size="sm" variant="outline" className="h-8 gap-1" disabled={disabled} onClick={() => setEstendendo(true)}>
              <CalendarPlus className="h-3.5 w-3.5" />Estender
            </Button>
            {concluido && (
              <Button size="sm" variant="destructive" className="h-8 gap-1" disabled={disabled} onClick={onEncerrar}>
                <CircleStop className="h-3.5 w-3.5" />Encerrar
              </Button>
            )}
          </div>
        )}
      </div>
      {estendendo && (
        <div className="space-y-2 rounded-md border border-border bg-background p-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium">Nova duração total:</span>
            <Input
              type="number"
              min={1}
              max={90}
              value={dias}
              onChange={(e) => setDias(e.target.value)}
              className="h-7 w-16 text-center text-xs"
              aria-label="Nova duração total em dias"
            />
            <span className="text-muted-foreground">dias (atual: {esquema.total})</span>
          </div>
          <Textarea
            value={just}
            onChange={(e) => setJust(e.target.value)}
            placeholder="Justificativa clínica (vai para a CCIH e para a 2ª via da Guia ATM)"
            className="min-h-[56px] text-xs"
          />
          {tentou && erro && <div className="text-xs text-critical-on-soft">{erro}</div>}
          <div className="flex justify-end gap-1.5">
            <Button size="sm" variant="ghost" className="h-7" onClick={() => { setEstendendo(false); setTentou(false); }}>Cancelar</Button>
            <Button
              size="sm"
              className="h-7"
              disabled={disabled}
              onClick={() => { setTentou(true); if (!erro) onEstender(Number(dias), just.trim()); }}
            >Confirmar extensão</Button>
          </div>
        </div>
      )}
    </div>
  );
}

interface Props {
  open: boolean;
  itens: ItemFimEsquema[];
  /** "validacao": segue para a validacao ao continuar. "decisao": aberto pelo card. */
  modo: "validacao" | "decisao";
  disabled?: boolean;
  onEstender: (itemId: string, dias: number, justificativa: string) => void;
  onEncerrar: (itemId: string) => void;
  /** Continuar: registra ciencia dos ultimos dias e segue (validacao) ou fecha (decisao). */
  onContinuar: () => void;
  onCancelar: () => void;
}

export function AtbFimEsquemaDialog({ open, itens, modo, disabled = false, onEstender, onEncerrar, onContinuar, onCancelar }: Props) {
  const pendentes = itens.filter((i) => i.esquema.situacao === "concluido").length;
  const ultimos = itens.filter((i) => i.esquema.situacao === "ultimo").length;
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onCancelar(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {pendentes > 0 ? <AlertOctagon className="h-5 w-5 text-critical" /> : <CalendarClock className="h-5 w-5 text-warning" />}
            Fim do esquema antimicrobiano
          </DialogTitle>
          <DialogDescription className="text-xs">
            Nenhum antimicrobiano continua depois do último dia previsto sem decisão do médico.
            {pendentes > 0 && " Esquema concluído: escolha Estender (nova duração e justificativa) ou Encerrar."}
            {ultimos > 0 && " Último dia: confirme ciência ou estenda agora."}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[55vh] space-y-2 overflow-y-auto">
          {itens.map((it) => (
            <LinhaItem
              key={`${it.id}-${it.esquema.total ?? ""}`}
              item={it}
              disabled={disabled}
              onEstender={(d, j) => onEstender(it.id, d, j)}
              onEncerrar={() => onEncerrar(it.id)}
            />
          ))}
          {itens.length === 0 && <div className="py-6 text-center text-sm text-muted-foreground">Nenhum esquema pendente.</div>}
        </div>
        <DialogFooter className="items-center gap-2 sm:justify-between">
          <span className={cn("text-xs", pendentes > 0 ? "text-critical-on-soft font-semibold" : "text-muted-foreground")}>
            {pendentes > 0 ? `${pendentes} ${pendentes === 1 ? "esquema concluído aguarda" : "esquemas concluídos aguardam"} decisão` : "Tudo decidido."}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onCancelar}>{modo === "validacao" ? "Voltar" : "Fechar"}</Button>
            {(modo === "validacao" || ultimos > 0) && (
              <Button onClick={onContinuar} disabled={pendentes > 0 || disabled}>
                {modo === "validacao" ? (ultimos > 0 ? "Ciente — continuar validação" : "Continuar validação") : "Ciente"}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
