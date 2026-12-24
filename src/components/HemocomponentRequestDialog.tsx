/**
 * Diálogo para gerar a Solicitação de Sangue / Hemocomponentes seguindo
 * o padrão Socorrão I. Pré-carrega dados do paciente quando informado.
 *
 * - Visualização React (PrintableHemocomponentRequest) + impressão real (popup A4).
 * - Multi-select de setores, hemocomponentes (com quantidades, atributos e justificativa lab),
 *   histórico transfusional, tipo de transfusão e dados do médico solicitante.
 */

import { linhaSetores } from "@/lib/setoresObservacao";
import { useEffect, useMemo, useState } from "react";
import { Eye, Droplet, Send } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { CollapsibleInfoCard } from "@/components/shared/CollapsibleInfoCard";
import { useAuth } from "@/contexts/AuthContext";
import { useHospital } from "@/contexts/HospitalContext";
import { supabase } from "@/integrations/supabase/client";
import { asUuidOrNull } from "@/lib/utils";
import { PasswordConfirmDialog } from "@/components/PasswordConfirmDialog";
import { resolvePatientHeader, resolveCurrentBedSector } from "@/lib/resolvePatientHeader";
import { fetchRoundDiagnosisByInternacao } from "@/lib/roundDiagnosis";
import { diagnosisLineForPrint } from "@/lib/diagnosesText";
import { SECTOR_DISPLAY } from "@/contexts/DepartmentContext";
import { toast } from "sonner";
import {
  PrintableHemocomponentRequest,
  printHemocomponentRequest,
  type HemocomponentRequestData,
  type SectorKey,
  type ComponentKey,
  type TransfusionType,
} from "./PrintableHemocomponentRequest";

/** MIGRAÇÃO: resolve profissionais.id a partir do auth user id (solicitado_por ≠ auth.uid). */
async function resolveProfissionalId(userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  try {
    const { data } = await supabase.from("profissionais").select("id").eq("user_id", userId).maybeSingle();
    return (data as { id?: string } | null)?.id ?? null;
  } catch { return null; }
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Pré-carrega dados a partir de um paciente já registrado (opcional). */
  patientId?: string | null;
  /** Fallback: nome/leito/setor quando o paciente é mock (sem UUID real). */
  patientName?: string;
  patientBed?: string;
  patientSector?: string;
}

import { HOSPITAL_SECTOR_GROUPS, isKnownSectorCode } from "@/lib/hospitalSectors";
const SECTOR_GROUPS = HOSPITAL_SECTOR_GROUPS as Array<{ title: string; items: Array<{ key: SectorKey; label: string }> }>;
/** Rotulo exatamente como aparece na caixa de selecao do setor deste dialogo. */
const ROTULO_DA_OPCAO_SETOR: Record<string, string> = Object.fromEntries(SECTOR_GROUPS.flatMap((g) => g.items.map((i) => [i.key, i.label])));

const COMPONENT_KEYS: ComponentKey[] = ["hemacias", "plaquetas", "plasma", "crio"];
const COMPONENT_LABELS: Record<ComponentKey, string> = {
  hemacias: "Conc. de Hemácias",
  plaquetas: "Conc. de Plaquetas",
  plasma: "Plasma Fresco Congelado",
  crio: "Crioprecipitado",
};

export function HemocomponentRequestDialog({
  open,
  onOpenChange,
  patientId,
  patientName,
  patientBed,
  patientSector,
}: Props) {
  const { user } = useAuth();
  const { currentHospital } = useHospital(); // MIGRAÇÃO: currentState não usado (sem coluna state_id)
  const [previewMode, setPreviewMode] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [data, setData] = useState<HemocomponentRequestData>({
    patient_name: "",
    components: [],
    transfusion_sectors: [],
    obstetric_history: {},
    created_at: new Date().toISOString(),
  });

  // Pré-preenche com props (mock ou contexto da URL) imediatamente
  useEffect(() => {
    if (!open) return;
    const normalizedSector = patientSector ? (SECTOR_DISPLAY[patientSector] || patientSector) : null;
    const sectorCode = patientSector && isKnownSectorCode(patientSector) ? patientSector : null;
    setData((d) => ({
      ...d,
      patient_name: d.patient_name || patientName || "",
      patient_unit: d.patient_unit || normalizedSector,
      patient_bed: d.patient_bed || patientBed || null,
      transfusion_sectors:
        d.transfusion_sectors && d.transfusion_sectors.length > 0
          ? d.transfusion_sectors
          : sectorCode
            ? [sectorCode]
            : d.transfusion_sectors || [],
    }));
  }, [open, patientName, patientBed, patientSector]);

  // Pré-carrega dados do paciente quando fornecido (UUID real)
  // ► PADRÃO UNIFICADO: usa resolvePatientHeader (mesma blindagem anti-NI,
  //   fallback por prontuário, guarda de divergência de nome em leito reusado)
  //   + resolveCurrentBedSector (leito ATUAL pós-relocação).
  //   Campos extras (peso, ABO/RH, diagnósticos, raça) seguem sendo lidos
  //   diretamente porque resolvePatientHeader não os cobre.
  const buildHeaderPatch = async (): Promise<Partial<HemocomponentRequestData> | null> => {
    const validPid = asUuidOrNull(patientId);
    if (!validPid) return null;

    // MIGRAÇÃO (Wave3): patients/patient_registry mortos. Identidade via
    // resolvePatientHeader (internacoes→pacientes, já migrado) + join direto em
    // internacoes(hipotese_diagnostica)+pacientes(tipo_sanguineo). DEGRADADOS:
    //   - patient_race (raça) → sem coluna em pacientes → null.
    //   - patient_weight (uti_weight_kg) → sem coluna equivalente → undefined.
    //   - diagnóstico agora vem de internacoes.hipotese_diagnostica.
    //   - grupo sanguíneo agora vem de pacientes.tipo_sanguineo.
    //   - diagnóstico: hipóteses da evolução mais recente (mesma fonte do round);
    //     reserva em internacoes.hipotese_diagnostica, que pode estar vazia.
    const [header, currentBed, internacao, evolDx] = await Promise.all([
      resolvePatientHeader(validPid, patientName || null, currentHospital?.id || null),
      resolveCurrentBedSector(validPid),
      supabase
        .from("internacoes")
        .select("hipotese_diagnostica, paciente:pacientes(tipo_sanguineo)")
        .eq("id", validPid)
        .maybeSingle()
        .then((r) => r.data as any),
      fetchRoundDiagnosisByInternacao([validPid]),
    ]);

    const bloodType: string | null = internacao?.paciente?.tipo_sanguineo || null;
    const diagnosis: string | null =
      diagnosisLineForPrint(evolDx[validPid]?.hypotheses, internacao?.hipotese_diagnostica) || null;

    const sectorRaw = currentBed.sector || patientSector || null;
    const sectorCode = sectorRaw && isKnownSectorCode(sectorRaw) ? sectorRaw : null;
    const unitLabel = sectorRaw ? (SECTOR_DISPLAY[sectorRaw] || sectorRaw) : null;

    return {
      patient_name: header.name && header.name !== "—" ? header.name : (patientName || ""),
      patient_social_name: header.socialName,
      patient_birth_date: header.birthDate,
      patient_sex: header.sex,
      patient_blood_group: bloodType,
      patient_record: header.prontuario,
      patient_race: null, // MIGRAÇÃO: sem coluna raça em pacientes
      patient_weight: undefined, // MIGRAÇÃO: sem coluna de peso equivalente
      patient_unit: unitLabel,
      patient_bed: currentBed.bed || patientBed || null,
      patient_diagnosis: diagnosis,
      __sectorCode: sectorCode,
    } as any;
  };

  const loadFromPatient = async (): Promise<Partial<HemocomponentRequestData> | null> => {
    const patch = await buildHeaderPatch();
    if (!patch) return null;
    setData((d) => {
      const sectorCode = (patch as any).__sectorCode as string | null;
      const merged: HemocomponentRequestData = {
        ...d,
        patient_name: patch.patient_name || d.patient_name,
        patient_social_name: patch.patient_social_name ?? d.patient_social_name,
        patient_birth_date: patch.patient_birth_date ?? d.patient_birth_date,
        patient_sex: patch.patient_sex ?? d.patient_sex,
        patient_blood_group: patch.patient_blood_group ?? d.patient_blood_group,
        patient_record: patch.patient_record ?? d.patient_record,
        patient_race: patch.patient_race ?? d.patient_race,
        patient_weight: patch.patient_weight ?? d.patient_weight,
        patient_unit: patch.patient_unit ?? d.patient_unit,
        patient_bed: patch.patient_bed ?? d.patient_bed,
        patient_diagnosis: patch.patient_diagnosis ?? d.patient_diagnosis,
        transfusion_sectors:
          d.transfusion_sectors && d.transfusion_sectors.length > 0
            ? d.transfusion_sectors
            : sectorCode
              ? [sectorCode]
              : d.transfusion_sectors || [],
      };
      return merged;
    });
    return patch;
  };

  useEffect(() => {
    if (!open || !patientId) return;
    loadFromPatient();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, patientId, currentHospital?.id]);



  // Pré-preenche dados do médico solicitante
  // MIGRAÇÃO: profiles → profissionais (full_name→nome, crm→numero_conselho) via user_id.
  useEffect(() => {
    if (!open || !user) return;
    (async () => {
      const { data: prof } = await supabase
        .from("profissionais")
        .select("nome, numero_conselho")
        .eq("user_id", user.id)
        .maybeSingle();
      if (prof) {
        setData((d) => ({
          ...d,
          requested_by_name: (prof as any).nome,
          requested_by_crm: (prof as any).numero_conselho,
        }));
      }
    })();
  }, [open, user]);

  const previewData = useMemo<HemocomponentRequestData>(() => ({
    ...data,
    patient_id: asUuidOrNull(patientId),
    created_at: data.created_at || new Date().toISOString(),
  }), [data, patientId]);

  const toggleSector = (key: SectorKey, checked: boolean) => {
    setData((d) => ({
      ...d,
      transfusion_sectors: checked
        ? [...(d.transfusion_sectors || []), key]
        : (d.transfusion_sectors || []).filter((k) => k !== key),
    }));
  };

  const toggleComponent = (key: ComponentKey, checked: boolean) => {
    setData((d) => {
      const current = d.components || [];
      if (checked) {
        if (current.find((c) => c.key === key)) return d;
        return { ...d, components: [...current, { key }] };
      } else {
        return { ...d, components: current.filter((c) => c.key !== key) };
      }
    });
  };

  const updateComponent = (key: ComponentKey, patch: Record<string, any>) => {
    setData((d) => ({
      ...d,
      components: (d.components || []).map((c) => (c.key === key ? { ...c, ...patch } : c)),
    }));
  };

  const getComponent = (key: ComponentKey) => (data.components || []).find((c) => c.key === key);
  const isComponentActive = (key: ComponentKey) => Boolean(getComponent(key));

  // Checagens do formulario ANTES da senha (23/12/2026): mesmas do
  // persistRequest, que continua checando de novo antes de gravar.
  const validarHemo = (): boolean => {
    if (!asUuidOrNull(patientId)) {
      toast.error("Sem internação vinculada — não é possível salvar a solicitação.");
      return false;
    }
    if (!data.patient_name?.trim()) {
      toast.error("Informe o nome do paciente");
      return false;
    }
    if (!data.components || data.components.length === 0) {
      toast.error("Selecione ao menos um hemocomponente");
      return false;
    }
    return true;
  };

  // Assinatura com senha, como as demais requisicoes. Guarda qual botao pediu.
  const [senhaAcao, setSenhaAcao] = useState<"salvar" | "gerar" | null>(null);
  const pedirSenha = (acao: "salvar" | "gerar") => { if (validarHemo()) setSenhaAcao(acao); };

  const persistRequest = async (): Promise<string | null> => {
    // MIGRAÇÃO (Wave3): exam_requests → solicitacoes_exame (categoria
    // 'hemocomponente'). internacao_id é NOT NULL e não há colunas de paciente
    // avulso → sem UUID de internação real, nada a gravar. DEGRADADOS (sem
    // coluna): patient_name/bed/sector, hospital_unit_id/state_id, requested_by_name,
    // document_payload (snapshot → reimpressão do impresso diferenciado pelo
    // histórico indisponível). Nome/CRM/setores vão em observacoes.
    const internacaoId = asUuidOrNull(patientId);
    if (!internacaoId) {
      toast.error("Sem internação vinculada — não é possível salvar a solicitação.");
      return null;
    }
    if (!data.patient_name?.trim()) {
      toast.error("Informe o nome do paciente");
      return null;
    }
    if (!data.components || data.components.length === 0) {
      toast.error("Selecione ao menos um hemocomponente");
      return null;
    }
    try {
      // Snapshot do formulario completo (impresso diferenciado da hemoterapia):
      // sem coluna document_payload no banco novo, viaja em itens[0] (jsonb) e
      // e lido de volta por normalizeSolicitacao para reimprimir a folha.
      const snapshot = {
        kind: "hemocomponente" as const,
        data: {
          ...data,
          patient_id: internacaoId,
          created_at: data.created_at || new Date().toISOString(),
        },
      };
      const items = (data.components || []).map((c, idx) => ({
        name: COMPONENT_LABELS[c.key],
        key: c.key,
        quantity: (c as any).quantity || null,
        attributes: (c as any).attributes || null,
        lab_justification: (c as any).lab_justification || null,
        ...(idx === 0 ? { document_payload: snapshot } : {}),
      }));
      const solicitadoPor = await resolveProfissionalId(user?.id);
      const payload: any = {
        categoria: "hemocomponente",
        internacao_id: internacaoId,
        prioridade: data.transfusion_type === "emergencia" || data.transfusion_type === "programada"
          ? "urgente"
          : "rotina",
        indicacao_clinica: [
          data.transfusion_type ? `Tipo: ${data.transfusion_type}` : null,
          data.patient_diagnosis ? `Dx: ${data.patient_diagnosis}` : null,
        ].filter(Boolean).join(" | ") || null,
        itens: items,
        observacoes: [
          data.requested_by_name ? `Médico: ${data.requested_by_name}${data.requested_by_crm ? " — CRM " + data.requested_by_crm : ""}` : null,
          // Grava o rotulo da opcao marcada nesta solicitacao, nao a chave
          // (antes: "Setores: yellow").
          linhaSetores(data.transfusion_sectors, ROTULO_DA_OPCAO_SETOR),
        ].filter(Boolean).join("\n") || null,
        solicitado_por: solicitadoPor,
        status: "pendente",
      };

      if (savedId) {
        const { error } = await supabase.from("solicitacoes_exame").update(payload).eq("id", savedId);
        if (error) throw error;
        return savedId;
      }
      const { data: inserted, error } = await supabase
        .from("solicitacoes_exame")
        .insert(payload)
        .select("id")
        .single();
      if (error) throw error;
      setSavedId((inserted as { id: string }).id);
      return (inserted as { id: string }).id;
    } catch (e: any) {
      console.error("[HemocomponentRequestDialog] persist error", e);
      toast.error(e?.message || "Erro ao salvar solicitação");
      return null;
    }
  };

  const handleSaveOnly = async () => {
    const id = await persistRequest();
    if (id) toast.success("Solicitação registrada — visível no Cockpit");
  };

  // Igual ao laboratorio (23/12/2026, pedido do Artur): o botao principal
  // REGISTRA e, so se gravou, abre o impresso de hemocomponentes. A
  // reimpressao continua pela aba "Solicitados". Sem registro, nao imprime.
  const handleGenerateRequest = async () => {
    const id = await persistRequest();
    if (id) {
      toast.success("Solicitação registrada", {
        description: "Reimpressão disponível em Terapêutico → Solicitados.",
      });
      const impresso = previewData;
      onOpenChange(false);
      try {
        await printHemocomponentRequest(impresso);
      } catch (err) {
        console.error("[HemocomponentRequestDialog] impressao apos registrar falhou:", err);
        toast.error("Solicitação registrada, mas o impresso não abriu. Imprima pela lista.");
      }
    }
  };


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[92vh] flex flex-col gap-0 p-0">
        <DialogHeader className="p-6 pb-4 border-b">
          <DialogTitle className="flex items-center gap-2">
            <Droplet className="h-5 w-5 text-critical" />
            Solicitação de Sangue / Hemocomponentes
          </DialogTitle>
          <DialogDescription>
            Padrão hospitalar Socorrão I — preencha os dados e gere o documento para impressão.
          </DialogDescription>
        </DialogHeader>

        <div className="px-6 py-3 border-b flex items-center justify-between">
          <div className="flex gap-2">
            <Button
              variant={previewMode ? "outline" : "default"}
              size="sm"
              onClick={() => setPreviewMode(false)}
            >
              Preencher
            </Button>
            <Button
              variant={previewMode ? "default" : "outline"}
              size="sm"
              onClick={() => setPreviewMode(true)}
            >
              <Eye className="h-4 w-4 mr-1" /> Pré-visualizar
            </Button>
          </div>
          <div className="flex gap-2">
            <Button onClick={() => pedirSenha("salvar")} size="sm" variant="outline">
              Salvar no Cockpit
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 pr-3">
          {previewMode ? (
            <PrintableHemocomponentRequest request={previewData} />
          ) : (
            <div className="space-y-4">
              {/* Bloco retrátil — paciente já carregado */}
              <CollapsibleInfoCard
                title="Identificação do paciente"
                summary={data.patient_name || "—"}
                badge={[
                  data.patient_blood_group,
                  [data.patient_unit, data.patient_bed].filter(Boolean).join(" · "),
                ].filter(Boolean).join(" · ") || undefined}
              >
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Nome completo" full>
                    <Input value={data.patient_name} onChange={(e) => setData({ ...data, patient_name: e.target.value.toUpperCase() })} />
                  </Field>
                  <Field label="Nome social">
                    <Input value={data.patient_social_name || ""} onChange={(e) => setData({ ...data, patient_social_name: e.target.value })} />
                  </Field>
                  <Field label="Data de nascimento">
                    <Input type="date" value={data.patient_birth_date || ""} onChange={(e) => setData({ ...data, patient_birth_date: e.target.value })} />
                  </Field>
                  <Field label="Sexo">
                    <RadioGroup value={String(data.patient_sex || "")} onValueChange={(v) => setData({ ...data, patient_sex: v })} className="flex gap-4 pt-2">
                      <div className="flex items-center gap-2"><RadioGroupItem value="F" id="sx-f" /><Label htmlFor="sx-f">Feminino</Label></div>
                      <div className="flex items-center gap-2"><RadioGroupItem value="M" id="sx-m" /><Label htmlFor="sx-m">Masculino</Label></div>
                    </RadioGroup>
                  </Field>
                  <Field label="Grupo sanguíneo (ABO/RH)">
                    <Input value={data.patient_blood_group || ""} onChange={(e) => setData({ ...data, patient_blood_group: e.target.value })} placeholder="ex.: O+" />
                  </Field>
                  <Field label="Peso (kg)">
                    <Input value={String(data.patient_weight ?? "")} onChange={(e) => setData({ ...data, patient_weight: e.target.value })} />
                  </Field>
                  <Field label="N° prontuário">
                    <Input value={data.patient_record || ""} onChange={(e) => setData({ ...data, patient_record: e.target.value })} />
                  </Field>
                  <Field label="Raça">
                    <Input value={data.patient_race || ""} onChange={(e) => setData({ ...data, patient_race: e.target.value })} />
                  </Field>
                  <Field label="Unidade / Setor">
                    <Input value={data.patient_unit || ""} onChange={(e) => setData({ ...data, patient_unit: e.target.value })} />
                  </Field>
                  <Field label="Leito">
                    <Input value={data.patient_bed || ""} onChange={(e) => setData({ ...data, patient_bed: e.target.value })} />
                  </Field>
                  <Field label="Diagnóstico" full>
                    <Textarea rows={2} value={data.patient_diagnosis || ""} onChange={(e) => setData({ ...data, patient_diagnosis: e.target.value })} />
                  </Field>
                </div>
              </CollapsibleInfoCard>

              {/* PRINCIPAL — Hemocomponentes em evidência */}
              <div className="rounded-lg border-2 border-critical/30 ring-1 ring-critical/10 bg-critical/5 p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium text-critical-on-soft uppercase tracking-wider">
                  <Droplet className="h-4 w-4" /> Hemocomponentes solicitados
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {COMPONENT_KEYS.map((k) => {
                    const c = getComponent(k);
                    const active = isComponentActive(k);
                    return (
                      <div
                        key={k}
                        className={`border rounded-md p-3 transition-colors ${active ? "border-critical/60 bg-card" : "border-border bg-card/60 hover:bg-accent/40"}`}
                      >
                        <div className="flex items-center gap-2 mb-2">
                          <Checkbox id={`cmp-${k}`} checked={active} onCheckedChange={(v) => toggleComponent(k, !!v)} />
                          <Label htmlFor={`cmp-${k}`} className="text-sm font-semibold cursor-pointer">{COMPONENT_LABELS[k]}</Label>
                        </div>
                        {active && (
                          <div className="grid grid-cols-2 gap-2 pl-6 text-sm">
                            <Field label="Quantidade">
                              <Input value={String(c?.quantity ?? "")} onChange={(e) => updateComponent(k, { quantity: e.target.value })} />
                            </Field>
                            {(k === "hemacias" || k === "plaquetas") && (
                              <div className="col-span-2 flex flex-wrap gap-3 pt-1">
                                <div className="flex items-center gap-2">
                                  <Checkbox id={`${k}-des`} checked={!!c?.desleucocitado} onCheckedChange={(v) => updateComponent(k, { desleucocitado: !!v })} />
                                  <Label htmlFor={`${k}-des`} className="text-xs cursor-pointer">Desleuco/Filtrado</Label>
                                </div>
                                {k === "hemacias" && (
                                  <div className="flex items-center gap-2">
                                    <Checkbox id={`${k}-lav`} checked={!!c?.lavado} onCheckedChange={(v) => updateComponent(k, { lavado: !!v })} />
                                    <Label htmlFor={`${k}-lav`} className="text-xs cursor-pointer">Lavado</Label>
                                  </div>
                                )}
                                <div className="flex items-center gap-2">
                                  <Checkbox id={`${k}-irr`} checked={!!c?.irradiado} onCheckedChange={(v) => updateComponent(k, { irradiado: !!v })} />
                                  <Label htmlFor={`${k}-irr`} className="text-xs cursor-pointer">Irradiado</Label>
                                </div>
                              </div>
                            )}
                            {k === "plasma" && (
                              <div className="col-span-2">
                                <Label className="text-xs text-muted-foreground">Administração</Label>
                                <RadioGroup value={c?.admin_schedule || ""} onValueChange={(v) => updateComponent(k, { admin_schedule: v })} className="flex gap-4 pt-1">
                                  <div className="flex items-center gap-2"><RadioGroupItem value="8_8h" id="pl-88" /><Label htmlFor="pl-88" className="text-xs">8/8h</Label></div>
                                  <div className="flex items-center gap-2"><RadioGroupItem value="continuo" id="pl-co" /><Label htmlFor="pl-co" className="text-xs">Contínuo</Label></div>
                                </RadioGroup>
                              </div>
                            )}
                            <div className="col-span-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-t pt-2">Justificativa Lab.</div>
                            {k === "hemacias" && (
                              <>
                                <Field label="Hb"><Input value={c?.lab_hb || ""} onChange={(e) => updateComponent(k, { lab_hb: e.target.value })} /></Field>
                                <Field label="Ht"><Input value={c?.lab_ht || ""} onChange={(e) => updateComponent(k, { lab_ht: e.target.value })} /></Field>
                              </>
                            )}
                            {k === "plaquetas" && (
                              <Field label="N° de plaquetas" full><Input value={c?.lab_platelets || ""} onChange={(e) => updateComponent(k, { lab_platelets: e.target.value })} /></Field>
                            )}
                            {k === "plasma" && (
                              <>
                                <Field label="TAP"><Input value={c?.lab_tap || ""} onChange={(e) => updateComponent(k, { lab_tap: e.target.value })} /></Field>
                                <Field label="TTPA"><Input value={c?.lab_ttpa || ""} onChange={(e) => updateComponent(k, { lab_ttpa: e.target.value })} /></Field>
                                <Field label="RNI" full><Input value={c?.lab_rni || ""} onChange={(e) => updateComponent(k, { lab_rni: e.target.value })} /></Field>
                              </>
                            )}
                            {k === "crio" && (
                              <Field label="Fibrinogênio" full><Input value={c?.lab_fibrinogen || ""} onChange={(e) => updateComponent(k, { lab_fibrinogen: e.target.value })} /></Field>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Tipo de transfusão + Setores em tabs compactas */}
              <Tabs defaultValue="transfusion" className="space-y-3">
                <TabsList className="grid grid-cols-2 w-full">
                  <TabsTrigger value="transfusion">Tipo & Setores</TabsTrigger>
                  <TabsTrigger value="history">Histórico transfusional</TabsTrigger>
                </TabsList>

                <TabsContent value="transfusion" className="space-y-4">
                  <div>
                    <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Tipo de Transfusão</Label>
                    <RadioGroup value={data.transfusion_type || ""} onValueChange={(v) => setData({ ...data, transfusion_type: v as TransfusionType })} className="grid grid-cols-2 md:grid-cols-4 gap-2 pt-2">
                      <label className="flex items-center gap-2 p-2 rounded-md border cursor-pointer hover:bg-accent/40"><RadioGroupItem value="programada" id="tt-p" /><span className="text-xs">Programada</span></label>
                      <label className="flex items-center gap-2 p-2 rounded-md border cursor-pointer hover:bg-accent/40"><RadioGroupItem value="rotina" id="tt-r" /><span className="text-xs">Rotina (24h)</span></label>
                      <label className="flex items-center gap-2 p-2 rounded-md border cursor-pointer hover:bg-accent/40"><RadioGroupItem value="urgencia" id="tt-u" /><span className="text-xs">Urgência (3h)</span></label>
                      <label className="flex items-center gap-2 p-2 rounded-md border border-critical/40 cursor-pointer hover:bg-critical/10"><RadioGroupItem value="emergencia" id="tt-e" /><span className="text-xs font-medium">Emergência</span></label>
                    </RadioGroup>
                    {data.transfusion_type === "programada" && (
                      <div className="grid grid-cols-2 gap-3 mt-2 pl-1">
                        <Field label="Data programada">
                          <Input type="date" value={data.scheduled_date || ""} onChange={(e) => setData({ ...data, scheduled_date: e.target.value })} />
                        </Field>
                        <Field label="Horário">
                          <Input type="time" value={data.scheduled_time || ""} onChange={(e) => setData({ ...data, scheduled_time: e.target.value })} />
                        </Field>
                      </div>
                    )}
                  </div>

                  <Separator />

                  <div>
                    <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Setor onde a transfusão será realizada</Label>
                    <div className="mt-2 flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm">
                      <Droplet className="h-4 w-4 text-critical shrink-0" />
                      <span className="font-medium">{data.patient_unit || "—"}</span>
                      {data.patient_bed && (
                        <>
                          <span className="text-muted-foreground">·</span>
                          <span>Leito <strong>{data.patient_bed}</strong></span>
                        </>
                      )}
                      <span className="ml-auto text-xs uppercase tracking-wider text-muted-foreground">setor atual do paciente</span>
                    </div>
                  </div>

                  <Separator />

                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Médico solicitante">
                      <Input value={data.requested_by_name || ""} onChange={(e) => setData({ ...data, requested_by_name: e.target.value })} />
                    </Field>
                    <Field label="CRM">
                      <Input value={data.requested_by_crm || ""} onChange={(e) => setData({ ...data, requested_by_crm: e.target.value })} />
                    </Field>
                  </div>
                </TabsContent>

                <TabsContent value="history" className="space-y-3">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="text-sm font-medium">Transfusões prévias?</Label>
                      <RadioGroup value={String(data.previous_transfusion ?? "")} onValueChange={(v) => setData({ ...data, previous_transfusion: v === "true" })} className="flex gap-4">
                        <div className="flex items-center gap-2"><RadioGroupItem value="true" id="pt-s" /><Label htmlFor="pt-s">Sim</Label></div>
                        <div className="flex items-center gap-2"><RadioGroupItem value="false" id="pt-n" /><Label htmlFor="pt-n">Não</Label></div>
                      </RadioGroup>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium">Reação transfusional?</Label>
                      <RadioGroup value={String(data.transfusion_reaction ?? "")} onValueChange={(v) => setData({ ...data, transfusion_reaction: v === "true" })} className="flex gap-4">
                        <div className="flex items-center gap-2"><RadioGroupItem value="true" id="rt-s" /><Label htmlFor="rt-s">Sim</Label></div>
                        <div className="flex items-center gap-2"><RadioGroupItem value="false" id="rt-n" /><Label htmlFor="rt-n">Não</Label></div>
                      </RadioGroup>
                    </div>
                    <Field label="Tipo de reação" full>
                      <Input value={data.reaction_type || ""} onChange={(e) => setData({ ...data, reaction_type: e.target.value })} />
                    </Field>
                    <Field label="Gesta">
                      <Input value={String(data.obstetric_history?.gesta ?? "")} onChange={(e) => setData({ ...data, obstetric_history: { ...data.obstetric_history, gesta: e.target.value } })} />
                    </Field>
                    <Field label="Parto">
                      <Input value={String(data.obstetric_history?.parto ?? "")} onChange={(e) => setData({ ...data, obstetric_history: { ...data.obstetric_history, parto: e.target.value } })} />
                    </Field>
                    <Field label="Aborto">
                      <Input value={String(data.obstetric_history?.aborto ?? "")} onChange={(e) => setData({ ...data, obstetric_history: { ...data.obstetric_history, aborto: e.target.value } })} />
                    </Field>
                  </div>
                </TabsContent>
              </Tabs>
            </div>
          )}
        </div>

        <DialogFooter className="p-4 border-t">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Fechar</Button>
          <Button onClick={() => pedirSenha("gerar")} className="bg-critical hover:bg-critical">
            <Send className="h-4 w-4 mr-1" /> Gerar Solicitação
          </Button>
        </DialogFooter>
      </DialogContent>
      <PasswordConfirmDialog
        open={senhaAcao !== null}
        onOpenChange={(v) => { if (!v) setSenhaAcao(null); }}
        title="Confirmar Solicitação de Hemocomponentes"
        description="Confirme sua identidade para enviar a solicitação."
        actionLabel="Confirmar e Solicitar"
        onConfirmed={async () => {
          const acao = senhaAcao;
          setSenhaAcao(null);
          // Espera o dialogo de senha sair antes de gravar e abrir o impresso.
          await new Promise((r) => setTimeout(r, 280));
          if (acao === "gerar") await handleGenerateRequest();
          else if (acao === "salvar") await handleSaveOnly();
        }}
      />
    </Dialog>
  );
}

function Field({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return (
    <div className={full ? "col-span-2" : ""}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
