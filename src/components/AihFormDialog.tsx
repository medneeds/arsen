import { useState, useEffect, useMemo } from "react";
import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useHospital } from "@/contexts/HospitalContext";
import { asUuidOrNull } from "@/lib/utils";
import { registrarSolicitacao } from "@/lib/registrarSolicitacao";
import { montarSnapshotAih, lerSnapshotAih, type AihFormulario } from "@/lib/aihSnapshot";
import { AIH_ESTABELECIMENTO, printAihLaudo } from "@/lib/aihLaudoHtml";
import { extrairDaEvolucao, htmlParaTexto, type Soap } from "@/lib/evolucaoFontes";
import { normalizeDiagnosisText, parseDiagnosesText } from "@/lib/diagnosesText";
import { useSigtapSearch } from "@/hooks/useSigtapSearch";
import { PostValidationPrintDialog } from "@/components/PostValidationPrintDialog";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  FileText, Printer, Send, RotateCcw, Loader2, ClipboardList, Search,
} from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";

const AIH_INSTITUTION = AIH_ESTABELECIMENTO;

// Common internment procedure codes (SIGTAP)
// Reserva local; a busca principal e no catalogo SIGTAP do banco (useSigtapSearch).
// Reserva local se o catalogo SIGTAP do banco nao responder.
// Codigos e nomes CONFERIDOS contra o SIGTAP competencia 202609 (tabela
// sigtap_procedimentos, 11/12/2026), grafados exatamente como no SIGTAP.
// A lista anterior tinha codigos de outra competencia ou inexistentes e varios
// apontavam para o procedimento ERRADO (ex.: "pneumonia" com o codigo de IAM,
// "TC torax" com o de TC abdome superior) — risco de glosa e de laudo errado.
// Itens sem equivalente direto no SIGTAP (sepse, ITU, IRA, celulite, erisipela,
// epilepsia, abdome agudo) sairam da lista: a escolha do codigo nesses casos e
// decisao do medico/faturamento e continua possivel pela busca no catalogo.
const AIH_PROCEDURES: { code: string; name: string; busca?: string }[] = [
  { code: "02.11.02.001-0", name: "CATETERISMO CARDIACO", busca: "cineangiocoronariografia coronariografia cat hemodinamica" },
  { code: "03.03.14.015-1", name: "TRATAMENTO DE PNEUMONIAS OU INFLUENZA (GRIPE)", busca: "pneumonia gripe influenza pnm" },
  { code: "03.03.04.014-9", name: "TRATAMENTO DE ACIDENTE VASCULAR CEREBRAL - AVC (ISQUEMICO OU HEMORRAGICO AGUDO)", busca: "avc avci avch derrame" },
  { code: "03.03.06.021-2", name: "TRATAMENTO DE INSUFICIENCIA CARDIACA", busca: "icc ic insuficiencia cardiaca" },
  { code: "03.03.06.019-0", name: "TRATAMENTO DE INFARTO AGUDO DO MIOCÁRDIO", busca: "iam infarto" },
  { code: "03.03.06.028-0", name: "TRATAMENTO DE SINDROME CORONARIANA AGUDA", busca: "sca angina instavel coronariana" },
  { code: "03.03.06.010-7", name: "TRATAMENTO DE CRISE HIPERTENSIVA", busca: "crise hipertensiva has emergencia hipertensiva" },
  { code: "03.03.06.013-1", name: "TRATAMENTO DE EDEMA AGUDO DE PULMÃO", busca: "eap edema agudo" },
  { code: "03.03.06.014-0", name: "TRATAMENTO DE EMBOLIA PULMONAR", busca: "tep embolia tromboembolismo" },
  { code: "03.03.03.003-8", name: "TRATAMENTO DE DIABETES MELLITUS", busca: "dm diabetes cetoacidose" },
  { code: "03.03.14.004-6", name: "TRATAMENTO DAS DOENCAS CRONICAS DAS VIAS AEREAS INFERIORES", busca: "dpoc asma" },
  { code: "04.07.02.003-9", name: "APENDICECTOMIA", busca: "apendicite" },
  { code: "04.07.03.002-6", name: "COLECISTECTOMIA", busca: "colecistite vesicula" },
  { code: "04.07.03.003-4", name: "COLECISTECTOMIA VIDEOLAPAROSCÓPICA", busca: "colecistite vesicula video" },
  { code: "04.07.04.010-2", name: "HERNIOPLASTIA INGUINAL / CRURAL (UNILATERAL)", busca: "hernia herniorrafia inguinal" },
  { code: "04.07.04.016-1", name: "LAPAROTOMIA EXPLORADORA", busca: "lapa abdome agudo" },
  { code: "04.04.01.037-7", name: "TRAQUEOSTOMIA", busca: "tqt traqueo" },
  { code: "04.12.04.016-6", name: "TORACOSTOMIA COM DRENAGEM PLEURAL FECHADA", busca: "dreno de torax drenagem toracica" },
  { code: "04.08.05.048-9", name: "TRATAMENTO CIRURGICO DE FRATURA / LESAO FISARIA PROXIMAL (COLO) DO FEMUR (SINTESE)", busca: "fratura femur colo" },
  { code: "04.08.05.057-8", name: "TRATAMENTO CIRÚRGICO DE FRATURA DO TORNOZELO UNIMALEOLAR", busca: "fratura tornozelo" },
  { code: "04.08.05.049-7", name: "TRATAMENTO CIRÚRGICO DE FRATURA BIMALEOLAR / TRIMALEOLAR / DA FRATURA-LUXAÇÃO DO TORNOZELO", busca: "fratura tornozelo bimaleolar trimaleolar" },
];

interface AihFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientId: string;
  patientName: string;
  /** 'internacao' (padrão) | 'regulacao' — distingue o contexto do laudo */
  origin?: "internacao" | "regulacao";
  regulacaoType?: "transferencia" | "vaga" | "externo";
  /**
   * 2a via pelo historico (C1a/ARS-05): dados gravados no snapshot da AIH. Com
   * ele, o laudo abre com o que FOI enviado (sem recarregar do banco) e sem o
   * botao de enviar — reimprimir nao cria outra solicitacao.
   */
  reprintSnapshot?: unknown;
  /** Chamado depois de registrar a solicitacao de regulacao (a pagina recarrega o historico). */
  onSaved?: () => void;
}

export function AihFormDialog({ open, onOpenChange, patientId, patientName, origin = "internacao", regulacaoType, reprintSnapshot, onSaved }: AihFormDialogProps) {
  const modoSegundaVia = reprintSnapshot != null;
  const segundaVia = useMemo(() => (reprintSnapshot != null ? lerSnapshotAih(reprintSnapshot) : null), [reprintSnapshot]);
  const { user } = useAuth();
  const { currentHospital, currentState } = useHospital();

  // Doctor
  const [doctorName, setDoctorName] = useState("");
  const [doctorCRM, setDoctorCRM] = useState("");
  const [doctorCPF, setDoctorCPF] = useState("");
  const [doctorDocType, setDoctorDocType] = useState<"CPF" | "CNS">("CPF");

  // Patient
  const [aihPatientName, setAihPatientName] = useState(patientName);
  const [patientRecord, setPatientRecord] = useState("");
  const [patientCNS, setPatientCNS] = useState("");
  const [patientCPF, setPatientCPF] = useState("");
  const [patientDOB, setPatientDOB] = useState("");
  const [patientSex, setPatientSex] = useState("");
  const [patientMotherName, setPatientMotherName] = useState("");
  const [patientPhone, setPatientPhone] = useState("");
  const [patientAddress, setPatientAddress] = useState("");
  const [patientCity, setPatientCity] = useState("São Luís");
  const [patientUF, setPatientUF] = useState("MA");
  const [patientCEP, setPatientCEP] = useState("");

  // Justification
  const [signsSymptoms, setSignsSymptoms] = useState("");
  const [conditions, setConditions] = useState("");
  const [examResults, setExamResults] = useState("");
  const [diagnosisInitial, setDiagnosisInitial] = useState("");
  const [cidPrimary, setCidPrimary] = useState("");
  const [cidSecondary, setCidSecondary] = useState("");
  const [cidAssociated, setCidAssociated] = useState("");

  // Procedure
  const [procedureDescription, setProcedureDescription] = useState("");
  const [procedureCode, setProcedureCode] = useState("");
  const [clinica, setClinica] = useState("");
  const [caraterInternacao, setCaraterInternacao] = useState<"eletiva" | "urgencia">("urgencia");
  const [searchProcedure, setSearchProcedure] = useState("");

  // External causes
  const [showExternalCauses, setShowExternalCauses] = useState(false);
  const [acidenteTransito, setAcidenteTransito] = useState(false);
  const [acidenteTrabalhoTipico, setAcidenteTrabalhoTipico] = useState(false);
  const [acidenteTrabalhoTrajeto, setAcidenteTrabalhoTrajeto] = useState(false);
  const [cnpjSeguradora, setCnpjSeguradora] = useState("");
  const [cnpjEmpresa, setCnpjEmpresa] = useState("");

  // Social Security
  const [vinculoPrevidencia, setVinculoPrevidencia] = useState("");

  // Textos para os botoes "puxar de" (admissao / evolucao / exames)
  const [fonteAdmissao, setFonteAdmissao] = useState("");
  const [fonteEvolucao, setFonteEvolucao] = useState("");
  const [fonteExames, setFonteExames] = useState("");

  // Loading
  const [loadingPatient, setLoadingPatient] = useState(false);

  const todayFormatted = format(new Date(), "dd/MM/yyyy");

  // Auto-load patient data + doctor profile
  useEffect(() => {
    if (!open) return;
    if (reprintSnapshot != null) {
      // 2a via: o documento emitido, nao o cadastro de hoje.
      const { form } = segundaVia ?? lerSnapshotAih(reprintSnapshot);
      setDoctorName(form.doctorName); setDoctorCRM(form.doctorCRM); setDoctorCPF(form.doctorCPF);
      setDoctorDocType(form.doctorDocType as "CPF" | "CNS");
      setAihPatientName(form.aihPatientName || patientName); setPatientRecord(form.patientRecord);
      setPatientCNS(form.patientCNS); setPatientCPF(form.patientCPF); setPatientDOB(form.patientDOB); setPatientSex(form.patientSex);
      setPatientMotherName(form.patientMotherName); setPatientPhone(form.patientPhone);
      setPatientAddress(form.patientAddress); setPatientCity(form.patientCity); setPatientUF(form.patientUF);
      setPatientCEP(form.patientCEP); setSignsSymptoms(form.signsSymptoms); setConditions(form.conditions);
      setExamResults(form.examResults); setDiagnosisInitial(form.diagnosisInitial); setCidPrimary(form.cidPrimary);
      setCidSecondary(form.cidSecondary); setCidAssociated(form.cidAssociated);
      setProcedureDescription(form.procedureDescription); setProcedureCode(form.procedureCode);
      setClinica(form.clinica); setCaraterInternacao(form.caraterInternacao as "eletiva" | "urgencia");
      setShowExternalCauses(form.showExternalCauses); setAcidenteTransito(form.acidenteTransito);
      setAcidenteTrabalhoTipico(form.acidenteTrabalhoTipico); setAcidenteTrabalhoTrajeto(form.acidenteTrabalhoTrajeto);
      setCnpjSeguradora(form.cnpjSeguradora); setCnpjEmpresa(form.cnpjEmpresa); setVinculoPrevidencia(form.vinculoPrevidencia);
      return;
    }
    setAihPatientName(patientName);
    loadPatientData();
    loadDoctorProfile();
  }, [open, patientId, patientName, reprintSnapshot]);

  const loadDoctorProfile = async () => {
    if (!user) return;
    // MIGRAÇÃO: profiles → profissionais. full_name→nome, crm→numero_conselho.
    const { data } = await supabase
      .from("profissionais")
      .select("nome, numero_conselho")
      .eq("user_id", user.id)
      .maybeSingle();
    if (data) {
      setDoctorName(data.nome || "");
      setDoctorCRM(data.numero_conselho || "");
    }
  };

  const loadPatientData = async () => {
    setLoadingPatient(true);
    try {
      // Evolucoes recentes: CID, hipoteses diagnosticas, exames e textos para os
      // botoes "puxar de". Cada campo vem da evolucao mais recente que o tenha
      // (MESMA regra do cabecalho clinico e do impresso do round). O diagnostico
      // (campo 20) sai das HIPOTESES DIAGNOSTICAS — nunca da historia/queixa.
      let hipoteses: string[] = [];
      try {
        const { data: evs } = await supabase
          .from("evolucoes")
          .select("soap, data_hora")
          .eq("internacao_id", patientId)
          .order("data_hora", { ascending: false })
          .limit(12);
        const soaps = ((evs ?? []) as { soap?: Soap | null }[]).map((r) => r.soap).filter((x): x is Soap => !!x && typeof x === "object");
        const ev = extrairDaEvolucao(soaps);
        if (ev.cidPrincipal) setCidPrimary(ev.cidPrincipal);
        if (ev.cidSecundario) setCidSecondary(ev.cidSecundario);
        hipoteses = ev.hipoteses;
        setFonteEvolucao(ev.quadroEvolucao);
        setFonteExames(ev.exames);
        setFonteAdmissao(ev.quadroAdmissao);
      } catch { /* best-effort: campos seguem manuais */ }

      // Reserva do diagnostico e texto da admissao: a internacao.
      try {
        const { data: int } = await supabase
          .from("internacoes")
          .select("hipotese_diagnostica, historia_clinica, queixa_principal")
          .eq("id", patientId)
          .maybeSingle();
        const i = (int ?? {}) as { hipotese_diagnostica?: string | null; historia_clinica?: string | null; queixa_principal?: string | null };
        const diag = hipoteses.length ? hipoteses : parseDiagnosesText(normalizeDiagnosisText(i.hipotese_diagnostica ?? ""));
        setDiagnosisInitial(diag.join("; "));
        const adm = htmlParaTexto(i.historia_clinica) || htmlParaTexto(i.queixa_principal);
        if (adm) setFonteAdmissao(adm);
      } catch { /* idem */ }

      // MIGRAÇÃO: patients + patient_registry → internacoes + paciente:pacientes.
      // patientId é o id da internação; os dados de cadastro vêm de pacientes.
      const { data } = await supabase
        .from("internacoes")
        .select("paciente:pacientes(prontuario, cns, cpf, data_nascimento, sexo, nome_mae, telefone, endereco)")
        .eq("id", patientId)
        .maybeSingle();
      const pac = (data as any)?.paciente;
      if (pac) {
        setPatientCNS(pac.cns || "");
        setPatientCPF(pac.cpf || "");
        setPatientDOB(pac.data_nascimento || "");
        setPatientSex(pac.sexo || "");
        setPatientMotherName(pac.nome_mae || "");
        setPatientPhone(pac.telefone || "");
        setPatientAddress(pac.endereco || "");
        setPatientRecord(pac.prontuario || "");
        // MIGRAÇÃO: pacientes não guarda cidade — mantém default "São Luís".
        return;
      }

      // Fallback: pre_admissoes por nome. DEGRADADOS: sex, mother_name, phone,
      // address, city, medical_record (sem colunas em pre_admissoes).
      const { data: preAdm } = await supabase
        .from("pre_admissoes")
        .select("cns, data_nascimento")
        .ilike("nome_paciente", `%${patientName}%`)
        .order("data_hora", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (preAdm) {
        setPatientCNS((preAdm as any).cns || "");
        setPatientDOB((preAdm as any).data_nascimento || "");
      }
    } catch (err) {
      console.error("Error loading patient data:", err);
    } finally {
      setLoadingPatient(false);
    }
  };

  // Acrescenta ao que ja foi escrito (nunca apaga; nao repete).
  const anexar = (atual: string, novo: string) => {
    const a = atual.trim(); const n = novo.trim();
    if (!n || a.includes(n)) return atual;
    return a ? `${a}\n${n}` : n;
  };

  const importAdmission = () => {
    if (!fonteAdmissao) { toast.error("Sem história admissional registrada"); return; }
    setSignsSymptoms((prev) => anexar(prev, fonteAdmissao));
    toast.success("História admissional copiada para o campo 17");
  };

  const importEvolution = () => {
    if (!fonteEvolucao && !fonteExames) { toast.error("Sem evolução registrada para copiar"); return; }
    if (fonteEvolucao) setSignsSymptoms((prev) => anexar(prev, fonteEvolucao));
    if (fonteExames) setExamResults((prev) => anexar(prev, fonteExames));
    toast.success("Evolução copiada (campos 17 e 19)");
  };

  const selectProcedure = (proc: { code: string; name: string }) => {
    setProcedureCode(proc.code);
    setProcedureDescription(proc.name);
    setSearchProcedure("");
    toast.success("Procedimento selecionado");
  };

  // Catalogo SIGTAP do banco (autoritativo); a lista local e so reserva se o
  // catalogo nao responder. Antes so havia a lista local de 20 itens.
  const sigtap = useSigtapSearch(searchProcedure);
  const filteredProcedures = useMemo(() => {
    if (sigtap.data.length > 0) return sigtap.data.map((r) => ({ code: r.codigo_formatado || r.codigo, name: r.nome }));
    const q = searchProcedure.toLowerCase();
    return AIH_PROCEDURES.filter(
      (p) => searchProcedure.length >= 2 && (
        p.name.toLowerCase().includes(q) || p.code.includes(searchProcedure) || (p.busca ?? "").includes(q)
      )
    );
  }, [sigtap.data, searchProcedure]);

  const resetForm = () => {
    setAihPatientName(patientName);
    setSignsSymptoms(""); setConditions(""); setExamResults("");
    setDiagnosisInitial(""); setCidPrimary(""); setCidSecondary(""); setCidAssociated("");
    setProcedureDescription(""); setProcedureCode(""); setClinica("");
    setShowExternalCauses(false); setVinculoPrevidencia("");
    toast.info("Formulário limpo");
  };

  // Registra a solicitação de regulação no histórico do paciente.
  // Só para origin="regulacao" — internação tem outro fluxo.
  //
  // ANTES era "rastro" e falhava em silêncio (só console.error). O resultado
  // prático era um histórico furado sem ninguém saber que estava furado.
  // Agora BLOQUEIA: solicitação que não gravou não aconteceu, e a impressão
  // não pode sugerir o contrário.
  const registrarRegulacao = async (): Promise<boolean> => {
    if (origin !== "regulacao") return true; // fora deste fluxo, nada a registrar
    const validPid = asUuidOrNull(patientId);
    if (!validPid || !user?.id || !currentHospital?.id || !currentState?.id) {
      toast.error("Não foi possível registrar a solicitação", {
        description: "Paciente sem vínculo válido ou sessão incompleta.",
      });
      return false;
    }
    const tipoLabel = regulacaoType === "transferencia" ? "Transferência"
      : regulacaoType === "vaga" ? "Vaga de maior complexidade"
      : regulacaoType === "externo" ? "Procedimento/Exame externo"
      : "Regulação";
    const requesterName = (() => {
      const nm = (doctorName || "").trim() || user.email?.split("@")[0] || "Médico";
      const crm = (doctorCRM || "").trim();
      return crm ? `${nm} — CRM ${crm}` : nm;
    })();
    const procLabel = procedureDescription
      ? (procedureCode ? `${procedureDescription} (${procedureCode})` : procedureDescription)
      : tipoLabel;
    try {
      await registrarSolicitacao({
        category: "regulacao", // taxonomia preservada — lida por useNirMetrics e pelos filtros
        patientId: validPid,
        patientName: aihPatientName,
        items: [{ name: `${tipoLabel} — ${procLabel}` }],
        clinicalIndication: diagnosisInitial,
        priority: caraterInternacao === "urgencia" ? "urgente" : "rotina",
        notes: `[REGULAÇÃO — ${tipoLabel}] AIH gerada`,
        requestedBy: user.id,
        requestedByName: requesterName,
        hospitalUnitId: currentHospital.id,
        stateId: currentState.id,
        /*
          Snapshot do Laudo AIH. Faltava: a AIH gravava a solicitacao desde a
          fase 2, mas SEM documentPayload — ou seja, entrava no historico como
          rastro, nao como documento reemitivel.

          `version: 1` importa aqui mais que nos outros: este formulario tem 33
          campos e vai mudar. Sem a versao, acrescentar um campo depois
          quebraria a reimpressao de tudo que ja foi gravado.
        */
        // v2 (C1a/ARS-05): o formulario INTEIRO, para a 2a via sair igual.
        documentPayload: montarSnapshotAih({
          doctorName, doctorCRM, doctorCPF, doctorDocType,
          aihPatientName, patientRecord, patientCNS, patientCPF, patientDOB, patientSex, patientMotherName,
          patientPhone, patientAddress, patientCity, patientUF, patientCEP,
          signsSymptoms, conditions, examResults, diagnosisInitial, cidPrimary, cidSecondary, cidAssociated,
          procedureDescription, procedureCode, clinica, caraterInternacao,
          cnpjSeguradora, cnpjEmpresa, vinculoPrevidencia,
          showExternalCauses, acidenteTransito, acidenteTrabalhoTipico, acidenteTrabalhoTrajeto,
        }, { tipoLabel, procLabel, requesterName, regulacaoType: regulacaoType ?? null, emitidoEm: new Date().toISOString() }),
      });
      onSaved?.();
      return true;
    } catch (err) {
      toast.error("Não foi possível registrar a solicitação", {
        description: err instanceof Error ? err.message : "Erro desconhecido. A AIH não foi impressa.",
      });
      return false;
    }
  };

  // Solicitacao enviada, aguardando a etapa de impressao.
  const [enviado, setEnviado] = useState(false);
  // Ja enviada nesta abertura: o botao vira "Imprimir 2a via" (nao reenvia).
  const [jaEnviado, setJaEnviado] = useState(false);
  useEffect(() => { if (!open) { setEnviado(false); setJaEnviado(false); } }, [open]);

  const formularioAtual = (): AihFormulario => ({
    doctorName, doctorCRM, doctorCPF, doctorDocType,
    aihPatientName, patientRecord, patientCNS, patientCPF, patientDOB, patientSex, patientMotherName,
    patientPhone, patientAddress, patientCity, patientUF, patientCEP,
    signsSymptoms, conditions, examResults, diagnosisInitial, cidPrimary, cidSecondary, cidAssociated,
    procedureDescription, procedureCode, clinica, caraterInternacao,
    cnpjSeguradora, cnpjEmpresa, vinculoPrevidencia,
    showExternalCauses, acidenteTransito, acidenteTrabalhoTipico, acidenteTrabalhoTrajeto,
  });

  // Impressao em janela propria (padrao APAC): so o laudo vai para o papel.
  const imprimir = (viaSegunda: boolean) => {
    const emitido = segundaVia?.meta.emitidoEm;
    const ok = printAihLaudo(formularioAtual(), {
      patientCPF,
      dataSolicitacao: modoSegundaVia && emitido ? format(new Date(emitido), "dd/MM/yyyy") : todayFormatted,
      segundaVia: viaSegunda,
    });
    if (!ok) toast.error("O navegador bloqueou a janela de impressão", { description: "Permita pop-ups para este site e tente de novo." });
  };

  const handlePrint = async () => {
    if (!aihPatientName.trim()) { toast.error("Informe o nome do paciente"); return; }
    // Sem codigo SIGTAP a AIH sai assim mesmo (campo 25 em branco) — nao bloqueia.
    if (!procedureCode.trim()) toast.warning("Sem código do procedimento", { description: "A AIH sai com o campo 25 em branco." });
    // Grava PRIMEIRO. Se falhar, nada é impresso — imprimir uma AIH que não
    // ficou registrada produz papel sem contrapartida no sistema.
    const ok = await registrarRegulacao();
    if (!ok) return;

    /*
      O ato terminou: a requisicao foi ENVIADA. A impressao vira passo
      seguinte, como no APAC (099335cb) e na validacao de evolucao e
      prescricao.

      O laudo sai em JANELA PROPRIA (printAihLaudo, padrao APAC). Antes saia
      por window.print() da pagina inteira e o que estava atras do dialogo ia
      junto para o papel, partindo a AIH em duas folhas.
    */
    setEnviado(true);
    setJaEnviado(true);
  };


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] p-0 print:hidden">
        <DialogHeader className="px-6 pt-6 pb-2">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <FileText className="h-5 w-5 text-primary" />
{origin === "regulacao"
                ? (regulacaoType === "transferencia" ? "AIH — Solicitação de Transferência"
                  : regulacaoType === "vaga" ? "AIH — Vaga de Maior Complexidade"
                  : regulacaoType === "externo" ? "AIH — Procedimento/Exame Externo"
                  : "AIH — Regulação")
                : "Laudo para Solicitação de AIH"}
            {modoSegundaVia && " — 2ª via"}
          </DialogTitle>
          <DialogDescription>
            Autorização de Internação Hospitalar — {aihPatientName}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[calc(90vh-120px)] px-6 pb-6">
          {loadingPatient && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground mb-3">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando dados do paciente...
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* LEFT COLUMN */}
            <div className="space-y-4">
              {/* Estabelecimento */}
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Estabelecimento de Saúde</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  <div className="flex gap-3">
                    <div className="flex-1"><Label className="text-xs text-muted-foreground">Solicitante</Label><Input value={AIH_INSTITUTION.solicitante} readOnly className="bg-muted/50 font-medium text-xs" /></div>
                    <div className="w-24"><Label className="text-xs text-muted-foreground">CNES</Label><Input value={AIH_INSTITUTION.cnesSolicitante} readOnly className="bg-muted/50 font-mono font-semibold text-xs text-center" /></div>
                  </div>
                  <div className="flex gap-3">
                    <div className="flex-1"><Label className="text-xs text-muted-foreground">Executante</Label><Input value={AIH_INSTITUTION.executante} readOnly className="bg-muted/50 font-medium text-xs" /></div>
                    <div className="w-24"><Label className="text-xs text-muted-foreground">CNES</Label><Input value={AIH_INSTITUTION.cnesExecutante} readOnly className="bg-muted/50 font-mono font-semibold text-xs text-center" /></div>
                  </div>
                </CardContent>
              </Card>

              {/* Paciente */}
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Identificação do Paciente</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2"><Label className="text-xs text-muted-foreground">Nome do Paciente *</Label><Input value={aihPatientName} onChange={(e) => setAihPatientName(e.target.value)} className="text-xs" /></div>
                    <div><Label className="text-xs text-muted-foreground">Nº Prontuário</Label><Input value={patientRecord} onChange={(e) => setPatientRecord(e.target.value)} className="text-xs" /></div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label className="text-xs text-muted-foreground">CNS</Label><Input value={patientCNS} onChange={(e) => setPatientCNS(e.target.value)} className="text-xs" /></div>
                    <div><Label className="text-xs text-muted-foreground">CPF</Label><Input value={patientCPF} onChange={(e) => setPatientCPF(e.target.value)} className="text-xs" /></div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label className="text-xs text-muted-foreground">Data Nasc.</Label><Input type="date" value={patientDOB} onChange={(e) => setPatientDOB(e.target.value)} className="text-xs" /></div>
                    <div><Label className="text-xs text-muted-foreground">Sexo</Label>
                      <Select value={patientSex} onValueChange={setPatientSex}><SelectTrigger className="text-xs"><SelectValue placeholder="—" /></SelectTrigger><SelectContent><SelectItem value="M">Masculino</SelectItem><SelectItem value="F">Feminino</SelectItem></SelectContent></Select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label className="text-xs text-muted-foreground">Nome da Mãe</Label><Input value={patientMotherName} onChange={(e) => setPatientMotherName(e.target.value)} className="text-xs" /></div>
                    <div><Label className="text-xs text-muted-foreground">Telefone</Label><Input value={patientPhone} onChange={(e) => setPatientPhone(e.target.value)} className="text-xs" /></div>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    <div className="col-span-2"><Label className="text-xs text-muted-foreground">Endereço</Label><Input value={patientAddress} onChange={(e) => setPatientAddress(e.target.value)} className="text-xs" /></div>
                    <div><Label className="text-xs text-muted-foreground">Município</Label><Input value={patientCity} onChange={(e) => setPatientCity(e.target.value)} className="text-xs" /></div>
                    <div className="grid grid-cols-2 gap-1">
                      <div><Label className="text-xs text-muted-foreground">UF</Label><Input value={patientUF} onChange={(e) => setPatientUF(e.target.value)} maxLength={2} className="text-xs" /></div>
                      <div><Label className="text-xs text-muted-foreground">CEP</Label><Input value={patientCEP} onChange={(e) => setPatientCEP(e.target.value)} className="text-xs" /></div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Justificativa */}
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Justificativa da Internação</CardTitle>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" className="h-6 text-xs px-2 gap-1" onClick={importAdmission} disabled={!fonteAdmissao}
                        title="Copia a história admissional para o campo 17">
                        <FileText className="h-3 w-3" /> Admissão
                      </Button>
                      <Button variant="outline" size="sm" className="h-6 text-xs px-2 gap-1" onClick={importEvolution} disabled={!fonteEvolucao && !fonteExames}
                        title="Copia a última evolução para o campo 17 e os exames dela para o campo 19">
                        <ClipboardList className="h-3 w-3" /> Evolução
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  <div><Label className="text-xs text-muted-foreground">17 — Principais Sinais e Sintomas Clínicos</Label><Textarea value={signsSymptoms} onChange={(e) => setSignsSymptoms(e.target.value)} rows={3} className="text-xs" placeholder="Descreva sinais e sintomas..." /></div>
                  <div><Label className="text-xs text-muted-foreground">18 — Condições que Justificam a Internação</Label><Textarea value={conditions} onChange={(e) => setConditions(e.target.value)} rows={3} className="text-xs" placeholder="Justifique a necessidade de internação..." /></div>
                  <div><Label className="text-xs text-muted-foreground">19 — Principais Resultados de Provas Diagnósticas</Label><Textarea value={examResults} onChange={(e) => setExamResults(e.target.value)} rows={3} className="text-xs" placeholder="Resultados de exames realizados..." />
                    <Button type="button" variant="ghost" size="sm" className="mt-1 h-6 px-2 text-xs" disabled={!fonteExames}
                      onClick={() => { setExamResults((prev) => anexar(prev, fonteExames)); toast.success("Exames da evolução copiados"); }}>
                      + Exames da evolução
                    </Button></div>
                  <div><Label className="text-xs text-muted-foreground">20 — Diagnóstico Inicial (hipóteses diagnósticas da evolução)</Label><Input value={diagnosisInitial} onChange={(e) => setDiagnosisInitial(e.target.value)} className="text-xs" /></div>
                  <div className="grid grid-cols-3 gap-2">
                    <div><Label className="text-xs text-muted-foreground">21 — CID-10 Principal</Label><Input value={cidPrimary} onChange={(e) => setCidPrimary(e.target.value)} className="font-mono text-xs" placeholder="Ex: J18.9" /></div>
                    <div><Label className="text-xs text-muted-foreground">22 — CID-10 Secundário</Label><Input value={cidSecondary} onChange={(e) => setCidSecondary(e.target.value)} className="font-mono text-xs" /></div>
                    <div><Label className="text-xs text-muted-foreground">23 — CID-10 Causas Assoc.</Label><Input value={cidAssociated} onChange={(e) => setCidAssociated(e.target.value)} className="font-mono text-xs" /></div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* RIGHT COLUMN */}
            <div className="space-y-4">
              {/* Procedimento */}
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Procedimento Solicitado</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                    <Input value={searchProcedure} onChange={(e) => setSearchProcedure(e.target.value)} placeholder="Buscar procedimento por nome ou código..." className="pl-8 text-xs" />
                  </div>
                  {filteredProcedures.length > 0 && (
                    <div className="max-h-40 overflow-y-auto border rounded-lg divide-y">
                      {filteredProcedures.map((proc) => (
                        <button key={proc.code} className="w-full text-left px-3 py-2 text-xs hover:bg-accent/50 transition-colors" onClick={() => selectProcedure(proc)}>
                          <span className="font-mono text-muted-foreground mr-2">{proc.code}</span>
                          <span>{proc.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div><Label className="text-xs text-muted-foreground">24 — Descrição do Procedimento</Label><Input value={procedureDescription} onChange={(e) => setProcedureDescription(e.target.value)} className="text-xs font-medium" /></div>
                  <div><Label className="text-xs text-muted-foreground">25 — Código do Procedimento</Label><Input value={procedureCode} onChange={(e) => setProcedureCode(e.target.value)} className="font-mono text-xs" /></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label className="text-xs text-muted-foreground">26 — Clínica</Label><Input value={clinica} onChange={(e) => setClinica(e.target.value)} placeholder="Ex: Clínica Médica" className="text-xs" /></div>
                    <div><Label className="text-xs text-muted-foreground">27 — Caráter da Internação</Label>
                      <Select value={caraterInternacao} onValueChange={(v) => setCaraterInternacao(v as any)}>
                        <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="eletiva">Eletiva</SelectItem>
                          <SelectItem value="urgencia">Urgência</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Profissional */}
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Profissional Solicitante</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  <div><Label className="text-xs text-muted-foreground">30 — Nome do Profissional</Label><Input value={doctorName} onChange={(e) => setDoctorName(e.target.value)} className="bg-muted/30 font-medium text-xs" /></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label className="text-xs text-muted-foreground">CRM</Label><Input value={doctorCRM} onChange={(e) => setDoctorCRM(e.target.value)} className="bg-muted/30 font-mono text-xs" /></div>
                    <div><Label className="text-xs text-muted-foreground">CPF</Label><Input value={doctorCPF} onChange={(e) => setDoctorCPF(e.target.value)} placeholder="000.000.000-00" className="font-mono text-xs" /></div>
                  </div>
                  <p className="text-xs text-muted-foreground">Data da solicitação: <strong>{todayFormatted}</strong></p>
                </CardContent>
              </Card>

              {/* Causas Externas (collapsible) */}
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2">
                    <Checkbox checked={showExternalCauses} onCheckedChange={(c) => setShowExternalCauses(!!c)} id="show-ext" />
                    <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider cursor-pointer" onClick={() => setShowExternalCauses(!showExternalCauses)}>
                      Causas Externas (Acidentes ou Violências)
                    </CardTitle>
                  </div>
                </CardHeader>
                {showExternalCauses && (
                  <CardContent className="space-y-2">
                    <div className="flex flex-col gap-2">
                      <label className="flex items-center gap-2 text-xs"><Checkbox checked={acidenteTransito} onCheckedChange={(c) => setAcidenteTransito(!!c)} /> Acidente de Trânsito</label>
                      <label className="flex items-center gap-2 text-xs"><Checkbox checked={acidenteTrabalhoTipico} onCheckedChange={(c) => setAcidenteTrabalhoTipico(!!c)} /> Acidente Trabalho Típico</label>
                      <label className="flex items-center gap-2 text-xs"><Checkbox checked={acidenteTrabalhoTrajeto} onCheckedChange={(c) => setAcidenteTrabalhoTrajeto(!!c)} /> Acidente Trabalho Trajeto</label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div><Label className="text-xs text-muted-foreground">CNPJ Seguradora</Label><Input value={cnpjSeguradora} onChange={(e) => setCnpjSeguradora(e.target.value)} className="text-xs" /></div>
                      <div><Label className="text-xs text-muted-foreground">CNPJ Empresa</Label><Input value={cnpjEmpresa} onChange={(e) => setCnpjEmpresa(e.target.value)} className="text-xs" /></div>
                    </div>
                  </CardContent>
                )}
              </Card>

              {/* Vínculo Previdência */}
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">42 — Vínculo com a Previdência</CardTitle></CardHeader>
                <CardContent>
                  <RadioGroup value={vinculoPrevidencia} onValueChange={setVinculoPrevidencia} className="flex flex-wrap gap-3">
                    {["Empregado", "Empregador", "Autônomo", "Desempregado", "Aposentado", "Não Segurado"].map(v => (
                      <label key={v} className="flex items-center gap-2 text-xs cursor-pointer">
                        <RadioGroupItem value={v} className="h-3.5 w-3.5" />{v}
                      </label>
                    ))}
                  </RadioGroup>
                </CardContent>
              </Card>

              {/* Actions */}
              {modoSegundaVia ? (
                <div className="space-y-2">
                  <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    2ª via do laudo enviado{segundaVia?.meta.emitidoEm ? ` em ${format(new Date(segundaVia.meta.emitidoEm), "dd/MM/yyyy HH:mm")}` : ""}, com os dados gravados no envio. Reimprimir não cria nova solicitação.
                    {segundaVia && !segundaVia.completo && " Esta solicitação é anterior ao registro completo do laudo: campos não gravados aparecem em branco."}
                  </p>
                  <Button className="w-full text-xs" onClick={() => imprimir(true)}><Printer className="h-3.5 w-3.5 mr-1" /> Imprimir 2ª via</Button>
                </div>
              ) : (
              <div className="flex gap-2">
                {jaEnviado ? (
                  <Button className="flex-1 text-xs" onClick={() => imprimir(true)} title="Reimprime o laudo enviado, sem criar nova solicitação">
                    <Printer className="h-3.5 w-3.5 mr-1" /> Imprimir 2ª via
                  </Button>
                ) : (<>
                  <Button variant="outline" className="flex-1 text-xs" onClick={resetForm}><RotateCcw className="h-3.5 w-3.5 mr-1" /> Limpar</Button>
                  <Button className="flex-1 text-xs" onClick={handlePrint}><Send className="h-3.5 w-3.5 mr-1" /> Enviar Requisição</Button>
                </>)}

                {/* Etapa pos-envio: o laudo sai em janela propria (printAihLaudo). */}
                <PostValidationPrintDialog
                  open={enviado}
                  onOpenChange={(v) => { if (!v) setEnviado(false); }}
                  documentLabel="Requisição"
                  validatedAt={new Date()}
                  note="O Laudo AIH pode ser impresso agora ou reemitido depois pela aba de solicitações."
                  onPrint={() => { setEnviado(false); imprimir(false); }}
                  className="print:hidden"
                />
              </div>
              )}
            </div>
          </div>
        </ScrollArea>
      </DialogContent>

    </Dialog>
  );
}
