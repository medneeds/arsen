import { useEffect, useMemo, useState } from "react";
import { Loader2, ChevronLeft, ChevronRight, Printer, Send, AlertTriangle, XCircle, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useHospital } from "@/contexts/HospitalContext";
import { useRegulacaoFontes } from "@/hooks/useRegulacaoFontes";
import { registrarSolicitacao } from "@/lib/registrarSolicitacao";
import { printRegulacaoExterna } from "@/lib/printRegulacaoExterna";
import { DOC_PREFIXES, formatDocCode } from "@/lib/docPrefixes";
import {
  prefillRegulacao, conferirRegulacao, podeEnviar, conclusaoTexto, prioridadeRegulacao, prioridadeSolicitacao,
  TIPOS_REGULACAO, CONSCIENCIA, VENTILACAO, HEMODINAMICA, FUNCAO_RENAL, ELIMINACOES, ECOG, PRECAUCAO,
  INDICADORES_GRAVIDADE, TIPOS_LEITO, SINAIS_SRAG, DIAG_PROVAVEL_SRAG, VSR, PRIORIDADES, PROCEDENCIA, DISPOSITIVOS_FICHA, CAUSAS_EXTERNAS,
  REGULACAO_EXTERNA_VERSAO, type RegulacaoExternaData, type TipoRegulacao, type FontesRegulacao,
} from "@/lib/regulacaoExterna";
import { cn } from "@/lib/utils";

const ETAPAS = [
  "CRLM 1 · Informações pessoais",
  "CRLM 2 · Histórico clínico",
  "CRLM 3–5 · Gravidade, leito, SRAG",
  "CRLM 6 · Exames",
  "CRLM 7–8 · Conclusão e prioridade",
  "AIH · campos do SUS",
  "Ficha HMDM · infecção e dispositivos",
  "Pacote e envio",
];

const pad = (n: number) => String(n).padStart(2, "0");
const agoraBR = () => { const d = new Date(); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

type Setter = (fn: (d: RegulacaoExternaData) => void) => void;
type Fontes = Omit<FontesRegulacao, "agora"> | undefined;

/** Acrescenta o texto puxado ao que ja foi escrito (nunca apaga; nao repete). */
const anexar = (atual: string, novo: string) => {
  const a = atual.trim(); const n = novo.trim();
  if (!n || a.includes(n)) return atual;
  return a ? `${a}\n${n}` : n;
};

/** Texto da admissao: historia clinica da internacao; sem ela, a evolucao de admissao; por fim a queixa. */
const textoAdmissao = (f: Fontes) => (f?.internacao.historia || f?.evolucao?.quadroAdmissao || f?.internacao.motivo || "").trim();
const textoEvolucao = (f: Fontes) => (f?.evolucao?.quadroEvolucao || "").trim();
const textoExames = (f: Fontes) => (f?.evolucao?.exames || "").trim();

/** Botoes "puxar de": cada um so aparece habilitado se a fonte tem texto. */
function Puxar({ opcoes }: { opcoes: { rotulo: string; texto: string; aplicar: (t: string) => void }[] }) {
  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      {opcoes.map((o) => (
        <Button key={o.rotulo} type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs"
          disabled={!o.texto} title={o.texto ? `Acrescenta o texto de: ${o.rotulo}` : "Sem registro para puxar"}
          onClick={() => { o.aplicar(o.texto); toast.success(`Copiado de: ${o.rotulo}`); }}>
          <Plus className="h-3 w-3" /> {o.rotulo}
        </Button>
      ))}
    </div>
  );
}

function Campo({ id, label, value, onChange, multiline, placeholder, className }: { id: string; label: string; value: string; onChange: (v: string) => void; multiline?: boolean; placeholder?: string; className?: string }) {
  return (
    <div className={className}>
      <Label htmlFor={id} className="text-xs">{label}</Label>
      {multiline
        ? <Textarea id={id} rows={2} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
        : <Input id={id} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}

function Escolha({ label, opcoes, valor, onChange, multi }: { label: string; opcoes: readonly string[]; valor: string | string[]; onChange: (v: string | string[]) => void; multi?: boolean }) {
  const on = (o: string) => (Array.isArray(valor) ? valor.includes(o) : valor === o);
  const clicar = (o: string) => {
    if (multi && Array.isArray(valor)) onChange(on(o) ? valor.filter((x) => x !== o) : [...valor, o]);
    else onChange(on(o) ? "" : o);
  };
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-medium text-foreground">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {opcoes.map((o) => (
          <button key={o} type="button" aria-pressed={on(o)} onClick={() => clicar(o)}
            className={cn("min-h-9 rounded-md border px-2.5 py-1 text-left text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              on(o) ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted")}>
            {o}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Regulacao externa — fluxo guiado de 8 etapas (prancheta 7, C1b/ARS-05) para
 * transferencia externa e vaga de maior complexidade. Monta o pacote REQ-REG
 * (Anamnese CRLM + Laudo AIH SUS + Ficha HMDM) pre-preenchido com os dados do
 * Arsen; tudo editavel. Envio: solicitacoes_exame (categoria "regulacao", que o
 * NIR le, com snapshot kind "regulacao_externa") + regulacoes (acompanhamento).
 * Procedimento/exame externo segue no Laudo AIH simples (AihFormDialog).
 */
export function RegulacaoExternaWizard({
  open, onOpenChange, tipo, patientId, patientName, onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  tipo: TipoRegulacao;
  patientId: string | null;
  patientName: string;
  onSaved?: () => void;
}) {
  const { user } = useAuth();
  const { currentHospital, currentState } = useHospital();
  const fontes = useRegulacaoFontes(patientId, open);
  const [etapa, setEtapa] = useState(0);
  const [d, setDados] = useState<RegulacaoExternaData | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState<{ docCode: string; emissao: string } | null>(null);

  // Pre-preenche uma vez por abertura, quando as fontes chegam.
  useEffect(() => {
    if (!open) { setDados(null); setEtapa(0); setEnviado(null); return; }
    if (fontes.data && !d) setDados(prefillRegulacao(tipo, { ...fontes.data, agora: new Date() }));
  }, [open, fontes.data, tipo, d]);

  const set: Setter = (fn) => setDados((prev) => { if (!prev) return prev; const c = structuredClone(prev); fn(c); return c; });
  const conferencia = useMemo(() => (d ? conferirRegulacao(d) : []), [d]);
  const liberado = !!d && podeEnviar(d);

  const enviar = async () => {
    if (!d || !patientId || !user?.id || !currentHospital?.id || !currentState?.id) {
      toast.error("Não foi possível enviar", { description: "Paciente ou sessão sem vínculo válido." });
      return;
    }
    setEnviando(true);
    const docCode = formatDocCode(DOC_PREFIXES.regulacaoExterna);
    const emissao = agoraBR();
    const tipoLabel = TIPOS_REGULACAO[tipo].label;
    try {
      // 1) solicitacao (bloqueante): o que nao gravou nao aconteceu
      const solicitacaoId = await registrarSolicitacao({
        category: "regulacao", // lida por useNirMetrics e pelas notificacoes — nao mudar
        patientId,
        patientName: d.nome || patientName,
        items: [{ name: `${tipoLabel} — ${d.unidadeDestino || d.conclusaoDestino || "destino a definir pela Central"}` }],
        clinicalIndication: d.aih.diagnosticoInicial,
        priority: prioridadeSolicitacao(d.prioridade),
        notes: `[REGULAÇÃO EXTERNA — ${tipoLabel}] Pacote ${docCode}`,
        requestedBy: user.id,
        requestedByName: [d.medicoNome, d.medicoCrm ? `CRM ${d.medicoCrm}` : ""].filter(Boolean).join(" — "),
        hospitalUnitId: currentHospital.id,
        stateId: currentState.id,
        documentPayload: { kind: "regulacao_externa", version: REGULACAO_EXTERNA_VERSAO, data: { ...d, docCode, emissao } as unknown as Record<string, unknown> },
      });
      // 2) acompanhamento (regulacoes): falha aqui nao desfaz a solicitacao, mas avisa
      const { data: prof } = await supabase.from("profissionais").select("id").eq("user_id", user.id).maybeSingle();
      const { error: regErr } = await supabase.from("regulacoes").insert({
        internacao_id: patientId,
        tipo_solicitacao: tipo,
        unidade_destino: d.unidadeDestino || null,
        especialidade_destino: d.especialidadeDestino || null,
        prioridade: prioridadeRegulacao(d.prioridade),
        cid_primario: d.aih.cidPrincipal || null,
        solicitado_por: (prof as { id?: string } | null)?.id ?? null,
        solicitacao_id: solicitacaoId,
        pacote_doc_code: docCode,
        acompanhamento: [{ evento: "Solicitado", data_hora: new Date().toISOString(), por: d.medicoNome || null }],
      });
      if (regErr) {
        console.error("[RegulacaoExterna] regulacoes:", regErr);
        toast.warning("Solicitação registrada, mas o acompanhamento não foi criado", { description: regErr.message });
      } else {
        toast.success("Regulação enviada ao NIR", { description: `Pacote ${docCode}` });
      }
      setEnviado({ docCode, emissao });
      onSaved?.();
    } catch (e) {
      toast.error("Regulação não enviada", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setEnviando(false);
    }
  };

  const previa = () => { if (d) void printRegulacaoExterna(d, { docCode: enviado?.docCode ?? "PRÉVIA — não enviado", emissao: enviado?.emissao ?? agoraBR() }); };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[92vh] flex flex-col gap-0 p-0">
        <DialogHeader className="border-b px-6 pb-3 pt-5">
          <DialogTitle>Regulação externa — {TIPOS_REGULACAO[tipo].label}</DialogTitle>
          <DialogDescription>Pacote (4 páginas) com os 3 modelos institucionais: Anamnese CRLM, Laudo AIH SUS e Ficha de transferência HMDM. Dados pré-preenchidos do Arsen; confira e complete.</DialogDescription>
          <nav aria-label="Etapas" className="flex flex-wrap gap-1.5 pt-2">
            {ETAPAS.map((n, i) => (
              <button key={n} type="button" onClick={() => setEtapa(i)} aria-current={etapa === i ? "step" : undefined}
                className={cn("min-h-8 rounded-full px-3 text-xs font-semibold", etapa === i ? "bg-primary text-primary-foreground" : i < etapa ? "bg-released-soft text-released-on-soft" : "bg-muted text-muted-foreground")}>
                {i + 1}. {n}
              </button>
            ))}
          </nav>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {!d ? (
            fontes.error
              ? <p className="text-sm text-destructive">Falha ao carregar os dados do paciente: {(fontes.error as Error).message}</p>
              : <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Reunindo dados da admissão, evolução, prescrição, sinais vitais e culturas…</p>
          ) : (
            <div className="space-y-4">
              {etapa === 0 && <Etapa1 d={d} set={set} />}
              {etapa === 1 && <Etapa2 d={d} set={set} fontes={fontes.data} />}
              {etapa === 2 && <Etapa3 d={d} set={set} />}
              {etapa === 3 && <Etapa4 d={d} set={set} fontes={fontes.data} />}
              {etapa === 4 && <Etapa5 d={d} set={set} fontes={fontes.data} />}
              {etapa === 5 && <Etapa6 d={d} set={set} fontes={fontes.data} />}
              {etapa === 6 && <Etapa7 d={d} set={set} />}
              {etapa === 7 && (
                <div className="space-y-4">
                  <section className="rounded-lg border border-border p-4">
                    <h3 className="mb-2 text-sm font-semibold">Conferência antes de enviar</h3>
                    {conferencia.length === 0
                      ? <p className="flex items-center gap-2 text-sm text-released-on-soft"><CheckCircle2 className="h-4 w-4" /> Tudo conferido.</p>
                      : <ul className="space-y-1 text-sm">{conferencia.map((c) => (
                          <li key={c.texto} className={cn("flex items-start gap-2", c.nivel === "bloqueia" ? "text-destructive" : "text-warning-on-soft")}>
                            {c.nivel === "bloqueia" ? <XCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}{c.texto}
                          </li>))}</ul>}
                  </section>
                  <section className="rounded-lg border border-border p-4 text-sm">
                    <h3 className="mb-2 font-semibold">Pacote · 4 páginas</h3>
                    <ol className="list-decimal space-y-0.5 pl-5 text-muted-foreground">
                      <li>Anamnese para Regulação — CRLM/SEMUS, págs. 1–2 (itens 1 a 8; texto longo continua na folha seguinte)</li>
                      <li>Laudo para Solicitação de AIH (SUS), pág. 3 (campos 1–35; 46–52 pela Central)</li>
                      <li>Ficha de transferência externa — HMDM, pág. 4</li>
                    </ol>
                    {enviado && <p className="mt-2 font-semibold text-released-on-soft">Enviado ao NIR · {enviado.docCode}</p>}
                  </section>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" className="gap-2" onClick={previa}><Printer className="h-4 w-4" /> {enviado ? "Imprimir pacote" : "Pré-visualizar PDF"}</Button>
                    {!enviado && (
                      <Button className="gap-2" disabled={!liberado || enviando} onClick={enviar}
                        title={liberado ? undefined : "Resolva os itens em vermelho da conferência"}>
                        {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar requisição ao NIR
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-between border-t px-6 py-3">
          <Button variant="outline" disabled={etapa === 0} onClick={() => setEtapa((e) => Math.max(0, e - 1))} className="gap-1"><ChevronLeft className="h-4 w-4" /> Voltar</Button>
          <Button variant="outline" disabled={etapa === ETAPAS.length - 1} onClick={() => setEtapa((e) => Math.min(ETAPAS.length - 1, e + 1))} className="gap-1">Avançar <ChevronRight className="h-4 w-4" /></Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const grid = "grid gap-3 sm:grid-cols-2 lg:grid-cols-4";

function Etapa1({ d, set }: { d: RegulacaoExternaData; set: Setter }) {
  return (
    <div className={grid}>
      <Campo id="r-nome" className="sm:col-span-2" label="Nome completo" value={d.nome} onChange={(v) => set((x) => { x.nome = v; })} />
      <Campo id="r-nasc" label="Data de nascimento" value={d.nascimento} onChange={(v) => set((x) => { x.nascimento = v; })} />
      <Campo id="r-idade" label="Idade" value={d.idade} onChange={(v) => set((x) => { x.idade = v; })} />
      <div className="sm:col-span-2"><Escolha label="Sexo (do cadastro — nunca presumido)" opcoes={["Masculino", "Feminino"]} valor={d.sexo} onChange={(v) => set((x) => { x.sexo = v as RegulacaoExternaData["sexo"]; })} /></div>
      <Campo id="r-comorb" className="sm:col-span-2" label="Comorbidades" value={d.comorbidades} onChange={(v) => set((x) => { x.comorbidades = v; })} />
      <Campo id="r-mun" label="Município de origem" value={d.municipioOrigem} onChange={(v) => set((x) => { x.municipioOrigem = v; })} />
      <Campo id="r-adm" label="Adm. hospitalar" value={d.admissaoHosp} onChange={(v) => set((x) => { x.admissaoHosp = v; })} />
      <Campo id="r-uni" label="Unidade solicitante" value={d.unidadeSolicitante} onChange={(v) => set((x) => { x.unidadeSolicitante = v; })} />
      <Campo id="r-setor" label="Setor de origem" value={d.setorOrigem} onChange={(v) => set((x) => { x.setorOrigem = v; })} />
      <Campo id="r-med" label="Médico solicitante" value={d.medicoNome} onChange={(v) => set((x) => { x.medicoNome = v; x.aih.profissional = v; })} />
      <Campo id="r-crm" label="CRM" value={d.medicoCrm} onChange={(v) => set((x) => { x.medicoCrm = v; })} />
    </div>
  );
}

function Etapa2({ d, set, fontes }: { d: RegulacaoExternaData; set: Setter; fontes: Fontes }) {
  return (
    <div className="space-y-3">
      <div className={grid}>
        <Campo id="r-21" className="sm:col-span-2" label="2.1 Motivo/causa da internação" value={d.motivoInternacao} onChange={(v) => set((x) => { x.motivoInternacao = v; })} />
        <div><Campo id="r-22" multiline label="2.2 Sintomas associados" value={d.sintomas} onChange={(v) => set((x) => { x.sintomas = v; })} />
          <Puxar opcoes={[
            { rotulo: "Admissão", texto: textoAdmissao(fontes), aplicar: (t) => set((x) => { x.sintomas = anexar(x.sintomas, t); }) },
            { rotulo: "Evolução", texto: textoEvolucao(fontes), aplicar: (t) => set((x) => { x.sintomas = anexar(x.sintomas, t); }) },
          ]} /></div>
        <Campo id="r-23" label="2.3 Tempo de início" value={d.tempoInicio} onChange={(v) => set((x) => { x.tempoInicio = v; })} />
      </div>
      <Escolha label="2.4 Nível de consciência" opcoes={CONSCIENCIA} valor={d.consciencia} onChange={(v) => set((x) => { x.consciencia = v as string; })} />
      <Campo id="r-gcs" label="Glasgow / RASS" value={d.glasgow} onChange={(v) => set((x) => { x.glasgow = v; })} />
      <Escolha label="2.5 Ventilação" opcoes={VENTILACAO} valor={d.ventilacao} onChange={(v) => set((x) => { x.ventilacao = v as string; })} />
      <Escolha label="2.6 Hemodinâmica" opcoes={HEMODINAMICA} valor={d.hemodinamica} onChange={(v) => set((x) => { x.hemodinamica = v as string; })} />
      <div className={grid}>
        <Campo id="r-dva" label="Drogas vasoativas (quais?)" value={d.dva} onChange={(v) => set((x) => { x.dva = v; })} />
        <Campo id="r-pa" label="PA (mmHg)" value={d.pa} onChange={(v) => set((x) => { x.pa = v; })} />
        <Campo id="r-fc" label="FC (bpm)" value={d.fc} onChange={(v) => set((x) => { x.fc = v; })} />
        <Campo id="r-fr" label="FR (irpm)" value={d.fr} onChange={(v) => set((x) => { x.fr = v; })} />
        <Campo id="r-tax" label="Tax (°C)" value={d.tax} onChange={(v) => set((x) => { x.tax = v; })} />
      </div>
      <Escolha label="2.7 Função renal" opcoes={FUNCAO_RENAL} valor={d.funcaoRenal} onChange={(v) => set((x) => { x.funcaoRenal = v as string; })} />
      <Escolha label="2.8 Déficit neurológico agudo" opcoes={["Não", "Sim"]} valor={d.deficitNeuro} onChange={(v) => set((x) => { x.deficitNeuro = v as RegulacaoExternaData["deficitNeuro"]; })} />
      {d.deficitNeuro === "Sim" && <Campo id="r-defq" label="Qual?" value={d.deficitNeuroQual} onChange={(v) => set((x) => { x.deficitNeuroQual = v; })} />}
      <Escolha multi label="2.9 Eliminações" opcoes={ELIMINACOES} valor={d.eliminacoes} onChange={(v) => set((x) => { x.eliminacoes = v as string[]; })} />
      <Escolha label="2.10 Capacidade funcional (ECOG prévio)" opcoes={ECOG.map((e) => e.v)} valor={d.ecog} onChange={(v) => set((x) => { x.ecog = v as string; })} />
      {d.ecog && <p className="text-xs text-muted-foreground">ECOG {d.ecog}: {ECOG.find((e) => e.v === d.ecog)?.d}</p>}
      <Escolha label="2.11 Precaução" opcoes={PRECAUCAO} valor={d.precaucao} onChange={(v) => set((x) => { x.precaucao = v as string; })} />
    </div>
  );
}

function Etapa3({ d, set }: { d: RegulacaoExternaData; set: Setter }) {
  return (
    <div className="space-y-3">
      <Escolha multi label="3. Indicadores de gravidade (pré-marcados pelos dados registrados; confirme)" opcoes={INDICADORES_GRAVIDADE} valor={d.indicadores} onChange={(v) => set((x) => { x.indicadores = v as string[]; })} />
      <Campo id="r-qual" label="Qual (ex.: ausência de leito de UTI disponível na unidade de origem)" value={d.indicadorQual} onChange={(v) => set((x) => { x.indicadorQual = v; })} />
      <Escolha label="4. Tipo de leito" opcoes={TIPOS_LEITO} valor={d.tipoLeito} onChange={(v) => set((x) => { x.tipoLeito = v as string; })} />
      <Escolha label="5.1 Suspeito ou confirmado de SRAG/VRS" opcoes={["Sim", "Não"]} valor={d.srag} onChange={(v) => set((x) => { x.srag = v as RegulacaoExternaData["srag"]; })} />
      <Escolha label="5.2 Situação respiratória aguda grave" opcoes={["Sim", "Não"]} valor={d.sragGrave} onChange={(v) => set((x) => { x.sragGrave = v as RegulacaoExternaData["sragGrave"]; })} />
      <Escolha multi label="Sinais" opcoes={SINAIS_SRAG} valor={d.sragSinais} onChange={(v) => set((x) => { x.sragSinais = v as string[]; })} />
      <Escolha multi label="Diagnóstico provável" opcoes={DIAG_PROVAVEL_SRAG} valor={d.diagProvavel} onChange={(v) => set((x) => { x.diagProvavel = v as string[]; })} />
      {d.diagProvavel.includes("Outros") && <Campo id="r-diagout" label="Outros: qual?" value={d.diagProvavelOutros} onChange={(v) => set((x) => { x.diagProvavelOutros = v; })} />}
      <Escolha label="VSR (vírus sincicial respiratório)" opcoes={VSR} valor={d.vsr} onChange={(v) => set((x) => { x.vsr = v as string; })} />
    </div>
  );
}

function Etapa4({ d, set, fontes }: { d: RegulacaoExternaData; set: Setter; fontes: Fontes }) {
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">Cada exame com o último resultado e a data. Campo vazio sai como “não realizado” no pacote — nunca em branco.</p>
      <Campo id="r-61" multiline label="6.1 Gasometria" value={d.gasometria} onChange={(v) => set((x) => { x.gasometria = v; })} placeholder="pH · PaO₂ · PaCO₂ · lactato · HCO₃ (data/hora)" />
      <Campo id="r-62" label="6.2 PCR ou procalcitonina" value={d.pcrProcalcitonina} onChange={(v) => set((x) => { x.pcrProcalcitonina = v; })} />
      <Campo id="r-63" label="6.3 Creatinina" value={d.creatinina} onChange={(v) => set((x) => { x.creatinina = v; })} />
      <Campo id="r-64" multiline label="6.4 Imagem relevante" value={d.imagem} onChange={(v) => set((x) => { x.imagem = v; })} />
      <div><Campo id="r-65" multiline label="6.5 Outros exames" value={d.outrosExames} onChange={(v) => set((x) => { x.outrosExames = v; })} />
        <Puxar opcoes={[{ rotulo: "Exames da evolução", texto: textoExames(fontes), aplicar: (t) => set((x) => { x.outrosExames = anexar(x.outrosExames, t); }) }]} /></div>
    </div>
  );
}

function Etapa5({ d, set, fontes }: { d: RegulacaoExternaData; set: Setter; fontes: Fontes }) {
  return (
    <div className="space-y-3">
      <div><Campo id="r-7a" multiline label="7. Quadro clínico" value={d.conclusaoQuadro} onChange={(v) => set((x) => { x.conclusaoQuadro = v; })} />
        <Puxar opcoes={[
          { rotulo: "Admissão", texto: textoAdmissao(fontes), aplicar: (t) => set((x) => { x.conclusaoQuadro = anexar(x.conclusaoQuadro, t); }) },
          { rotulo: "Evolução", texto: textoEvolucao(fontes), aplicar: (t) => set((x) => { x.conclusaoQuadro = anexar(x.conclusaoQuadro, t); }) },
        ]} /></div>
      <div><Campo id="r-7b" multiline label="Sinais de gravidade" value={d.conclusaoSinais} onChange={(v) => set((x) => { x.conclusaoSinais = v; })} />
        <Puxar opcoes={[
          { rotulo: "Admissão", texto: textoAdmissao(fontes), aplicar: (t) => set((x) => { x.conclusaoSinais = anexar(x.conclusaoSinais, t); }) },
          { rotulo: "Evolução", texto: textoEvolucao(fontes), aplicar: (t) => set((x) => { x.conclusaoSinais = anexar(x.conclusaoSinais, t); }) },
        ]} /></div>
      <div className={grid}>
        <Campo id="r-7c" className="sm:col-span-2" label="Necessita de transferência para" value={d.conclusaoDestino} onChange={(v) => set((x) => { x.conclusaoDestino = v; })} />
        <Campo id="r-7d" className="sm:col-span-2" label="Por indicação clínica de" value={d.conclusaoIndicacao} onChange={(v) => set((x) => { x.conclusaoIndicacao = v; x.ficha.motivoTransferencia = x.ficha.motivoTransferencia || v; })} />
        <Campo id="r-dest" className="sm:col-span-2" label="Unidade de destino (se já definida)" value={d.unidadeDestino} onChange={(v) => set((x) => { x.unidadeDestino = v; })} />
        <Campo id="r-esp" className="sm:col-span-2" label="Especialidade de destino" value={d.especialidadeDestino} onChange={(v) => set((x) => { x.especialidadeDestino = v; })} />
      </div>
      <div className="rounded-md border border-border bg-muted/40 p-3 text-sm leading-relaxed"><span className="text-xs font-semibold uppercase text-muted-foreground">Texto do modelo (literal)</span><p className="mt-1">{conclusaoTexto(d)}</p></div>
      <Escolha label="8. Classificação de prioridade (Portaria nº 1.559/2008)" opcoes={PRIORIDADES.map((p) => p.v)} valor={d.prioridade} onChange={(v) => set((x) => { x.prioridade = v as string; })} />
    </div>
  );
}

function Etapa6({ d, set, fontes }: { d: RegulacaoExternaData; set: Setter; fontes: Fontes }) {
  const a = d.aih;
  const c = (k: keyof RegulacaoExternaData["aih"], label: string, extra?: { multiline?: boolean; className?: string }) => (
    <Campo id={`aih-${k}`} label={label} value={String(a[k] ?? "")} multiline={extra?.multiline} className={extra?.className}
      onChange={(v) => set((x) => { (x.aih as Record<string, unknown>)[k] = v; })} />
  );
  return (
    <div className="space-y-3">
      <div className={grid}>
        {c("estabelecimento", "1 · Estabelecimento solicitante", { className: "sm:col-span-2" })}{c("cnes", "2 · CNES")}{c("cnesExecutante", "4 · CNES executante")}
        {c("prontuario", "6 · Nº do prontuário")}{c("cns", "7 · CNS")}{c("cpf", "CPF do paciente")}{c("racaCor", "10 · Raça/cor")}{c("nomeMae", "11 · Nome da mãe")}
        {c("telefone", "12 · Telefone")}{c("responsavel", "13 · Responsável")}{c("telefoneResponsavel", "14 · Telefone do responsável")}{c("endereco", "15 · Endereço")}
        {c("municipio", "16 · Município")}{c("ibge", "17 · Cód. IBGE")}{c("uf", "18 · UF")}{c("cep", "19 · CEP")}
      </div>
      <div>{c("sinaisSintomas", "20 · Principais sinais e sintomas clínicos", { multiline: true })}
        <Puxar opcoes={[
          { rotulo: "Admissão", texto: textoAdmissao(fontes), aplicar: (t) => set((x) => { x.aih.sinaisSintomas = anexar(x.aih.sinaisSintomas, t); }) },
          { rotulo: "Evolução", texto: textoEvolucao(fontes), aplicar: (t) => set((x) => { x.aih.sinaisSintomas = anexar(x.aih.sinaisSintomas, t); }) },
        ]} /></div>
      {c("condicoes", "21 · Condições que justificam a internação", { multiline: true })}
      <div>{c("resultados", "22 · Principais resultados de provas diagnósticas", { multiline: true })}
        <Puxar opcoes={[{ rotulo: "Exames da evolução", texto: textoExames(fontes), aplicar: (t) => set((x) => { x.aih.resultados = anexar(x.aih.resultados, t); }) }]} /></div>
      <div className={grid}>
        {c("diagnosticoInicial", "23 · Diagnóstico (hipóteses diagnósticas da evolução)", { className: "sm:col-span-2" })}{c("cidPrincipal", "24 · CID 10 principal")}{c("cidSecundario", "25 · CID 10 secundário")}
        {c("cidAssociadas", "26 · CID 10 causas associadas")}{c("procedimento", "27 · Procedimento solicitado", { className: "sm:col-span-2" })}{c("codigoProcedimento", "28 · Código SIGTAP")}
        {c("clinica", "29 · Clínica")}{c("docNumero", "32 · Nº documento do profissional")}{c("profissional", "33 · Profissional solicitante")}{c("dataSolicitacao", "34 · Data da solicitação")}
      </div>
      <Escolha label="30 · Caráter da internação" opcoes={["Urgência", "Eletiva"]} valor={a.carater} onChange={(v) => set((x) => { x.aih.carater = (v || "Urgência") as RegulacaoExternaData["aih"]["carater"]; })} />
      <Escolha label="31 · Documento do profissional" opcoes={["CNS", "CPF"]} valor={a.docTipo} onChange={(v) => set((x) => { x.aih.docTipo = (v || "CNS") as "CNS" | "CPF"; })} />
      <Escolha multi label="36–38 · Causas externas (se houver)" opcoes={CAUSAS_EXTERNAS} valor={a.causaExterna} onChange={(v) => set((x) => { x.aih.causaExterna = v as string[]; })} />
      <p className="text-xs text-muted-foreground">Campos 3 (executante) e 46–52 (autorização) são preenchidos pela Central.</p>
    </div>
  );
}

function Lista<T extends Record<string, string>>({ titulo, itens, colunas, novo, onChange }: { titulo: string; itens: T[]; colunas: { k: keyof T; label: string; opcoes?: readonly string[] }[]; novo: T; onChange: (v: T[]) => void }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between"><h4 className="text-xs font-semibold uppercase text-muted-foreground">{titulo}</h4>
        <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={() => onChange([...itens, { ...novo }])}><Plus className="h-3.5 w-3.5" /> Adicionar</Button></div>
      {itens.length === 0 && <p className="text-xs text-muted-foreground">Nenhum.</p>}
      {itens.map((it, i) => (
        <div key={i} className="flex flex-wrap items-end gap-2">
          {colunas.map((c) => (
            <div key={String(c.k)} className="min-w-[8rem] flex-1">
              <Label className="text-[11px]">{c.label}</Label>
              {c.opcoes
                ? <select aria-label={c.label} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={it[c.k]} onChange={(e) => onChange(itens.map((x, j) => (j === i ? { ...x, [c.k]: e.target.value } : x)))}>{c.opcoes.map((o) => <option key={o}>{o}</option>)}</select>
                : <Input value={it[c.k]} aria-label={c.label} onChange={(e) => onChange(itens.map((x, j) => (j === i ? { ...x, [c.k]: e.target.value } : x)))} />}
            </div>
          ))}
          <Button type="button" size="icon" variant="ghost" aria-label="Remover" onClick={() => onChange(itens.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ))}
    </section>
  );
}

function Etapa7({ d, set }: { d: RegulacaoExternaData; set: Setter }) {
  const f = d.ficha;
  return (
    <div className="space-y-3">
      <Campo id="f-diag" label="Diagnóstico" value={f.diagnostico} onChange={(v) => set((x) => { x.ficha.diagnostico = v; })} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo id="f-mi" label="Motivo da internação" value={f.motivoInternacao} onChange={(v) => set((x) => { x.ficha.motivoInternacao = v; })} />
        <Campo id="f-mt" label="Motivo da transferência" value={f.motivoTransferencia} onChange={(v) => set((x) => { x.ficha.motivoTransferencia = v; })} />
      </div>
      <Escolha label="Presença de infecção na admissão?" opcoes={["Sim", "Não"]} valor={f.infeccaoAdmissao} onChange={(v) => set((x) => { x.ficha.infeccaoAdmissao = v as RegulacaoExternaData["ficha"]["infeccaoAdmissao"]; })} />
      {f.infeccaoAdmissao === "Sim" && <Campo id="f-iq" label="Especifique" value={f.infeccaoQual} onChange={(v) => set((x) => { x.ficha.infeccaoQual = v; })} />}
      <Escolha label="Procedência" opcoes={PROCEDENCIA} valor={f.procedencia} onChange={(v) => set((x) => { x.ficha.procedencia = v as string; })} />
      {["Unidade de saúde", "Outro"].includes(f.procedencia) && <Campo id="f-pq" label="Especifique" value={f.procedenciaQual} onChange={(v) => set((x) => { x.ficha.procedenciaQual = v; })} />}
      <Lista titulo="Dispositivos invasivos" itens={f.dispositivos} novo={{ tipo: "AVP", inicio: "", fim: "em uso" }}
        colunas={[{ k: "tipo", label: "Dispositivo", opcoes: DISPOSITIVOS_FICHA }, { k: "inicio", label: "Início" }, { k: "fim", label: "Término" }]}
        onChange={(v) => set((x) => { x.ficha.dispositivos = v; })} />
      <Escolha label="Realizou cirurgia nos últimos 30 dias?" opcoes={["Sim", "Não"]} valor={f.cirurgia30d} onChange={(v) => set((x) => { x.ficha.cirurgia30d = v as RegulacaoExternaData["ficha"]["cirurgia30d"]; })} />
      <Escolha label="Utilizou prótese?" opcoes={["Sim", "Não"]} valor={f.protese} onChange={(v) => set((x) => { x.ficha.protese = v as RegulacaoExternaData["ficha"]["protese"]; })} />
      <Lista titulo="Culturas" itens={f.culturas} novo={{ data: "", material: "", microrganismo: "Em andamento", perfil: "" }}
        colunas={[{ k: "data", label: "Data da coleta" }, { k: "material", label: "Material" }, { k: "microrganismo", label: "Microrganismo" }, { k: "perfil", label: "Perfil de resistência" }]}
        onChange={(v) => set((x) => { x.ficha.culturas = v; })} />
      <Lista titulo="Antimicrobianos (últimos 30 dias)" itens={f.antimicrobianos} novo={{ nome: "", inicio: "", fim: "" }}
        colunas={[{ k: "nome", label: "Antimicrobiano" }, { k: "inicio", label: "Início" }, { k: "fim", label: "Término" }]}
        onChange={(v) => set((x) => { x.ficha.antimicrobianos = v; })} />
    </div>
  );
}
