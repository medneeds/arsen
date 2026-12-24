import { useRef, useState } from "react";
import type React from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  linhasRepetidas, resumoEfeito, type OpcaoDiagnostico, type OpcaoObservacoes,
} from "@/lib/importPreview";

/*
  Previa da importacao (Admissao / Evolucao) com decisao explicita (24/12/2026).
  - Padrao de tudo e NAO alterar; Cancelar (ou Esc) nao muda nada.
  - Cada opcao diz exatamente qual campo muda; CID e demais campos nunca mudam.
  - Substituir pede uma segunda confirmacao.
  - O pai remonta este componente (key) a cada previa nova, entao as escolhas
    voltam ao padrao quando a previa e refeita.
*/
export interface ImportPreviewDialogProps {
  titulo: string;
  editadoNaBusca: boolean;
  obs: { atual: string; bloco: string } | null;
  diag: { atual: string; origem: string } | null;
  onCancel: () => void;
  onApply: (escolha: { obs: OpcaoObservacoes; diag: OpcaoDiagnostico }) => void;
  /** Botao que abriu a importacao: recebe o foco de volta ao fechar (ele estava desabilitado durante a busca). */
  devolverFocoA?: HTMLElement | null;
}

export function ImportPreviewDialog({ titulo, editadoNaBusca, obs, diag, onCancel, onApply, devolverFocoA }: ImportPreviewDialogProps) {
  const [opObs, setOpObs] = useState<OpcaoObservacoes>("nao_alterar");
  const [opDiag, setOpDiag] = useState<OpcaoDiagnostico>("manter");
  const [confirmando, setConfirmando] = useState(false);
  const cancelarRef = useRef<HTMLButtonElement>(null);
  // Seta no grupo de radio: o Radix move o foco num setTimeout e so marca a
  // opcao se a tecla ainda estiver pressionada (zera no keyup). Toque breve ou
  // thread ocupada => foco numa opcao, marcacao em outra. Aqui o proprio grupo
  // registra a seta no keydown e o item que recebe esse foco e marcado; o
  // registro e limpo num timer enfileirado DEPOIS do timer de foco do Radix.
  const setaRef = useRef(false);
  const aoTeclarGrupo = (e: React.KeyboardEvent) => {
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    setaRef.current = true;
    setTimeout(() => { setaRef.current = false; }, 0);
  };
  const escolherObs = (v: OpcaoObservacoes) => { setOpObs(v); setConfirmando(false); };
  const focoObs = (v: OpcaoObservacoes) => () => { if (setaRef.current) escolherObs(v); };
  const focoDiag = (v: OpcaoDiagnostico) => () => { if (setaRef.current) setOpDiag(v); };

  const obsVazio = !!obs && !obs.atual.trim();
  const repetidas = obs ? linhasRepetidas(obs.atual, obs.bloco) : 0;
  const efeito = resumoEfeito(
    obs ? { atual: obs.atual, bloco: obs.bloco, opcao: opObs } : null,
    diag ? { atual: diag.atual, origem: diag.origem, opcao: opDiag } : null,
  );
  const nadaMuda = efeito.muda.length === 0;

  const aplicar = () => {
    if (opObs === "substituir" && !obsVazio && !confirmando) { setConfirmando(true); return; }
    onApply({ obs: opObs, diag: opDiag });
  };

  return (
    <Dialog open onOpenChange={(aberto) => { if (!aberto) onCancel(); }}>
      <DialogContent
        className="max-w-2xl overflow-y-auto"
        onOpenAutoFocus={(e) => { e.preventDefault(); cancelarRef.current?.focus(); }}
        onCloseAutoFocus={(e) => { if (devolverFocoA) { e.preventDefault(); setTimeout(() => devolverFocoA.focus(), 0); } }}
      >
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>
            Escolha o que fazer com cada campo. Nada é alterado até você aplicar; Cancelar não muda nada.
            CID-10 e os demais campos nunca são alterados por esta importação.
          </DialogDescription>
        </DialogHeader>

        {editadoNaBusca && (
          <p role="status" className="text-sm rounded-md border border-amber-300 bg-amber-50 p-2 text-amber-900">
            O campo foi alterado enquanto a busca acontecia. A prévia mostra o texto como está agora.
          </p>
        )}

        {obs && (
          <section aria-labelledby="previa-obs-titulo" className="space-y-2">
            <h3 id="previa-obs-titulo" className="text-sm font-semibold">Observações / Justificativa</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted-foreground" id="previa-obs-atual-rotulo">Texto atual</p>
                <pre aria-labelledby="previa-obs-atual-rotulo" data-previa="obs-atual" className="max-h-40 overflow-auto whitespace-pre-wrap rounded border p-2 text-xs">{obs.atual || "(vazio)"}</pre>
              </div>
              <div>
                <p className="text-xs text-muted-foreground" id="previa-obs-bloco-rotulo">Texto importado</p>
                <pre aria-labelledby="previa-obs-bloco-rotulo" data-previa="obs-bloco" className="max-h-40 overflow-auto whitespace-pre-wrap rounded border p-2 text-xs">{obs.bloco}</pre>
              </div>
            </div>
            {repetidas > 0 && (
              <p className="text-xs text-amber-800" data-previa="repetidas">
                {repetidas} linha(s) do texto importado já aparecem iguais no texto atual. Se acrescentar, elas ficarão repetidas.
              </p>
            )}
            <RadioGroup aria-labelledby="previa-obs-titulo" value={opObs} onKeyDown={aoTeclarGrupo} onValueChange={(v) => escolherObs(v as OpcaoObservacoes)}>
              <div className="flex items-start gap-2">
                <RadioGroupItem value="nao_alterar" onFocus={focoObs("nao_alterar")} id="previa-obs-nao" aria-describedby="previa-obs-nao-d" />
                <div><Label htmlFor="previa-obs-nao">Não alterar</Label>
                  <p id="previa-obs-nao-d" className="text-xs text-muted-foreground">Observações ficam exatamente como estão.</p></div>
              </div>
              <div className="flex items-start gap-2">
                <RadioGroupItem value="acrescentar" onFocus={focoObs("acrescentar")} id="previa-obs-acr" aria-describedby="previa-obs-acr-d" />
                <div><Label htmlFor="previa-obs-acr">{obsVazio ? "Preencher" : "Acrescentar abaixo"}</Label>
                  <p id="previa-obs-acr-d" className="text-xs text-muted-foreground">
                    {obsVazio ? "Observações recebem o texto importado." : "O texto atual fica como está; o importado entra abaixo, após uma linha em branco."}
                  </p></div>
              </div>
              {!obsVazio && (
                <div className="flex items-start gap-2">
                  <RadioGroupItem value="substituir" onFocus={focoObs("substituir")} id="previa-obs-sub" aria-describedby="previa-obs-sub-d" />
                  <div><Label htmlFor="previa-obs-sub">Substituir</Label>
                    <p id="previa-obs-sub-d" className="text-xs text-muted-foreground">
                      O texto atual ({obs.atual.length} caracteres) é apagado das Observações e trocado pelo importado. Pede confirmação.
                    </p></div>
                </div>
              )}
            </RadioGroup>
          </section>
        )}

        {diag && (
          <section aria-labelledby="previa-diag-titulo" className="space-y-2">
            <h3 id="previa-diag-titulo" className="text-sm font-semibold">Diagnóstico Inicial</h3>
            <p className="text-xs"><span className="text-muted-foreground">Atual: </span><span data-previa="diag-atual">{diag.atual || "(vazio)"}</span></p>
            <p className="text-xs"><span className="text-muted-foreground">Da internação: </span><span data-previa="diag-origem">{diag.origem}</span></p>
            <RadioGroup aria-labelledby="previa-diag-titulo" value={opDiag} onKeyDown={aoTeclarGrupo} onValueChange={(v) => setOpDiag(v as OpcaoDiagnostico)}>
              <div className="flex items-start gap-2">
                <RadioGroupItem value="manter" onFocus={focoDiag("manter")} id="previa-diag-manter" aria-describedby="previa-diag-manter-d" />
                <div><Label htmlFor="previa-diag-manter">Manter o atual</Label>
                  <p id="previa-diag-manter-d" className="text-xs text-muted-foreground">Diagnóstico Inicial não muda.</p></div>
              </div>
              <div className="flex items-start gap-2">
                <RadioGroupItem value="usar_origem" onFocus={focoDiag("usar_origem")} id="previa-diag-usar" aria-describedby="previa-diag-usar-d" />
                <div><Label htmlFor="previa-diag-usar">Usar o da internação</Label>
                  <p id="previa-diag-usar-d" className="text-xs text-muted-foreground">Diagnóstico Inicial passa a ser o da internação.</p></div>
              </div>
            </RadioGroup>
          </section>
        )}

        <div role="status" aria-live="polite" className="rounded-md bg-muted p-2 text-xs" data-previa="efeito">
          {nadaMuda ? <p>Nenhuma alteração escolhida.</p> : <p><strong>Será alterado:</strong> {efeito.muda.join("; ")}.</p>}
          <p><strong>Não muda:</strong> {efeito.naoMuda.join(", ")}.</p>
        </div>

        {confirmando && (
          <p role="alert" className="text-sm rounded-md border border-red-300 bg-red-50 p-2 text-red-900">
            Confirme a substituição: o texto atual das Observações ({obs?.atual.length ?? 0} caracteres) será apagado. Depois você ainda pode desfazer enquanto não editar o campo.
          </p>
        )}

        <DialogFooter className="gap-2">
          <Button ref={cancelarRef} variant="outline" onClick={onCancel}>Cancelar</Button>
          {confirmando && <Button variant="outline" onClick={() => setConfirmando(false)}>Voltar</Button>}
          <Button onClick={aplicar} disabled={nadaMuda} variant={confirmando ? "destructive" : "default"}>
            {confirmando ? "Confirmar substituição" : "Aplicar escolhas"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
