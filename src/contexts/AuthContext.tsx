import { createContext, useContext, useEffect, useState, useRef, ReactNode, useCallback, useMemo } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate } from "react-router-dom";
import type { Database } from "@/integrations/supabase/types";
import { comTempoLimite } from "@/lib/tempoLimite";
import { ehChaveSensivel } from "@/lib/chavesSensiveis";
import { limparPerfilEmCache } from "@/lib/perfilSupabase";

// Papel agora vem do enum papel_profissional (schema refatorado → tabela `profissionais`).
type UserRole = Database["public"]["Enums"]["papel_profissional"] | null;
type UserStatus = "pending" | "approved" | "rejected" | null;

interface AuthContextType {
  user: User | null;
  session: Session | null;
  role: UserRole;
  status: UserStatus;
  allowedDepartments: string[];
  loading: boolean;
  signIn: (username: string, password: string) => Promise<{ error: any }>;
  signUp: (username: string, password: string, fullName: string, role?: "admin" | "medico" | "porta" | "visitante" | "farmacia") => Promise<{ error: any }>;
  signOut: () => Promise<void>;
  /** Encerra so a sessao deste navegador (logout por inatividade). */
  signOutLocal: () => Promise<void>;
  refreshUserStatus: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * Marcador da auto-recuperacao de sessao presa. Vive no sessionStorage, entao
 * morre com a aba, e e limpo assim que uma sessao carrega normalmente — garante
 * no maximo UMA recarga por aba, sem risco de laco.
 */
const MARCADOR_RECARGA = "arsen:recarga_sessao_presa";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<UserRole>(null);
  const [status, setStatus] = useState<UserStatus>(null);
  const [allowedDepartments, setAllowedDepartments] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  // Evita dupla execução concorrente do fetchUserRoleAndDepartments (race condition
  // no init: onAuthStateChange + getSession podem disparar quase simultaneamente).
  const fetchingUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    // Set up auth state listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setSession(session);
        setUser(session?.user ?? null);
        
        // Defer role and departments fetching with setTimeout to avoid deadlock
        if (session?.user) {
          setTimeout(() => {
            fetchUserRoleAndDepartments(session.user.id);
          }, 0);
        } else {
          setRole(null);
          setStatus(null);
          setAllowedDepartments([]);
          setLoading(false);
        }
      }
    );

    // THEN check for existing session
    // Marcador de recarga unica: some quando a aba fecha, e e zerado assim que
    // uma sessao carrega normalmente — para que a auto-recuperacao volte a
    // valer numa proxima vez, sem nunca virar laco de recarga.
    // O tempo limite aqui NAO e decoracao: comprovado em navegador que
    // getSession() NAO REJEITA quando a renovacao do token falha — ele fica
    // PENDENTE indefinidamente, porque o supabase-js segura a promessa
    // enquanto tenta renovar em laco. Sem o relogio, nenhum catch ajuda.
    comTempoLimite(supabase.auth.getSession(), "recuperar sessão", 10_000).then(({ data: { session } }) => {
      // Recuperou normalmente: libera o marcador, para que a auto-recuperacao
      // volte a valer se a sessao travar mais adiante nesta mesma aba.
      try { sessionStorage.removeItem(MARCADOR_RECARGA); } catch { /* ignore */ }

      setSession(session);
      setUser(session?.user ?? null);

      if (session?.user) {
        setTimeout(() => {
          fetchUserRoleAndDepartments(session.user.id);
        }, 0);
      } else {
        setLoading(false);
      }
    }).catch((erro) => {
      // INCIDENTE 18/09/2026 — a plataforma travava em "Entrando na
      // plataforma…" e nao chegava nem no formulario de login.
      //
      // getSession() nao le so o armazenamento: com o token expirado, ele vai a
      // rede renovar. Quando essa renovacao falha, o supabase-js NAO rejeita —
      // ele segura a promessa e tenta renovar em laco. Sem relogio, ela nunca
      // se resolve, setLoading(false) nunca roda, `loading` fica true para
      // sempre e o ProtectedRoute exibe o splash indefinidamente.
      //
      // Reproduzido em navegador (Playwright): sessao expirada no
      // localStorage + falha de rede em /auth/v1/token = tela presa em "/",
      // com este catch no bundle e NUNCA acionado — a prova de que a promessa
      // ficava pendente, nao rejeitada.
      //
      // Foi o que aconteceu depois da queda do servidor: as sessoes do plantao
      // expiraram durante as horas fora do ar e, na volta, ninguem entrava.
      //
      // Falhar aqui precisa levar ao LOGIN, nunca a uma espera infinita.
      console.error("[AuthContext] falha ao recuperar sessao — indo para o login:", erro);
      setSession(null);
      setUser(null);
      setRole(null);
      setStatus(null);
      setAllowedDepartments([]);
      setLoading(false);

      // NAO BASTA cair no login: o cliente inteiro fica envenenado.
      //
      // Em @supabase/supabase-js, SupabaseClient.fetch e embrulhado por
      // fetchWithAuth(_getAccessToken), e _getAccessToken faz
      // `await this.auth.getSession()`. Ou seja, TODA requisicao — REST, RPC,
      // storage — espera getSession() antes de sair. Com a renovacao travada,
      // tudo fica na fila atras dela.
      //
      // Foi o que apareceu no console do plantao: a tela chegava no login
      // (este catch funcionou), mas ao tentar entrar o RPC resolve_login
      // estourava 10s — enquanto o mesmo RPC respondia em 0,7s por curl, fora
      // do cliente. Nao era o servidor: era a trava interna.
      //
      // A renovacao travada vive na INSTANCIA em memoria, entao limpar o
      // armazenamento nao a solta. Unica saida confiavel: apagar a sessao
      // envenenada e comecar com um cliente novo. A recarga e UNICA por aba,
      // protegida por marcador, para nao virar laco.
      try {
        Object.keys(localStorage)
          .filter((k) => /^sb-.*-auth-token$/.test(k))
          .forEach((k) => localStorage.removeItem(k));
      } catch { /* armazenamento indisponivel */ }

      try {
        if (!sessionStorage.getItem(MARCADOR_RECARGA)) {
          sessionStorage.setItem(MARCADOR_RECARGA, "1");
          console.warn("[AuthContext] sessao presa descartada — recarregando com cliente limpo");
          window.location.reload();
        }
      } catch { /* armazenamento indisponivel */ }
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchUserRoleAndDepartments = async (userId: string) => {
    // Guard contra race entre onAuthStateChange e getSession disparando
    // fetchUserRoleAndDepartments para o mesmo userId quase simultaneamente.
    // fetchingUserIdRef é setado ANTES do primeiro await — garante exclusão mútua.
    if (fetchingUserIdRef.current === userId) return;
    fetchingUserIdRef.current = userId;
    try {
      // Schema refatorado: papel + vínculo vêm de `profissionais`
      // (antes: user_roles + profiles.status + user_departments).
      // RLS permite o próprio usuário ler sua linha (user_id = auth.uid()).
      const { data: prof, error: profErr } = await supabase
        .from("profissionais")
        .select("papel, ativo")
        .eq("user_id", userId)
        .maybeSingle();

      if (profErr) {
        console.error("[AuthContext] falha ao buscar profissional — acesso bloqueado:", profErr);
        setRole(null);
        setStatus("pending");
        setAllowedDepartments([]);
        return;
      }

      if (!prof) {
        // Autenticado sem linha em profissionais: sem papel → bloqueado.
        setRole(null);
        setStatus("pending");
        setAllowedDepartments([]);
        return;
      }

      setRole((prof.papel as UserRole) ?? null);
      // profissionais não tem workflow pending/approved; `ativo` decide o acesso.
      setStatus(prof.ativo ? "approved" : "pending");
      // allowedDepartments (setores) migra junto com o módulo de estrutura física
      // (profissionais_setores → setores.nome). Stub por ora — super_admin não usa.
      setAllowedDepartments([]);
    } catch (error) {
      // Sempre loga — erro crítico de autenticação deve ser visível em produção.
      console.error("[AuthContext] falha crítica ao carregar dados do usuário — acesso negado:", error);
      // Negar acesso: role null bloqueia o ProtectedRoute.
      // Status "pending" é conservador — não concede acesso mesmo se role for revertido.
      setRole(null);
      setStatus("pending");
      setAllowedDepartments([]);
    } finally {
      fetchingUserIdRef.current = null;
      setLoading(false);
    }
  };

  const refreshUserStatus = useCallback(async () => {
    if (user) {
      // O perfil em cache precisa cair aqui: o proposito desta funcao e
      // justamente refletir mudanca feita por um admin agora (ex.: promocao de
      // visitante para medico). Sem isto, a janela de reuso de 15s do lerPerfil
      // devolveria o perfil antigo e a promocao pareceria nao ter acontecido.
      limparPerfilEmCache();
      // Rebusca role + status + departamentos completos para garantir que mudanças
      // feitas por um admin (ex: promoção de visitante → médico) reflitam
      // imediatamente sem que o usuário precise fazer logout.
      await fetchUserRoleAndDepartments(user.id);
    }
  }, [user]);

  const signIn = useCallback(async (identifier: string, password: string) => {
    // Aceita email, CPF (somente dígitos) ou usuário interno.
    const raw = identifier.trim();
    const digits = raw.replace(/\D+/g, "");
    const isEmail = raw.includes("@");
    const isCpf = !isEmail && digits.length === 11;

    let emailToUse = raw.toLowerCase();

    if (!isEmail) {
      // Login por CPF/usuário dependia da RPC resolve_login, que NÃO existe no
      // schema refatorado. Até uma equivalente ser deployada, só e-mail funciona.
      // Com tempo limite: sem ele, uma RPC que nao responde deixa o botao
      // "Entrando..." preso para sempre, sem erro e sem mensagem.
      try {
        const { data: resolveData, error: resolveError } = await comTempoLimite<{
          data: { email?: string } | null; error: unknown;
        }>(
          (supabase.rpc as any)("resolve_login", { p_identifier: isCpf ? digits : raw }),
          "identificar usuário",
          10_000,
        );
        if (resolveError || !(resolveData as any)?.email) {
          return { error: resolveError ?? new Error("Login por CPF/usuário indisponível — use o e-mail.") };
        }
        emailToUse = (resolveData as any).email;
      } catch (e) {
        return { error: e };
      }
    }

    try {
      const { error } = await comTempoLimite(
        supabase.auth.signInWithPassword({ email: emailToUse, password }),
        "autenticar",
        15_000,
      );
      return { error };
    } catch (e) {
      return { error: e };
    }
  }, []);

  const signUp = useCallback(async (username: string, password: string, fullName: string, role: "admin" | "medico" | "porta" | "visitante" | "farmacia" = "medico") => {
    const redirectUrl = `${window.location.origin}/`;
    const internalEmail = `${username.toLowerCase()}@sistema.local`;
    
    const { error } = await supabase.auth.signUp({
      email: internalEmail,
      password,
      options: {
        emailRedirectTo: redirectUrl,
        data: {
          full_name: fullName,
          username: username,
          role: role, // Passar papel nos metadados para o trigger usar
        },
      },
    });
    
    if (!error) {
      navigate("/");
    }
    
    return { error };
  }, [navigate]);

  // Escopo "local" encerra so a sessao deste navegador; sem escopo, o padrao
  // do Supabase e global (todos os aparelhos do mesmo usuario).
  const encerrarSessao = useCallback(async (scope?: "local") => {
    await supabase.auth.signOut(scope ? { scope } : undefined);
    setUser(null);
    setSession(null);
    setRole(null);
    setStatus(null);
    setAllowedDepartments([]);
    // O perfil em memoria tambem sai: sem isto, o proximo usuario a entrar no
    // mesmo terminal dentro da janela de reuso poderia enxergar o perfil do
    // anterior.
    limparPerfilEmCache();
    // Clear all PHI/access-control data from local storage to prevent leakage after logout (LGPD)
    try {
      const SENSITIVE_KEYS = [
        "patients",
        "patientHistory",
        "patientRedoHistory",
        "clinicalNotes",
        "clinicalChecklist",
        "access_profile",
        "gestor_sector_filter",
        "customTemplates",
      ];
      SENSITIVE_KEYS.forEach((k) => localStorage.removeItem(k));
      ["active_access_profile", "available_access_profiles"].forEach((k) => sessionStorage.removeItem(k));
      // Defensive sweep: any cached patient/clinical/draft keys.
      // A regra vive em @/lib/chavesSensiveis, testada em
      // src/tests/logout-limpa-rascunhos.test.ts — a varredura antiga nao
      // alcancava nenhuma das chaves de rascunho realmente gravadas.
      Object.keys(localStorage).forEach((k) => {
        if (ehChaveSensivel(k)) localStorage.removeItem(k);
      });
    } catch {
      // ignore storage errors
    }
    navigate("/auth");
  }, [navigate]);
  const signOut = useCallback(() => encerrarSessao(), [encerrarSessao]);
  const signOutLocal = useCallback(() => encerrarSessao("local"), [encerrarSessao]);

  /**
   * O objeto de valor precisa ser memoizado: criado inline, ele era NOVO a cada
   * render do provider, e os 71 componentes que consomem useAuth
   * re-renderizavam junto — mesmo sem nada ter mudado de fato. Com telas de
   * milhares de linhas, isso e a causa de transicao lenta em todo o app.
   */
  const valor = useMemo(
    () => ({ user, session, role, status, allowedDepartments, loading, signIn, signUp, signOut, signOutLocal, refreshUserStatus }),
    [user, session, role, status, allowedDepartments, loading, signIn, signUp, signOut, signOutLocal, refreshUserStatus],
  );

  return (
    <AuthContext.Provider value={valor}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
