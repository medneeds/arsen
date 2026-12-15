/**
 * Nucleo puro do registro de erros da tela (sem Supabase, testavel com tsx).
 *
 * Por que existe: o modo de falha dominante do Arsen e a falha silenciosa.
 * Sem registro, o erro so chega quando um profissional reclama. Aqui decidimos
 * O QUE registrar; o envio fica em relatoErros.ts.
 *
 * Regras:
 *  - nunca registra o mesmo erro duas vezes na mesma sessao de navegador;
 *  - no maximo LIMITE_POR_SESSAO registros por sessao (sem inundar o banco);
 *  - ignora ruido conhecido (chunk velho apos deploy, ResizeObserver, abortos);
 *  - rota SEM query string: a URL da prescricao carrega nome do paciente.
 */

export const LIMITE_POR_SESSAO = 15;

const RUIDO: RegExp[] = [
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /error loading dynamically imported module/i,
  /ResizeObserver loop/i,
  /AbortError/i,
  /The user aborted a request/i,
  /^Script error\.?$/i,
];

export interface ErroBruto {
  mensagem: string;
  stack?: string;
  origem: string; // 'window.error' | 'unhandledrejection' | 'error-boundary' | ...
}

export interface RegistroErro {
  motivo: string;
  dados: {
    origem: string;
    stack: string;
    rota: string;
    commit: string;
  };
}

export function rotaSemQuery(pathname: string): string {
  return (pathname || "/").split("?")[0].split("#")[0];
}

export function mensagemDe(valor: unknown): { mensagem: string; stack?: string } {
  if (valor instanceof Error) return { mensagem: valor.message || valor.name, stack: valor.stack };
  if (typeof valor === "string") return { mensagem: valor };
  if (valor && typeof valor === "object" && "message" in valor) {
    const m = (valor as { message?: unknown }).message;
    return { mensagem: typeof m === "string" ? m : JSON.stringify(valor).slice(0, 300) };
  }
  try {
    return { mensagem: JSON.stringify(valor).slice(0, 300) };
  } catch {
    return { mensagem: String(valor) };
  }
}

export class FiltroErros {
  private vistos = new Set<string>();
  private enviados = 0;

  constructor(private readonly limite = LIMITE_POR_SESSAO) {}

  /** Devolve o registro a enviar, ou null se for ruido, repetido ou acima do limite. */
  avaliar(erro: ErroBruto, rota: string, commit: string): RegistroErro | null {
    const mensagem = (erro.mensagem || "").trim();
    if (!mensagem) return null;
    if (RUIDO.some((r) => r.test(mensagem))) return null;
    const chave = `${erro.origem}|${mensagem}`;
    if (this.vistos.has(chave)) return null;
    if (this.enviados >= this.limite) return null;
    this.vistos.add(chave);
    this.enviados += 1;
    return {
      motivo: mensagem.slice(0, 500),
      dados: {
        origem: erro.origem,
        stack: (erro.stack || "").slice(0, 2000),
        rota: rotaSemQuery(rota),
        commit: commit || "",
      },
    };
  }
}
