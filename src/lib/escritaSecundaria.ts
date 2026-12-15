/**
 * Escrita secundaria conferida.
 *
 * Varios fluxos fazem uma escrita principal (checada) e depois escritas de
 * apoio (status do leito, alergia no cadastro, setor de classificacao) cujo
 * erro era simplesmente descartado: o Supabase NAO lanca excecao, devolve
 * { error }. Resultado: o fluxo "dava certo" e o leito ficava com status
 * errado no mapa, ou a alergia nao chegava ao cadastro, sem ninguem saber.
 *
 * Aqui o fluxo continua igual (a escrita principal ja foi feita, nao
 * desfazemos nada), mas a falha passa a ser VISIVEL: aviso na tela e registro
 * em logs_auditoria (erro_front).
 */
import { toast } from "sonner";
import { registrarErroFront } from "@/lib/relatoErros";

type ResultadoSupabase = { error: { message?: string } | null } | null | undefined;

/** Avisa (sem lancar) se a escrita de apoio falhou. Devolve true se gravou. */
export function conferirEscritaSecundaria(resultado: ResultadoSupabase, descricao: string): boolean {
  const erro = resultado?.error;
  if (!erro) return true;
  const msg = erro.message || "erro desconhecido";
  console.warn(`[escrita-secundaria] ${descricao}: ${msg}`);
  toast.warning(`${descricao} não foi gravado(a).`, {
    description: `${msg}. Confira e atualize a tela; se persistir, use "Relatar problema".`,
    duration: 10000,
  });
  void registrarErroFront({ mensagem: `${descricao}: ${msg}`, origem: "escrita-secundaria" });
  return false;
}
