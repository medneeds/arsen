import { useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { safeGetItem, safeSetItem } from "@/lib/safeStorage";
import { restanteParaEncerrar, ultimaAtividade } from "@/lib/inatividade";

// Tempo de inatividade em minutos (LGPD/CFM recomenda 15-30 minutos)
const INACTIVITY_TIMEOUT_MINUTES = 30;
const WARNING_BEFORE_TIMEOUT_MINUTES = 2;

// Converter para milissegundos
const INACTIVITY_TIMEOUT_MS = INACTIVITY_TIMEOUT_MINUTES * 60 * 1000;
const WARNING_TIMEOUT_MS = (INACTIVITY_TIMEOUT_MINUTES - WARNING_BEFORE_TIMEOUT_MINUTES) * 60 * 1000;

// Eventos que resetam o timer de inatividade
const ACTIVITY_EVENTS = [
  'mousedown',
  'mousemove',
  'keypress',
  'keydown',
  'scroll',
  'touchstart',
  'click',
  'wheel'
];

export function useSessionTimeout() {
  const { signOutLocal, user } = useAuth();
  const { toast } = useToast();
  
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warningRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const warningShownRef = useRef<boolean>(false);

  const clearTimers = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (warningRef.current) {
      clearTimeout(warningRef.current);
      warningRef.current = null;
    }
  }, []);

  const handleLogout = useCallback(async () => {
    // Outra aba pode ter tido atividade (ex.: medico digitando a evolucao em
    // outra aba). A sessao e compartilhada: so encerra se NENHUMA aba usou o
    // sistema dentro da janela; senao, reagenda pelo tempo que falta.
    const ultima = ultimaAtividade(lastActivityRef.current, safeGetItem('lastActivity', ''));
    const restante = restanteParaEncerrar(ultima, Date.now(), INACTIVITY_TIMEOUT_MS);
    if (restante > 0) {
      lastActivityRef.current = ultima;
      timeoutRef.current = setTimeout(() => { void handleLogoutRef.current(); }, restante);
      return;
    }
    console.log('[SessionTimeout] Sessão expirada por inatividade');
    
    toast({
      title: "Sessão Expirada",
      description: `Sua sessão foi encerrada após ${INACTIVITY_TIMEOUT_MINUTES} minutos de inatividade para proteger os dados dos pacientes.`,
      variant: "destructive",
      duration: 10000,
    });
    
    // Escopo local: encerra so a sessao deste navegador. O escopo global
    // derrubava o mesmo medico em todos os outros computadores e celular.
    await signOutLocal();
  }, [signOutLocal, toast]);
  const handleLogoutRef = useRef(handleLogout);
  handleLogoutRef.current = handleLogout;

  const showWarning = useCallback(() => {
    if (warningShownRef.current) return;
    
    warningShownRef.current = true;
    
    toast({
      title: "⚠️ Sessão Expirando",
      description: `Sua sessão expirará em ${WARNING_BEFORE_TIMEOUT_MINUTES} minutos por inatividade. Mova o mouse ou pressione uma tecla para continuar.`,
      duration: 30000,
    });
    
    console.log('[SessionTimeout] Aviso de expiração exibido');
  }, [toast]);

  const resetTimers = useCallback(() => {
    if (!user) return;
    
    lastActivityRef.current = Date.now();
    warningShownRef.current = false;
    
    clearTimers();
    
    // Timer para mostrar aviso
    warningRef.current = setTimeout(() => {
      showWarning();
    }, WARNING_TIMEOUT_MS);
    
    // Timer para logout automático
    timeoutRef.current = setTimeout(() => {
      handleLogout();
    }, INACTIVITY_TIMEOUT_MS);
    
  }, [user, clearTimers, showWarning, handleLogout]);

  const handleActivity = useCallback(() => {
    const now = Date.now();
    const timeSinceLastActivity = now - lastActivityRef.current;
    
    // Só reseta se passou mais de 1 segundo desde a última atividade
    // Isso evita múltiplos resets em sequência
    if (timeSinceLastActivity > 1000) {
      resetTimers();
      // Avisa as outras abas de QUALQUER atividade (antes so o clique: quem so
      // digitava a evolucao era dado como inativo nas outras abas).
      safeSetItem('lastActivity', now.toString());
    }
  }, [resetTimers]);

  useEffect(() => {
    if (!user) {
      clearTimers();
      return;
    }

    // Iniciar timers
    resetTimers();

    // Adicionar listeners de atividade
    ACTIVITY_EVENTS.forEach(event => {
      document.addEventListener(event, handleActivity, { passive: true });
    });

    // Verificar atividade em outras abas (via localStorage)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'lastActivity') {
        resetTimers();
      }
    };
    window.addEventListener('storage', handleStorageChange);

    console.log(`[SessionTimeout] Timeout de sessão ativado (${INACTIVITY_TIMEOUT_MINUTES} min)`);

    return () => {
      clearTimers();
      ACTIVITY_EVENTS.forEach(event => {
        document.removeEventListener(event, handleActivity);
      });
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [user, resetTimers, handleActivity, clearTimers]);

  return {
    resetTimers,
    timeoutMinutes: INACTIVITY_TIMEOUT_MINUTES
  };
}
