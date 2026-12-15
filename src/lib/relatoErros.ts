/**
 * Envio de erros da tela e de relatos do usuario para logs_auditoria.
 *
 * Usa a tabela de auditoria que ja existe (sem mudanca de banco), com
 * tipo_evento proprio: 'erro_front' e 'relato_usuario'. Consulta:
 *   select criado_em, tipo_evento, motivo, dados_novos from logs_auditoria
 *   where tipo_evento in ('erro_front','relato_usuario') order by criado_em desc;
 *
 * Tudo aqui e best-effort: NUNCA lanca, nunca bloqueia a tela, nunca tenta de
 * novo (para nao gerar loop se o proprio envio falhar).
 */
import { supabase } from "@/integrations/supabase/client";
import { FiltroErros, mensagemDe, rotaSemQuery, type ErroBruto } from "@/lib/relatoErrosCore";

const filtro = new FiltroErros();
let instalado = false;

function commitAtual(): string {
  try {
    return typeof __ARSEN_COMMIT__ === "string" ? __ARSEN_COMMIT__ : "";
  } catch {
    return "";
  }
}

async function usuarioAtual(): Promise<{ id: string; email: string | null } | null> {
  try {
    // getSession le a sessao local, sem ida ao servidor.
    const { data } = await supabase.auth.getSession();
    const u = data.session?.user;
    return u ? { id: u.id, email: u.email ?? null } : null;
  } catch {
    return null;
  }
}

export async function registrarErroFront(erro: ErroBruto): Promise<void> {
  try {
    const registro = filtro.avaliar(erro, window.location.pathname, commitAtual());
    if (!registro) return;
    const usuario = await usuarioAtual();
    if (!usuario) return; // sem sessao a RLS recusaria; tela de login nao interessa aqui
    await supabase.from("logs_auditoria").insert({
      tipo_evento: "erro_front",
      nome_tabela: "front",
      motivo: registro.motivo,
      dados_novos: { ...registro.dados },
      user_agent: navigator.userAgent.slice(0, 300),
      ator_user_id: usuario.id,
      email_ator: usuario.email,
    });
  } catch {
    /* best-effort: nunca propaga */
  }
}

/** Instala a captura global (window.error e promessas rejeitadas). Idempotente. */
export function instalarCapturaDeErros(): void {
  if (instalado || typeof window === "undefined") return;
  instalado = true;
  window.addEventListener("error", (ev) => {
    const { mensagem, stack } = mensagemDe(ev.error ?? ev.message);
    void registrarErroFront({ mensagem, stack, origem: "window.error" });
  });
  window.addEventListener("unhandledrejection", (ev) => {
    const { mensagem, stack } = mensagemDe(ev.reason);
    void registrarErroFront({ mensagem, stack, origem: "unhandledrejection" });
  });
}

export interface ContextoRelato {
  setor?: string;
  hospital?: string;
}

/** Relato escrito pelo profissional. Devolve mensagem de erro, ou null se gravou. */
export async function enviarRelatoUsuario(texto: string, ctx: ContextoRelato = {}): Promise<string | null> {
  const t = texto.trim();
  if (t.length < 5) return "Descreva o problema em pelo menos uma frase.";
  const usuario = await usuarioAtual();
  if (!usuario) return "Sessão expirada. Entre de novo para relatar.";
  try {
    const { error } = await supabase.from("logs_auditoria").insert({
      tipo_evento: "relato_usuario",
      nome_tabela: "front",
      motivo: t.slice(0, 2000),
      dados_novos: {
        rota: rotaSemQuery(window.location.pathname),
        commit: commitAtual(),
        setor: ctx.setor ?? null,
        hospital: ctx.hospital ?? null,
      },
      user_agent: navigator.userAgent.slice(0, 300),
      ator_user_id: usuario.id,
      email_ator: usuario.email,
    });
    return error ? `Não foi possível enviar: ${error.message}` : null;
  } catch (e) {
    return `Não foi possível enviar: ${mensagemDe(e).mensagem}`;
  }
}
