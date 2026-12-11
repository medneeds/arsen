import { useState, useRef, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useSigtapSearch } from "@/hooks/useSigtapSearch";
import { ScanLine, Printer, RotateCcw, Plus, Trash2, Search, ShieldAlert, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PasswordConfirmDialog } from "@/components/PasswordConfirmDialog";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { CidSearchInput } from "@/components/CidSearchInput";
import { usePatientCid } from "@/hooks/usePatientCid";
import { format } from "date-fns";

/* ── SUS procedure catalog ─────────────────────────────────────── */
interface Procedure {
  code: string;
  name: string;
  category: "TC" | "RM" | "USG" | "DOPPLER" | "RX" | "OUTRO";
}

// Codigos e nomes CONFERIDOS contra o SIGTAP competencia 202609 (tabela
// sigtap_procedimentos, 11/12/2026), grafados exatamente como no SIGTAP.
// A lista anterior tinha codigos de outra competencia ou inexistentes e varios
// apontavam para o procedimento ERRADO (ex.: "pneumonia" com o codigo de IAM,
// "TC torax" com o de TC abdome superior) — risco de glosa e de laudo errado.
// AngioTC e TC de abdome total nao tem codigo proprio (TC da regiao + contraste);
// os dopplers especificos viraram o unico codigo SIGTAP de doppler de vasos.
const PROCEDURES: Procedure[] = [
  { code: "02.06.01.007-9", name: "TOMOGRAFIA COMPUTADORIZADA DO CRANIO", category: "TC" },
  { code: "02.06.01.004-4", name: "TOMOGRAFIA COMPUTADORIZADA DE FACE / SEIOS DA FACE / ARTICULACOES TEMPORO-MANDIBULARES", category: "TC" },
  { code: "02.06.01.006-0", name: "TOMOGRAFIA COMPUTADORIZADA DE SELA TURCICA", category: "TC" },
  { code: "02.06.01.005-2", name: "TOMOGRAFIA COMPUTADORIZADA DO PESCOCO", category: "TC" },
  { code: "02.06.02.003-1", name: "TOMOGRAFIA COMPUTADORIZADA DE TORAX", category: "TC" },
  { code: "02.06.03.001-0", name: "TOMOGRAFIA COMPUTADORIZADA DE ABDOMEN SUPERIOR", category: "TC" },
  { code: "02.06.03.003-7", name: "TOMOGRAFIA COMPUTADORIZADA DE PELVE / BACIA / ABDOMEN INFERIOR", category: "TC" },
  { code: "02.06.01.001-0", name: "TOMOGRAFIA COMPUTADORIZADA DE COLUNA CERVICAL C/ OU S/ CONTRASTE", category: "TC" },
  { code: "02.06.01.003-6", name: "TOMOGRAFIA COMPUTADORIZADA DE COLUNA TORACICA C/ OU S/ CONTRASTE", category: "TC" },
  { code: "02.06.01.002-8", name: "TOMOGRAFIA COMPUTADORIZADA DE COLUNA LOMBO-SACRA C/ OU S/ CONTRASTE", category: "TC" },
  { code: "02.06.02.001-5", name: "TOMOGRAFIA COMPUTADORIZADA DE ARTICULACOES DE MEMBRO SUPERIOR", category: "TC" },
  { code: "02.06.03.002-9", name: "TOMOGRAFIA COMPUTADORIZADA DE ARTICULACOES DE MEMBRO INFERIOR", category: "TC" },
  { code: "02.06.02.002-3", name: "TOMOGRAFIA COMPUTADORIZADA DE SEGMENTOS APENDICULARES - (BRACO, ANTEBRAÇO, MÃO, COXA, PERNA, PÉ)", category: "TC" },
  { code: "02.06.03.004-5", name: "CONTRASTE PARA TOMOGRAFIA COMPUTADORIZADA", category: "TC" },
  { code: "02.07.01.006-4", name: "RESSONANCIA MAGNETICA DE CRANIO", category: "RM" },
  { code: "02.07.01.001-3", name: "ANGIORESSONANCIA CEREBRAL", category: "RM" },
  { code: "02.07.01.007-2", name: "RESSONANCIA MAGNETICA DE SELA TURCICA", category: "RM" },
  { code: "02.07.01.003-0", name: "RESSONANCIA MAGNETICA DE COLUNA CERVICAL/PESCOÇO", category: "RM" },
  { code: "02.07.01.005-6", name: "RESSONANCIA MAGNETICA DE COLUNA TORACICA", category: "RM" },
  { code: "02.07.01.004-8", name: "RESSONANCIA MAGNETICA DE COLUNA LOMBO-SACRA", category: "RM" },
  { code: "02.07.02.003-5", name: "RESSONANCIA MAGNETICA DE TORAX", category: "RM" },
  { code: "02.07.02.001-9", name: "RESSONANCIA MAGNETICA DE CORACAO / AORTA C/ CINE", category: "RM" },
  { code: "02.07.03.001-4", name: "RESSONANCIA MAGNETICA DE ABDOMEN SUPERIOR", category: "RM" },
  { code: "02.07.03.002-2", name: "RESSONANCIA MAGNETICA DE BACIA / PELVE / ABDOMEN INFERIOR", category: "RM" },
  { code: "02.07.03.004-9", name: "RESSONANCIA MAGNETICA DE VIAS BILIARES/COLANGIORRESSONANCIA", category: "RM" },
  { code: "02.07.02.002-7", name: "RESSONANCIA MAGNETICA DE MEMBRO SUPERIOR (UNILATERAL)", category: "RM" },
  { code: "02.07.03.003-0", name: "RESSONANCIA MAGNETICA DE MEMBRO INFERIOR (UNILATERAL)", category: "RM" },
  { code: "02.06.03.005-3", name: "CONTRASTE PARA RESSONÂNCIA MAGNÉTICA", category: "RM" },
  { code: "02.05.01.004-0", name: "ULTRASSONOGRAFIA DOPPLER COLORIDO DE VASOS", category: "DOPPLER" },
  { code: "02.05.01.003-2", name: "ECOCARDIOGRAFIA TRANSTORACICA", category: "USG" },
  { code: "02.05.02.004-6", name: "ULTRASSONOGRAFIA DE ABDOMEN TOTAL", category: "USG" },
  { code: "02.05.02.003-8", name: "ULTRASSONOGRAFIA DE ABDÔMEN SUPERIOR", category: "USG" },
  { code: "02.05.02.005-4", name: "ULTRASSONOGRAFIA DE APARELHO URINÁRIO", category: "USG" },
  { code: "02.05.02.013-5", name: "ULTRASSONOGRAFIA DE TORAX (EXTRACARDIACA)", category: "USG" },
  { code: "02.05.02.016-0", name: "ULTRASSONOGRAFIA PELVICA (GINECOLOGICA)", category: "USG" },
  { code: "02.05.02.012-7", name: "ULTRASSONOGRAFIA DE TIREOIDE", category: "USG" },
];

/* Quick-access buttons — codigos e nomes CONFERIDOS 1:1 contra o SIGTAP 202609
   (tabela sigtap_procedimentos). Antes a lista usava codigos de competencia
   antiga apontando para o procedimento ERRADO (ex.: "TC Torax" = 02.06.03.001-0
   que hoje e TC Abdome Superior; "TC Abdome Total"/"TC Pelve" = codigos de
   CONTRASTE) — risco de glosa. AngioTC/Abdome Total removidos: nao ha codigo
   unico no SIGTAP (angioTC = TC regiao + contraste). Nomes grafados como no
   SIGTAP para o laudo bater com o faturamento. */
const QUICK_ACCESS = [
  { code: "02.06.01.007-9", label: "TC Crânio",         name: "TOMOGRAFIA COMPUTADORIZADA DO CRANIO", color: "bg-primary hover:bg-primary text-white" },
  { code: "02.06.02.003-1", label: "TC Tórax",          name: "TOMOGRAFIA COMPUTADORIZADA DE TORAX", color: "bg-released hover:bg-released text-white" },
  { code: "02.06.03.001-0", label: "TC Abdome Sup.",    name: "TOMOGRAFIA COMPUTADORIZADA DE ABDOMEN SUPERIOR", color: "bg-warning hover:bg-warning text-white" },
  { code: "02.06.03.003-7", label: "TC Pelve/Abd Inf.", name: "TOMOGRAFIA COMPUTADORIZADA DE PELVE / BACIA / ABDOMEN INFERIOR", color: "bg-warning hover:bg-warning text-white" },
  { code: "02.06.01.005-2", label: "TC Pescoço",        name: "TOMOGRAFIA COMPUTADORIZADA DO PESCOCO", color: "bg-primary hover:bg-primary text-white" },
  { code: "02.06.01.004-4", label: "TC Face/Seios",     name: "TOMOGRAFIA COMPUTADORIZADA DE FACE / SEIOS DA FACE / ARTICULACOES TEMPORO-MANDIBULARES", color: "bg-primary hover:bg-primary text-white" },
];

/* ── Fixed institution data ────────────────────────────────────── */
const INSTITUTION = {
  name: "HOSPITAL MUNICIPAL DJALMA MARQUES",
  cnes: "2308762",
};

interface SelectedProcedure {
  code: string;
  name: string;
  qty: number;
}

const RequisicaoImagensPage = () => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const printRef = useRef<HTMLDivElement>(null);
  const [hydratedFromRegistry, setHydratedFromRegistry] = useState(false);

  // Doctor data from profile
  const [doctorName, setDoctorName] = useState("");
  const [doctorCRM, setDoctorCRM] = useState("");
  const [doctorCPF, setDoctorCPF] = useState("");

  // Patient data
  const [patientName, setPatientName] = useState("");
  const [patientRecord, setPatientRecord] = useState("");
  const [patientCNS, setPatientCNS] = useState("");
  const [patientDOB, setPatientDOB] = useState("");
  const [patientSex, setPatientSex] = useState("");
  const [patientMotherName, setPatientMotherName] = useState("");
  const [patientPhone, setPatientPhone] = useState("");
  const [patientAddress, setPatientAddress] = useState("");
  const [patientCity, setPatientCity] = useState("São Luís");
  const [patientUF, setPatientUF] = useState("MA");

  // Procedures
  const [selectedProcedures, setSelectedProcedures] = useState<SelectedProcedure[]>([]);

  const [apacValidationOpen, setApacValidationOpen] = useState(false);
  // Reseta ao mudar procedimentos
  useEffect(() => { setApacValidationOpen(false); }, [selectedProcedures]);
  const [searchProcedure, setSearchProcedure] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  // Manual (avulso) procedure entry — sem SIGTAP
  const [manualName, setManualName] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [manualQty, setManualQty] = useState<number>(1);

  // Justification
  const [diagnosis, setDiagnosis] = useState("");
  const [cidPrimary, setCidPrimary] = useState("");
  const [cidSecondary, setCidSecondary] = useState("");
  const [cidAssociated, setCidAssociated] = useState("");
  const [observations, setObservations] = useState("");
  const [useContrast, setUseContrast] = useState(false);
  const [useSedation, setUseSedation] = useState(false);

  // CID da ADMISSAO reverbera para a APAC (pre-preenchido, editavel). Mesma fonte
  // do painel/evolucao: snapshot __cid_primary/__cid_secondary nas evolucoes da
  // internacao (usePatientCid). So preenche o que ainda estiver em branco.
  const apacPatientId = searchParams.get("patientId");
  // internacoes.id ATIVO resolvido a partir do patientId da URL (que pode ser a
  // PESSOA — pacientes.id — quando aberto pelo historico/busca). Preenchido pelo
  // hydrate abaixo; alimenta o CID da admissao (usePatientCid) e o salvar. Antes
  // o CID vinha de usePatientCid(patientId cru) → pela pessoa, nao achava nada.
  const [resolvedInternacaoId, setResolvedInternacaoId] = useState<string | null>(null);
  const { cidPrimary: admCidPrimary, cidSecondary: admCidSecondary } =
    usePatientCid(resolvedInternacaoId);
  useEffect(() => {
    if (admCidPrimary) setCidPrimary((prev) => prev || admCidPrimary);
  }, [admCidPrimary]);
  useEffect(() => {
    if (admCidSecondary.length) setCidSecondary((prev) => prev || admCidSecondary[0]);
  }, [admCidSecondary]);

  // Load doctor profile (full_name, crm, cpf) — fallback para user_metadata
  useEffect(() => {
    if (!user) return;
    const load = async () => {
      const meta = (user as any)?.user_metadata || {};
      // pré-preenche com metadata enquanto o fetch resolve
      if (meta.cpf && !doctorCPF) setDoctorCPF(String(meta.cpf));
      if (meta.full_name && !doctorName) setDoctorName(String(meta.full_name));
      if (meta.crm && !doctorCRM) setDoctorCRM(String(meta.crm));

      // MIGRAÇÃO: profiles → profissionais (full_name→nome, crm→numero_conselho).
      // profissionais TEM coluna cpf; o CPF vem dela (fallback para user_metadata).
      const { data, error } = await supabase
        .from("profissionais")
        .select("nome, numero_conselho, cpf")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) {
        console.warn("[APAC] erro lendo profissional:", error.message);
        return;
      }
      if (data) {
        const fn = (data as any).nome || meta.full_name || "";
        const cr = (data as any).numero_conselho || meta.crm || "";
        const cp = (data as any).cpf || meta.cpf || "";
        if (fn) setDoctorName(String(fn));
        if (cr) setDoctorCRM(String(cr));
        if (cp) setDoctorCPF(String(cp));
      }
    };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // profissionais TEM coluna cpf e o CPF ja e hidratado dela na carga. Persistir o
  // valor digitado (update em profissionais por user_id) seria uma escrita nova no
  // banco — fica fora de escopo ate aval. O CPF digitado segue valido no formulario
  // para a impressao atual.
  const handleSaveDoctorCPF = async () => {
    /* no-op: hidratacao e via leitura de profissionais.cpf; persistir requer aval */
  };

  // Auto-hydrate patient data from URL params (patientId) + patient_registry (prontuário real)
  useEffect(() => {
    const patientId = searchParams.get("patientId");
    const urlName = searchParams.get("patientName");
    const urlBed = searchParams.get("patientBed");
    const urlSector = searchParams.get("patientSector");

    // Pre-fill name from URL even before async fetch (instant UX)
    if (urlName && !patientName) setPatientName(urlName.toUpperCase());

    if (!patientId || hydratedFromRegistry) return;

    const hydrate = async () => {
      try {
        // MIGRAÇÃO: patientId é internacoes.id. Junta internacao → pacientes.
        //   patients/patient_registry → pacientes; admission_histories → internacoes.
        const INTERNACAO_SEL = `
            id, paciente_id, hipotese_diagnostica, queixa_principal,
            paciente:pacientes (
              nome_completo, nome_social, prontuario, cns, cpf,
              data_nascimento, sexo, nome_mae, telefone, endereco
            )
          `;
        // `patientId` pode ser internacoes.id (fluxo do mapa/cockpit, onde
        // patient.id = internacao ATIVA) OU pacientes.id (historico/busca/
        // documentos por cadastro, que navegam pela PESSOA). Tenta como
        // internacao e, se nao for, resolve a internacao ATIVA da pessoa — senao
        // o paciente nao hidrata e a APAC "nao reconhece o atendimento ativo".
        let internacao: any = null;
        {
          const { data } = await supabase
            .from("internacoes").select(INTERNACAO_SEL).eq("id", patientId).maybeSingle();
          internacao = data;
        }
        if (!internacao) {
          const { data } = await supabase
            .from("internacoes").select(INTERNACAO_SEL)
            .eq("paciente_id", patientId).is("data_alta", null)
            .order("data_entrada", { ascending: false }).limit(1).maybeSingle();
          internacao = data;
        }

        if (!internacao) {
          // Silent fail — keep URL values
          if (urlBed) toast.info(`Leito ${urlBed}${urlSector ? ` · ${urlSector}` : ""}`);
          return;
        }

        // id REAL da internacao resolvida: quando o patientId da URL era a PESSOA
        // (pacientes.id), o id da internacao ATIVA difere. Usado no CID da
        // admissao (usePatientCid) e na query de observacoes abaixo.
        const internId: string = (internacao as any).id ?? patientId;
        setResolvedInternacaoId(internId);

        const reg: any = (internacao as any).paciente || null;

        // Name: prefer nome_social → nome_completo → URL
        const fullName =
          reg?.nome_social?.trim() ||
          reg?.nome_completo?.trim() ||
          urlName ||
          "";
        if (fullName) setPatientName(fullName.toUpperCase());

        // MIGRAÇÃO: prontuário vem de pacientes.prontuario
        if (reg?.prontuario) setPatientRecord(String(reg.prontuario));

        if (reg?.cns) setPatientCNS(reg.cns);
        if (reg?.data_nascimento) setPatientDOB(String(reg.data_nascimento).slice(0, 10));
        if (reg?.sexo) {
          const s = String(reg.sexo).toUpperCase().trim();
          if (s.startsWith("M")) setPatientSex("M");
          else if (s.startsWith("F")) setPatientSex("F");
        }
        if (reg?.nome_mae) setPatientMotherName(String(reg.nome_mae).toUpperCase());
        if (reg?.telefone) setPatientPhone(reg.telefone);

        // MIGRAÇÃO: pacientes.endereco é campo único (sem bairro/município/UF
        // estruturados) → município/UF mantêm os defaults (São Luís / MA).
        if (reg?.endereco) setPatientAddress(String(reg.endereco).toUpperCase());

        setHydratedFromRegistry(true);

        // Diagnóstico a partir da própria internação.
        // MIGRAÇÃO: internacoes não tem coluna cid_primary/cid_secondary, então
        // não há como puxar o CID da admissão aqui → cidPrimary/cidSecondary
        // degradados (o médico preenche; a busca usa o catálogo vivo cid10_codes
        // via CidSearchInput). Diagnóstico vem de internacoes.hipotese_diagnostica
        // (fallback: queixa_principal).
        // hipotese_diagnostica pode vir como TEXTO simples ou como texto em
        // formato de lista JSON (`["ICC...","DRC..."]`) nos pacientes migrados.
        // Parseia e junta pra nao imprimir colchetes/aspas na guia.
        const rawHip = (internacao as any).hipotese_diagnostica;
        let hipText = "";
        if (rawHip != null && String(rawHip).trim() !== "") {
          const s = String(rawHip).trim();
          try {
            const parsed = JSON.parse(s);
            hipText = Array.isArray(parsed)
              ? parsed.filter((x) => x != null && String(x).trim() !== "").map((x) => String(x).trim()).join("; ")
              : s;
          } catch {
            hipText = s;
          }
        }
        const diagFromInternacao =
          hipText ||
          (internacao as any).queixa_principal ||
          "";
        if (diagFromInternacao) setDiagnosis((prev) => prev || diagFromInternacao);

        // Hidrata Observações a partir da última evolução (evolucoes).
        // MIGRAÇÃO: clinical_evolutions → evolucoes (soap_data→soap); sem filtro de
        // status (enum novo desconhecido) nem archived_at; diagnostic_hypotheses
        // não tem coluna → omitido.
        try {
          const { data: latestEvol } = await supabase
            .from("evolucoes")
            .select("soap, data_hora")
            .eq("internacao_id", internId)
            .order("data_hora", { ascending: false })
            .limit(1)
            .maybeSingle();
          const soapData = (latestEvol as any)?.soap;
          if (soapData) {
            const soap = soapData as any;
            const evolDate = (latestEvol as any).data_hora;
            const dateStr = evolDate ? new Date(evolDate).toLocaleDateString("pt-BR") : "";
            const stripHtml = (html: string) =>
              (html || "").replace(/<[^>]+>/g, " ").replace(/\s{2,}/g, " ").trim();

            const parts: string[] = [];
            if (dateStr) parts.push(`Evolução de ${dateStr}:`);
            const evolucao = stripHtml(soap.subjective || soap.evolucao || "");
            if (evolucao) parts.push(evolucao);
            const avaliacao = stripHtml(soap.assessment || "");
            if (avaliacao && avaliacao !== evolucao) parts.push(`Avaliação: ${avaliacao}`);
            const plano = stripHtml(soap.plan || "");
            if (plano) parts.push(`Conduta: ${plano}`);
            const obsText = parts.join("\n").trim();
            if (obsText) setObservations((prev) => prev || obsText);
          }
        } catch (err) {
          console.error("[APAC] evolution hydrate error", err);
        }

        // Notify when key SUS field is missing — APAC requires CNS
        if (!reg?.cns) {
          toast.warning("CNS ausente no prontuário", {
            description: "Preencha manualmente ou atualize o cadastro do paciente para impressão APAC válida.",
          });
        } else {
          toast.success("Dados do paciente sincronizados do prontuário");
        }
      } catch (err) {
        console.error("[APAC] hydrate error", err);
      }
    };

    hydrate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, hydratedFromRegistry]);

  const addProcedure = (proc: { code: string; name: string }) => {
    if (selectedProcedures.find((p) => p.code === proc.code)) {
      toast.info("Procedimento já adicionado");
      return;
    }
    if (selectedProcedures.length >= 6) {
      toast.error("Máximo de 6 procedimentos por laudo");
      return;
    }
    setSelectedProcedures((prev) => [...prev, { code: proc.code, name: proc.name, qty: 1 }]);
    toast.success("Procedimento adicionado");
  };

  const removeProcedure = (code: string) => {
    setSelectedProcedures((prev) => prev.filter((p) => p.code !== code));
  };

  const addManualProcedure = () => {
    const name = manualName.trim().toUpperCase();
    if (!name) {
      toast.error("Informe a descrição do procedimento");
      return;
    }
    if (selectedProcedures.length >= 6) {
      toast.error("Máximo de 6 procedimentos por laudo");
      return;
    }
    const codeRaw = manualCode.trim();
    // Gera código único se vazio (não conflita com SIGTAP)
    const code = codeRaw || `AVULSO-${Date.now().toString().slice(-6)}`;
    if (selectedProcedures.find((p) => p.code === code)) {
      toast.info("Procedimento já adicionado");
      return;
    }
    setSelectedProcedures((prev) => [...prev, { code, name, qty: Math.max(1, manualQty || 1) }]);
    setManualName(""); setManualCode(""); setManualQty(1);
    toast.success("Procedimento avulso adicionado");
  };

  const resetForm = () => {
    setPatientName(""); setPatientRecord(""); setPatientCNS("");
    setPatientDOB(""); setPatientSex(""); setPatientMotherName("");
    setPatientPhone(""); setPatientAddress("");
    setSelectedProcedures([]);
    setDiagnosis(""); setCidPrimary(""); setCidSecondary(""); setCidAssociated("");
    setObservations("");
    // Libera o guard para que a próxima requisição re-hidrate o paciente
    // automaticamente a partir do ?patientId= da URL (sem precisar recarregar a página).
    setHydratedFromRegistry(false);
    toast.info("Formulário limpo — paciente será re-sincronizado do prontuário");
  };

  const handlePrint = async () => {
    if (selectedProcedures.length === 0) {
      toast.error("Adicione ao menos um procedimento");
      return;
    }
    if (!patientName.trim()) {
      toast.error("Informe o nome do paciente");
      return;
    }

    // ── Persistir APAC em solicitacoes_exame (rastreamento no histórico) ──
    // MIGRAÇÃO: exam_requests → solicitacoes_exame. O id da URL (patientId) é a
    // internacoes.id. Degradados por falta de coluna no schema novo: paciente_id
    // avulso, snapshot de nome/leito/setor, hospital/estado, encounter_id
    // (patient_encounters não existe — a internação já é o "encounter") e
    // requested_by_name. Os metadados de CID/diagnóstico/médico vão para
    // observacoes; o solicitante vira FK profissional (solicitado_por).
    const pid = searchParams.get("patientId");
    // A solicitacao de APAC PRECISA de internacao vinculada (solicitacoes_exame.
    // internacao_id e NOT NULL). O `patientId` da URL pode ser a internacoes.id
    // (mapa/cockpit) OU a pacientes.id (historico/busca/documentos por cadastro).
    // Resolve os dois: tenta como internacao e, se nao for, acha a internacao
    // ATIVA da pessoa. Antes so aceitava a internacao.id -> abrindo pela pessoa,
    // "nao reconhecia o atendimento ativo" e nao gerava a solicitacao.
    let internacaoId: string | null = null;
    if (pid && pid.length > 10) {
      const { data: asInter } = await supabase
        .from("internacoes").select("id").eq("id", pid).maybeSingle();
      if ((asInter as { id?: string } | null)?.id) {
        internacaoId = pid;
      } else {
        const { data: byPac } = await supabase
          .from("internacoes").select("id")
          .eq("paciente_id", pid).is("data_alta", null)
          .order("data_entrada", { ascending: false }).limit(1).maybeSingle();
        internacaoId = (byPac as { id?: string } | null)?.id ?? null;
      }
    }
    if (!internacaoId) {
      toast.error("Abra a APAC a partir do paciente (pelo mapa/painel): sem internação vinculada não é possível registrar a solicitação.");
      return;
    }
    try {
      // qty (nao "quantity") — o item perdia a quantidade digitada.
      const apacItems = selectedProcedures
        .filter((p) => p.code || p.name)
        .map((p) => ({
          code: p.code || "",
          name: p.name || "",
          quantity: p.qty ?? 1,
        }));

      const notesMeta: string[] = [];
      if (cidPrimary) notesMeta.push(`CID Principal: ${cidPrimary}`);
      if (cidSecondary) notesMeta.push(`CID Secundário: ${cidSecondary}`);
      if (cidAssociated) notesMeta.push(`CID Associado: ${cidAssociated}`);
      if (diagnosis) notesMeta.push(`Diagnóstico: ${diagnosis}`);
      if (doctorName) notesMeta.push(`Médico: ${doctorName}${doctorCRM ? ` (CRM ${doctorCRM})` : ""}`);

      let solicitadoPor: string | null = null;
      if (user?.id) {
        const { data: prof } = await supabase
          .from("profissionais")
          .select("id")
          .eq("user_id", user.id)
          .maybeSingle();
        solicitadoPor = (prof as { id?: string } | null)?.id ?? null;
      }

      // BLOQUEANTE + ERRO VISIVEL: se nao gravar, nao imprime e o medico ve o motivo
      // (antes o erro virava console.warn e sumia — a solicitacao "nao acontecia").
      const { error } = await supabase.from("solicitacoes_exame").insert({
        internacao_id: internacaoId,
        categoria: "apac",
        itens: apacItems.length > 0 ? apacItems : [{ name: "APAC" }],
        indicacao_clinica: observations || null,
        prioridade: "eletivo",
        status: "pendente",
        observacoes: notesMeta.join(" | ") || null,
        solicitado_por: solicitadoPor,
      });
      if (error) {
        console.error("[APAC] erro ao registrar solicitacao:", error);
        toast.error(`Não foi possível registrar a solicitação de APAC: ${error.message}`);
        return;
      }
    } catch (err) {
      console.error("[APAC] falha ao registrar em solicitacoes_exame:", err);
      toast.error("Falha ao registrar a solicitação de APAC. Tente novamente.");
      return;
    }

    window.print();
  };

  const filteredProcedures = PROCEDURES.filter((p) => {
    const matchSearch = searchProcedure === "" ||
      p.name.toLowerCase().includes(searchProcedure.toLowerCase()) ||
      p.code.includes(searchProcedure);
    const matchCategory = categoryFilter === "all" || p.category === categoryFilter;
    return matchSearch && matchCategory;
  });

  // Busca autoritativa no catalogo SIGTAP (tabela sigtap_procedimentos), escopada
  // a imagem (grupos 02.05 USG/Doppler, 02.06 TC, 02.07 RM). Ignora acento/caixa
  // e por tokens (ver useSigtapSearch). A lista local PROCEDURES tem drift de
  // competencia, entao so e usada como fallback quando o banco nao retorna.
  type ImgProc = { code: string; name: string; category: string; valor?: string };
  const sigtapQuery = useSigtapSearch(searchProcedure);
  const catFromCode = (code: string, name: string): string => {
    const c = code.replace(/\D/g, "");
    if (c.startsWith("0207")) return "RM";
    if (c.startsWith("0206")) return "TC";
    if (c.startsWith("0205")) return /doppler/i.test(name) ? "DOPPLER" : "USG";
    return "OUTRO";
  };
  const sigtapResults: ImgProc[] = useMemo(() => {
    const rows = sigtapQuery.data ?? [];
    const out: ImgProc[] = [];
    const vistos = new Set<string>();
    for (const r of rows) {
      const code = r.codigo_formatado;
      const digits = code.replace(/\D/g, "");
      if (!(digits.startsWith("0205") || digits.startsWith("0206") || digits.startsWith("0207"))) continue; // so imagem
      if (vistos.has(code)) continue;
      vistos.add(code);
      const n = typeof r.valor_total === "string" ? parseFloat(r.valor_total) : (r.valor_total ?? 0);
      const category = catFromCode(code, r.nome);
      out.push({ code, name: r.nome, category, valor: Number.isFinite(n) ? n.toFixed(2) : undefined });
    }
    return out.filter((p) => categoryFilter === "all" || p.category === categoryFilter);
  }, [sigtapQuery.data, categoryFilter]);

  // Banco autoritativo quando ha resultado; lista local so como fallback.
  const mergedProcedures: ImgProc[] = sigtapResults.length > 0
    ? sigtapResults
    : filteredProcedures.map((p) => ({ code: p.code, name: p.name, category: p.category }));

  const todayFormatted = format(new Date(), "dd/MM/yyyy");

  return (
    <>
      {/* ── Screen UI ─────────────────────────────────────────── */}
      <div className="p-4 md:p-6 space-y-6 max-w-7xl print:hidden">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-lg bg-primary/10">
              <ScanLine className="h-6 w-6 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold text-foreground">APAC — Solicitação de Alta Complexidade</h1>
              <p className="text-sm text-muted-foreground">Laudo para Solicitação/Autorização de Procedimento Ambulatorial</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={resetForm}>
              <RotateCcw className="h-4 w-4 mr-1" /> Limpar
            </Button>
            <Button size="sm" onClick={handlePrint} className="bg-primary">
              <Printer className="h-4 w-4 mr-1" /> Imprimir APAC
            </Button>
          </div>
        </div>

        {/* Quick access buttons */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Acesso Rápido — Tomografias</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {QUICK_ACCESS.map((qa) => {
                const isSelected = selectedProcedures.some((p) => p.code === qa.code);
                return (
                  <Button
                    key={qa.code}
                    size="sm"
                    className={`${isSelected ? "ring-2 ring-offset-2 ring-primary opacity-60" : qa.color} transition-all font-medium`}
                    onClick={() => addProcedure({ code: qa.code, name: qa.name })}
                    disabled={isSelected}
                    title={`${qa.code} — ${qa.name}`}
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    {qa.label}
                  </Button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left column: Patient + procedures */}
          <div className="space-y-4">
            {/* Institution (read-only) */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Estabelecimento Solicitante</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex gap-3">
                  <div className="flex-1">
                    <Label className="text-xs text-muted-foreground">Nome</Label>
                    <Input value={INSTITUTION.name} readOnly className="bg-muted/50 font-medium text-sm" />
                  </div>
                  <div className="w-28">
                    <Label className="text-xs text-muted-foreground">CNES</Label>
                    <Input value={INSTITUTION.cnes} readOnly className="bg-muted/50 font-mono font-semibold text-sm text-center" />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Patient identification */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Identificação do Paciente</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <Label className="text-xs text-muted-foreground">Nome do Paciente *</Label>
                    <Input value={patientName} onChange={(e) => setPatientName(e.target.value)} placeholder="Nome completo" />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">Nº Prontuário</Label>
                    <Input value={patientRecord} onChange={(e) => setPatientRecord(e.target.value)} placeholder="000000" />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <Label className="text-xs text-muted-foreground">CNS</Label>
                    <Input value={patientCNS} onChange={(e) => setPatientCNS(e.target.value)} placeholder="Cartão Nacional de Saúde" />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">Data Nasc.</Label>
                    <Input type="date" value={patientDOB} onChange={(e) => setPatientDOB(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">Sexo</Label>
                    <Select value={patientSex} onValueChange={setPatientSex}>
                      <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="M">Masculino</SelectItem>
                        <SelectItem value="F">Feminino</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs text-muted-foreground">Nome da Mãe</Label>
                    <Input value={patientMotherName} onChange={(e) => setPatientMotherName(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">Telefone</Label>
                    <Input value={patientPhone} onChange={(e) => setPatientPhone(e.target.value)} />
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-3">
                  <div className="col-span-2">
                    <Label className="text-xs text-muted-foreground">Endereço</Label>
                    <Input value={patientAddress} onChange={(e) => setPatientAddress(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">Município</Label>
                    <Input value={patientCity} onChange={(e) => setPatientCity(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">UF</Label>
                    <Input value={patientUF} onChange={(e) => setPatientUF(e.target.value)} maxLength={2} />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Justification */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Justificativa Clínica</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <Label className="text-xs text-muted-foreground">Diagnóstico Inicial</Label>
                  <Input value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} placeholder="Descreva o diagnóstico" />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <Label className="text-xs text-muted-foreground">CID-10 Principal</Label>
                    <CidSearchInput value={cidPrimary} onChange={setCidPrimary} placeholder="Ex.: I63, AVC..." />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">CID-10 Secundário</Label>
                    <CidSearchInput value={cidSecondary} onChange={setCidSecondary} placeholder="Opcional" />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">CID-10 Associado</Label>
                    <CidSearchInput value={cidAssociated} onChange={setCidAssociated} placeholder="Opcional" />
                  </div>
                </div>
                <div>
                   <Label className="text-xs text-muted-foreground">Observações</Label>
                   <Textarea value={observations} onChange={(e) => setObservations(e.target.value)} placeholder="Informações clínicas relevantes..." rows={2} />
                 </div>
              </CardContent>
            </Card>
          </div>

          {/* Right column: Search + selected */}
          <div className="space-y-4">
            {/* Manual / Avulso (sem SIGTAP) — destacado no topo */}
            <Card className="border-2 border-primary/40 bg-primary/5">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-primary uppercase tracking-wider flex items-center gap-2">
                  <Plus className="h-4 w-4" /> Procedimento avulso (sem SIGTAP)
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  Use para exames não catalogados — ex.: COLANGIO-RM, ANGIOTOMOGRAFIA específica, ressonâncias dedicadas. Código é opcional.
                </p>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-7">
                    <Label className="text-xs text-muted-foreground">Descrição do procedimento *</Label>
                    <Input
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder="Ex: COLANGIO-RESSONÂNCIA DE VIAS BILIARES"
                    />
                  </div>
                  <div className="col-span-3">
                    <Label className="text-xs text-muted-foreground">Código (opcional)</Label>
                    <Input
                      value={manualCode}
                      onChange={(e) => setManualCode(e.target.value)}
                      placeholder="—"
                      className="font-mono text-sm"
                    />
                  </div>
                  <div className="col-span-2">
                    <Label className="text-xs text-muted-foreground">Qtde</Label>
                    <Input
                      type="number"
                      min={1}
                      max={99}
                      value={manualQty}
                      onChange={(e) => setManualQty(parseInt(e.target.value) || 1)}
                      className="text-center"
                    />
                  </div>
                </div>
                <Button size="sm" className="w-full" onClick={addManualProcedure}>
                  <Plus className="h-4 w-4 mr-1" /> Adicionar procedimento avulso
                </Button>
              </CardContent>
            </Card>

            {/* Procedure search */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Catálogo de Procedimentos SIGTAP</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={searchProcedure}
                      onChange={(e) => setSearchProcedure(e.target.value)}
                      placeholder="Buscar por nome ou código..."
                      className="pl-8"
                    />
                  </div>
                  <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                    <SelectTrigger className="w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos</SelectItem>
                      <SelectItem value="TC">TC</SelectItem>
                      <SelectItem value="RM">RM</SelectItem>
                      <SelectItem value="DOPPLER">Doppler</SelectItem>
                      <SelectItem value="USG">USG</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="max-h-60 overflow-y-auto border rounded-lg divide-y">
                  {mergedProcedures.length === 0 && (
                    <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                      {sigtapQuery.isFetching ? "Buscando no catálogo SIGTAP..." : "Nenhum procedimento encontrado"}
                    </div>
                  )}
                  {mergedProcedures.map((proc) => {
                    const isSelected = selectedProcedures.some((p) => p.code === proc.code);
                    return (
                      <button
                        key={proc.code}
                        className={`w-full text-left px-3 py-2 text-sm hover:bg-accent/50 transition-colors flex items-center justify-between gap-2 ${isSelected ? "bg-primary/5 opacity-60" : ""}`}
                        onClick={() => addProcedure({ code: proc.code, name: proc.name })}
                        disabled={isSelected}
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-xs text-muted-foreground mr-2">{proc.code}</span>
                          <span className="text-foreground">{proc.name}</span>
                          {proc.valor && <span className="ml-2 font-mono text-xs text-muted-foreground">R$ {proc.valor}</span>}
                        </div>
                        <Badge variant="outline" className="shrink-0 text-xs">{proc.category}</Badge>
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>


            {/* Selected procedures */}
            <Card className={selectedProcedures.length > 0 ? "border-primary/30" : ""}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
                    Procedimentos Selecionados ({selectedProcedures.length}/6)
                  </CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                {selectedProcedures.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-6">
                    Use os botões de acesso rápido ou busque no catálogo acima
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedProcedures.map((proc, idx) => (
                      <div key={proc.code} className="flex items-center gap-2 p-2 rounded-lg border bg-card">
                        <Badge variant="secondary" className="shrink-0 font-mono text-xs">{idx === 0 ? "Principal" : `Sec. ${idx}`}</Badge>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-foreground truncate">{proc.name}</p>
                          <p className="text-xs font-mono text-muted-foreground">{proc.code}</p>
                        </div>
                        <Input
                          type="number"
                          min={1}
                          max={99}
                          value={proc.qty}
                          onChange={(e) => {
                            const qty = parseInt(e.target.value) || 1;
                            setSelectedProcedures((prev) => prev.map((p) => (p.code === proc.code ? { ...p, qty } : p)));
                          }}
                          className="w-14 text-center text-sm"
                        />
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => removeProcedure(proc.code)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Contrast & Sedation */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Requisitos do Exame</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <Label className="text-sm font-medium">Uso de contraste</Label>
                    <p className="text-xs text-muted-foreground">Marque se o procedimento exige meio de contraste</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{useContrast ? "SIM" : "NÃO"}</span>
                    <Switch checked={useContrast} onCheckedChange={setUseContrast} />
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <Label className="text-sm font-medium">Necessita sedação</Label>
                    <p className="text-xs text-muted-foreground">Marque se o paciente requer sedação para o exame</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{useSedation ? "SIM" : "NÃO"}</span>
                    <Switch checked={useSedation} onCheckedChange={setUseSedation} />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Doctor info */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Profissional Solicitante</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <Label className="text-xs text-muted-foreground">Nome do Profissional</Label>
                  <Input value={doctorName} onChange={(e) => setDoctorName(e.target.value)} className="bg-muted/30 font-medium" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs text-muted-foreground">CRM</Label>
                    <Input value={doctorCRM} onChange={(e) => setDoctorCRM(e.target.value)} className="bg-muted/30 font-mono" />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">CPF</Label>
                    <Input value={doctorCPF} onChange={(e) => setDoctorCPF(e.target.value)} onBlur={handleSaveDoctorCPF} placeholder="000.000.000-00" className="font-mono" />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">Data da Solicitação: <strong>{todayFormatted}</strong></p>
              </CardContent>
            </Card>

            <div className="flex gap-2">
              <Button
                className="flex-1 gap-2"
                onClick={() => selectedProcedures.length > 0 ? setApacValidationOpen(true) : handlePrint()}
              >
                <Send className="h-4 w-4" /> Validar e Solicitar
              </Button>
            </div>

            <PasswordConfirmDialog
              open={apacValidationOpen}
              onOpenChange={setApacValidationOpen}
              title="Validar e Solicitar — APAC"
              description="Exames de alta complexidade (TC, RM) requerem confirmação de identidade. Após confirmar, a solicitação será enviada automaticamente."
              actionLabel="Confirmar e Solicitar"
              onConfirmed={async () => {
                setApacValidationOpen(false);
                await handlePrint();
              }}
            />
          </div>
        </div>
      </div>

      {/* ── Print Layout ──────────────────────────────────────── */}
      <div ref={printRef} className="hidden print:block">
        <style>{`
          @media print {
            @page { size: A4 portrait; margin: 6mm 8mm; }
            html, body { height: 285mm; max-height: 285mm; overflow: hidden !important; margin: 0 !important; padding: 0 !important; }
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .print\\:block { display: block !important; }
            .print\\:hidden { display: none !important; }
            /* Lock total: nada quebra, nada estoura. Tudo numa única página A4. */
            .apac-doc {
              font-size: 7pt; line-height: 1.1;
              height: 285mm; max-height: 285mm; overflow: hidden;
              page-break-after: avoid !important;
              page-break-before: avoid !important;
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            }
            .apac-doc * {
              page-break-inside: avoid !important;
              page-break-after: avoid !important;
              page-break-before: avoid !important;
              break-inside: avoid !important;
            }
            .apac-doc table, .apac-doc tr, .apac-doc td, .apac-doc th {
              page-break-inside: avoid !important;
              page-break-after: avoid !important;
              break-inside: avoid !important;
            }
          }
          .apac-doc table { page-break-inside: avoid; }
          .apac-table { width: 100%; border-collapse: collapse; font-size: 6.6pt; table-layout: fixed; }
          .apac-table th, .apac-table td { border: 1px solid #000; padding: 1px 3px; text-align: left; vertical-align: top; overflow: hidden; word-wrap: break-word; }
          .apac-table th { background: #e5e7eb; font-weight: bold; font-size: 6.2pt; text-transform: uppercase; }
          .apac-section-title { background: #1e293b; color: white; font-weight: bold; font-size: 6.6pt; padding: 1px 5px; text-transform: uppercase; letter-spacing: 0.3px; }
          .apac-header { text-align: center; margin-bottom: 2px; }
          .apac-header h1 { font-size: 9pt; font-weight: bold; margin: 0; }
          .apac-header p { font-size: 6.2pt; margin: 0; color: #666; }
          .apac-field-label { font-size: 5.6pt; color: #555; display: block; line-height: 1.02; }
          .apac-field-value { font-size: 7.4pt; font-weight: 500; min-height: 9px; line-height: 1.12; }
          .apac-obs-value { font-size: 7pt; font-weight: 500; min-height: 30px; line-height: 1.18; white-space: pre-wrap; }
        `}</style>

        <div className="apac-doc" style={{ fontFamily: "'Arial', sans-serif", color: "#000" }}>
          {/* Header */}
          <div className="apac-header" style={{ borderBottom: "1.5px solid #000", paddingBottom: "2px", marginBottom: "4px" }}>
            <p style={{ fontSize: "6.5pt", margin: 0 }}>Sistema Único de Saúde — Ministério da Saúde</p>
            <h1 style={{ fontSize: "10pt", fontWeight: "bold", margin: "1px 0" }}>LAUDO PARA SOLICITAÇÃO / AUTORIZAÇÃO DE PROCEDIMENTO AMBULATORIAL</h1>
          </div>

          {/* Institution */}
          <table className="apac-table">
            <tbody>
              <tr><td colSpan={2} className="apac-section-title">IDENTIFICAÇÃO DO ESTABELECIMENTO DE SAÚDE (SOLICITANTE)</td></tr>
              <tr>
                <td style={{ width: "75%" }}>
                  <span className="apac-field-label">1 — NOME DO ESTABELECIMENTO DE SAÚDE SOLICITANTE</span>
                  <div className="apac-field-value">{INSTITUTION.name}</div>
                </td>
                <td>
                  <span className="apac-field-label">2 — CNES</span>
                  <div className="apac-field-value" style={{ fontFamily: "monospace", fontWeight: "bold", fontSize: "10pt" }}>{INSTITUTION.cnes}</div>
                </td>
              </tr>
            </tbody>
          </table>

          {/* Patient */}
          <table className="apac-table" style={{ marginTop: "3px" }}>
            <tbody>
              <tr><td colSpan={5} className="apac-section-title">IDENTIFICAÇÃO DO PACIENTE</td></tr>
              <tr>
                <td colSpan={3}>
                  <span className="apac-field-label">3 — NOME DO PACIENTE</span>
                  <div className="apac-field-value">{patientName.toUpperCase()}</div>
                </td>
                <td colSpan={2}>
                  <span className="apac-field-label">4 — Nº DO PRONTUÁRIO</span>
                  <div className="apac-field-value">{patientRecord}</div>
                </td>
              </tr>
              <tr>
                <td colSpan={2}>
                  <span className="apac-field-label">5 — CARTÃO NACIONAL DE SAÚDE</span>
                  <div className="apac-field-value">{patientCNS}</div>
                </td>
                <td>
                  <span className="apac-field-label">6 — DATA DE NASCIMENTO</span>
                  <div className="apac-field-value">{patientDOB ? format(new Date(patientDOB + "T12:00:00"), "dd/MM/yyyy") : ""}</div>
                </td>
                <td colSpan={2}>
                  <span className="apac-field-label">7 — SEXO</span>
                  <div className="apac-field-value">{patientSex === "M" ? "MASCULINO" : patientSex === "F" ? "FEMININO" : ""}</div>
                </td>
              </tr>
              <tr>
                <td colSpan={3}>
                  <span className="apac-field-label">8 — NOME DA MÃE OU RESPONSÁVEL</span>
                  <div className="apac-field-value">{patientMotherName.toUpperCase()}</div>
                </td>
                <td colSpan={2}>
                  <span className="apac-field-label">9 — TELEFONE DE CONTATO</span>
                  <div className="apac-field-value">{patientPhone}</div>
                </td>
              </tr>
              <tr>
                <td colSpan={2}>
                  <span className="apac-field-label">10 — ENDEREÇO (RUA, Nº, BAIRRO)</span>
                  <div className="apac-field-value">{patientAddress.toUpperCase()}</div>
                </td>
                <td>
                  <span className="apac-field-label">11 — MUNICÍPIO</span>
                  <div className="apac-field-value">{patientCity.toUpperCase()}</div>
                </td>
                <td>
                  <span className="apac-field-label">13 — UF</span>
                  <div className="apac-field-value">{patientUF}</div>
                </td>
                <td>
                  <span className="apac-field-label">14 — CEP</span>
                  <div className="apac-field-value"></div>
                </td>
              </tr>
            </tbody>
          </table>

          {/* Primary procedure */}
          <table className="apac-table" style={{ marginTop: "3px" }}>
            <tbody>
              <tr><td colSpan={3} className="apac-section-title">PROCEDIMENTO SOLICITADO</td></tr>
              <tr>
                <td style={{ width: "25%" }}>
                  <span className="apac-field-label">15 — CÓDIGO DO PROCEDIMENTO</span>
                  <div className="apac-field-value" style={{ fontFamily: "monospace" }}>{selectedProcedures[0]?.code || ""}</div>
                </td>
                <td style={{ width: "60%" }}>
                  <span className="apac-field-label">16 — NOME DO PROCEDIMENTO PRINCIPAL</span>
                  <div className="apac-field-value">{selectedProcedures[0]?.name || ""}</div>
                </td>
                <td>
                  <span className="apac-field-label">17 — QTDE</span>
                  <div className="apac-field-value" style={{ textAlign: "center" }}>{selectedProcedures[0]?.qty || ""}</div>
                </td>
              </tr>
            </tbody>
          </table>

          {/* Secondary procedures — só renderiza os preenchidos para economizar espaço */}
          {selectedProcedures.length > 1 && (
            <table className="apac-table" style={{ marginTop: "3px" }}>
              <tbody>
                <tr><td colSpan={3} className="apac-section-title">PROCEDIMENTO(S) SECUNDÁRIO(S)</td></tr>
                {selectedProcedures.slice(1).map((proc, i) => {
                  const fieldNum = 18 + i * 3;
                  return (
                    <tr key={proc.code}>
                      <td style={{ width: "22%" }}>
                        <span className="apac-field-label">{fieldNum} — CÓDIGO</span>
                        <div className="apac-field-value" style={{ fontFamily: "monospace" }}>{proc.code}</div>
                      </td>
                      <td style={{ width: "68%" }}>
                        <span className="apac-field-label">{fieldNum + 1} — NOME DO PROCEDIMENTO</span>
                        <div className="apac-field-value">{proc.name}</div>
                      </td>
                      <td>
                        <span className="apac-field-label">{fieldNum + 2} — QTDE</span>
                        <div className="apac-field-value" style={{ textAlign: "center" }}>{proc.qty}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {/* Justification */}
          <table className="apac-table" style={{ marginTop: "3px" }}>
            <tbody>
              <tr><td colSpan={4} className="apac-section-title">JUSTIFICATIVA DO(S) PROCEDIMENTO(S) SOLICITADO(S)</td></tr>
              <tr>
                <td>
                  <span className="apac-field-label">33 — DIAGNÓSTICO INICIAL</span>
                  <div className="apac-field-value">{diagnosis.toUpperCase()}</div>
                </td>
                <td>
                  <span className="apac-field-label">34 — CID-10 PRINCIPAL</span>
                  <div className="apac-field-value" style={{ fontFamily: "monospace" }}>{cidPrimary.split(" - ")[0].toUpperCase()}</div>
                </td>
                <td>
                  <span className="apac-field-label">35 — CID-10 SECUNDÁRIO</span>
                  <div className="apac-field-value" style={{ fontFamily: "monospace" }}>{cidSecondary.split(" - ")[0].toUpperCase()}</div>
                </td>
                <td>
                  <span className="apac-field-label">36 — CID-10 CAUSAS ASSOC.</span>
                  <div className="apac-field-value" style={{ fontFamily: "monospace" }}>{cidAssociated.split(" - ")[0].toUpperCase()}</div>
                </td>
              </tr>
              <tr>
                <td colSpan={2}>
                  <span className="apac-field-label">USO DE CONTRASTE</span>
                  <div className="apac-field-value" style={{ fontWeight: "bold" }}>
                    {useContrast ? "( X ) SIM     (   ) NÃO" : "(   ) SIM     ( X ) NÃO"}
                  </div>
                </td>
                <td colSpan={2}>
                  <span className="apac-field-label">NECESSITA SEDAÇÃO</span>
                  <div className="apac-field-value" style={{ fontWeight: "bold" }}>
                    {useSedation ? "( X ) SIM     (   ) NÃO" : "(   ) SIM     ( X ) NÃO"}
                  </div>
                </td>
              </tr>
              <tr>
                <td colSpan={4}>
                  <span className="apac-field-label">37 — OBSERVAÇÕES / JUSTIFICATIVA CLÍNICA DETALHADA</span>
                  <div className="apac-obs-value">{observations}</div>
                </td>
              </tr>
            </tbody>
          </table>

          {/* Solicitation */}
          <table className="apac-table" style={{ marginTop: "3px" }}>
            <tbody>
              <tr><td colSpan={4} className="apac-section-title">SOLICITAÇÃO</td></tr>
              <tr>
                <td style={{ width: "22%" }}>
                  <span className="apac-field-label">38 — NOME DO PROFISSIONAL SOLICITANTE</span>
                  <div className="apac-field-value">{doctorName.toUpperCase()}</div>
                </td>
                <td style={{ width: "14%" }}>
                  <span className="apac-field-label">39 — DATA DA SOLICITAÇÃO</span>
                  <div className="apac-field-value">{todayFormatted}</div>
                </td>
                <td colSpan={2} style={{ width: "64%" }}>
                  <span className="apac-field-label">42 — ASSINATURA E CARIMBO</span>
                  <div style={{ height: "36px" }}></div>
                </td>
              </tr>
              <tr>
                <td>
                  <span className="apac-field-label">40 — DOCUMENTO</span>
                  <div className="apac-field-value">(X) CPF &nbsp;&nbsp; ( ) CNS</div>
                </td>
                <td colSpan={3}>
                  <span className="apac-field-label">41 — Nº DOCUMENTO DO PROFISSIONAL SOLICITANTE</span>
                  <div className="apac-field-value" style={{ fontFamily: "monospace" }}>{doctorCPF} {doctorCRM ? `| CRM: ${doctorCRM}` : ""}</div>
                </td>
              </tr>
            </tbody>
          </table>

          {/* Authorization (blank) */}
          <table className="apac-table" style={{ marginTop: "3px" }}>
            <tbody>
              <tr><td colSpan={4} className="apac-section-title">AUTORIZAÇÃO (PREENCHIMENTO PELO AUTORIZADOR)</td></tr>
              <tr>
                <td colSpan={2}>
                  <span className="apac-field-label">43 — NOME DO PROFISSIONAL AUTORIZADOR</span>
                  <div style={{ height: "12px" }}></div>
                </td>
                <td>
                  <span className="apac-field-label">44 — CÓD. ÓRGÃO EMISSOR</span>
                  <div style={{ height: "12px" }}></div>
                </td>
                <td>
                  <span className="apac-field-label">49 — Nº DA AUTORIZAÇÃO APAC</span>
                  <div style={{ height: "12px" }}></div>
                </td>
              </tr>
              <tr>
                <td>
                  <span className="apac-field-label">45 — DOCUMENTO</span>
                  <div className="apac-field-value">( ) CPF &nbsp;&nbsp; ( ) CNS</div>
                </td>
                <td>
                  <span className="apac-field-label">46 — Nº DOCUMENTO</span>
                  <div style={{ height: "12px" }}></div>
                </td>
                <td>
                  <span className="apac-field-label">47 — DATA DA AUTORIZAÇÃO</span>
                  <div style={{ height: "12px" }}></div>
                </td>
                <td>
                  <span className="apac-field-label">48 — ASSINATURA E CARIMBO</span>
                  <div style={{ height: "22px" }}></div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
};

export default RequisicaoImagensPage;
