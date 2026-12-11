import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { especialidadesDoTipo } from "@/lib/especialidades";
import {
  adicionarEspecialidade, listarEspecialidades, removerEspecialidade, type EspecialidadeProfissional,
} from "@/lib/especialidadesDb";

/**
 * Especialidades do profissional (com subespecialidade e RQE), mantidas so pelo
 * admin do hospital. Sao elas que colocam os pedidos de parecer na fila do
 * profissional. Grava na hora (nao depende do "Salvar" do dialogo).
 */
export function EspecialidadesProfissionalEditor({
  profissionalId,
  hospitalId,
}: {
  profissionalId: string;
  hospitalId: string;
}) {
  const [lista, setLista] = useState<EspecialidadeProfissional[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [esp, setEsp] = useState("");
  const [sub, setSub] = useState("");
  const [rqe, setRqe] = useState("");
  const [gravando, setGravando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      setLista(await listarEspecialidades([profissionalId]));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao carregar especialidades");
    } finally {
      setCarregando(false);
    }
  }, [profissionalId]);

  useEffect(() => { void carregar(); }, [carregar]);

  const adicionar = async () => {
    if (!esp) return;
    setGravando(true);
    try {
      await adicionarEspecialidade({
        profissional_id: profissionalId, hospital_id: hospitalId, especialidade: esp, subespecialidade: sub, rqe,
      });
      setEsp(""); setSub(""); setRqe("");
      await carregar();
      toast.success("Especialidade adicionada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao adicionar");
    } finally {
      setGravando(false);
    }
  };

  const remover = async (id: string) => {
    setGravando(true);
    try {
      await removerEspecialidade(id);
      await carregar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao remover");
    } finally {
      setGravando(false);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <Label>Especialidades (fila de pareceres)</Label>
      {carregando ? (
        <div className="text-xs text-muted-foreground">Carregando…</div>
      ) : lista.length === 0 ? (
        <div className="text-xs text-muted-foreground">Nenhuma especialidade cadastrada.</div>
      ) : (
        <ul className="space-y-1">
          {lista.map((e) => (
            <li key={e.id} className="flex items-center gap-2 text-sm">
              <span className="font-medium">{e.especialidade}</span>
              {e.subespecialidade && <span className="text-muted-foreground">· {e.subespecialidade}</span>}
              {e.rqe && <span className="text-muted-foreground">· RQE {e.rqe}</span>}
              <Button
                type="button" size="icon" variant="ghost" className="ml-auto h-7 w-7"
                onClick={() => void remover(e.id)} disabled={gravando} aria-label={`Remover ${e.especialidade}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_7rem_auto] gap-2 items-end pt-1">
        <Select value={esp} onValueChange={setEsp}>
          <SelectTrigger><SelectValue placeholder="Especialidade" /></SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>Médicas</SelectLabel>
              {especialidadesDoTipo("medica").map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}
            </SelectGroup>
            <SelectGroup>
              <SelectLabel>Apoio</SelectLabel>
              {especialidadesDoTipo("apoio").map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Input value={sub} onChange={(e) => setSub(e.target.value)} placeholder="Subespecialidade (opcional)" />
        <Input value={rqe} onChange={(e) => setRqe(e.target.value)} placeholder="RQE" />
        <Button type="button" onClick={() => void adicionar()} disabled={!esp || gravando}>
          {gravando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  );
}
