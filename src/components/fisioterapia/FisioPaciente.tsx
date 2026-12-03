import { useEffect, useMemo, useState } from "react";
import { Printer, Loader2, CheckCircle2, Ban, Save, Wand2 } from "lucide-react";
import { ModulePatientStrip, type StripTile } from "@/components/multi/ModulePatientStrip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { formatDocCode, DOC_PREFIXES } from "@/lib/docPrefixes";
import type { HeaderPatient } from "@/lib/documentHeaderLayout";
import type { Json } from "@/integrations/supabase/types";
import {
  TURNOS_FISIO, SUPORTE_O2, PADRAO_VENT, SECRECAO, ASPECTO_SECRECAO, MODOS_VM, RASS, MRC, CONDUTAS_VIA_AEREA, CONDUTAS_DESMAME,
  CONDUTAS_CINESIO, PARAMETROS_VM, SIGTAP_FISIO, BUNDLE_PAV, RASS_ALVO_PADRAO,
  turnoDe, mecanicaVentilatoria, relacaoPF, rassNoAlvo, dispositivosDaEvolucao, viaAerea, drogasDaPrescricao, DVA_RE, SEDATIVO_RE,
  sugerirSigtap, formatarSigtap, nomeSigtap, preencherPavDoMapa, conformidadePav, textoEvolucao, conferirEvolucao, rassTexto, rotuloTurno,
  type TurnoFisio, type ParametrosVM, type ItensPav, type ItemPavKey, type MapaTurno,
} from "@/lib/fisioterapia";
import { useFisioPaciente, useFisioAcoes, type BundlePavRow, type EvolucaoFisioRow } from "@/hooks/useFisioterapia";
import { printEvolucaoFisio } from "@/lib/printFisioterapia";

/**
 * Fisioterapia do paciente (C4/ARS-08) — prancheta 5: mapa do turno, evolucao
 * com procedimento SIGTAP e bundle PAV. Cada dado mostra a origem.
 */
type Aba = "mapa" | "evol" | "pav";
type Origem = "Sinais vitais" | "Prescrição" | "Evolução médica" | "Calculado" | "Fisioterapeuta";
const ORIGEM_COR: Record<Origem, string> = {
  "Sinais vitais": "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  "Prescrição": "bg-blue-500/10 text-blue-700 dark:text-blue-300",
  "Evolução médica": "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  "Calculado": "bg-muted text-muted-foreground",
  "Fisioterapeuta": "bg-amber-500/10 text-amber-800 dark:text-amber-300",
};
const numOrNull = (s: string): number | null => { const t = String(s ?? "").replace(",", ".").trim(); if (!t) return null; const n = Number(t); return Number.isFinite(n) ? n : null; };
const fmt = (n: number | null | undefined, suf = "") => (n === null || n === undefined ? "—" : `${n.toLocaleString("pt-BR")}${suf}`);
const dmy = (d: Date | null) => (d ? d.toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit" }) : "—");

function Tag({ o }: { o: Origem }) {
  return <span className={cn("w-fit rounded px-1.5 py-0.5 text-[10px] font-semibold", ORIGEM_COR[o])}>{o}</span>;
}
function Pill({ on, children, onClick, disabled, tom }: { on: boolean; children: React.ReactNode; onClick: () => void; disabled?: boolean; tom?: "n" }) {
  return (
    <button type="button" disabled={disabled} aria-pressed={on} onClick={onClick}
      className={cn("min-h-10 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60",
        on ? (tom === "n" ? "border-destructive bg-destructive font-semibold text-destructive-foreground" : "border-primary bg-primary font-semibold text-primary-foreground") : "border-border bg-background hover:bg-muted")}>
      {children}
    </button>
  );
}
function Grupo({ titulo, origem, children }: { titulo: string; origem?: Origem; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2"><span className="text-xs font-semibold text-muted-foreground">{titulo}</span>{origem && <Tag o={origem} />}</div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
function Dado({ rotulo, valor, sub, origem }: { rotulo: string; valor: string; sub?: string; origem: Origem }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-border bg-background p-3">
      <span className="text-xs text-muted-foreground">{rotulo}</span>
      <span className="text-base font-bold tabular-nums">{valor}</span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
      <Tag o={origem} />
    </div>
  );
}

interface FormMapa {
  suporte: string | null; padrao: string | null; dispneia: string; ausculta: string; secrecao: string | null; aspecto: string | null; rx: string;
  modo: string | null; vm: Record<string, string>; glasgow: string; rass: number | null; alvoMin: number; alvoMax: number; mrc: string | null; ims: string;
  gaso: Record<string, string>; viaAerea: string[]; desmame: string[]; cinesio: string[];
}
const FORM_VAZIO: FormMapa = {
  suporte: null, padrao: null, dispneia: "", ausculta: "", secrecao: null, aspecto: null, rx: "", modo: null, vm: {}, glasgow: "",
  rass: null, alvoMin: RASS_ALVO_PADRAO.min, alvoMax: RASS_ALVO_PADRAO.max, mrc: null, ims: "", gaso: {}, viaAerea: [], desmame: [], cinesio: [],
};

export function FisioPaciente({ patientId, podeRegistrar, podeBundle, base }: { patientId: string; podeRegistrar: boolean; podeBundle: boolean; base: HeaderPatient }) {
  const [aba, setAba] = useState<Aba>("mapa");
  const agora = useMemo(() => new Date(), []);
  const atual = turnoDe(agora);
  const [turno, setTurno] = useState<TurnoFisio>(atual.turno);
  const dia = atual.data;
  const { fontes, evolucoes, bundles } = useFisioPaciente(patientId);
  const acoes = useFisioAcoes(patientId);

  const f = fontes.data;
  const disp = useMemo(() => dispositivosDaEvolucao(f?.devices), [f?.devices]);
  const via = useMemo(() => viaAerea(disp, agora), [disp, agora]);
  const dva = useMemo(() => drogasDaPrescricao(f?.itens, DVA_RE), [f?.itens]);
  const sed = useMemo(() => drogasDaPrescricao(f?.itens, SEDATIVO_RE), [f?.itens]);
  const sv = f?.ssvv ?? null;

  // Ultima evolucao valida: o mapa do turno parte dela (ventilador nao muda a cada turno)
  const evValidas = (evolucoes.data ?? []).filter((e) => !e.anulado_em);
  const ultima = evValidas[0] ?? null;
  const [form, setForm] = useState<FormMapa>(FORM_VAZIO);
  const [carregadoDe, setCarregadoDe] = useState<string | null>(null);
  useEffect(() => {
    if (evolucoes.isLoading || carregadoDe !== null) return;
    setCarregadoDe(ultima?.id ?? "nenhuma");
    if (!ultima) { setForm({ ...FORM_VAZIO, suporte: via.tipo ? "VM" : null }); return; }
    const a = (ultima.avaliacao ?? {}) as Record<string, unknown>;
    const ve = (ultima.ventilacao ?? {}) as Record<string, unknown>;
    const p = (ve.parametros ?? {}) as Record<string, number | null>;
    const alvo = (a.rassAlvo ?? RASS_ALVO_PADRAO) as { min: number; max: number };
    setForm({
      ...FORM_VAZIO,
      suporte: (ve.suporte as string) ?? (via.tipo ? "VM" : null), padrao: (a.padrao as string) ?? null, modo: (ve.modo as string) ?? null,
      vm: Object.fromEntries(Object.entries(p).filter(([, x]) => typeof x === "number").map(([k, x]) => [k, String(x)])),
      alvoMin: alvo.min, alvoMax: alvo.max,
    });
  }, [evolucoes.isLoading, ultima, carregadoDe, via.tipo]);

  const set = <K extends keyof FormMapa>(k: K, val: FormMapa[K]) => setForm((s) => ({ ...s, [k]: val }));
  const toggle = (k: "viaAerea" | "desmame" | "cinesio", item: string) => setForm((s) => ({ ...s, [k]: s[k].includes(item) ? s[k].filter((x) => x !== item) : [...s[k], item] }));

  const vmNum: ParametrosVM = Object.fromEntries(PARAMETROS_VM.map((p) => [p.key, numOrNull(form.vm[p.key] ?? "")])) as ParametrosVM;
  const mec = mecanicaVentilatoria(vmNum);
  const gasoNum = Object.fromEntries(["ph", "pao2", "paco2", "hco3", "be", "lactato", "hb"].map((k) => [k, numOrNull(form.gaso[k] ?? "")])) as Record<string, number | null>;
  const pf = relacaoPF(gasoNum.pao2, vmNum.fio2);
  const alvo = { min: form.alvoMin, max: form.alvoMax };
  const noAlvo = rassNoAlvo(form.rass, alvo);
  const condutas = [...form.viaAerea, ...form.cinesio];

  const mapa: MapaTurno = {
    fc: sv?.freq_cardiaca, pas: sv?.pressao_sistolica, pad: sv?.pressao_diastolica, frPaciente: sv?.freq_respiratoria, spo2: sv?.spo2,
    dva, sedativos: sed, suporte: form.suporte, padrao: form.padrao, dispneia: form.dispneia || null, ausculta: form.ausculta || null,
    secrecao: form.secrecao, aspecto: form.aspecto, rx: form.rx || null, via, modo: form.modo, vm: vmNum,
    glasgow: form.glasgow || null, rass: form.rass, rassAlvo: alvo, mrc: form.mrc, ims: numOrNull(form.ims),
    gaso: { ...gasoNum, hora: form.gaso.hora || null }, condutas, desmame: form.desmame.join(", ") || null,
  };

  const bundleTurno = (bundles.data ?? []).find((b) => b.data === dia && b.turno === turno) ?? null;
  const tiles: StripTile[] = [
    { label: "Via aérea", value: via.tipo ? `${via.tipo === "IOT" ? "TOT" : "TQT"} · D${via.diasVm ?? "—"} de VM` : "Sem via aérea artificial", hint: "Dispositivos da última evolução médica" },
    { label: `Bundle PAV · ${rotuloTurno(turno).toLowerCase()}`, value: bundleTurno ? `${bundleTurno.conforme} de ${bundleTurno.total} itens` : via.tipo ? "Não registrado" : "Sem VM", tone: via.tipo && !bundleTurno ? "warning" : bundleTurno && bundleTurno.conforme < bundleTurno.total ? "warning" : "neutral" },
    { label: "Evolução do turno", value: evValidas.some((e) => turnoDe(new Date(e.data_hora)).data === dia && e.turno === turno) ? "Assinada" : "Pendente" },
  ];

  const carregando = fontes.isLoading || evolucoes.isLoading || bundles.isLoading;
  const erro = fontes.error || evolucoes.error || bundles.error;

  return (
    <div className="space-y-4">
      <ModulePatientStrip patientId={patientId} moduleLabel="Fisioterapia" tiles={tiles} />
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Fisioterapia" className="flex flex-1 flex-wrap gap-1 border-b border-border">
          {([["mapa", "Mapa do turno"], ["evol", "Evolução e procedimento SIGTAP"], ["pav", "Bundle PAV"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={aba === k} type="button" onClick={() => setAba(k)}
              className={cn("border-b-[3px] px-4 py-3 text-sm font-semibold", aba === k ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>{l}</button>
          ))}
        </div>
        <div className="flex items-center gap-1" aria-label="Turno">
          {TURNOS_FISIO.map((t) => <Pill key={t.key} on={turno === t.key} onClick={() => setTurno(t.key)}>{t.label} <span className="text-xs opacity-75">{t.faixa}</span></Pill>)}
        </div>
      </div>
      {!podeRegistrar && <p className="text-xs text-muted-foreground">Modo leitura — a evolução é da fisioterapeuta.{podeBundle ? " O bundle PAV também pode ser registrado pela enfermagem." : ""}</p>}
      {erro ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">Não foi possível carregar os dados da fisioterapia: {String((erro as Error).message ?? erro)}</div>
      ) : carregando ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</div>
      ) : aba === "mapa" ? (
        <div className="space-y-4">
          <section className="space-y-3 rounded-lg border border-border bg-card p-4">
            <h3 className="text-sm font-semibold">Monitorização e drogas</h3>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Dado rotulo="FC · PA" valor={`${fmt(sv?.freq_cardiaca)} · ${sv?.pressao_sistolica ? `${sv.pressao_sistolica}x${sv.pressao_diastolica ?? "—"}` : "—"}`} sub={sv ? `SSVV ${new Date(sv.data_hora).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "Sem sinais vitais"} origem="Sinais vitais" />
              <Dado rotulo="FR · SpO₂" valor={`${fmt(sv?.freq_respiratoria)} · ${fmt(sv?.spo2, "%")}`} origem="Sinais vitais" />
              <Dado rotulo="DVA" valor={dva.join(", ") || "Nenhuma"} origem="Prescrição" />
              <Dado rotulo="Sedativo" valor={sed.join(" + ") || "Nenhum"} origem="Prescrição" />
            </div>
            <Grupo titulo="Suporte de O₂" origem="Fisioterapeuta">{SUPORTE_O2.map((x) => <Pill key={x} disabled={!podeRegistrar} on={form.suporte === x} onClick={() => set("suporte", x)}>{x}</Pill>)}</Grupo>
            <Grupo titulo="Padrão ventilatório">{PADRAO_VENT.map((x) => <Pill key={x} disabled={!podeRegistrar} on={form.padrao === x} onClick={() => set("padrao", x)}>{x}</Pill>)}</Grupo>
            <Grupo titulo="Secreção">{SECRECAO.map((x) => <Pill key={x} disabled={!podeRegistrar} on={form.secrecao === x} onClick={() => set("secrecao", x)}>{x}</Pill>)}</Grupo>
            {form.secrecao && form.secrecao !== "Ausente" && (
              <Grupo titulo="Aspecto">{ASPECTO_SECRECAO.map((x) => <Pill key={x} disabled={!podeRegistrar} on={form.aspecto === x} onClick={() => set("aspecto", x)}>{x}</Pill>)}</Grupo>
            )}
            <div className="grid gap-3 md:grid-cols-3">
              <div><Label htmlFor="fis-ausculta" className="text-xs">Ausculta pulmonar</Label><Input id="fis-ausculta" disabled={!podeRegistrar} value={form.ausculta} onChange={(e) => set("ausculta", e.target.value)} placeholder="MV presente, roncos difusos" /></div>
              <div><Label htmlFor="fis-dispneia" className="text-xs">Dispneia</Label><Input id="fis-dispneia" disabled={!podeRegistrar} value={form.dispneia} onChange={(e) => set("dispneia", e.target.value)} placeholder="Não avaliável" /></div>
              <div><Label htmlFor="fis-rx" className="text-xs">RX (laudo/data)</Label><Input id="fis-rx" disabled={!podeRegistrar} value={form.rx} onChange={(e) => set("rx", e.target.value)} placeholder="Opacidade em base D · 24/11" /></div>
            </div>
          </section>

          <section className="space-y-3 rounded-lg border border-border bg-card p-4">
            <h3 className="text-sm font-semibold">Ventilação mecânica</h3>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <Dado rotulo="Dias de VAA · VM" valor={`${fmt(via.diasVaa)} · ${fmt(via.diasVm)}`} sub={via.inicioVm ? `VM desde ${dmy(via.inicioVm)}` : "Sem IOT/TQT na última evolução médica"} origem="Evolução médica" />
              <Dado rotulo="Driving pressure" valor={fmt(mec.drivingPressure, " cmH₂O")} sub={`Complacência estática ${fmt(mec.complacencia, " mL/cmH₂O")}`} origem="Calculado" />
              <Dado rotulo="Pressão do cuff" valor={fmt(vmNum.cuff, " cmH₂O")} sub="→ item do bundle PAV marcado sozinho" origem="Fisioterapeuta" />
            </div>
            {form.suporte === "VM" && <Grupo titulo="Modo">{MODOS_VM.map((x) => <Pill key={x} disabled={!podeRegistrar} on={form.modo === x} onClick={() => set("modo", x)}>{x}</Pill>)}</Grupo>}
            {form.suporte && form.suporte !== "AA" && (
              <div className="grid grid-cols-3 gap-2 md:grid-cols-5 lg:grid-cols-10">
                {PARAMETROS_VM.filter((p) => form.suporte === "VM" || p.key === "fio2").map((p) => (
                  <div key={p.key}><Label htmlFor={`fis-vm-${p.key}`} className="text-xs">{p.label}{p.unidade ? ` (${p.unidade})` : ""}</Label>
                    <Input id={`fis-vm-${p.key}`} inputMode="decimal" disabled={!podeRegistrar} value={form.vm[p.key] ?? ""} onChange={(e) => set("vm", { ...form.vm, [p.key]: e.target.value })} /></div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3 rounded-lg border border-border bg-card p-4">
            <h3 className="text-sm font-semibold">Neurológico, funcional e gasometria</h3>
            <div className="grid gap-3 md:grid-cols-3">
              <div><Label htmlFor="fis-glasgow" className="text-xs">Glasgow</Label><Input id="fis-glasgow" disabled={!podeRegistrar} value={form.glasgow} onChange={(e) => set("glasgow", e.target.value)} placeholder="15 / sedado" /></div>
              <div><Label htmlFor="fis-ims" className="text-xs">IMS (0–10)</Label><Input id="fis-ims" inputMode="numeric" disabled={!podeRegistrar} value={form.ims} onChange={(e) => set("ims", e.target.value)} /></div>
              <div className="flex items-end gap-2"><div><Label className="text-xs">Alvo RASS</Label>
                <div className="flex gap-1"><Input className="w-16" inputMode="numeric" disabled={!podeRegistrar} value={String(form.alvoMin)} onChange={(e) => set("alvoMin", numOrNull(e.target.value) ?? RASS_ALVO_PADRAO.min)} />
                  <span className="self-center">a</span><Input className="w-16" inputMode="numeric" disabled={!podeRegistrar} value={String(form.alvoMax)} onChange={(e) => set("alvoMax", numOrNull(e.target.value) ?? RASS_ALVO_PADRAO.max)} /></div></div>
                <span className="pb-2 text-xs text-muted-foreground">da prescrição médica</span></div>
            </div>
            <Grupo titulo={`RASS (alvo ${rassTexto(alvo.min)} a ${rassTexto(alvo.max)})`}>{RASS.map((x) => <Pill key={x} disabled={!podeRegistrar} on={form.rass === x} onClick={() => set("rass", x)}>{rassTexto(x)}</Pill>)}</Grupo>
            {noAlvo !== null && (
              <p className={cn("rounded-md px-2 py-1.5 text-xs font-semibold", noAlvo ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300" : "bg-destructive/10 text-destructive")}>
                {noAlvo ? "Dentro do alvo: bundle \"sedação adequada\" = S" : "Fora do alvo: bundle \"sedação adequada\" = N — comunicar o médico"}
              </p>
            )}
            <Grupo titulo="Força muscular (MRC, grau)">{MRC.map((x) => <Pill key={x} disabled={!podeRegistrar} on={form.mrc === x} onClick={() => set("mrc", x)}>{x}</Pill>)}</Grupo>
            <div>
              <span className="text-xs font-semibold text-muted-foreground">Gasometria arterial</span> <Tag o="Fisioterapeuta" />
              <div className="mt-1 grid grid-cols-4 gap-2 md:grid-cols-8">
                {[["hora", "Hora"], ["ph", "pH"], ["pao2", "PaO₂"], ["paco2", "PaCO₂"], ["hco3", "HCO₃"], ["be", "BE"], ["lactato", "Lactato"], ["hb", "Hb"]].map(([k, l]) => (
                  <div key={k}><Label htmlFor={`fis-gaso-${k}`} className="text-xs">{l}</Label><Input id={`fis-gaso-${k}`} type={k === "hora" ? "time" : "text"} inputMode={k === "hora" ? undefined : "decimal"} disabled={!podeRegistrar} value={form.gaso[k] ?? ""} onChange={(e) => set("gaso", { ...form.gaso, [k]: e.target.value })} /></div>
                ))}
              </div>
              <p className="mt-1 text-sm">P/F <b>{pf ?? "—"}</b> <Tag o="Calculado" /> {pf !== null && <span className="text-xs text-muted-foreground">com FiO₂ {fmt(vmNum.fio2, "%")}</span>}</p>
            </div>
          </section>

          <section className="space-y-3 rounded-lg border border-border bg-card p-4">
            <h3 className="text-sm font-semibold">Conduta do turno</h3>
            <Grupo titulo="Via aérea e circuito">{CONDUTAS_VIA_AEREA.map((x) => <Pill key={x} disabled={!podeRegistrar} on={form.viaAerea.includes(x)} onClick={() => toggle("viaAerea", x)}>{x}</Pill>)}</Grupo>
            <Grupo titulo="Desmame">{CONDUTAS_DESMAME.map((x) => <Pill key={x} disabled={!podeRegistrar} on={form.desmame.includes(x)} onClick={() => toggle("desmame", x)}>{x}</Pill>)}</Grupo>
            <Grupo titulo="Cinesioterapia">{CONDUTAS_CINESIO.map((x) => <Pill key={x} disabled={!podeRegistrar} on={form.cinesio.includes(x)} onClick={() => toggle("cinesio", x)}>{x}</Pill>)}</Grupo>
            {podeRegistrar && <div className="flex justify-end"><Button onClick={() => setAba("evol")}>Ir para evolução e SIGTAP</Button></div>}
          </section>
        </div>
      ) : aba === "evol" ? (
        <Evolucao
          patientId={patientId} base={base} turno={turno} dia={dia} mapa={mapa} form={form} via={via} dva={dva} sed={sed}
          sv={sv} vmNum={vmNum} gasoNum={gasoNum} evolucoes={evolucoes.data ?? []} bundles={bundles.data ?? []} podeRegistrar={podeRegistrar} acoes={acoes}
        />
      ) : (
        <Bundle
          patientId={patientId} dia={dia} turno={turno} bundles={bundles.data ?? []} existente={bundleTurno}
          sugestao={preencherPavDoMapa({ cuff: vmNum.cuff, rass: form.rass, rassAlvo: alvo })} temVM={!!via.tipo} inicioVm={via.inicioVm}
          podeBundle={podeBundle} salvar={acoes.salvarBundle}
        />
      )}
    </div>
  );
}

// ── Evolucao e SIGTAP ────────────────────────────────────────────────────────
function Evolucao(props: {
  patientId: string; base: HeaderPatient; turno: TurnoFisio; dia: string; mapa: MapaTurno; form: FormMapa;
  via: ReturnType<typeof viaAerea>; dva: string[]; sed: string[]; sv: { freq_cardiaca: number | null; pressao_sistolica: number | null; pressao_diastolica: number | null; freq_respiratoria: number | null; spo2: number | null } | null;
  vmNum: ParametrosVM; gasoNum: Record<string, number | null>; evolucoes: EvolucaoFisioRow[]; bundles: BundlePavRow[]; podeRegistrar: boolean;
  acoes: ReturnType<typeof useFisioAcoes>;
}) {
  const { form, mapa } = props;
  const gerado = textoEvolucao(mapa);
  const [texto, setTexto] = useState(gerado);
  const [editado, setEditado] = useState(false);
  useEffect(() => { if (!editado) setTexto(gerado); }, [gerado, editado]);
  const sug = sugerirSigtap({ suporte: form.suporte, temDva: props.dva.length > 0 });
  const [sigtap, setSigtap] = useState<string | null>(sug?.codigo ?? null);
  const [anulando, setAnulando] = useState<{ id: string; motivo: string } | null>(null);
  const faltando = conferirEvolucao({ suporte: form.suporte, modo: form.modo, texto, sigtap: sigtap ? [sigtap] : [] });

  const assinar = () => {
    const agora = new Date();
    props.acoes.registrarEvolucao.mutate({
      internacao_id: props.patientId, data_hora: agora.toISOString(), turno: props.turno,
      avaliacao: {
        fc: props.sv?.freq_cardiaca ?? null, pas: props.sv?.pressao_sistolica ?? null, pad: props.sv?.pressao_diastolica ?? null,
        fr: props.sv?.freq_respiratoria ?? null, spo2: props.sv?.spo2 ?? null, dva: props.dva, sedativos: props.sed,
        padrao: form.padrao, dispneia: form.dispneia || null, ausculta: form.ausculta || null, secrecao: form.secrecao, aspecto: form.aspecto, rx: form.rx || null,
        glasgow: form.glasgow || null, rass: form.rass, rassAlvo: { min: form.alvoMin, max: form.alvoMax }, mrc: form.mrc, ims: mapa.ims ?? null,
        gasometria: { ...props.gasoNum, hora: form.gaso.hora || null },
      } as Json,
      ventilacao: {
        suporte: form.suporte, modo: form.suporte === "VM" ? form.modo : null, parametros: props.vmNum as Json,
        viaTipo: props.via.tipo, diasVaa: props.via.diasVaa, diasVm: props.via.diasVm,
        inicioVm: props.via.inicioVm ? props.via.inicioVm.toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" }) : null,
      } as Json,
      condutas: { viaAerea: form.viaAerea, desmame: form.desmame, cinesio: form.cinesio } as Json,
      procedimentos_sigtap: sigtap ? [sigtap] : [], texto_gerado: texto.trim(), doc_code: formatDocCode(DOC_PREFIXES.fisioEvolucao, agora),
    }, { onSuccess: () => setEditado(false) });
  };

  const imprimir = (e: EvolucaoFisioRow) => {
    const win = window.open("", "_blank", "width=794,height=1123");
    const t = turnoDe(new Date(e.data_hora));
    const b = props.bundles.find((x) => x.data === t.data && x.turno === e.turno) ?? null;
    void printEvolucaoFisio(props.patientId, props.base, e, (b?.itens as ItensPav) ?? null, win);
  };

  return (
    <div className="space-y-4">
      {props.podeRegistrar && (
        <>
          <section className="space-y-3 rounded-lg border border-border bg-card p-4">
            <h3 className="text-sm font-semibold">Procedimento SIGTAP do atendimento</h3>
            {sug && <p className="text-xs text-muted-foreground">Sugerido pelo sistema: {sug.motivo}</p>}
            <div className="grid gap-2 md:grid-cols-2">
              {SIGTAP_FISIO.map((s) => (
                <Pill key={s.codigo} on={sigtap === s.codigo} onClick={() => setSigtap(s.codigo)}>
                  <span className="font-mono text-xs">{formatarSigtap(s.codigo)}</span> · {s.nome}
                </Pill>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Na ficha em papel o código 03.02.04.001-3 aparece duas vezes; no sistema ele entra uma vez só.</p>
          </section>
          <section className="space-y-3 rounded-lg border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold">Evolução · {rotuloTurno(props.turno)}</h3>
              <span className="text-xs text-muted-foreground">Texto montado a partir do mapa do turno; edite antes de assinar.</span>
              {editado && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { setEditado(false); setTexto(gerado); }}><Wand2 className="mr-1 h-3.5 w-3.5" /> Remontar do mapa</Button>}
            </div>
            <Textarea className="min-h-[140px]" value={texto} onChange={(e) => { setTexto(e.target.value); setEditado(true); }} />
            {faltando.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">Falta: {faltando.join(", ")}.</p>}
            <div className="flex justify-end">
              <Button disabled={faltando.length > 0 || props.acoes.registrarEvolucao.isPending} onClick={assinar}>
                {props.acoes.registrarEvolucao.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1 h-4 w-4" />}
                Assinar evolução do turno
              </Button>
            </div>
          </section>
        </>
      )}
      <section className="rounded-lg border border-border bg-card p-4">
        <h3 className="mb-2 text-sm font-semibold">Evoluções registradas</h3>
        {props.evolucoes.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma evolução de fisioterapia.</p> : (
          <ul className="divide-y divide-border">
            {props.evolucoes.map((e) => (
              <li key={e.id} className="space-y-1 py-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("font-semibold", e.anulado_em && "text-muted-foreground line-through")}>
                    {new Date(e.data_hora).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · {rotuloTurno(e.turno)}
                  </span>
                  <span className="text-muted-foreground">{e.procedimentos_sigtap.map((c) => `${formatarSigtap(c)} ${nomeSigtap(c) ?? ""}`).join(", ") || "—"} · {e.registrado_por_nome ?? "—"}</span>
                  {e.anulado_em && <span className="text-xs text-destructive">Anulada: {e.motivo_anulacao}</span>}
                  <span className="ml-auto flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => imprimir(e)}><Printer className="mr-1 h-3.5 w-3.5" /> FIS-EVO</Button>
                    {props.podeRegistrar && !e.anulado_em && <Button size="sm" variant="ghost" onClick={() => setAnulando({ id: e.id, motivo: "" })}><Ban className="mr-1 h-3.5 w-3.5" /> Anular</Button>}
                  </span>
                </div>
                {e.texto_gerado && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{e.texto_gerado}</p>}
                {anulando?.id === e.id && (
                  <div className="flex items-center gap-2">
                    <Input autoFocus placeholder="Motivo da anulação" value={anulando.motivo} onChange={(ev) => setAnulando({ ...anulando, motivo: ev.target.value })} />
                    <Button size="sm" variant="destructive" disabled={anulando.motivo.trim().length < 3 || props.acoes.anularEvolucao.isPending}
                      onClick={() => props.acoes.anularEvolucao.mutate({ id: e.id, motivo: anulando.motivo }, { onSuccess: () => setAnulando(null) })}>Anular</Button>
                    <Button size="sm" variant="ghost" onClick={() => setAnulando(null)}>Voltar</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ── Bundle PAV ───────────────────────────────────────────────────────────────
function Bundle(props: {
  patientId: string; dia: string; turno: TurnoFisio; bundles: BundlePavRow[]; existente: BundlePavRow | null; sugestao: ItensPav;
  temVM: boolean; inicioVm: Date | null; podeBundle: boolean; salvar: ReturnType<typeof useFisioAcoes>["salvarBundle"];
}) {
  const inicial: ItensPav = { ...props.sugestao, ...((props.existente?.itens as ItensPav) ?? {}) };
  const [itens, setItens] = useState<ItensPav>(inicial);
  const chave = `${props.dia}-${props.turno}-${props.existente?.atualizado_em ?? ""}`;
  const [chaveAtual, setChaveAtual] = useState(chave);
  if (chave !== chaveAtual) { setChaveAtual(chave); setItens(inicial); }
  const conf = conformidadePav(itens);

  // Grade dos ultimos 5 dias x M/T/N
  const dias = useMemo(() => {
    const out: string[] = [];
    const base = new Date(`${props.dia}T12:00:00-03:00`);
    for (let i = 4; i >= 0; i--) { const d = new Date(base.getTime() - i * 86_400_000); out.push(d.toISOString().slice(0, 10)); }
    return out;
  }, [props.dia]);
  const reg = (d: string, t: string) => props.bundles.find((b) => b.data === d && b.turno === t) ?? null;
  const celula = (v: string | null | undefined) => (v === "S" ? "bg-emerald-500/10 font-bold text-emerald-800 dark:text-emerald-300" : v === "N" ? "bg-destructive/10 font-bold text-destructive" : "text-muted-foreground");
  const naoRegistrados = dias.flatMap((d) => TURNOS_FISIO.map((t) => reg(d, t.key))).filter((x) => x === null).length;
  const respostasN = props.bundles.filter((b) => dias.includes(b.data)).reduce((s, b) => s + Object.values(b.itens ?? {}).filter((x) => x === "N").length, 0);

  return (
    <div className="space-y-4">
      {!props.temVM && <p className="rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground">Paciente sem IOT/TQT na última evolução médica: o bundle PAV se aplica a pacientes em ventilação mecânica.</p>}
      <section className="space-y-3 rounded-lg border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">Bundle PAV · {rotuloTurno(props.turno)} de {props.dia.slice(8, 10)}/{props.dia.slice(5, 7)}</h3>
          <span className="text-xs text-muted-foreground">Cuff e sedação vêm do mapa do turno; os outros, de quem registra.</span>
          <span className="ml-auto text-sm font-semibold">{conf.conforme} de {conf.total} conformes</span>
        </div>
        <div className="space-y-2">
          {BUNDLE_PAV.map((b) => (
            <div key={b.key} className="flex flex-wrap items-center gap-2">
              <span className="min-w-[14rem] text-sm">{b.label}</span>
              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">{b.fonte}</span>
              <span className="ml-auto flex gap-1">
                {(["S", "N"] as const).map((r) => (
                  <Pill key={r} tom={r === "N" ? "n" : undefined} disabled={!props.podeBundle} on={itens[b.key as ItemPavKey] === r}
                    onClick={() => setItens({ ...itens, [b.key]: itens[b.key as ItemPavKey] === r ? null : r })}>{r === "S" ? "Sim" : "Não"}</Pill>
                ))}
              </span>
            </div>
          ))}
        </div>
        {conf.naoConformes.length > 0 && <p className="text-xs text-destructive">Não conforme: {conf.naoConformes.join(", ")} — comunicar o enfermeiro do setor.</p>}
        {props.podeBundle && (
          <div className="flex justify-end">
            <Button disabled={conf.total === 0 || props.salvar.isPending}
              onClick={() => props.salvar.mutate({ internacao_id: props.patientId, data: props.dia, turno: props.turno, itens: itens as Json, conforme: conf.conforme, total: conf.total })}>
              {props.salvar.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />}
              {props.existente ? "Atualizar bundle do turno" : "Salvar bundle do turno"}
            </Button>
          </div>
        )}
      </section>

      <section className="overflow-x-auto rounded-lg border border-border bg-card p-4">
        <h3 className="mb-1 text-sm font-semibold">Checklist de manutenção · últimos 5 dias{props.inicioVm ? ` · início da VM ${dmy(props.inicioVm)}` : ""}</h3>
        <p className="mb-2 text-xs text-muted-foreground">S = sim · N = não · — = sem registro</p>
        <table className="w-full min-w-[760px] text-xs">
          <thead>
            <tr><th className="px-2 py-1 text-left">Parâmetro</th>{dias.map((d) => <th key={d} colSpan={3} className="px-2 py-1 text-center">{d.slice(8, 10)}/{d.slice(5, 7)}</th>)}</tr>
            <tr><th />{dias.flatMap((d) => TURNOS_FISIO.map((t) => <th key={d + t.key} className="px-1 text-center font-normal text-muted-foreground">{t.key}</th>))}</tr>
          </thead>
          <tbody>
            {BUNDLE_PAV.map((b) => (
              <tr key={b.key} className="border-t border-border">
                <td className="px-2 py-1">{b.label}</td>
                {dias.flatMap((d) => TURNOS_FISIO.map((t) => { const v = reg(d, t.key)?.itens?.[b.key]; return <td key={d + t.key} className={cn("px-1 py-1 text-center", celula(v))}>{v ?? "—"}</td>; }))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-muted-foreground">Turnos sem registro: <b>{naoRegistrados}</b> · Respostas "N": <b>{respostasN}</b></p>
      </section>
    </div>
  );
}
