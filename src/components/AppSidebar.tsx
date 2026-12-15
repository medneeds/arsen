import {
  Users,
  BookOpen,
  LogOut,
  ClipboardCheck,
  ClipboardList,
  LayoutDashboard,
  User,
  FolderOpen,
  BarChart3,
  Shield,
  PanelLeftClose,
  PanelLeftOpen,
  Building2,
  Rocket,
  Layers,
  Palette,
  Stethoscope,
  HeartPulse,
  Activity,
  BedDouble,
  ArrowRight,
  Terminal,
  HelpCircle,
  MessageSquareWarning,
} from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import { RelatarProblemaDialog } from "@/components/RelatarProblemaDialog";
import { Home as HomeIcon } from "lucide-react";
import { whitelabel } from "@/config/whitelabel";
import { CLINICAL_NAV_TABS } from "@/lib/clinicalNavTabs";
import socorraoCrossLogo from "@/assets/hmdm-mark.png";
import { useHospitalBranding } from "@/hooks/useHospitalBranding";
import { useEffect, useState, lazy, Suspense } from "react";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { useUnsavedPrescription } from "@/contexts/UnsavedPrescriptionContext";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ChevronDown, Repeat2, UserCheck } from "lucide-react";
// Sob demanda: so abre quando o usuario troca de perfil, mas era o ULTIMO
// ponto arrastando framer-motion (127 KB) para o pacote de entrada de toda a
// aplicacao — baixado antes de a tela de login aparecer.
// Atalhos do bloco "Setor Ativo": icone e nome vem do cabecalho (fonte unica).
const SETOR_ATIVO_TABS = CLINICAL_NAV_TABS.map((t) => ({
  title: t.short,
  fullTitle: t.label,
  icon: t.icon,
  link: t.path,
}));

const ProfileSwitcherDialog = lazy(() =>
  import("@/components/auth/ProfileSwitcherDialog").then(m => ({ default: m.ProfileSwitcherDialog })));
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { useHeaderHelp } from "@/contexts/HeaderHelpContext";
import { SECTOR_NAVIGATION } from "@/config/sectorNavigation";
import { PAPEL_TO_PROFILE } from "@/config/profileDefaults";
import { useDepartment, type Department } from "@/contexts/DepartmentContext";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePendingPasswordResets } from "@/hooks/usePendingPasswordResets";
import { useIsDev } from "@/hooks/useIsDev";
import type { AccessProfile } from "@/config/userProfiles";
import { useIsCoordenador } from "@/hooks/useIsCoordenador";
import { SidebarPatientSearch } from "@/components/SidebarPatientSearch";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { safeSetItem } from "@/lib/safeStorage";
import { visibleMultiModules, MEU_PLANTAO_PATH } from "@/config/multiModules";

function DevConsoleLink({ isCollapsed, onNavigate }: { isCollapsed: boolean; onNavigate: () => void }) {
  const { isDev } = useIsDev();
  if (!isDev) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onNavigate}
      className={cn(
        "w-full gap-2 text-xs font-medium border border-primary/20 bg-primary/5 hover:bg-primary/10 text-primary",
        isCollapsed && "px-0 justify-center"
      )}
      title="Dev Console"
    >
      <Terminal className="h-4 w-4 flex-shrink-0" />
      {!isCollapsed && <span>Dev Console</span>}
    </Button>
  );
}



export function AppSidebar() {
  const { open, setOpen, openMobile, setOpenMobile, state } = useSidebar();
  const { headerHasHelp } = useHeaderHelp();
  const navigate = useNavigate();
  const { isDirty, onSaveDraft, dirtyLabel } = useUnsavedPrescription();
  const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const [unsavedOpen, setUnsavedOpen] = useState(false);
  const [pendingUnsavedUrl, setPendingUnsavedUrl] = useState<string | null>(null);

  // Navega com verificação de alterações não salvas na prescrição.
  const safeNavigate = (url: string) => {
    if (isDirty) {
      setPendingUnsavedUrl(url);
      setUnsavedOpen(true);
    } else {
      navigate(url);
    }
  };
  const { signOut, user, role } = useAuth();
  const { currentDepartment, setCurrentDepartment, currentSectorLabel } = useDepartment();
  // Logo enviada pelo admin (data URL em identidade_visual_hospital.logo_url);
  // cai na logo padrão enquanto carrega ou quando não houver imagem cadastrada.
  const { logoUrl } = useHospitalBranding();
  const location = useLocation();
  const isMobile = useIsMobile();
  const isCollapsed = state === "collapsed";
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);
  const [password, setPassword] = useState("");
  const [showProfileSwitcher, setShowProfileSwitcher] = useState(false);
  const [showRelato, setShowRelato] = useState(false);
  const [availableProfiles, setAvailableProfiles] = useState<AccessProfile[]>([]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("available_access_profiles");
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) setAvailableProfiles(parsed.filter(Boolean) as AccessProfile[]);
    } catch { /* ignore */ }
  }, []);

  // MIGRAÇÃO: `profiles.access_profile`/`access_profiles` (tabela morta) não têm
  // coluna equivalente em `profissionais` — o multi-perfil foi degradado em toda
  // a app. A lista de perfis disponíveis passa a vir apenas do sessionStorage
  // (populado por login/troca de perfil), lido no efeito acima. Sem consulta ao
  // banco aqui.
  const availableProfilesCount = availableProfiles.length;
  const hasMultipleProfiles = availableProfilesCount >= 2;
  
  // Hook for pending password reset requests
  const { pendingCount: pendingResets } = usePendingPasswordResets();
  
  // Check if user is COORDENADOR (server-side via profiles.access_profile/access_profiles)
  const { isCoordenador, kind: coordKind } = useIsCoordenador();
  const isCoordinator = isCoordenador;
  
  // Check if user is Gestor Master (full access without password)
  const isGestorMaster = user?.email === "artur.batista@sistema.local";
  
  // Check if user is BIGDOOR (porta role)
  const isDoorUser = role === "porta";
  // Super admin / admin do hospital: navegação administrativa vai para a sidebar
  // (antes eram abas no topo dos painéis). Gate por papel (mais confiável que perfil).
  const isAdminLike = role === "admin" || role === "super_admin";

  // Perfil de acesso efetivo: usa o access_profile escolhido (localStorage) e,
  // se não houver, DERIVA do papel do usuário — assim cada perfil vê o menu do
  // seu próprio módulo mesmo sem access_profile explícito. (admin/super_admin são
  // tratados por role no buildFilteredMenu.) O mapa papel→perfil vive em
  // profileDefaults (PAPEL_TO_PROFILE), compartilhado com resolveLandingRoute
  // para que o MENU e a ROTA DE POUSO usem exatamente a mesma regra.
  const storedProfile = typeof window !== "undefined" ? localStorage.getItem("access_profile") : null;
  const accessProfile = storedProfile || PAPEL_TO_PROFILE[role ?? ""] || "medico";

  // ── Menu structure with per-item profile visibility ──
  // Profiles: medico, gestor, multi, administrativo
  // "porta" and "visitante" roles get special handling below
  // Hierarquia de setores: fonte unica em src/config/sectorNavigation.ts,
  // compartilhada com o SectorSelector. As duas listas viviam duplicadas aqui
  // e la, e ja divergiam entre si.
  const sectorHierarchy = SECTOR_NAVIGATION;

  const handleSectorClick = (department: Department, customLink?: string) => {
    setCurrentDepartment(department);
    safeNavigate(customLink || "/mapa");
    if (isMobile) setOpenMobile(false);
  };

  // ── MENUS POR PERFIL ──
  // MÉDICO: ultra-enxuto. Mapa/Painel acessados via breadcrumb superior.
  // Demais módulos acessados via card do paciente / aba Docs.
  // Urgencia e Emergencia NAO e item avulso da sidebar: e o Bloco III do seletor
  // de setor (Sala Vermelha, Sala Laranja, Posto de Internacao), ao lado do
  // Bloco I (Alta Complexidade) e do Bloco II (Enfermarias). O item avulso
  // aparecia em qualquer setor, inclusive na UTI 2 (Direcao Clinica, 07/12/2026).
  const medicoMenu: any[] = [
    // Trio "Início / Mapa / Painel" agora é renderizado como bloco "Setor Ativo" no topo da sidebar
    // Round: o medico marca o round do setor e imprime ja preenchido (07/12/2026).
    { title: "Round", icon: ClipboardCheck, link: "/round", profiles: ["medico"] },
    // Fila de pareceres da especialidade cadastrada pelo admin (11/12/2026).
    { title: "Pareceres", icon: UserCheck, link: "/pareceres", profiles: ["medico"] },
  ];

  // GESTOR: organizado em blocos lógicos
  // 1. Visão Geral (acessos rápidos diretos)
  // 2. Operação Clínica (setores em tempo real)
  // 3. Gestão e Documentação (relatórios, regulação, fluxos)
  // 4. Conhecimento Clínico (protocolos e escalas)
  // 5. Inteligência e Farmácia (IA + suporte farmacêutico)
  const gestorMenu = [
    // ── Visão Geral ──
    { title: "Painel do Gestor", icon: BarChart3, link: "/painel-gestor", profiles: ["gestor"] },
    {
      title: "Leitos",
      icon: BedDouble,
      profiles: ["gestor"],
      items: [
        { name: "Mapa de Leitos", link: "/mapa", profiles: ["gestor"] },
        { name: "Quadro de Leitos", link: "/nir?modulo=censo_leitos", profiles: ["gestor"] },
        { name: "Gestão de Leitos — Qualidade", link: "/gestao-leitos-qualidade", profiles: ["gestor"] },
        { name: "Indicadores de Qualidade", link: "/indicadores-qualidade", profiles: ["gestor"] },
      ],
    },

    // ── Operação Clínica em tempo real ──
    {
      title: "Operação Clínica",
      icon: Activity,
      profiles: ["gestor"],
      items: [
        { name: "Monitoramento de Sinais", link: "/monitoramento", profiles: ["gestor"] },
        { name: "Emergência", link: "/emergencia", profiles: ["gestor"] },
        { name: "Round Multiprofissional", link: "/round", profiles: ["gestor"] },
      ],
    },

    // ── Gestão e Documentação ──
    {
      title: "Gestão & Documentos",
      icon: FolderOpen,
      profiles: ["gestor"],
      items: [
        { name: "Relatórios", link: "/relatorio", profiles: ["gestor"] },
        { name: "Regulação de Leitos", link: "/regulacoes", profiles: ["gestor"] },
        { name: "Alta, Movimentações e Desfechos", link: "/alta-desfecho", profiles: ["gestor"] },
        { name: "Hemoderivados", link: "/hemoderivados", profiles: ["gestor"] },
      ],
    },

    // ── Conhecimento Clínico ──
    {
      title: "Protocolos & Escalas",
      icon: Stethoscope,
      profiles: ["gestor"],
      items: [
        { name: "Protocolos UTI", link: "/protocolos-uti", profiles: ["gestor"] },
        { name: "SAPS 3", link: "/saps3", profiles: ["gestor"] },
      ],
    },

    // ── Farmácia ──
    {
      title: "Farmácia",
      icon: BookOpen,
      profiles: ["gestor"],
      items: [
        { name: "Validação Farmacêutica", link: "/validacao-farmaceutica", profiles: ["gestor"] },
        { name: "Catálogo de Medicamentos", link: "/catalogo-medicamentos", profiles: ["gestor"] },
      ],
    },

    // ── Administração ──
    {
      title: "Administração",
      icon: Users,
      profiles: ["gestor"],
      items: [
        { name: "Gerenciamento de Usuários", link: "/user-management", profiles: ["gestor"] },
      ],
    },
  ];

  // (Backup & Restauração migrado para o Dev Console.)

  const allMenuItems = accessProfile === "gestor" ? gestorMenu : medicoMenu;


  // ── Build filtered menu based on role + profile ──
  // Menu do MÓDULO atual (segue o access_profile). Para admin/super_admin, o
  // grupo administrativo é anexado por cima disto em buildFilteredMenu, e o
  // "Trocar perfil" permite alternar entre os módulos do sistema.
  const computeProfileMenu = () => {
    // Porta: minimal access
    if (isDoorUser) {
      return [
        { title: "Mapa", icon: LayoutDashboard, link: "/", profiles: ["medico"] },
      ];
    }
    // Visitante: read-only map
    if (role === "visitante") {
      return [
        { title: "Mapa", icon: LayoutDashboard, link: "/", profiles: ["medico"] },
      ];
    }
    // Farmácia: pharmacy-specific environment
    if (role === "farmacia" || accessProfile === "farmacia") {
      return [
        { title: "Mapa", icon: LayoutDashboard, link: "/", profiles: ["farmacia"] },
        { title: "Validação Farmacêutica", icon: ClipboardCheck, link: "/validacao-farmaceutica", profiles: ["farmacia"] },
        { title: "Catálogo de Medicamentos", icon: BookOpen, link: "/catalogo-medicamentos", profiles: ["farmacia"] },
      ];
    }
    // Imagem
    if (accessProfile === "imagem") {
      return [
        { title: "Painel de Imagem", icon: LayoutDashboard, link: "/setor-imagem", profiles: ["imagem"] },
      ];
    }
    // Laboratorio
    if (accessProfile === "laboratorio") {
      return [
        { title: "Painel Laboratorial", icon: LayoutDashboard, link: "/setor-laboratorio", profiles: ["laboratorio"] },
      ];
    }
    // CCIH
    if (accessProfile === "ccih") {
      return [
        { title: "Painel CCIH", icon: LayoutDashboard, link: "/ccih", profiles: ["ccih"] },
      ];
    }
    // NIR — agrupado em módulos para que a sidebar expanda
    if (accessProfile === "nir") {
      return [
        { title: "Painel NIR", icon: LayoutDashboard, link: "/nir", profiles: ["nir"] },
        { title: "Regulação", icon: Repeat2, profiles: ["nir"], items: [
          { name: "Regulação Interna", link: "/nir?modulo=regulacao_interna", profiles: ["nir"] },
          { name: "Regulação Externa", link: "/nir?modulo=regulacao_externa", profiles: ["nir"] },
          { name: "Solicitação de Vaga", link: "/nir?modulo=solicitacao_vaga", profiles: ["nir"] },
          { name: "Transferência Interunidade", link: "/nir?modulo=transferencia_interunidade", profiles: ["nir"] },
          { name: "Parecer Regulatório", link: "/nir?modulo=parecer_regulatorio", profiles: ["nir"] },
        ]},
        { title: "Leitos", icon: BedDouble, profiles: ["nir"], items: [
          { name: "Quadro de Leitos", link: "/nir?modulo=censo_leitos", profiles: ["nir"] },
          { name: "Bloqueio / Interdição", link: "/nir?modulo=bloqueio_interdicao", profiles: ["nir"] },
          { name: "Alta Administrativa", link: "/nir?modulo=alta_administrativa", profiles: ["nir"] },
        ]},
        { title: "Indicadores", icon: BarChart3, profiles: ["nir"], items: [
          { name: "Relatórios NIR", link: "/nir?modulo=relatorios_nir", profiles: ["nir"] },
        ]},
      ];
    }
    // Administrativo — Recepção em 3 grupos: Atendimento, Fluxos, Documentos
    if (accessProfile === "administrativo") {
      return [
        { title: "Administrativo", icon: ClipboardList, profiles: ["administrativo"], items: [
          { name: "Painel do Dia", link: "/recepcao?tab=inicio", profiles: ["administrativo"] },
          { name: "Entradas do Dia", link: "/recepcao?tab=dia", profiles: ["administrativo"] },
          { name: "Prontuários", link: "/recepcao?tab=prontuarios", profiles: ["administrativo"] },
        ]},
        { title: "Fluxos", icon: ArrowRight, profiles: ["administrativo"], items: [
          { name: "Movimentações", link: "/movements", profiles: ["administrativo"] },
          { name: "Solicitações de Internação", link: "/resources", profiles: ["administrativo"] },
          { name: "Aguardando Admissão", link: "/recepcao?tab=aguardando", profiles: ["administrativo"] },
        ]},
        { title: "Documentos", icon: FolderOpen, profiles: ["administrativo"], items: [
          { name: "Documentos do Paciente", link: "/documentos", profiles: ["administrativo"] },
          { name: "Ficha de Atendimento", link: "/ficha-atendimento", profiles: ["administrativo"] },
          { name: "Histórico de Internações", link: "/internment-history", profiles: ["administrativo"] },
        ]},
      ];
    }
    // Equipe Multi: sidebar multiprofissional
    // Mapa (e Inicio/Painel) ficam so no bloco "Setor Ativo" do topo; o item
    // "Mapa de Leitos" aqui repetia o mesmo /mapa (Direcao Clinica, 07/12/2026).
    if (accessProfile === "multi") {
      // Pareceres: fila por especialidade (fonoaudiologia e quem mais tiver
      // especialidade cadastrada pelo admin). A fono nao tem modulo proprio.
      const itemPareceres = { title: "Pareceres", icon: UserCheck, link: "/pareceres", profiles: ["multi"] };
      if (role === "fonoaudiologo") {
        return [itemPareceres, { title: "Round Multiprofissional", icon: ClipboardCheck, link: "/round", profiles: ["multi"] }];
      }
      // Capitulo multiprofissional (staging): com a chave ligada, itens reais por
      // papel (definicao unica em config/multiModules). Desligada, menu de antes.
      const multiVisiveis = visibleMultiModules(role);
      if (multiVisiveis.length > 0) {
        const itens = multiVisiveis.map((m) => ({ name: m.sectorLabel, link: m.sectorPath, profiles: ["multi"] as string[], badge: "Novo" }));
        if (role === "tecnico" || role === "enfermeiro") itens.unshift({ name: "Meu plantão", link: MEU_PLANTAO_PATH, profiles: ["multi"], badge: "Novo" });
        return [
          { title: "Equipe Multi", icon: HeartPulse, profiles: ["multi"], items: itens },
          itemPareceres,
          { title: "Round Multiprofissional", icon: ClipboardCheck, link: "/round", profiles: ["multi"] },
        ];
      }
      return [
        { title: "Equipe Multi", icon: HeartPulse, profiles: ["multi"], items: [
          { name: "Enfermagem", link: "/mapa", profiles: ["multi"], badge: "Ativo" },
          { name: "Nutrição", link: "/mapa", profiles: ["multi"], badge: "Em breve" },
          { name: "Fisioterapia", link: "/mapa", profiles: ["multi"], badge: "Em breve" },
          { name: "Serviço Social", link: "/mapa", profiles: ["multi"], badge: "Em breve" },
          { name: "Psicologia", link: "/mapa", profiles: ["multi"], badge: "Em breve" },
          { name: "Fonoaudiologia", link: "/mapa", profiles: ["multi"], badge: "Em breve" },
        ]},
        itemPareceres,
        { title: "Round Multiprofissional", icon: ClipboardCheck, link: "/round", profiles: ["multi"] },
      ];
    }
    // Qualidade / Seguranca do Paciente: indicadores, gestao de leitos e (futuro)
    // repositorio de documentos. Antes NAO tinha menu proprio e caia no menu vazio
    // do medico ao trocar de perfil — por isso quebrava.
    if (accessProfile === "qualidade") {
      return [
        { title: "Gestão de Pacientes", icon: HeartPulse, profiles: ["qualidade"], items: [
          { name: "Indicadores de Qualidade", link: "/indicadores-qualidade", profiles: ["qualidade"] },
        ]},
        { title: "Gestão de Leitos", icon: BedDouble, profiles: ["qualidade"], items: [
          { name: "Tempos de Movimentação", link: "/gestao-leitos-qualidade", profiles: ["qualidade"] },
          { name: "Mapa de Leitos", link: "/mapa", profiles: ["qualidade"] },
        ]},
        { title: "Documentos & Relatórios", icon: FolderOpen, profiles: ["qualidade"], items: [
          { name: "Repositório de Documentos", link: "/qualidade-documentos", profiles: ["qualidade"] },
          { name: "Relatórios", link: "/relatorios", profiles: ["qualidade"] },
        ]},
      ];
    }
    // Coordenação (médica / enfermagem / multi): consulta transversal, somente leitura clínica
    if (isCoordinator) {
      const coordLabel = coordKind === "medico"
        ? "Coord. Médica"
        : coordKind === "enfermagem"
          ? "Coord. Enfermagem"
          : "Coord. Multi";
      return [
        { title: coordLabel, icon: Shield, profiles: [accessProfile], items: [
          // "Histórico de Paciente" apontava para /global-search, rota inexistente
          // (caía no NotFound). O histórico é aberto pela busca "Buscar Paciente"
          // no topo da sidebar (SidebarPatientSearch → /paciente ou /historico-paciente).
          { name: "Round Multiprofissional", link: "/round", profiles: [accessProfile] },
          { name: "Relatórios", link: "/relatorios", profiles: [accessProfile] },
        ]},
      ];
    }
    // Filter sections by profile, then filter sub-items within each section
    return (allMenuItems as any[])
      .filter((section: any) => !section.profiles || section.profiles.includes(accessProfile))
      .map((section: any) => {
        if (!section.items) return section;
        const filteredItems = section.items.filter(
          (item: any) => !item.profiles || item.profiles.includes(accessProfile)
        );
        if (filteredItems.length === 0) return null;
        return { ...section, items: filteredItems };
      })
      .filter(Boolean) as any[];
  };

  // Admin/super_admin: o menu do módulo atual (switchável via "Trocar perfil")
  // + o grupo administrativo sempre disponível para voltar ao painel.
  const buildFilteredMenu = () => {
    const menu = computeProfileMenu();
    if (role === "super_admin") {
      return [
        { title: "Hospitais", icon: Building2, link: "/painel-super-admin", profiles: [accessProfile] },
        { title: "Implantação", icon: Rocket, link: "/admin/implantacoes", profiles: [accessProfile] },
        { title: "Provisionar direto", icon: Rocket, link: "/admin/implantacao", profiles: [accessProfile] },
        ...menu,
      ];
    }
    if (role === "admin") {
      const adminItems = [
        { name: "Estrutura", link: "/painel-admin?tab=estrutura" },
        { name: "Usuários", link: "/painel-admin?tab=equipe" },
        { name: "Hospital", link: "/painel-admin?tab=hospital" },
        { name: "Identidade visual", link: "/painel-admin?tab=branding" },
        { name: "Qualidade — Indicadores", link: "/indicadores-qualidade" },
        { name: "Qualidade — Gestão de Leitos", link: "/gestao-leitos-qualidade" },
        { name: "Qualidade — Repositório", link: "/qualidade-documentos" },
      ];
      // Mescla com qualquer "Administração" já existente no menu do módulo
      // (ex.: o menu do Gestor tem uma) — evita dois grupos "Administração".
      const idx = (menu as any[]).findIndex((s) => s?.title === "Administração");
      if (idx >= 0) {
        const existing = menu[idx];
        // Descarta itens redundantes de gestão de usuários (cobertos por "Usuários").
        const extra = (existing.items || []).filter(
          (it: any) => !/user-management|gerenciamento de usu/i.test(`${it.link} ${it.name}`) &&
            !adminItems.some((m) => m.link === it.link),
        );
        const merged = { ...existing, icon: existing.icon ?? Shield, items: [...adminItems, ...extra] };
        // Mantém a "Administração" na MESMA posição (não puxa pra frente) — assim o
        // "Painel do Gestor" continua sendo o primeiro item do menu.
        const newMenu = [...(menu as any[])];
        newMenu[idx] = merged;
        return newMenu;
      }
      // Módulo sem "Administração" própria → grupo administrativo vai ao final.
      return [
        ...menu,
        { title: "Administração", icon: Shield, profiles: [accessProfile], items: adminItems },
      ];
    }
    return menu;
  };

  const menuItems = buildFilteredMenu();

  const [pendingNavigation, setPendingNavigation] = useState<string | null>(null);
  const [selectedSection, setSelectedSection] = useState<string | null>(null);
  const [unlockedSections, setUnlockedSections] = useState<string[]>([]);
  const [adminSectionOpen, setAdminSectionOpen] = useState<Record<string, boolean>>({});

  const handleAdminSectionClick = (sectionTitle: string) => {
    // Gestor Master has instant access without password
    if (isGestorMaster) {
      if (!unlockedSections.includes(sectionTitle)) {
        setUnlockedSections(prev => [...prev, sectionTitle]);
      }
      return;
    }
    setSelectedSection(sectionTitle);
    setShowPasswordDialog(true);
  };

  const handlePasswordSubmit = () => {
    if (password === whitelabel.admin.panelPassword) {
      // Unlock the section
      if (selectedSection && !unlockedSections.includes(selectedSection)) {
        setUnlockedSections(prev => [...prev, selectedSection]);
      }
      
      setShowPasswordDialog(false);
      setPassword("");
      setSelectedSection(null);
      
      // If there was a pending navigation (from clicking a subitem), navigate to it
      if (pendingNavigation) {
        navigate(pendingNavigation);
        setPendingNavigation(null);
      }
      
      if (isMobile) {
        setOpenMobile(false);
      }
      
      toast.success("Acesso ao Painel Admin liberado");
    } else {
      toast.error("Senha incorreta");
      setPassword("");
    }
  };

  const handleItemClick = (item: string | { name: string; link?: string | null; action?: string; subsections?: any[] }, parentSection?: any) => {
    if (parentSection?.requiresPassword && !isGestorMaster) {
      setPendingNavigation(typeof item === 'string' ? item : (item.link || null));
      setSelectedSection(parentSection.title);
      setShowPasswordDialog(true);
      return;
    }
    if (typeof item === 'string') {
      safeNavigate(item);
      if (isMobile) setOpenMobile(false);
      return;
    }
    if (typeof item === 'object') {
      if (item.subsections) return;
      if (item.action === 'openHandover') {
        safeNavigate('/handovers');
        if (isMobile) setOpenMobile(false);
      } else if (item.action === 'openSepsisProtocol') {
        safeNavigate('/sepsis-protocol');
        if (isMobile) setOpenMobile(false);
      } else if (item.link) {
        safeNavigate(item.link);
        if (isMobile) setOpenMobile(false);
      }
    }
  };

  const sidebarContent = (
    <>
      <SidebarHeader className="border-b border-border/50 px-3 py-3 bg-card">
        <div className="flex items-center justify-between gap-2">
          <div className={cn(
            "flex items-center flex-1 min-w-0",
            isCollapsed ? "justify-center" : "justify-start gap-3"
          )}>
            <div className={cn(
              "relative flex items-center justify-center rounded-lg overflow-hidden flex-shrink-0",
              "bg-white dark:bg-transparent",
              "shadow-sm(var(--primary)/0.4)]",
              isCollapsed ? "h-9 w-9 p-1" : "h-10 w-10 p-1"
            )}>
              <img
                src={logoUrl || socorraoCrossLogo}
                alt={whitelabel.institution.hospitalLogoAlt}
                className="h-full w-full object-contain"
                draggable={false}
                onError={(e) => {
                  // logo cadastrada inválida → volta para a padrão
                  if (e.currentTarget.src !== socorraoCrossLogo) {
                    e.currentTarget.src = socorraoCrossLogo;
                  }
                }}
              />
            </div>
            {!isCollapsed && (
              <div className="flex flex-col min-w-0 leading-tight">
                <span className="text-xs font-medium tracking-[0.18em] text-foreground uppercase truncate">
                  {whitelabel.institution.hospitalAbbreviation}
                </span>
                <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase truncate">
                  {whitelabel.institution.hospitalShortName}
                </span>
              </div>
            )}
          </div>
          {!isCollapsed && (
            <Button
              variant="ghost"
              size="icon"
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
              }}
              className="h-7 w-7 flex-shrink-0 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-lg"
              title="Retrair menu"
            >
              <PanelLeftClose className="h-4 w-4" />
            </Button>
          )}
        </div>
        {/* Expandir/fixar o menu a partir do próprio menu lateral (rail recolhido). */}
        {isCollapsed && (
          <div className="mt-2 flex justify-center">
            <Button
              variant="ghost"
              size="icon"
              onClick={(e) => {
                e.stopPropagation();
                setOpen(true);
              }}
              className="h-8 w-8 flex-shrink-0 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-lg"
              title="Fixar menu"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </Button>
          </div>
        )}
        {(hasMultipleProfiles || isAdminLike) && (
          <div className={cn("mt-2 flex", isCollapsed ? "justify-center" : "justify-end")}>
            <Button
              variant="ghost"
              size={isCollapsed ? "icon" : "sm"}
              onClick={() => setShowProfileSwitcher(true)}
              className={cn(
                "relative h-8 border border-primary/20 bg-primary/5 text-primary hover:bg-primary/10 hover:text-primary",
                isCollapsed ? "w-8" : "gap-2 px-2 text-xs font-medium"
              )}
              title={isAdminLike ? "Alternar entre os módulos do sistema" : "Trocar perfil de acesso"}
            >
              <Repeat2 className="h-3.5 w-3.5" />
              {!isCollapsed && <span>Trocar perfil</span>}
              {availableProfilesCount > 1 && (
                <span className="absolute -top-1 -right-1 h-3.5 min-w-3.5 px-0.5 rounded-full bg-primary text-primary-foreground text-[8px] font-bold flex items-center justify-center">
                  {availableProfilesCount}
                </span>
              )}
            </Button>
          </div>
        )}
      </SidebarHeader>

      <SidebarContent className="gap-0 py-2">
        {/* ── Bloco "Setor Ativo": trio Início / Mapa / Painel sincronizado com o setor ── */}
        {role !== "super_admin" && !["porta","visitante","farmacia","ccih","imagem","laboratorio","administrativo","nir","gestor"].includes(accessProfile) && (
          <SidebarGroup className="py-0 my-0 border-b border-border/50">
            <div className={cn(
              "pt-2 pb-2",
              isCollapsed ? "px-0 flex flex-col items-center gap-1" : "px-3"
            )}>
              {!isCollapsed && (
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground/70">
                    Setor Ativo
                  </span>
                  <div className="flex-1 h-px bg-primary/30" />
                </div>
              )}
              {!isCollapsed && (
                <div className="flex items-center gap-2 mb-2 px-2 py-1 rounded-md bg-primary/10 ring-1 ring-primary/25 shadow-sm">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse flex-shrink-0" />
                  <span className="text-xs font-semibold uppercase tracking-wide text-primary truncate">
                    {currentSectorLabel || currentDepartment}
                  </span>
                </div>
              )}
              {/* Modo expandido: container com os 3 botões lado a lado */}
              {!isCollapsed && (
                <div className="flex gap-1 p-1 rounded-lg bg-muted/40 border border-border/60">
                  {SETOR_ATIVO_TABS.filter((t) => !(accessProfile === "gestor" && t.link === "/painel-clinico")).map((tab) => {
                    const isActive = location.pathname === tab.link;
                    return (
                      <button
                        key={tab.link}
                        onClick={() => { safeNavigate(tab.link); if (isMobile) setOpenMobile(false); }}
                        title={`${tab.fullTitle} — ${currentSectorLabel || currentDepartment}`}
                        className={cn(
                          "flex-1 flex items-center justify-center gap-1 px-2 py-2 text-xs",
                          "transition-all duration-200 rounded-md font-medium tracking-wide",
                          isActive
                            ? "bg-primary text-primary-foreground shadow-md ring-1 ring-primary/40"
                            : "bg-background text-foreground/80 hover:bg-primary/10 hover:text-primary ring-1 ring-border/40 hover:ring-primary/30"
                        )}
                      >
                        <tab.icon className="h-3.5 w-3.5 flex-shrink-0" />
                        <span className="truncate">{tab.title}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {/* Modo colapsado: ícones soltos, centralizados, sem container extra */}
              {isCollapsed && SETOR_ATIVO_TABS.filter((t) => !(accessProfile === "gestor" && t.link === "/painel-clinico")).map((tab) => {
                const isActive = location.pathname === tab.link;
                return (
                  <button
                    key={tab.link}
                    onClick={() => { safeNavigate(tab.link); if (isMobile) setOpenMobile(false); }}
                    title={`${tab.fullTitle} — ${currentSectorLabel || currentDepartment}`}
                    className={cn(
                      "h-8 w-8 flex items-center justify-center rounded-md transition-all duration-200",
                      isActive
                        ? "bg-primary text-primary-foreground shadow-md"
                        : "text-foreground/70 hover:bg-primary/10 hover:text-primary"
                    )}
                  >
                    <tab.icon className="h-4 w-4 flex-shrink-0" />
                  </button>
                );
              })}
            </div>
          </SidebarGroup>
        )}

        {/* ── Busca rápida de prontuário (qualquer paciente, ativo/alta/óbito) ── */}
        <SidebarPatientSearch
          isCollapsed={isCollapsed}
          onNavigate={() => { if (isMobile) setOpenMobile(false); }}
        />

        {menuItems.map((section, index) => (
          <div key={section.title}>
            {/* Direct link item (without subitems) */}
            {section.link && !section.items && (
              <SidebarGroup className="py-0 my-0">
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      onClick={() => handleItemClick(section.link)}
                      className={cn(
                        "transition-all duration-200 hover:bg-primary/8 hover:scale-105",
                        "justify-start px-4 py-3 h-auto",
                        "border-b border-border/50"
                      )}
                    >
                      <section.icon className="h-5 w-5 text-primary transition-all duration-200" />
                      <span className="text-xs font-medium tracking-wide text-foreground">
                        {section.title}
                      </span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroup>
            )}

            {/* Collapsible section (with subitems) */}
            {section.items && (
            <Collapsible
              defaultOpen={false}
              className="group/collapsible"
            >
              <SidebarGroup className="py-0 my-0">
                  <CollapsibleTrigger className="w-full">
                    <SidebarGroupLabel 
                      className={cn(
                        "transition-all duration-200 hover:bg-primary/8 cursor-pointer !opacity-100 !mt-0",
                        isCollapsed ? "justify-center px-2 py-3" : "justify-between px-4 py-3 hover:scale-105",
                        "h-auto border-b border-border/50"
                      )}
                    >
                    <div className={cn(
                      "flex items-center w-full",
                      isCollapsed ? "justify-center" : "gap-3"
                    )}>
                      <section.icon className={cn(
                        "text-primary transition-all duration-200",
                        isCollapsed ? "h-5 w-5" : "h-5 w-5"
                      )} />
                      {!isCollapsed && (
                        <>
                          <span className="text-xs font-medium tracking-wide text-foreground flex-1 text-left">
                            {section.title}
                          </span>
                          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-data-[state=open]/collapsible:rotate-180" />
                        </>
                      )}
                    </div>
                  </SidebarGroupLabel>
                </CollapsibleTrigger>
                <CollapsibleContent className="transition-all duration-300 data-[state=open]:animate-accordion-down data-[state=closed]:animate-accordion-up">
                  <SidebarGroupContent className="px-2">
                    <SidebarMenu>
                      {section.items.map((item, itemIndex) => {
                        const itemName = typeof item === 'string' ? item : item.name;
                        const itemKey = typeof item === 'string' ? item : item.name;
                        const hasSubsections = typeof item === 'object' && 'subsections' in item && item.subsections;
                        
                        // If item has subsections, render as nested collapsible
                        if (hasSubsections) {
                          return (
                            <Collapsible key={itemKey} className="group/nested">
                              <CollapsibleTrigger className="w-full">
                                <SidebarMenuItem>
                                  <SidebarMenuButton
                                    className="group/item hover:bg-primary/8 hover:border-l-2 hover:border-l-primary/50 transition-all duration-200 text-xs rounded-lg hover:shadow-sm cursor-pointer gap-3 mb-1 justify-between"
                                    tooltip={itemName}
                                  >
                                    <div className="flex items-center gap-3 flex-1">
                                      <div className="rounded-full bg-primary/20 transition-all duration-200 group-hover/item:scale-150 flex-shrink-0 h-2 w-2 ml-1" />
                                      <span className="flex-1 text-left font-medium ml-1 animate-fade-in">
                                        {itemName}
                                      </span>
                                    </div>
                                    <ChevronDown className="h-3 w-3 text-muted-foreground transition-transform duration-200 group-data-[state=open]/nested:rotate-180 mr-2" />
                                  </SidebarMenuButton>
                                </SidebarMenuItem>
                              </CollapsibleTrigger>
                              <CollapsibleContent className="transition-all duration-300 data-[state=open]:animate-accordion-down data-[state=closed]:animate-accordion-up">
                                <SidebarMenu className="ml-4 border-l border-border/30 pl-2">
                                  {item.subsections && Array.isArray(item.subsections) && item.subsections.map((subitem: any) => (
                                    <SidebarMenuItem key={subitem.name}>
                                      <SidebarMenuButton
                                        className="group/subitem hover:bg-primary/5 transition-all duration-200 text-xs rounded-lg cursor-pointer gap-2 hover:translate-x-1 mb-1"
                                        tooltip={subitem.name}
                                        onClick={() => handleItemClick(subitem)}
                                      >
                                        <div className="rounded-full bg-primary/10 transition-all duration-200 group-hover/subitem:scale-150 flex-shrink-0 h-1.5 w-1.5" />
                                        <span className="flex-1 text-left font-normal animate-fade-in">
                                          {subitem.name}
                                        </span>
                                      </SidebarMenuButton>
                                    </SidebarMenuItem>
                                  ))}
                                </SidebarMenu>
                              </CollapsibleContent>
                            </Collapsible>
                          );
                        }
                        
                        // Regular item without subsections
                        const itemBadge = typeof item === 'object' && 'badge' in item ? (item as any).badge as React.ReactNode : undefined;
                        
                        return (
                          <SidebarMenuItem key={itemKey}>
                                     <SidebarMenuButton
                                        className="group/item hover:bg-primary/8 hover:border-l-2 hover:border-l-primary/50 transition-all duration-200 text-xs rounded-lg hover:shadow-sm cursor-pointer gap-3 hover:translate-x-1 mb-1"
                                        tooltip={itemName}
                                        onClick={() => handleItemClick(item, section)}
                                      >
                              <div className="rounded-full bg-primary/20 transition-all duration-200 group-hover/item:scale-150 flex-shrink-0 h-2 w-2 ml-1" />
                              <span className="flex-1 text-left font-medium ml-1 animate-fade-in">
                                {itemName}
                              </span>
                              {itemBadge !== undefined && (
                                <Badge 
                                  variant="destructive" 
                                  className="h-5 min-w-5 px-2 text-xs font-semibold animate-pulse"
                                >
                                  {itemBadge}
                                </Badge>
                              )}
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        );
                      })}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </CollapsibleContent>
              </SidebarGroup>
            </Collapsible>
            )}
            {index < menuItems.length - 1 && (
              <div className="h-px bg-transparent my-3 mx-4" />
            )}
          </div>
        ))}

        {/* Setores foram movidos para o seletor da breadcrumb (topo do conteúdo). */}

      </SidebarContent>

      <SidebarFooter className="border-t border-border/50 p-2 bg-muted/30">
        {/* Dúvidas Frequentes — só aqui nas telas cujo cabeçalho não exibe o botão */}
        {!headerHasHelp && (
          <button
            type="button"
            onClick={() => navigate("/ajuda")}
            title="Dúvidas Frequentes"
            className={cn(
              "group w-full flex items-center rounded-lg transition-all duration-200",
              "hover:bg-primary/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
              location.pathname === "/ajuda" && "bg-primary/10",
              isCollapsed ? "justify-center p-2" : "gap-3 px-3 py-2"
            )}
          >
            <HelpCircle className={cn(
              "h-4 w-4 flex-shrink-0 transition-colors",
              location.pathname === "/ajuda" ? "text-primary" : "text-muted-foreground group-hover:text-primary"
            )} />
            {!isCollapsed && (
              <span className="text-xs text-muted-foreground group-hover:text-foreground transition-colors">
                Dúvidas Frequentes
              </span>
            )}
          </button>
        )}

        {/* Relatar problema — canal direto do profissional para a equipe tecnica */}
        <button
          type="button"
          onClick={() => setShowRelato(true)}
          title="Relatar problema ou sugestão"
          className={cn(
            "group w-full flex items-center rounded-lg transition-all duration-200",
            "hover:bg-primary/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
            isCollapsed ? "justify-center p-2" : "gap-3 px-3 py-2"
          )}
        >
          <MessageSquareWarning className="h-4 w-4 flex-shrink-0 text-muted-foreground group-hover:text-primary transition-colors" />
          {!isCollapsed && (
            <span className="text-xs text-muted-foreground group-hover:text-foreground transition-colors">
              Relatar problema
            </span>
          )}
        </button>

        {/* Tema — alternador claro/escuro. Cobre todas as telas internas
            (a sidebar aparece em toda pagina sob MainLayout), inclusive as que
            nao usam o PlatformHeader. Usa tokens (nao onDark): a sidebar tem
            fundo claro/tokens nos dois temas. */}
        <div className={cn(
          "flex items-center rounded-lg transition-all duration-200",
          isCollapsed ? "justify-center py-1" : "justify-between px-3 py-2 bg-card/30"
        )}>
          {!isCollapsed && (
            <span className="text-xs text-muted-foreground font-medium">Tema</span>
          )}
          <ThemeToggle />
        </div>

        {/* Perfil + Sair */}
        <div className={cn(
          "flex items-center rounded-lg transition-all duration-200",
          isCollapsed ? "flex-col gap-1 py-1" : "gap-2 px-2 py-2 bg-card/50"
        )}>
          <button
            type="button"
            onClick={() => navigate("/meu-perfil")}
            title="Meu perfil"
            className={cn(
              "group flex items-center gap-3 rounded-lg transition-all duration-200",
              "hover:bg-primary/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
              isCollapsed ? "p-2 justify-center" : "flex-1 min-w-0 p-1 pr-2"
            )}
          >
            <div className="bg-primary/10 group-hover:bg-primary/20 rounded-full flex items-center justify-center h-8 w-8 flex-shrink-0 transition-colors">
              <User className="text-primary h-4 w-4" />
            </div>
            {!isCollapsed && (
              <div className="flex-1 min-w-0 text-left">
                <p className="text-xs font-medium truncate group-hover:text-primary transition-colors">
                  {user?.user_metadata?.username || user?.email?.split('@')[0]}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {user?.email}
                </p>
              </div>
            )}
          </button>
          <Button
            variant="ghost"
            size="icon"
            onClick={signOut}
            className="h-8 w-8 hover:bg-destructive/10 hover:text-destructive transition-all duration-200 flex-shrink-0"
            title="Sair"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </SidebarFooter>
      <Suspense fallback={null}><ProfileSwitcherDialog open={showProfileSwitcher} onOpenChange={setShowProfileSwitcher} /></Suspense>
      <RelatarProblemaDialog open={showRelato} onOpenChange={setShowRelato} setor={currentSectorLabel || currentDepartment} />
    </>
  );

  if (isMobile) {
    return (
      <Drawer open={openMobile} onOpenChange={setOpenMobile} modal={true}>
        <DrawerContent className="max-h-[85vh]">
          <DrawerHeader className="border-b pb-3 pt-2">
            <DrawerTitle className="text-center text-sm font-medium tracking-wide">Menu de Navegação</DrawerTitle>
          </DrawerHeader>
          <div className="overflow-y-auto flex-1 px-2">
            {sidebarContent}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <>
      <Sidebar 
        collapsible="icon" 
        className="border-r border-border/60 bg-card shadow-[2px_0_24px_-12px_hsl(var(--primary)/0.12)] transition-all duration-300 data-[state=collapsed]:w-[72px]"
      >
        {sidebarContent}
      </Sidebar>

      <AlertDialog open={showPasswordDialog} onOpenChange={setShowPasswordDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Acesso Restrito - Painel Admin</AlertDialogTitle>
            <AlertDialogDescription>
              Digite a senha de coordenador para acessar {selectedSection || "o Painel Admin"}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="py-4">
            <Input
              type="password"
              placeholder="Senha de coordenador"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  handlePasswordSubmit();
                }
              }}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPassword("")}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handlePasswordSubmit}>Acessar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Pop-up de alterações não salvas na prescrição */}
      <AlertDialog open={unsavedOpen} onOpenChange={setUnsavedOpen}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-sm">
              {capitalize(dirtyLabel)} com alterações não salvas
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground">
              Você tem alterações na {dirtyLabel} que ainda não foram salvas. Deseja salvar um rascunho antes de sair?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2">
            <AlertDialogAction
              onClick={async () => {
                if (onSaveDraft) {
                  try { await onSaveDraft(); toast.success('Rascunho salvo'); }
                  catch { toast.error('Não foi possível salvar o rascunho'); }
                }
                if (pendingUnsavedUrl) navigate(pendingUnsavedUrl);
                setUnsavedOpen(false);
                setPendingUnsavedUrl(null);
              }}
            >
              Salvar rascunho e sair
            </AlertDialogAction>
            <AlertDialogCancel onClick={() => {
              if (pendingUnsavedUrl) navigate(pendingUnsavedUrl);
              setUnsavedOpen(false);
              setPendingUnsavedUrl(null);
            }}>
              Sair sem salvar
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
