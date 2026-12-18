/**
 * Busca global da prescricao com chips de categoria. Extraido de
 * PrescricaoPage.tsx (15/12/2026) sem mudanca de comportamento.
 */
import React, { useMemo, useRef, useState } from "react";
import { AlertTriangle, ClipboardList, Pill, Plus, Search, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { CARE_OPTIONS, CATEGORY_CONFIG, type MedicationEntry, type PrescriptionCategory } from "@/data/medicationsDatabase";
import { formatPresentation } from "@/lib/formatPresentation";
import { fuzzySearch } from "@/lib/fuzzySearch";
import { useUnifiedMedicationCatalog } from "@/hooks/useUnifiedMedicationCatalog";
import { CATEGORY_ICONS, TAB_ORDER } from "@/components/prescricao/categoriasPrescricao";

// --- Global Prescription Search with Category Filters ---
// Categorias com pop-up dedicado disparam o pop-up ao clicar no chip;
// demais categorias filtram a busca digitada (comportamento clássico).
// 'care' NAO e mais popup na busca: o chip Cuidados passa a FILTRAR a busca,
// listando os itens do Assistente de Cuidados (CARE_OPTIONS) — antes esses itens
// so apareciam diluidos em "Todas". O Assistente de Cuidados segue acessivel pelo
// autocomplete por categoria (onAssistantClick -> setCareCatalogOpen).
const POPUP_CATEGORIES: ReadonlyArray<PrescriptionCategory> = ['antimicrobial', 'high_alert', 'nutrition'];

export interface GlobalPrescriptionSearchHandle {
  focus: () => void;
}
export const GlobalPrescriptionSearch = React.forwardRef<GlobalPrescriptionSearchHandle, {
  onAddItem: (med: MedicationEntry) => void;
  onAddNonStandard: (name: string) => void;
  getFavoriteCount?: (id: string) => number;
  onCategoryPopup?: (cat: PrescriptionCategory) => void;
  /** Abre o Assistente de Cuidados na aba de perfis (pacotes). */
  onOpenCarePackages?: () => void;
}>(function GlobalPrescriptionSearch({
  onAddItem,
  onAddNonStandard,
  getFavoriteCount,
  onCategoryPopup,
  onOpenCarePackages,
}, ref) {
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  // 'all' = busca em todas; categoria normal = filtra busca; chips com pop-up disparam o pop-up sem alterar este estado
  const [selectedCat, setSelectedCat] = useState<PrescriptionCategory | 'all'>('all');
  const inputRef = useRef<HTMLInputElement>(null);
  // Timer do blur: ao clicar num chip de segmento, o input desfoca e agenda
  // esconder o dropdown em 200ms; o re-foco precisa CANCELAR esse timer, senao
  // ele dispara depois e some a lista mesmo com o input focado (bug "catalogo
  // some, so refresh resolve"). Guardamos o id para poder cancelar.
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openDropdown = () => {
    if (blurTimer.current) { clearTimeout(blurTimer.current); blurTimer.current = null; }
    setFocused(true);
  };
  React.useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
  }));
  const [freeText, setFreeText] = useState("");
  const favCount = getFavoriteCount ?? (() => 0);

  const { byCategory: UNIFIED_BY_CAT } = useUnifiedMedicationCatalog();
  const allItems = useMemo(() => Object.values(UNIFIED_BY_CAT).flat(), [UNIFIED_BY_CAT]);

  const filtered = useMemo(() => {
    // Restringe a busca à categoria selecionada quando o usuário escolhe uma
    // (categorias com pop-up nunca alteram selectedCat — sempre filtram global = 'all').
    const pool = selectedCat === 'all'
      ? allItems
      : allItems.filter(m => m.category === selectedCat);
    return fuzzySearch(query, pool, favCount, 15);
  }, [query, selectedCat, allItems, favCount]);

  const handleChipClick = (cat: PrescriptionCategory) => {
    if (POPUP_CATEGORIES.includes(cat) && onCategoryPopup) {
      onCategoryPopup(cat);
      return;
    }
    // Toggle: clicar de novo no chip ativo volta para "Todas"
    setSelectedCat(prev => (prev === cat ? 'all' : cat));
    inputRef.current?.focus();
    // Garante o dropdown aberto e cancela qualquer blur pendente do clique no chip
    // (se o input ja estava focado, o onFocus nao re-dispara — por isso forcamos).
    openDropdown();
  };

  const handleSelect = (med: MedicationEntry) => {
    onAddItem(med);
    setQuery("");
    setFocused(false);
    inputRef.current?.blur();
  };

  return (
    <div className="space-y-2">
      {/* Category chips — pop-up categories open dialogs; others filter the search */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* "Todas" reset chip */}
        <button
          type="button"
          onClick={() => { setSelectedCat('all'); inputRef.current?.focus(); }}
          className={cn(
            "text-xs font-medium px-3 py-1 rounded-full border transition-all",
            selectedCat === 'all'
              ? "bg-foreground text-background border-foreground"
              : "bg-muted/30 text-muted-foreground border-border/50 hover:bg-muted/60"
          )}
        >
          Todas
        </button>
        {TAB_ORDER.map(cat => {
          const config = CATEGORY_CONFIG[cat];
          const Icon = CATEGORY_ICONS[config.icon] || Pill;
          const isPopup = POPUP_CATEGORIES.includes(cat);
          const active = selectedCat === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => handleChipClick(cat)}
              title={isPopup ? `Abrir guia de ${config.label}` : `Filtrar busca por ${config.label}`}
              className={cn(
                "text-xs font-medium px-3 py-1 rounded-full border transition-all flex items-center gap-1",
                active
                  ? cn("border-current", config.color, config.bgColor)
                  : "bg-muted/30 text-muted-foreground border-border/50 hover:bg-muted/60",
                isPopup && "ring-1 ring-current/20"
              )}
            >
              <Icon className="h-3 w-3" />
              {config.shortLabel ?? config.label}
              {isPopup && <span className="text-xs opacity-60 ml-1">▸</span>}
            </button>
          );
        })}
        {/* Pacotes de cuidados: acesso direto aos perfis, mesmo com a prescricao
            ainda sem nenhum cuidado (antes so existia dentro da secao Cuidados,
            que nao aparece quando a secao esta vazia — caso da enfermaria). */}
        {onOpenCarePackages && (
          <button
            type="button"
            onClick={onOpenCarePackages}
            title="Abrir pacotes de cuidados (perfis prontos)"
            className="text-xs font-medium px-3 py-1 rounded-full border transition-all flex items-center gap-1 bg-muted/30 text-muted-foreground border-border/50 hover:bg-muted/60 ring-1 ring-current/20"
          >
            <ClipboardList className="h-3 w-3" />
            Pacotes de cuidados
            <span className="text-xs opacity-60 ml-1">▸</span>
          </button>
        )}
      </div>

      {/* Search input */}
      <div className="relative">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={openDropdown}
            onBlur={() => { blurTimer.current = setTimeout(() => setFocused(false), 200); }}
            placeholder={
              selectedCat === 'all'
                ? "Buscar em todas as categorias..."
                : `Buscar em ${CATEGORY_CONFIG[selectedCat]?.label.toLowerCase()}...`
            }
            className="pl-8 bg-background/60 border-border/50 h-9 text-sm focus:border-primary/50 transition-colors"
          />
        </div>
        {focused && filtered.length > 0 && (
          <div className="absolute z-50 top-full mt-1 w-full rounded-lg border border-border bg-popover shadow-md max-h-72 overflow-y-auto">
            {filtered.map((med) => {
              const catConfig = CATEGORY_CONFIG[med.category];
              const fav = favCount(med.id);
              return (
                <button
                  key={med.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelect(med)}
                  className="w-full px-3 py-2 text-left hover:bg-accent/50 transition-colors flex items-center justify-between gap-2 border-b border-border/30 last:border-0"
                >
                  <div className="min-w-0 flex-1">
                    <span className="text-sm font-medium text-foreground block truncate">
                      {fav > 0 && <Star className="inline h-3 w-3 mr-1 fill-amber-400 text-warning" />}
                      {med.name}
                      {med.highAlert && <AlertTriangle className="inline h-3 w-3 ml-1 text-destructive" />}
                    </span>
                    <span className="text-xs text-muted-foreground block truncate">
                      {med.isStandard && (
                        <Badge variant="outline" className="mr-1 text-xs px-1 py-0 h-4 border-released/60 text-released-on-soft bg-released/10">
                          PADRÃO HMDM
                        </Badge>
                      )}
                      <span className="normal-case">{formatPresentation(med.presentation)}</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {fav > 0 && (
                      <Badge variant="outline" className="text-xs px-2 border-warning/50 text-warning-on-soft">
                        {fav}×
                      </Badge>
                    )}
                    {catConfig && (
                      <Badge variant="outline" className={cn("text-xs px-2", catConfig.color)}>{catConfig.label}</Badge>
                    )}
                    {med.defaultRoute && med.defaultRoute !== '-' && (
                      <Badge variant="outline" className="text-xs">{med.defaultRoute}</Badge>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Free text for nonstandard */}
      {selectedCat === 'nonstandard' && (
        <div className="flex items-center gap-2">
          <Input
            value={freeText}
            onChange={(e) => setFreeText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && freeText.trim()) { onAddNonStandard(freeText.trim()); setFreeText(''); } }}
            placeholder="Ou adicionar item não padrão..."
            className="bg-background/60 border-border/50 h-8 text-xs flex-1"
          />
          <Button variant="outline" size="sm" onClick={() => { if (freeText.trim()) { onAddNonStandard(freeText.trim()); setFreeText(''); } }} disabled={!freeText.trim()} className="h-8 px-2">
            <Plus className="h-3 w-3" />
          </Button>
        </div>
      )}
    </div>
  );
});
