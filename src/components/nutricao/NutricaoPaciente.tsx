import { useEffect, useMemo, useState } from "react";
import { Printer, Loader2, Plus, X, CheckCircle2, Save, Ban } from "lucide-react";
import { ModulePatientStrip, type StripTile } from "@/components/multi/ModulePatientStrip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { periodoBH } from "@/lib/fluidBalance";
import { formatDocCode, DOC_PREFIXES, fortalezaParts } from "@/lib/docPrefixes";
import { formatPesoRef, pesoRefFromRow } from "@/lib/pesoReferencia";
import type { HeaderPatient } from "@/lib/documentHeaderLayout";
import type { Json } from "@/integrations/supabase/types";
import {
  NRS_ESTADO, NRS_GRAVIDADE, NIVEIS, OPCOES_KCAL_KG, OPCOES_PTN_G_KG, DIAGNOSTICOS_NUTRICIONAIS, EXAME_FISICO, MOTIVOS_PAUSA,
  calcularNrs, idadeAnos, proximaReavaliacao, calcularAntropometria, necessidades, conferirAvaliacao,
  resumoBalanco, resumoGlicemia, calcularOferta, horasPausadas, curvaEvolutiva,
  type NivelAssistencia, type Pausa, type MonitoramentoRow,
} from "@/lib/nutricao";
import { useNutricaoPaciente, useNutricaoAcoes, type AvaliacaoRow, type MonitoramentoDbRow } from "@/hooks/useNutricao";
import { printAvaliacaoNutricional, printMonitoramentoSemanal } from "@/lib/printNutricao";

/**
 * Nutricao do paciente (C3/ARS-07) — prancheta 1: monitoramento do dia,
 * avaliacao/reavaliacao e curva evolutiva. Cada numero mostra a origem
 * (prescricao, balanco do tecnico, calculado, nutricionista).
 */
type Aba = "mon" | "aval" | "curva";
type Origem = "Prescrição" | "Balanço do técnico" | "Calculado" | "Nutricionista" | "Sinais vitais";

const ORIGEM_COR: Record<Origem, string> = {
  "Prescrição": "bg-primary/10 text-primary",
  "Balanço do técnico": "bg-released-soft text-released-on-soft",
  "Calculado": "bg-muted text-muted-foreground",
  "Nutricionista": "border border-border bg-background text-foreground",
  "Sinais vitais": "bg-released-soft text-released-on-soft",
};

const dataLocal = (d: Date) => { const p = fortalezaParts(d); return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`; };
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const numOrNull = (s: string): number | null => { const n = Number(String(s).replace(",", ".")); return s.trim() && Number.isFinite(n) && n >= 0 ? n : null; };
const fmt = (n: number | null | undefined, suf = "") => (n === null || n === undefined ? "—" : `${n.toLocaleString("pt-BR")}${suf}`);

function Pill({ on, children, onClick, disabled }: { on: boolean; children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} aria-pressed={on} onClick={onClick}
      className={cn("min-h-10 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60",
        on ? "border-primary bg-primary font-semibold text-primary-foreground" : "border-border bg-background hover:bg-muted")}>
      {children}
    </button>
  );
}

function Dado({ rotulo, valor, sub, origem, tom }: { rotulo: string; valor: string; sub?: string; origem: Origem; tom?: "alerta" }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-border bg-background p-3">
      <span className="text-xs text-muted-foreground">{rotulo}</span>
      <span className={cn("text-lg font-bold tabular-nums", tom === "alerta" && "text-warning-on-soft")}>{valor}</span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
      <span className={cn("mt-1 w-fit rounded px-1.5 py-0.5 text-[10px] font-semibold", ORIGEM_COR[origem])}>{origem}</span>
    </div>
  );
}

export function NutricaoPaciente({ patientId, podeRegistrar, base }: { patientId: string; podeRegistrar: boolean; base: HeaderPatient }) {
  const [aba, setAba] = useState<Aba>("mon");
  const [ontem, setOntem] = useState(false);
  const periodo = useMemo(() => {
    const p = periodoBH(new Date());
    return ontem ? { start: new Date(p.start.getTime() - 86_400_000), end: p.start } : p;
  }, [ontem]);
  const dia = dataLocal(periodo.start);
  const { internacao, dietas, avaliacoes, monitoramentos, fontesDia } = useNutricaoPaciente(patientId, { inicio: periodo.start, fim: periodo.end });
  const acoes = useNutricaoAcoes(patientId);

  const int = internacao.data ?? null;
  const peso = pesoRefFromRow(int as never);
  const listaDietas = dietas.data?.dietas ?? [];
  const avValidas = (avaliacoes.data ?? []).filter((a) => !a.anulado_em);
  const ultimaAv = avValidas[0] ?? null;
  const avDoDia = avValidas.find((a) => new Date(a.data_hora) < periodo.end) ?? null;
  const monRows = monitoramentos.data ?? [];
  const monDia = monRows.find((m) => m.data === dia) ?? null;

  const tiles: StripTile[] = [
    { label: "Peso de referência", value: peso.kg ? formatPesoRef(peso) : "—", hint: "internacoes.peso_kg — mesma fonte da evolução e dos impressos" },
    { label: "Meta do dia", value: ultimaAv?.meta_kcal ? `${fmt(ultimaAv.meta_kcal)} kcal · ${fmt(ultimaAv.meta_ptn_g)} g ptn` : "Sem avaliação", tone: ultimaAv ? "neutral" : "warning" },
    { label: "Dieta vigente", value: listaDietas.length ? listaDietas.map((d) => d.texto.split(" · ").slice(0, 3).join(" · ")).join(" + ") : "Sem dieta na prescrição" },
  ];

  const carregando = internacao.isLoading || dietas.isLoading || avaliacoes.isLoading || monitoramentos.isLoading;
  const erro = internacao.error || dietas.error || avaliacoes.error || monitoramentos.error || fontesDia.error;

  return (
    <div className="space-y-4">
      <ModulePatientStrip patientId={patientId} moduleLabel="Nutrição" moduleSubtitle="Avaliação e terapia nutricional" tiles={tiles} />
      <div role="tablist" aria-label="Nutrição" className="flex flex-wrap gap-1 border-b border-border">
        {([["mon", "Monitoramento do dia"], ["aval", "Avaliação / Reavaliação"], ["curva", "Curva evolutiva"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={aba === k} type="button" onClick={() => setAba(k)}
            className={cn("border-b-[3px] px-4 py-3 text-sm font-semibold", aba === k ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {l}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>Origem de cada número:</span>
        {(["Prescrição", "Balanço do técnico", "Calculado", "Nutricionista"] as Origem[]).map((o) => (
          <span key={o} className={cn("rounded px-1.5 py-0.5 font-semibold", ORIGEM_COR[o])}>{o}</span>
        ))}
        {!podeRegistrar && <span className="ml-auto">Modo leitura — o registro é da nutricionista.</span>}
      </div>
      {erro ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">Não foi possível carregar os dados da nutrição: {String((erro as Error).message ?? erro)}</div>
      ) : carregando ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</div>
      ) : aba === "mon" ? (
        <Monitoramento
          key={`${dia}-${monDia?.id ?? "novo"}-${monDia?.atualizado_em ?? ""}`}
          patientId={patientId} dia={dia} ontem={ontem} setOntem={setOntem} periodo={periodo}
          dietas={listaDietas} avaliacao={avDoDia} existente={monDia}
          anterior={monRows.find((m) => m.data < dia) ?? null}
          fontes={fontesDia.data ?? { lancamentos: [], glicemias: [] }} carregandoFontes={fontesDia.isLoading}
          podeRegistrar={podeRegistrar} salvar={acoes.salvarMonitoramento}
        />
      ) : aba === "aval" ? (
        <Avaliacao
          patientId={patientId} base={base} internacao={int} dietas={listaDietas} avaliacoes={avaliacoes.data ?? []}
          monitoramentos={monRows} podeRegistrar={podeRegistrar} acoes={acoes}
        />
      ) : (
        <Curva patientId={patientId} base={base} monitoramentos={monRows} avaliacoes={avValidas} />
      )}
    </div>
  );
}

// ── Monitoramento do dia ─────────────────────────────────────────────────────
function Monitoramento(props: {
  patientId: string; dia: string; ontem: boolean; setOntem: (v: boolean) => void; periodo: { start: Date; end: Date };
  dietas: ReturnType<typeof import("@/lib/nutricao").dietasDaPrescricao>; avaliacao: AvaliacaoRow | null;
  existente: MonitoramentoDbRow | null; anterior: MonitoramentoDbRow | null;
  fontes: { lancamentos: import("@/lib/nutricao").LancamentoBH[]; glicemias: import("@/lib/nutricao").Glicemia[] }; carregandoFontes: boolean;
  podeRegistrar: boolean; salvar: ReturnType<typeof useNutricaoAcoes>["salvarMonitoramento"];
}) {
  const { existente, anterior, avaliacao, dietas, periodo } = props;
  const confirmado = existente?.status === "confirmado";
  const travado = confirmado || !props.podeRegistrar;
  const dietaSalva = (existente?.dieta ?? anterior?.dieta ?? {}) as Record<string, unknown>;
  const tgiSalvo = (existente?.tgi ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

  const [densidade, setDensidade] = useState(str(dietaSalva.densidadeKcalMl));
  const [ptnGL, setPtnGL] = useState(str(dietaSalva.ptnGL));
  const [kcalOutras, setKcalOutras] = useState(existente ? str(dietaSalva.kcalOutras) : "");
  const [ptnOutras, setPtnOutras] = useState(existente ? str(dietaSalva.ptnOutrasG) : "");
  const [pausas, setPausas] = useState<Pausa[]>(Array.isArray(existente?.pausas) ? (existente!.pausas as Pausa[]) : []);
  const [residuo, setResiduo] = useState(str(tgiSalvo.residuoMl));
  const [distensao, setDistensao] = useState(tgiSalvo.distensao === true);
  const [diarreia, setDiarreia] = useState(tgiSalvo.diarreia === true);
  const [constipacao, setConstipacao] = useState(tgiSalvo.constipacao === true);
  const [bristol, setBristol] = useState(str(tgiSalvo.bristol));
  const [conduta, setConduta] = useState(existente?.conduta ?? "");

  const bh = resumoBalanco(props.fontes.lancamentos, periodo.start, periodo.end);
  const gli = resumoGlicemia(props.fontes.glicemias, periodo.start, periodo.end);
  const enteral = dietas.find((d) => d.modalidade === "enteral") ?? null;
  const metaKcal = avaliacao?.meta_kcal ?? null;
  const metaPtn = avaliacao?.meta_ptn_g ?? null;
  const oferta = calcularOferta({
    infundidoMl: bh.infundidoEnteralMl, densidadeKcalMl: numOrNull(densidade), ptnGL: numOrNull(ptnGL),
    kcalOutras: numOrNull(kcalOutras), ptnOutrasG: numOrNull(ptnOutras), metaKcal, metaPtnG: metaPtn,
  });
  // confirmado: mostra o que foi assinado (o BH pode ter sido corrigido depois)
  const vInfundido = confirmado ? Number(existente!.volume_infundido_ml ?? 0) : bh.infundidoEnteralMl;
  const vKcal = confirmado ? existente!.kcal_ofertada : oferta.kcal;
  const vPtn = confirmado ? existente!.ptn_ofertada_g : oferta.ptnG;
  const vAdeq = confirmado ? existente!.adequacao_pct : oferta.adequacaoKcal;
  const vAdeqP = confirmado ? existente!.adequacao_ptn_pct : oferta.adequacaoPtn;
  const hPausa = horasPausadas(pausas);
  const enteralSemDensidade = bh.infundidoEnteralMl > 0 && numOrNull(densidade) === null;

  const gravar = (status: "rascunho" | "confirmado") => {
    props.salvar.mutate({
      id: existente?.id ?? null, internacao_id: props.patientId, data: props.dia, status,
      dieta: {
        texto: dietas.map((d) => d.texto).join(" + ") || null, modalidade: dietas[0]?.modalidade ?? null,
        vazaoMlH: enteral?.vazaoMlH ?? null, volumeDiaMl: enteral?.volumeDiaMl ?? null,
        densidadeKcalMl: numOrNull(densidade), ptnGL: numOrNull(ptnGL), kcalOutras: numOrNull(kcalOutras), ptnOutrasG: numOrNull(ptnOutras),
      } as Json,
      tgi: { residuoMl: numOrNull(residuo), distensao, diarreia, constipacao, bristol: numOrNull(bristol), vomitos: bh.vomitos, vomitoMl: bh.vomitoMl, evacuacoes: bh.evacuacoes } as Json,
      glicemias: gli as unknown as Json,
      pausas: pausas.filter((p) => p.inicio && p.fim) as unknown as Json,
      volume_infundido_ml: bh.infundidoEnteralMl, kcal_ofertada: oferta.kcal, ptn_ofertada_g: oferta.ptnG,
      meta_kcal: metaKcal, meta_ptn_g: metaPtn, adequacao_pct: oferta.adequacaoKcal, adequacao_ptn_pct: oferta.adequacaoPtn,
      conduta: conduta.trim() || null,
    });
  };

  const CONDUTAS = ["Manter conduta", "Progredir vazão", "Associar módulo proteico", "Sugerir procinético ao médico", "Reavaliar via de acesso"];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">
            {props.ontem ? "Ontem" : "Hoje"}, {ddmm(props.dia)} · fechamento do balanço 07h–07h
          </h2>
          <p className="text-xs text-muted-foreground">
            {confirmado ? `Confirmado por ${existente?.registrado_por_nome ?? "—"} — não pode ser alterado.` : "Só os campos da nutricionista pedem sua decisão; o resto chega pronto."}
          </p>
        </div>
        <div className="flex gap-1">
          <Pill on={!props.ontem} onClick={() => props.setOntem(false)}>Hoje</Pill>
          <Pill on={props.ontem} onClick={() => props.setOntem(true)}>Ontem</Pill>
        </div>
      </div>

      <section className="rounded-lg border border-border bg-card p-4">
        <h3 className="mb-2 text-sm font-semibold">Dieta vigente</h3>
        {dietas.length ? (
          <ul className="mb-3 space-y-1 text-sm">{dietas.map((d, i) => <li key={i}><span className={cn("mr-2 rounded px-1.5 py-0.5 text-[10px] font-semibold", ORIGEM_COR["Prescrição"])}>Prescrição</span>{d.texto}</li>)}</ul>
        ) : <p className="mb-3 text-sm text-muted-foreground">Nenhuma dieta na prescrição ativa.</p>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Dado rotulo="Volume prescrito" valor={fmt(enteral?.volumeDiaMl ?? null, " mL")} origem="Prescrição" />
          <Dado rotulo="Gotejamento" valor={fmt(enteral?.vazaoMlH ?? null, " mL/h")} origem="Prescrição" />
          <Dado rotulo="Volume infundido" valor={props.carregandoFontes ? "…" : fmt(vInfundido, " mL")} sub={`${bh.lancamentosDieta} lançamento(s) de dieta enteral`} origem="Balanço do técnico" />
          <Dado rotulo="Pausas" valor={`${fmt(hPausa)} h`} sub={pausas.filter((p) => p.inicio).map((p) => `${p.motivo} ${p.inicio}–${p.fim}`).join(" · ") || "Nenhuma registrada"} origem="Nutricionista" />
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-4">
        <h3 className="mb-2 text-sm font-semibold">Oferta e meta</h3>
        <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <div><Label className="text-xs">Fórmula: kcal/mL</Label><Input inputMode="decimal" value={densidade} onChange={(e) => setDensidade(e.target.value)} disabled={travado} placeholder="ex.: 1,2" /></div>
          <div><Label className="text-xs">Fórmula: proteína g/L</Label><Input inputMode="decimal" value={ptnGL} onChange={(e) => setPtnGL(e.target.value)} disabled={travado} placeholder="ex.: 55" /></div>
          <div><Label className="text-xs">Outras vias: kcal</Label><Input inputMode="decimal" value={kcalOutras} onChange={(e) => setKcalOutras(e.target.value)} disabled={travado} placeholder="oral, NPT, módulo" /></div>
          <div><Label className="text-xs">Outras vias: proteína g</Label><Input inputMode="decimal" value={ptnOutras} onChange={(e) => setPtnOutras(e.target.value)} disabled={travado} /></div>
        </div>
        {enteralSemDensidade && !travado && (
          <p className="mb-2 text-xs text-warning-on-soft">Informe a densidade da fórmula: sem ela a dieta enteral infundida não entra no cálculo.</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Dado rotulo="Meta calórica atingida" valor={fmt(vAdeq, "%")} sub={`${fmt(vKcal)} de ${fmt(metaKcal)} kcal`} origem="Calculado" tom={vAdeq !== null && vAdeq < 80 ? "alerta" : undefined} />
          <Dado rotulo="Meta proteica atingida" valor={fmt(vAdeqP, "%")} sub={`${fmt(vPtn)} de ${fmt(metaPtn)} g${avaliacao?.meta_ptn_g_kg ? ` (${avaliacao.meta_ptn_g_kg} g/kg)` : ""}`} origem="Calculado" tom={vAdeqP !== null && vAdeqP < 80 ? "alerta" : undefined} />
        </div>
        {!avaliacao && <p className="mt-2 text-xs text-muted-foreground">Sem avaliação registrada: a meta vem da avaliação nutricional.</p>}
      </section>

      <section className="rounded-lg border border-border bg-card p-4">
        <h3 className="mb-2 text-sm font-semibold">Pausas da dieta</h3>
        <div className="space-y-2">
          {pausas.map((p, i) => (
            <div key={i} className="flex flex-wrap items-end gap-2">
              <div><Label className="text-xs">Início</Label><Input type="time" className="w-28" value={p.inicio} disabled={travado} onChange={(e) => setPausas(pausas.map((x, j) => j === i ? { ...x, inicio: e.target.value } : x))} /></div>
              <div><Label className="text-xs">Fim</Label><Input type="time" className="w-28" value={p.fim} disabled={travado} onChange={(e) => setPausas(pausas.map((x, j) => j === i ? { ...x, fim: e.target.value } : x))} /></div>
              <div className="min-w-[12rem] flex-1">
                <Label className="text-xs">Motivo</Label>
                <select className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm" value={p.motivo} disabled={travado}
                  onChange={(e) => setPausas(pausas.map((x, j) => j === i ? { ...x, motivo: e.target.value } : x))}>
                  {MOTIVOS_PAUSA.map((m) => <option key={m}>{m}</option>)}
                </select>
              </div>
              {!travado && <Button type="button" variant="ghost" size="icon" aria-label="Remover pausa" onClick={() => setPausas(pausas.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>}
            </div>
          ))}
          {!travado && <Button type="button" variant="outline" size="sm" onClick={() => setPausas([...pausas, { inicio: "", fim: "", motivo: MOTIVOS_PAUSA[0] }])}><Plus className="mr-1 h-3.5 w-3.5" /> Pausa</Button>}
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-4">
        <h3 className="mb-2 text-sm font-semibold">Intercorrências do TGI · glicemia</h3>
        <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Dado rotulo="Vômitos" valor={`${bh.vomitos}`} sub={bh.vomitoMl ? `${fmt(bh.vomitoMl)} mL` : undefined} origem="Balanço do técnico" />
          <Dado rotulo="Evacuações" valor={`${bh.evacuacoes}`} origem="Balanço do técnico" />
          <Dado rotulo="Glicemia (HGT)" valor={gli.n ? `${gli.min}–${gli.max}` : "—"} sub={gli.n ? `${gli.n} medida(s) · ${gli.acima180} acima de 180${gli.abaixo70 ? ` · ${gli.abaixo70} abaixo de 70` : ""}` : "Sem glicemia no período"} origem="Sinais vitais" tom={gli.acima180 || gli.abaixo70 ? "alerta" : undefined} />
          <div><Label className="text-xs">Resíduo gástrico (mL)</Label><Input inputMode="decimal" value={residuo} onChange={(e) => setResiduo(e.target.value)} disabled={travado} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Pill on={distensao} disabled={travado} onClick={() => setDistensao(!distensao)}>Distensão abdominal</Pill>
          <Pill on={diarreia} disabled={travado} onClick={() => setDiarreia(!diarreia)}>Diarreia</Pill>
          <Pill on={constipacao} disabled={travado} onClick={() => setConstipacao(!constipacao)}>Constipação</Pill>
          <div className="flex items-center gap-1">
            <span className="text-xs text-muted-foreground">Bristol</span>
            {[1, 2, 3, 4, 5, 6, 7].map((b) => <Pill key={b} on={bristol === String(b)} disabled={travado} onClick={() => setBristol(bristol === String(b) ? "" : String(b))}>{b}</Pill>)}
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-4">
        <h3 className="mb-2 text-sm font-semibold">Conduta da nutrição</h3>
        {!travado && (
          <div className="mb-2 flex flex-wrap gap-2">
            {CONDUTAS.map((c) => <Pill key={c} on={conduta.includes(c)} onClick={() => setConduta(conduta.includes(c) ? conduta : (conduta.trim() ? `${conduta.trim()} ${c}.` : `${c}.`))}>{c}</Pill>)}
          </div>
        )}
        <Textarea value={conduta} onChange={(e) => setConduta(e.target.value)} disabled={travado} className="min-h-[80px]" placeholder="Ex.: atingiu 66% da meta por pausas para banho e TC; tolerância adequada; proposto progredir vazão." />
      </section>

      {props.podeRegistrar && !confirmado && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={props.salvar.isPending} onClick={() => gravar("rascunho")}><Save className="mr-1 h-4 w-4" /> Salvar rascunho</Button>
          <Button disabled={props.salvar.isPending || enteralSemDensidade || !avaliacao}
            title={!avaliacao ? "Registre a avaliação nutricional antes (ela define a meta)" : enteralSemDensidade ? "Informe a densidade da fórmula" : undefined}
            onClick={() => { if (window.confirm("Confirmar o dia e assinar? Depois de confirmado o monitoramento não pode ser alterado.")) gravar("confirmado"); }}>
            {props.salvar.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1 h-4 w-4" />} Confirmar dia e assinar
          </Button>
        </div>
      )}
    </div>
  );
}

// ── Avaliacao / reavaliacao ──────────────────────────────────────────────────
function Avaliacao(props: {
  patientId: string; base: HeaderPatient; internacao: import("@/hooks/useNutricao").InternacaoNutri | null;
  dietas: ReturnType<typeof import("@/lib/nutricao").dietasDaPrescricao>; avaliacoes: AvaliacaoRow[]; monitoramentos: MonitoramentoDbRow[];
  podeRegistrar: boolean; acoes: ReturnType<typeof useNutricaoAcoes>;
}) {
  const { internacao: int } = props;
  const agora = new Date();
  const idade = idadeAnos(int?.paciente?.data_nascimento ?? null, agora);
  const validas = props.avaliacoes.filter((a) => !a.anulado_em);
  const [estado, setEstado] = useState<number | null>(null);
  const [gravidade, setGravidade] = useState<number | null>(null);
  const [nivel, setNivel] = useState<NivelAssistencia | null>(null);
  const [peso, setPeso] = useState(int?.peso_kg ? String(int.peso_kg) : "");
  const [altura, setAltura] = useState(int?.altura_cm ? String(int.altura_cm) : "");
  const [cb, setCb] = useState("");
  const [cp, setCp] = useState("");
  const [deplecao, setDeplecao] = useState<string>("");
  const [edema, setEdema] = useState<string>("");
  const [lpp, setLpp] = useState<string>("");
  const [distensao, setDistensao] = useState<string>("");
  const [ascite, setAscite] = useState<string>("");
  const [ictericia, setIctericia] = useState<string>("");
  const [outrosEx, setOutrosEx] = useState("");
  const [inicioTn, setInicioTn] = useState("");
  const [kcalKg, setKcalKg] = useState<number | null>(null);
  const [ptnGKg, setPtnGKg] = useState<number | null>(null);
  const [diag, setDiag] = useState("");
  const [conduta, setConduta] = useState("");
  const [anulando, setAnulando] = useState<{ id: string; motivo: string } | null>(null);

  useEffect(() => {
    if (int?.peso_kg && !peso) setPeso(String(int.peso_kg));
    if (int?.altura_cm && !altura) setAltura(String(int.altura_cm));
  }, [int]); // eslint-disable-line react-hooks/exhaustive-deps

  const pesoN = numOrNull(peso);
  const alturaN = numOrNull(altura);
  const nrs = calcularNrs({ estado, gravidade }, idade);
  const antro = calcularAntropometria(pesoN, alturaN);
  const nec = necessidades(pesoN, kcalKg, ptnGKg);
  const viaDieta = props.dietas.find((d) => d.modalidade !== "outra")?.modalidade ?? null;
  const via = viaDieta === "enteral" ? "Enteral" : viaDieta === "oral" ? "Oral" : viaDieta === "parenteral" ? "Parenteral" : viaDieta === "zero" ? "Jejum" : null;
  const prox = proximaReavaliacao(dataLocal(agora), nivel);
  const faltando = conferirAvaliacao({ dataIso: dataLocal(agora), nrs: { estado, gravidade }, idade, nivel, pesoKg: pesoN, alturaCm: alturaN, kcalKg, ptnGKg, diagnostico: diag, conduta });
  const pesoRef = pesoRefFromRow(int as never);
  const pesoOrigem = pesoN && int?.peso_kg && Number(int.peso_kg) === pesoN ? (pesoRef.origem ?? "referência") : "informado na avaliação";

  const registrar = () => {
    props.acoes.registrarAvaliacao.mutate({
      internacao_id: props.patientId, data_hora: agora.toISOString(), tipo: validas.length ? "reavaliacao" : "avaliacao",
      nrs2002: { estado, gravidade, idade, idade70: nrs.idade70 }, nrs_escore: nrs.escore, nivel_assistencia: nivel, proxima_reavaliacao: prox,
      antropometria: { peso_kg: pesoN, peso_origem: pesoOrigem, altura_cm: alturaN, imc: antro.imc, classificacao: antro.classificacaoImc, peso_ideal: antro.pesoIdeal, cb_cm: numOrNull(cb), cp_cm: numOrNull(cp), inicio_tn: inicioTn || null },
      exame_fisico: { deplecao: deplecao || null, edema: edema || null, lpp: lpp || null, distensao: distensao || null, ascite: ascite || null, ictericia: ictericia || null, observacao: outrosEx.trim() || null },
      peso_usado_kg: pesoN, meta_kcal_kg: kcalKg, meta_ptn_g_kg: ptnGKg, get_kcal: nec.getKcal, meta_kcal: nec.getKcal, meta_ptn_g: nec.ptnG,
      via, dieta_prescrita: props.dietas.map((d) => d.texto).join(" + ") || null,
      diagnostico_nutricional: diag, conduta: conduta.trim(), doc_code: formatDocCode(DOC_PREFIXES.nutricaoAvaliacao, agora),
    }, {
      onSuccess: () => { setEstado(null); setGravidade(null); setNivel(null); setKcalKg(null); setPtnGKg(null); setDiag(""); setConduta(""); setDeplecao(""); setEdema(""); setLpp(""); setDistensao(""); setAscite(""); setIctericia(""); setOutrosEx(""); setCb(""); setCp(""); },
    });
  };

  const imprimir = (a: AvaliacaoRow) => {
    const win = window.open("", "_blank", "width=794,height=1123");
    void printAvaliacaoNutricional(props.patientId, props.base, a, props.monitoramentos as unknown as MonitoramentoRow[], win);
  };

  const Grupo = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
    <div className="space-y-1.5"><span className="text-xs font-semibold text-muted-foreground">{titulo}</span><div className="flex flex-wrap gap-2">{children}</div></div>
  );

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-border bg-card p-4">
        <h3 className="mb-2 text-sm font-semibold">Avaliações registradas</h3>
        {props.avaliacoes.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma avaliação. A avaliação inicial deve ser feita em até 48 h da internação.</p> : (
          <ul className="divide-y divide-border">
            {props.avaliacoes.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className={cn("font-semibold", a.anulado_em && "line-through text-muted-foreground")}>
                  {new Date(a.data_hora).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · {a.tipo === "reavaliacao" ? "Reavaliação" : "Avaliação inicial"}
                </span>
                <span className="text-muted-foreground">NRS {a.nrs_escore ?? "—"} · {a.diagnostico_nutricional ?? "—"} · meta {fmt(a.meta_kcal)} kcal / {fmt(a.meta_ptn_g)} g · {a.registrado_por_nome ?? "—"}</span>
                {a.anulado_em && <span className="text-xs text-destructive">Anulada: {a.motivo_anulacao}</span>}
                <span className="ml-auto flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => imprimir(a)}><Printer className="mr-1 h-3.5 w-3.5" /> NUT-AVA</Button>
                  {props.podeRegistrar && !a.anulado_em && <Button size="sm" variant="ghost" onClick={() => setAnulando({ id: a.id, motivo: "" })}><Ban className="mr-1 h-3.5 w-3.5" /> Anular</Button>}
                </span>
                {anulando?.id === a.id && (
                  <div className="flex w-full items-center gap-2">
                    <Input autoFocus placeholder="Motivo da anulação" value={anulando.motivo} onChange={(e) => setAnulando({ ...anulando, motivo: e.target.value })} />
                    <Button size="sm" variant="destructive" disabled={anulando.motivo.trim().length < 3 || props.acoes.anularAvaliacao.isPending}
                      onClick={() => props.acoes.anularAvaliacao.mutate({ id: a.id, motivo: anulando.motivo }, { onSuccess: () => setAnulando(null) })}>Anular</Button>
                    <Button size="sm" variant="ghost" onClick={() => setAnulando(null)}>Voltar</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {props.podeRegistrar && (
        <>
          <section className="space-y-3 rounded-lg border border-border bg-card p-4">
            <h3 className="text-sm font-semibold">{validas.length ? "Nova reavaliação" : "Avaliação inicial"} · Triagem NRS-2002</h3>
            <Grupo titulo="Estado nutricional (0–3)">{NRS_ESTADO.map((t, i) => <Pill key={i} on={estado === i} onClick={() => setEstado(i)}><b>{i}</b> · {t}</Pill>)}</Grupo>
            <Grupo titulo="Gravidade da doença (0–3)">{NRS_GRAVIDADE.map((t, i) => <Pill key={i} on={gravidade === i} onClick={() => setGravidade(i)}><b>{i}</b> · {t}</Pill>)}</Grupo>
            <p className="text-xs text-muted-foreground">Idade ≥ 70 anos (+1): automático pela data de nascimento — {idade === null ? "data de nascimento ausente, não pontua" : `${idade} anos${nrs.idade70 ? " (+1)" : ""}`}.</p>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-bold tabular-nums">{nrs.escore ?? "—"}</span>
              <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", nrs.risco ? "bg-critical-soft text-critical-on-soft" : nrs.completo ? "bg-released-soft text-released-on-soft" : "bg-muted text-muted-foreground")}>{nrs.texto}</span>
            </div>
            <Grupo titulo="Nível de assistência">{NIVEIS.map((n) => <Pill key={n.key} on={nivel === n.key} onClick={() => setNivel(n.key)}>{n.label} · reavaliar em {n.dias} dias</Pill>)}</Grupo>
            {prox && <p className="text-xs text-muted-foreground">Próxima reavaliação: <b>{ddmm(prox)}</b></p>}
          </section>

          <section className="space-y-3 rounded-lg border border-border bg-card p-4">
            <h3 className="text-sm font-semibold">Antropometria e exame físico</h3>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <div><Label className="text-xs">Peso (kg)</Label><Input inputMode="decimal" value={peso} onChange={(e) => setPeso(e.target.value)} /><span className="text-[11px] text-muted-foreground">{int?.peso_kg ? `Referência: ${formatPesoRef(pesoRef)}` : "Sem peso na internação"}</span></div>
              <div><Label className="text-xs">Altura (cm)</Label><Input inputMode="decimal" value={altura} onChange={(e) => setAltura(e.target.value)} /></div>
              <div><Label className="text-xs">CB (cm)</Label><Input inputMode="decimal" value={cb} onChange={(e) => setCb(e.target.value)} /></div>
              <div><Label className="text-xs">CP (cm)</Label><Input inputMode="decimal" value={cp} onChange={(e) => setCp(e.target.value)} /></div>
              <div><Label className="text-xs">Início da TN</Label><Input type="date" max={dataLocal(agora)} value={inicioTn} onChange={(e) => setInicioTn(e.target.value)} /></div>
            </div>
            <p className="text-sm">IMC <b>{antro.imc ? `${fmt(antro.imc)} kg/m²` : "—"}</b>{antro.classificacaoImc ? ` (${antro.classificacaoImc})` : ""} · Peso ideal <b>{fmt(antro.pesoIdeal, " kg")}</b> <span className={cn("ml-1 rounded px-1.5 py-0.5 text-[10px] font-semibold", ORIGEM_COR["Calculado"])}>Calculado</span></p>
            <Grupo titulo="Depleção de gordura e massa muscular">{EXAME_FISICO["depleção"].map((x) => <Pill key={x} on={deplecao === x} onClick={() => setDeplecao(x)}>{x}</Pill>)}</Grupo>
            <Grupo titulo="Edema">{EXAME_FISICO.edema.map((x) => <Pill key={x} on={edema === x} onClick={() => setEdema(x)}>{x}</Pill>)}</Grupo>
            <Grupo titulo="LPP sacral">{EXAME_FISICO.lpp.map((x) => <Pill key={x} on={lpp === x} onClick={() => setLpp(x)}>{x}</Pill>)}</Grupo>
            <Grupo titulo="Distensão abdominal">{["Não", "Sim"].map((x) => <Pill key={x} on={distensao === x} onClick={() => setDistensao(x)}>{x}</Pill>)}</Grupo>
            <Grupo titulo="Ascite">{["Ausente", "Presente"].map((x) => <Pill key={x} on={ascite === x} onClick={() => setAscite(x)}>{x}</Pill>)}</Grupo>
            <Grupo titulo="Icterícia">{["Ausente", "Presente"].map((x) => <Pill key={x} on={ictericia === x} onClick={() => setIctericia(x)}>{x}</Pill>)}</Grupo>
            <div><Label className="text-xs">Outros achados</Label><Input value={outrosEx} onChange={(e) => setOutrosEx(e.target.value)} /></div>
          </section>

          <section className="space-y-3 rounded-lg border border-border bg-card p-4">
            <h3 className="text-sm font-semibold">Necessidades, diagnóstico e conduta</h3>
            <Grupo titulo="kcal/kg/dia">{OPCOES_KCAL_KG.map((k) => <Pill key={k} on={kcalKg === k} onClick={() => setKcalKg(k)}>{k}</Pill>)}</Grupo>
            <Grupo titulo="g de proteína/kg/dia">{OPCOES_PTN_G_KG.map((k) => <Pill key={k} on={ptnGKg === k} onClick={() => setPtnGKg(k)}>{k.toLocaleString("pt-BR", { minimumFractionDigits: 1 })}</Pill>)}</Grupo>
            <p className="text-sm">GET <b>{fmt(nec.getKcal, " kcal")}</b> · Proteína <b>{fmt(nec.ptnG, " g")}</b> · Via: <b>{via ?? "—"}</b> <span className={cn("ml-1 rounded px-1.5 py-0.5 text-[10px] font-semibold", ORIGEM_COR["Calculado"])}>Calculado</span></p>
            <Grupo titulo="Diagnóstico nutricional">{DIAGNOSTICOS_NUTRICIONAIS.map((d) => <Pill key={d} on={diag === d} onClick={() => setDiag(d)}>{d}</Pill>)}</Grupo>
            <div><Label className="text-xs">Conduta</Label><Textarea value={conduta} onChange={(e) => setConduta(e.target.value)} className="min-h-[80px]" /></div>
            {faltando.length > 0 && <p className="text-xs text-warning-on-soft">Falta: {faltando.join(", ")}.</p>}
            <div className="flex justify-end">
              <Button disabled={faltando.length > 0 || props.acoes.registrarAvaliacao.isPending} onClick={registrar}>
                {props.acoes.registrarAvaliacao.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1 h-4 w-4" />}
                Registrar {validas.length ? "reavaliação" : "avaliação"}
              </Button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

// ── Curva evolutiva ──────────────────────────────────────────────────────────
function Curva({ patientId, base, monitoramentos, avaliacoes }: { patientId: string; base: HeaderPatient; monitoramentos: MonitoramentoDbRow[]; avaliacoes: AvaliacaoRow[] }) {
  const pts = curvaEvolutiva(monitoramentos as unknown as MonitoramentoRow[], 14);
  // NUT-MON (opcional): semana que termina no dia de monitoramento atual (07h-07h)
  const imprimirSemana = () => {
    const win = window.open("", "_blank", "width=794,height=1123");
    void printMonitoramentoSemanal(patientId, base, monitoramentos, dataLocal(periodoBH(new Date()).start), win);
  };
  const botaoSemana = (
    <div className="flex justify-end">
      <Button size="sm" variant="outline" onClick={imprimirSemana}><Printer className="mr-1 h-3.5 w-3.5" /> NUT-MON · últimos 7 dias</Button>
    </div>
  );
  if (!pts.length) return <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">Sem monitoramento registrado ainda: a curva nasce do monitoramento diário.</p>;
  const W = 720; const H = 220; const padL = 36; const padB = 26; const padT = 10;
  const x = (i: number) => padL + (pts.length === 1 ? (W - padL) / 2 : (i * (W - padL - 16)) / (pts.length - 1));
  const y = (pct: number) => padT + (H - padT - padB) * (1 - Math.min(pct, 120) / 120);
  const linha = (k: "kcalPct" | "ptnPct") => pts.map((p, i) => (p[k] === null ? null : `${x(i)},${y(p[k] as number)}`)).filter(Boolean).join(" ");
  const reav = new Set(avaliacoes.map((a) => dataLocal(new Date(a.data_hora))));
  return (
    <div className="space-y-3">
      {botaoSemana}
      <section className="rounded-lg border border-border bg-card p-4">
        <div className="mb-2 flex flex-wrap items-center gap-4 text-xs">
          <span className="font-semibold">% da meta atingida por dia</span>
          <span className="flex items-center gap-1"><span className="inline-block h-0.5 w-5 bg-primary" /> Calorias</span>
          <span className="flex items-center gap-1"><span className="inline-block h-0.5 w-5 bg-released" /> Proteína</span>
          <span className="flex items-center gap-1"><span className="inline-block h-0 w-5 border-t border-dashed border-muted-foreground" /> Faixa-alvo ≥ 80%</span>
          <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full bg-warning" /> Avaliação/reavaliação</span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Curva de adequação calórica e proteica">
          {[0, 40, 80, 120].map((v) => <g key={v}><line x1={padL} x2={W} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={v === 80 ? 0 : 1} /><text x={padL - 6} y={y(v) + 4} textAnchor="end" className="fill-muted-foreground text-[10px]">{v}%</text></g>)}
          <line x1={padL} x2={W} y1={y(80)} y2={y(80)} className="stroke-muted-foreground" strokeDasharray="4 4" />
          {pts.map((p, i) => p.jejum && <rect key={`j${i}`} x={x(i) - 8} y={padT} width={16} height={H - padT - padB} className="fill-warning/10" />)}
          <polyline points={linha("kcalPct")} fill="none" className="stroke-primary" strokeWidth={2.5} />
          <polyline points={linha("ptnPct")} fill="none" className="stroke-released" strokeWidth={2.5} />
          {pts.map((p, i) => <g key={i}>
            {p.kcalPct !== null && <circle cx={x(i)} cy={y(p.kcalPct)} r={3.5} className="fill-primary" />}
            {p.ptnPct !== null && <circle cx={x(i)} cy={y(p.ptnPct)} r={3.5} className="fill-released" />}
            {reav.has(p.data) && <circle cx={x(i)} cy={H - padB + 6} r={3.5} className="fill-warning" />}
            <text x={x(i)} y={H - 4} textAnchor="middle" className="fill-muted-foreground text-[10px]">{ddmm(p.data)}</text>
          </g>)}
        </svg>
      </section>
      <section className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="px-3 py-2 text-left">Dia</th>{pts.map((p) => <th key={p.data} className="px-3 py-2">{ddmm(p.data)}</th>)}</tr></thead>
          <tbody>
            <tr className="border-t border-border"><td className="px-3 py-2 font-semibold">Enteral infundido</td>{pts.map((p) => <td key={p.data} className="px-3 py-2 text-center">{p.jejum ? "Zero" : fmt(p.infundidoMl, " mL")}</td>)}</tr>
            <tr className="border-t border-border"><td className="px-3 py-2 font-semibold">% kcal · % ptn</td>{pts.map((p) => <td key={p.data} className="px-3 py-2 text-center">{fmt(p.kcalPct, "%")} · {fmt(p.ptnPct, "%")}</td>)}</tr>
            <tr className="border-t border-border"><td className="px-3 py-2 font-semibold">Resíduo gástrico</td>{pts.map((p) => <td key={p.data} className="px-3 py-2 text-center">{fmt(p.residuoMl, " mL")}</td>)}</tr>
            <tr className="border-t border-border"><td className="px-3 py-2 font-semibold">Glicemia máx.</td>{pts.map((p) => <td key={p.data} className="px-3 py-2 text-center">{fmt(p.glicemiaMax)}</td>)}</tr>
            <tr className="border-t border-border"><td className="px-3 py-2 font-semibold">Situação</td>{pts.map((p) => <td key={p.data} className="px-3 py-2 text-center text-xs">{p.confirmado ? "Confirmado" : "Rascunho"}</td>)}</tr>
          </tbody>
        </table>
      </section>
    </div>
  );
}
