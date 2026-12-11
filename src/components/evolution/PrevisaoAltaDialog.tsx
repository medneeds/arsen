import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AlertTriangle, CalendarClock, Loader2, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { avisosPrevisao, hojeMaisDias, isoDaPrevisao } from "@/lib/previsaoAltaSetor";
import { formatPredictionDate, NO_PRECAUTION, PRECAUTION_PRESETS } from "@/lib/internacaoDiagnosticContext";

/**
 * Caixa intermediaria da validacao da evolucao de rotina: o medico confirma ou
 * altera a previsao de alta do SETOR, a HOSPITALAR e a PRECAUCAO/ISOLAMENTO
 * antes de assinar. So depois dela abre a senha. Tudo grava em internacoes
 * (mesmas colunas do painel da evolucao e do mapa de leitos). Avisos nao
 * bloqueiam — a decisao e clinica.
 */
export interface PrevisaoAltaValores { setor: string; hospitalar: string; precaucao: string }

interface Props {
  open: boolean;
  rotuloSetor: string;
  /** Valores atuais da internacao (ISO ou dd/MM/yyyy; vazio = sem previsao). */
  atual: PrevisaoAltaValores;
  onCancel: () => void;
  /** Grava; devolver false mantem a caixa aberta (falha de gravacao). */
  onConfirm: (v: PrevisaoAltaValores) => Promise<boolean>;
}

const ATALHOS: { label: string; dias: number }[] = [
  { label: "Hoje", dias: 0 }, { label: "+1d", dias: 1 }, { label: "+2d", dias: 2 }, { label: "+3d", dias: 3 }, { label: "+7d", dias: 7 },
];

function CampoPrevisao({ titulo, atual, valor, onChange }: {
  titulo: string; atual: string; valor: string; onChange: (v: string) => void;
}) {
  const atualIso = isoDaPrevisao(atual);
  const mudou = valor !== atualIso;
  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{titulo}</span>
        <span className="text-xs text-muted-foreground">
          Atual: {atualIso ? formatPredictionDate(atualIso) : atual.trim() ? atual : "sem previsão"}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Input
          type="date"
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 w-[150px] text-sm"
        />
        {ATALHOS.map((a) => {
          const v = hojeMaisDias(a.dias);
          return (
            <Button key={a.label} type="button" size="sm" variant={valor === v ? "default" : "outline"}
              className="h-8 px-2 text-xs" onClick={() => onChange(v)}>
              {a.label}
            </Button>
          );
        })}
        <Button type="button" size="sm" variant={valor === "" ? "default" : "outline"}
          className="h-8 px-2 text-xs" onClick={() => onChange("")}>
          Sem previsão
        </Button>
      </div>
      <p className={cn("text-xs", mudou ? "font-medium text-warning-on-soft" : "text-muted-foreground")}>
        {mudou
          ? `Será alterada para: ${valor ? formatPredictionDate(valor) : "sem previsão"}`
          : "Mantida como está"}
      </p>
    </div>
  );
}

function CampoPrecaucao({ atual, valor, onChange }: {
  atual: string; valor: string; onChange: (v: string) => void;
}) {
  const mudou = valor.trim() !== atual.trim();
  const opcoes = [...PRECAUTION_PRESETS, NO_PRECAUTION];
  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="flex items-center gap-1 text-sm font-semibold">
          <ShieldAlert className="h-3.5 w-3.5" /> Precaução / Isolamento
        </span>
        <span className="text-xs text-muted-foreground">Atual: {atual.trim() || "não informada"}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {opcoes.map((p) => (
          <Button key={p} type="button" size="sm" variant={valor === p ? "default" : "outline"}
            className="h-8 px-2 text-xs" onClick={() => onChange(p)}>
            {p}
          </Button>
        ))}
      </div>
      <Input
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Outra (texto livre) — ex.: Contato (KPC)"
        className="h-8 text-sm"
      />
      <p className={cn("text-xs", mudou ? "font-medium text-warning-on-soft" : "text-muted-foreground")}>
        {mudou ? `Será alterada para: ${valor.trim() || "não informada"}` : "Mantida como está"}
      </p>
    </div>
  );
}

export function PrevisaoAltaDialog({ open, rotuloSetor, atual, onCancel, onConfirm }: Props) {
  const [setor, setSetor] = useState("");
  const [hospitalar, setHospitalar] = useState("");
  const [precaucao, setPrecaucao] = useState("");
  const [salvando, setSalvando] = useState(false);

  // Ao abrir: parte do que esta gravado na internacao.
  useEffect(() => {
    if (!open) return;
    setSetor(isoDaPrevisao(atual.setor));
    setHospitalar(isoDaPrevisao(atual.hospitalar));
    setPrecaucao(atual.precaucao ?? "");
    setSalvando(false);
  }, [open, atual.setor, atual.hospitalar, atual.precaucao]);

  const avisos = [
    ...avisosPrevisao(setor, hospitalar),
    ...(precaucao.trim() ? [] : [`Precaução não informada — escolha "${NO_PRECAUTION}" se não houver.`]),
  ];

  const confirmar = async () => {
    setSalvando(true);
    // Sucesso: o chamador fecha esta caixa e abre a senha. Falha: fica aberta.
    await onConfirm({ setor, hospitalar, precaucao: precaucao.trim() });
    setSalvando(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !salvando) onCancel(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-primary" /> Previsão de alta e precaução
          </DialogTitle>
          <DialogDescription>
            Confirme ou atualize antes de assinar a evolução. Fica registrado na evolução e atualiza o mapa de
            leitos.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <CampoPrevisao titulo={rotuloSetor} atual={atual.setor} valor={setor} onChange={setSetor} />
          <CampoPrevisao titulo="Alta hospitalar" atual={atual.hospitalar} valor={hospitalar} onChange={setHospitalar} />
          <CampoPrecaucao atual={atual.precaucao ?? ""} valor={precaucao} onChange={setPrecaucao} />
          {avisos.length > 0 && (
            <div className="flex gap-2 rounded-md border border-warning-border bg-warning-soft/40 p-2 text-xs text-warning-on-soft">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div>{avisos.map((a) => <div key={a}>{a}</div>)}</div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={salvando}>Cancelar</Button>
          <Button onClick={confirmar} disabled={salvando} className="gap-2">
            {salvando && <Loader2 className="h-4 w-4 animate-spin" />} Confirmar e assinar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
