import { useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Shield,
  AlertTriangle,
  FileText,
  Droplets,
  Pill,
  Wind,
  TestTube,
  UtensilsCrossed,
  ClipboardList,
  Search,
  Zap,
} from "lucide-react";
import type { MedicationEntry, PrescriptionCategory } from "@/data/medicationsDatabase";
import { buscarNoSeletorExtra, fluxoDoItemEscolhido } from "@/lib/extraEscolhaBusca";

export interface ExtraCategoryOption {
  value: PrescriptionCategory | 'all';
  label: string;
  /** Dica curta, exibida só no title (tooltip nativo). */
  hint: string;
  icon: React.ElementType;
  /** Alta Vigilância em vermelho (convenção ISMP-Brasil para MAV); o resto no azul institucional. */
  critical?: boolean;
}

const OPTIONS: ExtraCategoryOption[] = [
  { value: 'antimicrobial', label: 'Antimicrobiano', hint: 'Abre a Guia ATM ao confirmar', icon: Shield },
  { value: 'high_alert', label: 'Alta Vigilância', hint: 'MAV — dupla checagem obrigatória', icon: AlertTriangle, critical: true },
  { value: 'replacement', label: 'Reposição / Hidratação', hint: 'Eletrólitos, soros e correções volêmicas', icon: Droplets },
  { value: 'medication', label: 'Medicação Geral', hint: 'Analgésicos, sintomáticos, SOS', icon: Pill },
  { value: 'inhalation', label: 'Inalação', hint: 'Nebulização e medicação inalatória', icon: Wind },
  { value: 'hemotherapy', label: 'Hemoterapia', hint: 'Hemocomponentes e derivados', icon: TestTube },
  { value: 'nutrition', label: 'Nutrição', hint: 'Dietas e suplementos', icon: UtensilsCrossed },
  { value: 'care', label: 'Cuidados', hint: 'Cuidados de enfermagem e orientações', icon: ClipboardList },
  { value: 'all', label: 'Outros', hint: 'Busca completa / item livre', icon: FileText },
];

const ROTULO_CATEGORIA: Record<string, string> = {
  antimicrobial: 'Antimicrobiano',
  high_alert: 'Alta Vigilância',
  replacement: 'Reposição',
  hydration: 'Hidratação',
  medication: 'Medicação',
  inhalation: 'Inalação',
  hemotherapy: 'Hemoterapia',
  nutrition: 'Nutrição',
  care: 'Cuidados',
  nonstandard: 'Não padronizado',
};

/**
 * O que o seletor repassa ao abrir o fluxo. Nunca é prescrição: o item vai para
 * a lista da prescrição extra, que segue exigindo "Confirmar" — e é no
 * confirmar que a Guia ATM e o formulário de Alta Vigilância disparam.
 */
export interface ExtraChooserPick {
  /** Item escolhido na busca — a extra o adiciona pelo mesmo caminho da busca dela. */
  item?: MedicationEntry;
  /** Termo sem resultado no catálogo — vai para o campo de item livre da extra (não é adicionado sozinho). */
  termo?: string;
}

interface ExtraPrescriptionChooserDialogProps {
  open: boolean;
  onClose: () => void;
  onPick: (category: PrescriptionCategory | 'all', pick?: ExtraChooserPick) => void;
  /** Mesmo catálogo da busca da prescrição extra (UNIFIED_CATALOG). */
  catalog?: MedicationEntry[];
}

/**
 * Seletor da prescrição extra (avulsa): busca no topo e tipos compactos.
 * Escolher um resultado abre o fluxo da categoria DO ITEM (fluxoDoItemEscolhido),
 * o mesmo que o card daquela categoria abriria.
 */
export function ExtraPrescriptionChooserDialog({
  open,
  onClose,
  onPick,
  catalog = [],
}: ExtraPrescriptionChooserDialogProps) {
  const [termo, setTermo] = useState("");
  const [ativo, setAtivo] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const resultados = useMemo(() => buscarNoSeletorExtra(termo, catalog), [termo, catalog]);
  const temTermo = termo.trim().length > 0;

  const fechar = () => {
    setTermo("");
    setAtivo(0);
    onClose();
  };

  const escolherCategoria = (cat: PrescriptionCategory | 'all') => {
    onPick(cat);
    fechar();
  };

  const escolherItem = (med: MedicationEntry) => {
    onPick(fluxoDoItemEscolhido(med), { item: med });
    fechar();
  };

  // Sem resultado no catalogo: abre a extra (busca completa) com o termo no
  // campo de item livre. Nada e adicionado ate o medico clicar em "Adicionar".
  const abrirComoItemLivre = () => {
    onPick('all', { termo: termo.trim() });
    fechar();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setAtivo((i) => (resultados.length ? (i + 1) % resultados.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setAtivo((i) => (resultados.length ? (i - 1 + resultados.length) % resultados.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const med = resultados[ativo];
      if (med) escolherItem(med);
      else if (temTermo) abrirComoItemLivre();
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && fechar()}>
      <DialogContent
        className="max-w-lg max-h-[85vh] overflow-y-auto gap-3"
        onOpenAutoFocus={(e) => { e.preventDefault(); inputRef.current?.focus(); }}
      >
        <DialogHeader className="space-y-1">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Zap className="h-4 w-4 text-primary" />
            Prescrição Extra
          </DialogTitle>
          <DialogDescription className="text-xs">
            Busque o item ou escolha o tipo.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            ref={inputRef}
            value={termo}
            onChange={(e) => { setTermo(e.target.value); setAtivo(0); }}
            onKeyDown={onKeyDown}
            placeholder="Buscar medicação, soro, dieta, cuidado..."
            className="pl-9 h-9 text-sm"
            aria-label="Buscar item da prescrição extra"
            role="combobox"
            aria-expanded={temTermo}
            aria-controls="extra-chooser-resultados"
            aria-autocomplete="list"
          />
        </div>

        {temTermo && (
          <div
            id="extra-chooser-resultados"
            role="listbox"
            className="rounded-md border border-border max-h-64 overflow-y-auto"
          >
            {resultados.map((med, i) => {
              const mav = fluxoDoItemEscolhido(med) === 'high_alert';
              return (
                <button
                  key={med.id}
                  type="button"
                  role="option"
                  aria-selected={i === ativo}
                  onMouseEnter={() => setAtivo(i)}
                  onClick={() => escolherItem(med)}
                  className={`w-full px-3 py-2 text-left flex items-center gap-2 border-b border-border/40 last:border-0 transition-colors ${i === ativo ? 'bg-accent/60' : 'hover:bg-accent/40'}`}
                >
                  <div className="min-w-0 flex-1">
                    <span className="text-sm font-medium text-foreground block truncate">
                      {med.name}
                      {med.highAlert && <AlertTriangle className="inline h-3 w-3 ml-1 text-critical" aria-label="Alta Vigilância" />}
                    </span>
                    {med.presentation && med.presentation !== '-' && (
                      <span className="text-xs text-muted-foreground block truncate">{med.presentation}</span>
                    )}
                  </div>
                  <span className={`text-[11px] shrink-0 ${mav ? 'text-critical-on-soft font-medium' : 'text-muted-foreground'}`}>
                    {ROTULO_CATEGORIA[fluxoDoItemEscolhido(med)] ?? ROTULO_CATEGORIA[med.category] ?? ''}
                  </span>
                </button>
              );
            })}
            {resultados.length === 0 && (
              <button
                type="button"
                onClick={abrirComoItemLivre}
                className="w-full px-3 py-2 text-left text-xs text-muted-foreground hover:bg-accent/40 transition-colors"
              >
                Nada no catálogo. Abrir a extra com “{termo.trim()}” como item livre
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {OPTIONS.map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.value}
                type="button"
                title={`${opt.label} — ${opt.hint}`}
                onClick={() => escolherCategoria(opt.value)}
                className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-left text-xs font-medium transition-colors min-w-0 ${
                  opt.critical
                    ? 'border-critical-border bg-critical-soft text-critical-on-soft hover:border-critical'
                    : 'border-border bg-background text-foreground hover:border-primary/50 hover:bg-primary/5'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${opt.critical ? 'text-critical-on-soft' : 'text-primary'}`} />
                <span className="leading-tight break-words">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
