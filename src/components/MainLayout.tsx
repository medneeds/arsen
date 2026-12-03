import { ReactNode, useState, useEffect } from "react";
import { whitelabel } from "@/config/whitelabel";
import { SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { useUserPresence } from "@/hooks/useUserPresence";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { KeyboardShortcutsDialog } from "@/components/KeyboardShortcutsDialog";
import { GlobalSearchDialog } from "@/components/GlobalSearchDialog";
import { PageTransition } from "@/components/PageTransition";
import { CultureNotifications } from "@/components/CultureNotifications";
import { useIsGestor } from "@/hooks/useIsGestor";
import { MobileMenuFab } from "@/components/MobileMenuFab";
import { cn } from "@/lib/utils";
import { HeaderHelpProvider } from "@/contexts/HeaderHelpContext";

interface MainLayoutProps {
  children: ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  useUserPresence();
  const [showShortcuts, setShowShortcuts] = useState(false);
  const isGestor = useIsGestor();

  useKeyboardShortcuts({
    onShowHelp: () => setShowShortcuts(true),
  });

  // Aplica modo somente-leitura no body quando perfil é Gestor.
  // O CSS global em index.css desabilita botões de edição/ações destrutivas.
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (isGestor) {
      document.body.classList.add("gestor-readonly");
    } else {
      document.body.classList.remove("gestor-readonly");
    }
    return () => {
      document.body.classList.remove("gestor-readonly");
    };
  }, [isGestor]);

  return (
    <HeaderHelpProvider>
    <SidebarProvider defaultOpen={false}>
      <div className={cn("min-h-screen flex w-full bg-background relative", isGestor && "gestor-readonly-root")}>
        <AppSidebar />
        
        <div className="flex-1 flex flex-col w-full">
          {/* ARS-04: a partir de md (iPad e desktop) overflow-x-clip, nao
              overflow-auto. Com overflow-auto o main virava o conteiner de
              rolagem dos elementos sticky sem nunca rolar (quem rola e a janela)
              — cabecalho clinico e Cockpit sticky nao grudavam; clip nao cria
              conteiner de rolagem. No celular (< md) segue overflow-auto como
              antes: ha telas com linhas largas que hoje rolam na horizontal. */}
          <main className="flex-1 min-w-0 overflow-auto md:overflow-visible md:overflow-x-clip">
            <PageTransition>
              {children}
            </PageTransition>
          </main>
          
          <footer className="hidden md:block fixed bottom-2 right-4 z-50 pointer-events-none">
            <p className="text-xs text-muted-foreground/40 italic">
              {whitelabel.credits.footerText}
            </p>
          </footer>
        </div>
      </div>

      <MobileMenuFab />

      <GlobalSearchDialog />
      <KeyboardShortcutsDialog open={showShortcuts} onOpenChange={setShowShortcuts} />
      <CultureNotifications />
    </SidebarProvider>
    </HeaderHelpProvider>
  );
}

