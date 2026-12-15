import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { enviarRelatoUsuario } from "@/lib/relatoErros";

/**
 * "Relatar problema": o profissional descreve o que deu errado sem depender de
 * alguem repassar. O relato vai para logs_auditoria (tipo_evento
 * 'relato_usuario') com a tela, o setor e a versao no ar. Nao pede nem grava
 * dado de paciente alem do que a pessoa escrever.
 */
export function RelatarProblemaDialog({
  open,
  onOpenChange,
  setor,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  setor?: string;
}) {
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);

  const enviar = async () => {
    setEnviando(true);
    const erro = await enviarRelatoUsuario(texto, { setor });
    setEnviando(false);
    if (erro) {
      toast.error(erro);
      return;
    }
    toast.success("Relato enviado. Obrigado — a equipe técnica vai analisar.");
    setTexto("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !enviando && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Relatar problema ou sugestão</DialogTitle>
          <DialogDescription>
            Conte o que aconteceu ou o que falta. A tela atual, o setor e a versão do sistema
            vão junto automaticamente. Evite nome, CPF ou prontuário do paciente: cite o leito.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Ex.: na prescrição do leito 12, o pacote de cuidados não aparece..."
          rows={6}
          maxLength={2000}
          autoFocus
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={enviando}>
            Cancelar
          </Button>
          <Button onClick={enviar} disabled={enviando || texto.trim().length < 5}>
            {enviando && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Enviar relato
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
