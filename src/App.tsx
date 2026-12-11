import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Routes, Route, Navigate, useSearchParams, useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { homeDoPapel } from "@/config/multiModules";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { MainLayout } from "@/components/MainLayout";
import { IpRestricted } from "@/components/IpRestricted";
import { PrivacyProvider } from "@/contexts/PrivacyContext";
import { lazy, Suspense, useEffect } from "react";
import { PageLoader } from "@/components/PageLoader";
import { HelpTourProvider } from "@/contexts/HelpTourContext";
import { HelpTourButton } from "@/components/help/HelpTourButton";
import { HelpTourOverlay } from "@/components/help/HelpTourOverlay";
import { MaintenanceModeBanner } from "@/components/MaintenanceModeBanner";
import { ImpersonationBanner } from "@/components/ImpersonationBanner";
import { UnsavedPrescriptionProvider } from "@/contexts/UnsavedPrescriptionContext";

// Telas críticas (eager): impactam first paint do app
// Index (mapa de leitos) é pesado e requer auth — lazy para não competir com o login
const Index = lazy(() => import("./pages/Index"));
import AuthPage from "./pages/AuthPage";
// Sob demanda: estas tres nao sao o caminho comum e arrastavam framer-motion
// (a LandingPage sozinha usa motion em 22 pontos) para o pacote de entrada,
// que e baixado antes de qualquer pixel aparecer.
const NotFound = lazy(() => import("./pages/NotFound"));
const ResetPasswordPage = lazy(() => import("./pages/ResetPasswordPage"));
const LandingPage = lazy(() => import("./pages/LandingPage"));
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { FEATURE_MULTIPROFISSIONAL } from "@/config/featureFlags";
const SetupPage = lazy(() => import("./pages/SetupPage"));

// Demais páginas: lazy para reduzir bundle inicial e uso de memória
const SignupRedirectPage = lazy(() => import("./pages/SignupRedirectPage"));
const PreCadastroPage = lazy(() => import("./pages/PreCadastroPage"));
const ResourcesPage = lazy(() => import("./pages/ResourcesPage"));
const MedicalCodesPage = lazy(() => import("./pages/MedicalCodesPage"));
const HandoversPage = lazy(() => import("./pages/HandoversPage"));
const VersionsPage = lazy(() => import("./pages/VersionsPage"));
const DocumentsPage = lazy(() => import("./pages/DocumentsPage"));
const DocumentosPacientePage = lazy(() => import("./pages/DocumentosPacientePage"));
const SepsisProtocolPage = lazy(() => import("./pages/SepsisProtocolPage"));
const TomografiasPage = lazy(() => import("./pages/TomografiasPage"));
const HemoderivadosPage = lazy(() => import("./pages/HemoderivadosPage"));
const RegulacoesPage = lazy(() => import("./pages/RegulacoesPage"));
const MovementsPage = lazy(() => import("./pages/MovementsPage"));
const IAPage = lazy(() => import("./pages/IAPage"));
const InternmentHistoryPage = lazy(() => import("./pages/InternmentHistoryPage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const PriorizacaoCirurgicaPage = lazy(() => import("./pages/PriorizacaoCirurgicaPage"));
const ControleGlicemicoPage = lazy(() => import("./pages/ControleGlicemicoPage"));
const CuidadosPaliativosPage = lazy(() => import("./pages/CuidadosPaliativosPage"));
const FluxoPaliativacaoPage = lazy(() => import("./pages/FluxoPaliativacaoPage"));
const DhdDashboardPage = lazy(() => import("./pages/DhdDashboardPage"));
const DhdRegistrationPage = lazy(() => import("./pages/DhdRegistrationPage"));
const DhdHistoryPage = lazy(() => import("./pages/DhdHistoryPage"));
const AuditLogsPage = lazy(() => import("./pages/AuditLogsPage"));
const UserManagementPage = lazy(() => import("./pages/UserManagementPage"));
const MeuPerfilPage = lazy(() => import("./pages/MeuPerfilPage"));
const AjudaPage = lazy(() => import("./pages/AjudaPage"));
const MergeRegistriesPage = lazy(() => import("./pages/MergeRegistriesPage"));
const PrivacyPage = lazy(() => import("./pages/PrivacyPage"));
const AdminStatesPage = lazy(() => import("./pages/AdminStatesPage"));
const AdminUnitsPage = lazy(() => import("./pages/AdminUnitsPage"));
const AdminCoordinatorsPage = lazy(() => import("./pages/AdminCoordinatorsPage"));

const TherapeuticTemplatesPage = lazy(() => import("./pages/TherapeuticTemplatesPage"));
const RoundPage = lazy(() => import("./pages/RoundPage"));
const RelatorioPage = lazy(() => import("./pages/RelatorioPage"));
const RequisicaoUnificadaPage = lazy(() => import("./pages/RequisicaoUnificadaPage"));
const PrescricaoPage = lazy(() => import("./pages/PrescricaoPage"));
const EvolucaoPage = lazy(() => import("./pages/EvolucaoPage"));
const AdmissaoPage = lazy(() => import("./pages/AdmissaoPage"));
const MovimentacaoPage = lazy(() => import("./pages/MovimentacaoPage"));
const MovimentacoesPage = lazy(() => import("./pages/MovimentacoesPage"));
const MedicationCatalogPage = lazy(() => import("./pages/MedicationCatalogPage"));
const GestorPanelPage = lazy(() => import("./pages/GestorPanelPage"));
const GestaoLeitosQualidadePage = lazy(() => import("./pages/GestaoLeitosQualidadePage"));
const IndicadoresQualidadePage = lazy(() => import("./pages/IndicadoresQualidadePage"));
const QualidadeDocumentosPage = lazy(() => import("./pages/QualidadeDocumentosPage"));
const ValidacaoFarmaceuticaPage = lazy(() => import("./pages/ValidacaoFarmaceuticaPage"));
const PainelClinicoPage = lazy(() => import("./pages/PainelClinicoPage"));
const PacienteHubPage = lazy(() => import("./pages/PacienteHubPage"));
const SetorImagemPage = lazy(() => import("./pages/SetorImagemPage"));
const SetorLaboratorioPage = lazy(() => import("./pages/SetorLaboratorioPage"));
const FilaPareceresPage = lazy(() => import("./pages/FilaPareceresPage"));
const Saps3Page = lazy(() => import("./pages/Saps3Page"));
const ClinicalDashboardPage = lazy(() => import("./pages/ClinicalDashboardPage"));
const SectorLauncherPage = lazy(() => import("./pages/SectorLauncherPage"));
const ProtocolosUtiPage = lazy(() => import("./pages/ProtocolosUtiPage"));
const CcihDashboardPage = lazy(() => import("./pages/CcihDashboardPage"));
const AdminDashboardPage = lazy(() => import("./pages/AdminDashboardPage"));
const AltaDesfechoPage = lazy(() => import("./pages/AltaDesfechoPage"));
const EmergenciaSectorPage = lazy(() => import("./pages/EmergenciaSectorPage"));
const MonitoramentoClinicoPage = lazy(() => import("./pages/MonitoramentoClinicoPage"));
// Capitulo multiprofissional (staging) — so registrado com FEATURE_MULTIPROFISSIONAL.
const ModuloPacientePage = lazy(() => import("./pages/multi/ModuloPacientePage"));
const ModuloSetorPage = lazy(() => import("./pages/multi/ModuloSetorPage"));
const BalancoHidricoPage = lazy(() => import("./pages/multi/BalancoHidricoPage"));
const AprazamentoPage = lazy(() => import("./pages/multi/AprazamentoPage"));
const PainelEnfermeiroPage = lazy(() => import("./pages/multi/PainelEnfermeiroPage"));
const MeuPlantaoPage = lazy(() => import("./pages/multi/MeuPlantaoPage"));
const EvolucaoEnfermagemPage = lazy(() => import("./pages/multi/EvolucaoEnfermagemPage"));
const SbarPage = lazy(() => import("./pages/multi/SbarPage"));
const RequisicaoImagensPage = lazy(() => import("./pages/RequisicaoImagensPage"));
const FichaAtendimentoPage = lazy(() => import("./pages/FichaAtendimentoPage"));
const NirDashboardPage = lazy(() => import("./pages/NirDashboardPage"));
const DevConsolePage = lazy(() => import("./pages/DevConsolePage"));
const HistoricoPacientePage = lazy(() => import("./pages/HistoricoPacientePage"));
const ApresentacaoPage = lazy(() => import("./pages/ApresentacaoPage"));
const IpAllowlistPage = lazy(() => import("./pages/admin/IpAllowlistPage"));
const HospitaisAdminPage = lazy(() => import("./pages/admin/HospitaisAdminPage"));
const AdminHospitalPage = lazy(() => import("./pages/admin/AdminHospitalPage"));
const ImplantacaoPage = lazy(() => import("./pages/admin/ImplantacaoPage"));
const ImplantacoesPage = lazy(() => import("./pages/admin/ImplantacoesPage"));
const ImplantacaoPublicaPage = lazy(() => import("./pages/ImplantacaoPublicaPage"));
const Relatorio1Page = lazy(() => import("./pages/Relatorio1Page"));
const RelatorioJunhoPage = lazy(() => import("./pages/RelatorioJunhoPage"));
const Apresentacao1Page = lazy(() => import("./pages/Apresentacao1Page"));

// React Query: defaults conservadores para reduzir refetch agressivo
// e manter UX fluida em máquinas mais fracas / múltiplos usuários simultâneos.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60_000,        // 5 min: navegação entre páginas usa cache
      gcTime: 30 * 60_000,          // 30 min: mantém dados quentes na sessão
      refetchOnWindowFocus: false,  // evita avalanche de requests ao trocar de aba
      refetchOnMount: false,        // não refetch ao remontar se ainda fresco
      refetchOnReconnect: "always", // reconciliar após queda de rede
      retry: 1,                     // não congelar UI em falhas transientes
    },
  },
});

const PageFallback = () => <PageLoader />;

/** Redirects profile-specific roles to their dedicated panels */
// A triagem foi removida: a plataforma cobre INTERNACAO, e o primeiro
// atendimento fica fora do sistema (Direcao Clinica, 20/08/2026). Os perfis
// que abriam na fila de triagem passam ao painel clinico padrao.
function ProfileHomeRedirect() {
  const { role } = useAuth();
  // super_admin não tem hospital/setor — vai direto ao painel dele.
  if (role === "super_admin") return <Navigate to="/painel-super-admin" replace />;

  // O PERFIL ATIVO tem prioridade sobre o papel. Um admin de hospital que esta
  // operando sob um perfil clinico/operacional (ex.: medico) deve voltar ao
  // ambiente daquele perfil pelo botao Inicio — NAO ao Painel Administrativo. Os
  // dois ambientes nao se misturam: o administrativo so aparece quando a pessoa
  // esta de fato no perfil administrativo (sem perfil clinico/operacional ativo).
  const rawProfile = typeof window !== "undefined" ? (localStorage.getItem("access_profile") || "") : "";
  if (rawProfile === "ccih") return <Navigate to="/ccih" replace />;
  if (rawProfile === "imagem") return <Navigate to="/setor-imagem" replace />;
  if (rawProfile === "laboratorio") return <Navigate to="/setor-laboratorio" replace />;
  if (rawProfile === "administrativo") return <Navigate to="/recepcao" replace />;
  if (rawProfile === "nir") return <Navigate to="/nir" replace />;
  if (rawProfile === "gestor") return <Navigate to="/painel-gestor" replace />;
  if (rawProfile === "farmacia") return <Navigate to="/validacao-farmaceutica" replace />;

  // Equipe multiprofissional: Inicio e o ambiente do proprio papel (nutricao,
  // fisioterapia, painel do enfermeiro, Meu plantao), nao o panorama medico.
  const homeMulti = homeDoPapel(role);
  if (homeMulti) return <Navigate to={homeMulti} replace />;

  // Admin de hospital SEM perfil clinico/operacional ativo → Painel Administrativo.
  if (role === "admin" && (rawProfile === "" || rawProfile === "admin")) {
    return <Navigate to="/painel-admin" replace />;
  }

  // Demais casos (medico, multi, coord_*, ou admin operando clinicamente) → panorama do setor.
  return <ClinicalDashboardPage />;
}

/**
 * 🔒 Bootstrap do super_admin (primeiro acesso do sistema).
 *
 * Antes de qualquer decisão de rota (login inclusive), consulta a RPC
 * `existe_super_admin()` (callable por anon). Enquanto resolve, mostra loading.
 * Se NÃO existir super_admin, a ÚNICA rota acessível é `/setup` — qualquer outro
 * path (inclusive `/auth`) é redirecionado pra lá. Quando existir, as rotas
 * normais voltam e `/setup` se auto-redireciona pro login (lógica no SetupPage).
 *
 * Fail-open: se a própria checagem falhar (RPC ainda não deployada / rede),
 * libera as rotas normais em vez de travar o app inteiro.
 */
function BootstrapGate({ children }: { children: React.ReactNode }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["existe-super-admin"],
    queryFn: async () => {
      // existe_super_admin ainda não está no types.ts gerado → cast até regenerar.
      const { data, error } = await (supabase.rpc as any)("existe_super_admin");
      if (error) throw error;
      return Boolean(data);
    },
    staleTime: Infinity,
    retry: 1,
  });

  if (isLoading) return <PageFallback />;

  if (!isError && data === false) {
    return (
      <Routes>
        <Route path="/setup" element={<SetupPage />} />
        <Route path="*" element={<Navigate to="/setup" replace />} />
      </Routes>
    );
  }

  return <>{children}</>;
}

/**
 * Wrappers clínicos — força remontagem completa ao trocar de paciente.
 *
 * PROBLEMA: sem key, React reutiliza a instância do componente ao navegar
 * entre pacientes ou ao voltar ao mesmo módulo. Hooks com estado interno
 * (autoLoadAttemptedRef, usePatientLive, useEvolutions…) ficam stale —
 * o auto-load não redispara, causando travamento e conteúdo desatualizado.
 *
 * SOLUÇÃO: key={patientId} força desmontagem e remontagem completa sempre
 * que o paciente muda. Aplicado em todos os módulos clínicos.
 *
 * NAVEGAÇÃO ENTRE MÓDULOS (mesmo paciente): key não muda → React reutiliza
 * a instância → estado preservado corretamente (sem reload desnecessário).
 * O auto-load é controlado internamente por flags de estado/ref.
 */
function usePatientKey() {
  const [searchParams] = useSearchParams();
  const { pathname } = useLocation();
  // Inclui pathname na key para forçar remontagem ao trocar de módulo
  // (ex: Evolução → Prescrição com o mesmo paciente).
  // Isso garante que autoLoadAttemptedRef e demais estados resetem
  // inteiramente a cada troca de módulo — sem conteúdo travado.
  const patientId = searchParams.get("patientId") || "no-patient";
  return `${pathname}::${patientId}`;
}

function EvolucaoPageWrapper() {
  const key = usePatientKey();
  return <EvolucaoPage key={key} />;
}

function AdmissaoPageWrapper() {
  const key = usePatientKey();
  return <AdmissaoPage key={key} />;
}

function MovimentacaoPageWrapper() {
  const key = usePatientKey();
  return <MovimentacaoPage key={key} />;
}

// O Hub e a tela inicial do paciente e agora tem o PatientSwitcher. Sem esta
// key ele nao remontaria ao trocar de paciente: os estados derivados (status de
// admissao, evolucao do dia, prescricao validada, requisicoes pendentes) so se
// atualizariam por efeito colateral das dependencias, e qualquer estado local
// sem dependencia — como o dialogo de movimentacao aberto — atravessaria a
// troca carregando o paciente ANTERIOR. As cinco paginas de modulo ja usavam
// esse mesmo padrao; o Hub estava de fora.
function PacienteHubPageWrapper() {
  const key = usePatientKey();
  return <PacienteHubPage key={key} />;
}

function PrescricaoPageWrapper() {
  const key = usePatientKey();
  return <PrescricaoPage key={key} />;
}

function RequisicaoPageWrapper() {
  const key = usePatientKey();
  return <RequisicaoUnificadaPage key={key} />;
}

function HistoricoPageWrapper() {
  const key = usePatientKey();
  return <HistoricoPacientePage key={key} />;
}

function DocumentosPageWrapper() {
  const key = usePatientKey();
  return <DocumentosPacientePage key={key} />;
}

const App = () => {

  return (
    <QueryClientProvider client={queryClient}>
      <PrivacyProvider>
        <UnsavedPrescriptionProvider>
        <TooltipProvider>
          <HelpTourProvider>
            <Toaster />
            <Sonner />
            <ImpersonationBanner />
            <MaintenanceModeBanner />
            {/* Contem erros de renderizacao e de efeitos. Sem ele, qualquer
                excecao nao tratada desmontava a arvore inteira e o usuario via
                tela branca, sem mensagem nem saida. Fica DENTRO do Suspense e
                em volta das rotas: cobre todas as telas, mas preserva toasts e
                provedores, para que a mensagem de erro consiga renderizar. */}
            <Suspense fallback={<PageFallback />}>
            <BootstrapGate>
            <ErrorBoundary>
            <Routes>
              <Route path="/welcome" element={<LandingPage />} />
              <Route path="/apresentacao" element={<ApresentacaoPage />} />
              <Route path="/apresentacao-hmdm" element={<ApresentacaoPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/setup" element={<SetupPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/signup" element={<SignupRedirectPage />} />
              <Route path="/sign-up" element={<SignupRedirectPage />} />
              <Route path="/cadastro" element={<SignupRedirectPage />} />
              <Route path="/pre-cadastro" element={<PreCadastroPage />} />
              {/* Form PUBLICO de implantacao (link de uso unico ?k=token). Sem ProtectedRoute. */}
              <Route path="/implantacao" element={<ImplantacaoPublicaPage />} />
              <Route path="/" element={<ProtectedRoute><ProfileHomeRedirect /></ProtectedRoute>} />
              {/* Escolha de setor logo apos o login. Fica FORA do MainLayout:
                  antes de escolher o setor, a navegacao lateral apontaria para
                  um setor que a pessoa ainda nao definiu. */}
              <Route path="/setores" element={<ProtectedRoute><SectorLauncherPage /></ProtectedRoute>} />
              <Route path="/mapa" element={<ProtectedRoute><Index /></ProtectedRoute>} />
              <Route path="/painel-clinico" element={<ProtectedRoute><MainLayout><PainelClinicoPage /></MainLayout></ProtectedRoute>} />
              <Route path="/paciente" element={<ProtectedRoute><MainLayout><PacienteHubPageWrapper /></MainLayout></ProtectedRoute>} />
              <Route path="/resources" element={<ProtectedRoute><MainLayout><ResourcesPage /></MainLayout></ProtectedRoute>} />
              <Route path="/gestao-leitos-qualidade" element={<ProtectedRoute><MainLayout><GestaoLeitosQualidadePage /></MainLayout></ProtectedRoute>} />
              <Route path="/indicadores-qualidade" element={<ProtectedRoute><MainLayout><IndicadoresQualidadePage /></MainLayout></ProtectedRoute>} />
              <Route path="/qualidade-documentos" element={<ProtectedRoute><MainLayout><QualidadeDocumentosPage /></MainLayout></ProtectedRoute>} />
              <Route path="/codigos" element={<ProtectedRoute><MainLayout><MedicalCodesPage /></MainLayout></ProtectedRoute>} />
              <Route path="/handovers" element={<ProtectedRoute><MainLayout><HandoversPage /></MainLayout></ProtectedRoute>} />
              <Route path="/versions" element={<ProtectedRoute><MainLayout><VersionsPage /></MainLayout></ProtectedRoute>} />
              <Route path="/documents" element={<ProtectedRoute><MainLayout><DocumentsPage /></MainLayout></ProtectedRoute>} />
              <Route path="/sepsis-protocol" element={<ProtectedRoute><MainLayout><SepsisProtocolPage /></MainLayout></ProtectedRoute>} />
              <Route path="/protocolos-uti" element={<ProtectedRoute><MainLayout><ProtocolosUtiPage /></MainLayout></ProtectedRoute>} />
              <Route path="/documents/controle-glicemico" element={<ProtectedRoute><MainLayout><ControleGlicemicoPage /></MainLayout></ProtectedRoute>} />
              <Route path="/documents/cuidados-paliativos" element={<ProtectedRoute><MainLayout><CuidadosPaliativosPage /></MainLayout></ProtectedRoute>} />
              <Route path="/documents/fluxo-paliativacao" element={<ProtectedRoute><MainLayout><FluxoPaliativacaoPage /></MainLayout></ProtectedRoute>} />
              <Route path="/documents/tomografias" element={<ProtectedRoute><MainLayout><TomografiasPage /></MainLayout></ProtectedRoute>} />
              <Route path="/documents/hemoderivados" element={<ProtectedRoute><MainLayout><HemoderivadosPage /></MainLayout></ProtectedRoute>} />
              <Route path="/documents/regulacoes" element={<ProtectedRoute><MainLayout><RegulacoesPage /></MainLayout></ProtectedRoute>} />
              <Route path="/documents/priorizacao-cirurgica" element={<ProtectedRoute><MainLayout><PriorizacaoCirurgicaPage /></MainLayout></ProtectedRoute>} />
              <Route path="/documents/apac" element={<ProtectedRoute><MainLayout><RequisicaoImagensPage /></MainLayout></ProtectedRoute>} />
              <Route path="/movements" element={<ProtectedRoute><MainLayout><MovementsPage /></MainLayout></ProtectedRoute>} />
              <Route path="/ia" element={<ProtectedRoute><MainLayout><IAPage /></MainLayout></ProtectedRoute>} />
              <Route path="/internment-history" element={<ProtectedRoute><MainLayout><InternmentHistoryPage /></MainLayout></ProtectedRoute>} />
              <Route path="/dashboard" element={<ProtectedRoute><MainLayout><DashboardPage /></MainLayout></ProtectedRoute>} />
              <Route path="/dhd" element={<ProtectedRoute><MainLayout><DhdDashboardPage /></MainLayout></ProtectedRoute>} />
              <Route path="/dhd/cadastro" element={<ProtectedRoute><MainLayout><DhdRegistrationPage /></MainLayout></ProtectedRoute>} />
              <Route path="/dhd/historico" element={<ProtectedRoute><MainLayout><DhdHistoryPage /></MainLayout></ProtectedRoute>} />
              <Route path="/audit-logs" element={<ProtectedRoute><AuditLogsPage /></ProtectedRoute>} />
              <Route path="/user-management" element={<ProtectedRoute><UserManagementPage /></ProtectedRoute>} />
              <Route path="/meu-perfil" element={<ProtectedRoute><MainLayout><MeuPerfilPage /></MainLayout></ProtectedRoute>} />
              <Route path="/ajuda" element={<ProtectedRoute><MainLayout><AjudaPage /></MainLayout></ProtectedRoute>} />
              <Route path="/mesclar-prontuarios" element={<ProtectedRoute><MainLayout><MergeRegistriesPage /></MainLayout></ProtectedRoute>} />
              <Route path="/privacy" element={<ProtectedRoute><PrivacyPage /></ProtectedRoute>} />
              <Route path="/admin/states" element={<ProtectedRoute><AdminStatesPage /></ProtectedRoute>} />
              <Route path="/admin/units" element={<ProtectedRoute><AdminUnitsPage /></ProtectedRoute>} />
              <Route path="/admin/coordinators" element={<ProtectedRoute><AdminCoordinatorsPage /></ProtectedRoute>} />

              <Route path="/therapeutic-templates" element={<ProtectedRoute><MainLayout><TherapeuticTemplatesPage /></MainLayout></ProtectedRoute>} />
              <Route path="/round" element={<ProtectedRoute><MainLayout><RoundPage /></MainLayout></ProtectedRoute>} />
              <Route path="/relatorio" element={<ProtectedRoute><MainLayout><RelatorioPage /></MainLayout></ProtectedRoute>} />
              <Route path="/requisicoes" element={<ProtectedRoute><MainLayout><RequisicaoPageWrapper /></MainLayout></ProtectedRoute>} />
              <Route path="/requisicao/laboratorio" element={<ProtectedRoute><MainLayout><RequisicaoUnificadaPage /></MainLayout></ProtectedRoute>} />
              <Route path="/requisicao/imagens" element={<ProtectedRoute><MainLayout><RequisicaoUnificadaPage /></MainLayout></ProtectedRoute>} />
              <Route path="/requisicao/parecer" element={<ProtectedRoute><MainLayout><RequisicaoUnificadaPage /></MainLayout></ProtectedRoute>} />
              <Route path="/monitoramento" element={<ProtectedRoute><MainLayout><MonitoramentoClinicoPage /></MainLayout></ProtectedRoute>} />
              {FEATURE_MULTIPROFISSIONAL && (
                <>
                  <Route path="/nutricao" element={<ProtectedRoute><MainLayout><ModuloPacientePage moduleKey="nutricao" /></MainLayout></ProtectedRoute>} />
                  <Route path="/nutricao/lista" element={<ProtectedRoute><MainLayout><ModuloSetorPage moduleKey="nutricao" /></MainLayout></ProtectedRoute>} />
                  <Route path="/fisioterapia" element={<ProtectedRoute><MainLayout><ModuloPacientePage moduleKey="fisioterapia" /></MainLayout></ProtectedRoute>} />
                  <Route path="/fisioterapia/mapa" element={<ProtectedRoute><MainLayout><ModuloSetorPage moduleKey="fisioterapia" /></MainLayout></ProtectedRoute>} />
                  <Route path="/enfermagem" element={<ProtectedRoute><MainLayout><ModuloPacientePage moduleKey="enfermagem" /></MainLayout></ProtectedRoute>} />
                  <Route path="/enfermagem/balanco" element={<ProtectedRoute><MainLayout><BalancoHidricoPage /></MainLayout></ProtectedRoute>} />
                  <Route path="/enfermagem/aprazamento" element={<ProtectedRoute><MainLayout><AprazamentoPage /></MainLayout></ProtectedRoute>} />
                  <Route path="/enfermagem/setor" element={<ProtectedRoute><MainLayout><PainelEnfermeiroPage /></MainLayout></ProtectedRoute>} />
                  <Route path="/enfermagem/meu-plantao" element={<ProtectedRoute><MainLayout><MeuPlantaoPage /></MainLayout></ProtectedRoute>} />
                  <Route path="/enfermagem/evolucao" element={<ProtectedRoute><MainLayout><EvolucaoEnfermagemPage /></MainLayout></ProtectedRoute>} />
                  <Route path="/enfermagem/sbar" element={<ProtectedRoute><MainLayout><SbarPage /></MainLayout></ProtectedRoute>} />
                </>
              )}
              <Route path="/documentos" element={<ProtectedRoute><MainLayout><DocumentosPageWrapper /></MainLayout></ProtectedRoute>} />
              <Route path="/prescricao" element={<ProtectedRoute><MainLayout><PrescricaoPageWrapper /></MainLayout></ProtectedRoute>} />
              <Route path="/evolucao" element={<ProtectedRoute><MainLayout><EvolucaoPageWrapper /></MainLayout></ProtectedRoute>} />
              <Route path="/admissao" element={<ProtectedRoute><MainLayout><AdmissaoPageWrapper /></MainLayout></ProtectedRoute>} />
              <Route path="/movimentar" element={<ProtectedRoute><MainLayout><MovimentacaoPageWrapper /></MainLayout></ProtectedRoute>} />
              <Route path="/movimentacoes" element={<ProtectedRoute><MainLayout><MovimentacoesPage /></MainLayout></ProtectedRoute>} />
              <Route path="/catalogo-medicamentos" element={<ProtectedRoute><MainLayout><MedicationCatalogPage /></MainLayout></ProtectedRoute>} />
              <Route path="/painel-gestor" element={<ProtectedRoute><IpRestricted moduleKey="gestor" moduleLabel="Painel Gestor"><GestorPanelPage /></IpRestricted></ProtectedRoute>} />
              <Route path="/validacao-farmaceutica" element={<ProtectedRoute><MainLayout><IpRestricted moduleKey="validacao_farmaceutica" moduleLabel="Validação Farmacêutica"><ValidacaoFarmaceuticaPage /></IpRestricted></MainLayout></ProtectedRoute>} />
              <Route path="/setor-imagem" element={<ProtectedRoute><MainLayout><SetorImagemPage /></MainLayout></ProtectedRoute>} />
              <Route path="/setor-laboratorio" element={<ProtectedRoute><MainLayout><SetorLaboratorioPage /></MainLayout></ProtectedRoute>} />
              <Route path="/pareceres" element={<ProtectedRoute><MainLayout><FilaPareceresPage /></MainLayout></ProtectedRoute>} />
              <Route path="/saps3" element={<ProtectedRoute><MainLayout><Saps3Page /></MainLayout></ProtectedRoute>} />
              <Route path="/ccih" element={<ProtectedRoute><MainLayout><CcihDashboardPage /></MainLayout></ProtectedRoute>} />
              <Route path="/nir" element={<ProtectedRoute><MainLayout><IpRestricted moduleKey="nir" moduleLabel="NIR / Regulação"><NirDashboardPage /></IpRestricted></MainLayout></ProtectedRoute>} />
              <Route path="/recepcao" element={<ProtectedRoute><AdminDashboardPage /></ProtectedRoute>} />
              <Route path="/alta-desfecho" element={<ProtectedRoute><MainLayout><AltaDesfechoPage /></MainLayout></ProtectedRoute>} />
              <Route path="/emergencia" element={<ProtectedRoute><EmergenciaSectorPage /></ProtectedRoute>} />
              <Route path="/ficha-atendimento" element={<ProtectedRoute><MainLayout><FichaAtendimentoPage /></MainLayout></ProtectedRoute>} />
              <Route path="/historico-paciente" element={<ProtectedRoute><MainLayout><HistoricoPageWrapper /></MainLayout></ProtectedRoute>} />
              <Route path="/dev-console" element={<ProtectedRoute><MainLayout><IpRestricted moduleKey="dev_console" moduleLabel="Console Dev"><DevConsolePage /></IpRestricted></MainLayout></ProtectedRoute>} />
              <Route path="/admin/ip-allowlist" element={<ProtectedRoute><MainLayout><IpAllowlistPage /></MainLayout></ProtectedRoute>} />
              {/* Painel do super_admin (Feature 1). Sem MainLayout — super_admin não tem hospital/shell clínico.
                  Guarda de papel super_admin virá com a migração do AuthContext para `profissionais`. */}
              <Route path="/painel-super-admin" element={<ProtectedRoute><HospitaisAdminPage /></ProtectedRoute>} />
              {/* Painel administrativo do hospital (admin da unidade): estrutura, dados, branding. */}
              <Route path="/painel-admin" element={<ProtectedRoute><AdminHospitalPage /></ProtectedRoute>} />
              {/* Painel super-admin: gera o link publico e aprova/reprova as submissoes. */}
              <Route path="/admin/implantacoes" element={<ProtectedRoute><ImplantacoesPage /></ProtectedRoute>} />
              {/* Assistente de provisionamento direto (super-admin). A pagina embrulha
                  o conteudo em MainLayout internamente e faz o gating de papel. */}
              <Route path="/admin/implantacao" element={<ProtectedRoute><ImplantacaoPage /></ProtectedRoute>} />
              <Route path="/relatorio-1" element={<Relatorio1Page />} />
              <Route path="/relatorio-junho" element={<RelatorioJunhoPage />} />
              <Route path="/apresentacao-1" element={<Apresentacao1Page />} />
              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
            </ErrorBoundary>
            </BootstrapGate>
            </Suspense>
            <HelpTourButton />
            <HelpTourOverlay />
          </HelpTourProvider>
        </TooltipProvider>
        </UnsavedPrescriptionProvider>
      </PrivacyProvider>
    </QueryClientProvider>
  );
};

export default App;
