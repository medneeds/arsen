import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  carregarAntecedentes, chaveDaSessao, estadoVisivel, podeImprimir,
  type BuscaPorInternacao, type EstadoAntecedentes, type LinhaEvolucao,
} from "@/lib/antecedentesPassagem";
import type { Patient } from "@/types/patient";
import { Button } from "@/components/ui/button";
import { X, Printer, ClipboardList, Loader2 } from "lucide-react";
import { stripPendencyMarker } from "@/lib/pendencyMarker";
import { DocumentHeader } from "@/components/DocumentHeader";
import { getSectorDisplayLabel } from "@/utils/bedNaming";
import { calcDIH, formatDIHLabel, getEffectiveAdmissionDate } from "@/lib/dihCalc";
import { hasActivePrecaution } from "@/lib/internacaoDiagnosticContext";

/**
 * Folha de PASSAGEM DE PLANTAO do setor inteiro: preview na tela + impressao.
 *
 * A4 PAISAGEM (14/12/2026, pedido do Artur): uma LINHA por paciente numa tabela
 * de 5 colunas — identificacao (leito, nome, idade, DIH, precaucao/paliativo),
 * Hipoteses/Diagnosticos, Antecedentes/Comorbidades, Plano Terapeutico e
 * Programacoes/Pendencias. Antes era retrato com um cartao 2x2 por paciente:
 * metade da largura ficava ociosa e cabiam ~3 pacientes por folha. Itens
 * destacados no painel saem em negrito; o cabecalho da tabela se repete em
 * cada pagina. So leitura — nao grava nada.
 *
 * O MESMO CSS (HANDOVER_CSS, classes .pdp-*) estiliza o preview e a janela de
 * impressao: o preview injeta um <style> e a impressao clona o printRef
 * (outerHTML) para uma janela nova com o mesmo CSS — assim o que se ve e o que
 * sai no papel. As classes Tailwind ficam so na "moldura" (toolbar), que nao e
 * impressa.
 */

interface Props {
  open: boolean;
  onClose: () => void;
  /** Pacientes do setor atual, ja filtrados pelo chamador (Painel Clinico). */
  patients: Patient[];
  /** Rotulo do setor para o cabecalho da folha. */
  sectorLabel?: string;
}

const HANDOVER_CSS = `
  .pdp-root { width: 100%; max-width: 1120px; margin: 0 auto; background: #fff; color: #111;
    font-family: -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif; padding: 14px 16px; }
  .pdp-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .pdp-table thead { display: table-header-group; }
  .pdp-table th { font-size: 8.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .3px;
    color: #333; background: #eef0f3; border: 1px solid #b9bec6; padding: 3px 5px; text-align: left; }
  .pdp-table td { border: 1px solid #c4c8ce; padding: 3px 5px; vertical-align: top; font-size: 10px;
    line-height: 1.28; word-wrap: break-word; overflow-wrap: anywhere; }
  .pdp-table tr { page-break-inside: avoid; break-inside: avoid; }
  .pdp-table tbody tr:nth-child(even) td { background: #fafbfc; }
  .pdp-col-id { width: 14%; } .pdp-col-hd { width: 20%; } .pdp-col-ant { width: 14%; }
  .pdp-col-plano { width: 27%; } .pdp-col-pend { width: 25%; }
  .pdp-bed { display: inline-block; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 700;
    background: #111; color: #fff; border-radius: 3px; padding: 0 5px; font-size: 10px; margin-right: 4px; }
  .pdp-name { font-weight: 700; font-size: 10.5px; }
  .pdp-meta { font-size: 9px; color: #444; margin-top: 2px; }
  .pdp-tag { display: inline-block; font-size: 8.5px; font-weight: 700; border: 1px solid #999; border-radius: 3px;
    padding: 0 3px; margin: 2px 3px 0 0; }
  .pdp-tag-prec { border-color: #b45309; color: #92400e; }
  .pdp-list { margin: 0; padding-left: 13px; }
  .pdp-list li { margin: 0 0 1px; }
  .pdp-list li.pdp-hl { font-weight: 700; }
  .pdp-empty { color: #aaa; }
  .pdp-none { font-size: 12px; color: #777; padding: 24px 0; text-align: center; }
  @media print {
    @page { size: A4 landscape; margin: 7mm 8mm; }
    body { margin: 0; background: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .pdp-root { max-width: none; padding: 0; }
  }
`;

function Cell({ items, highlighted }: { items?: string[]; highlighted?: number[] }) {
  // Indices de destaque referem-se a lista ORIGINAL: filtra preservando o indice.
  const hl = new Set(highlighted ?? []);
  const list = (items ?? [])
    .map((t, i) => ({ t: (t ?? "").trim(), i }))
    .filter((x) => x.t);
  if (list.length === 0) return <span className="pdp-empty">—</span>;
  return (
    <ol className="pdp-list">
      {list.map(({ t, i }) => (
        <li key={i} className={hl.has(i) ? "pdp-hl" : undefined}>{t}</li>
      ))}
    </ol>
  );
}

/**
 * Antecedentes por internacao, lidos das EVOLUCOES (rotina primeiro, suspensas
 * fora — mesma fonte unica do card do paciente e do Laudo AIH). A regra de
 * estado (chave, falha, limite) mora em lib/antecedentesPassagem, testada com
 * dados sinteticos; aqui fica so a ligacao com o React e o Supabase.
 */
const buscarDaInternacao: BuscaPorInternacao = async (internacaoId, cursor, limite) => {
  // Select como string comum: o literal com caminhos JSON estoura a
  // inferencia de tipos do supabase-js (TS2589).
  const colunas: string = "id, data_hora, antecedentes:soap->antecedentes, tipo:soap->__evolution_type, tipo_legado:soap->type, suspensa_em:soap->__suspended_at";
  let q = supabase
    .from("evolucoes")
    .select(colunas)
    .eq("internacao_id", internacaoId)
    .neq("status", "suspensa") // status e NOT NULL (padrao 'rascunho'): neq nao perde linhas
    .not("soap->antecedentes", "is", null);
  // Cursor (data_hora, id): estavel mesmo se linhas sumirem entre paginas.
  if (cursor) q = q.or(`data_hora.lt."${cursor.data_hora}",and(data_hora.eq."${cursor.data_hora}",id.lt.${cursor.id})`);
  const { data, error } = await q
    .order("data_hora", { ascending: false })
    .order("id", { ascending: false })
    .limit(limite);
  return { data: (data as unknown as LinhaEvolucao[] | null) ?? null, error };
};

function useAntecedentesDasEvolucoes(ids: string[], enabled: boolean): EstadoAntecedentes {
  const [estado, setEstado] = useState<EstadoAntecedentes | null>(null);
  const [sessao, setSessao] = useState(0);
  const [abertoAntes, setAbertoAntes] = useState(enabled);
  // Ajuste durante o render (sem esperar efeito): abrir ou fechar descarta o
  // resultado e cada abertura ganha sessao nova. Nenhum quadro mostra o
  // "pronto" da abertura anterior, mesmo com fechar/reabrir rapido.
  if (enabled !== abertoAntes) {
    setAbertoAntes(enabled);
    setEstado(null);
    if (enabled) setSessao((n) => n + 1);
  }
  const chave = chaveDaSessao(ids, sessao);
  useEffect(() => {
    if (!enabled) return;
    let vivo = true; // resposta de consulta antiga (outra chave/sessao) e descartada
    void carregarAntecedentes(ids, buscarDaInternacao, chave).then((r) => { if (vivo) setEstado(r); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, enabled]);
  return estadoVisivel(enabled ? estado : null, chave);
}

export function PassagemPlantaoDialog({ open, onClose, patients, sectorLabel }: Props) {
  const printRef = useRef<HTMLDivElement>(null);
  // Pacientes ativos do setor (com nome e leito ocupado).
  const eligible = useMemo(
    () => patients.filter((p) => !p.isVacant && p.name?.trim() && p.bedNumber),
    [patients],
  );
  const estadoAnt = useAntecedentesDasEvolucoes(eligible.map((p) => p.id), open);
  const antecedentesEvo = estadoAnt.mapa;
  const statusAntecedentes = estadoAnt.status;
  const carregando = statusAntecedentes === "carregando" && eligible.length > 0;
  const imprimivel = podeImprimir(estadoAnt, eligible.length);
  if (!open) return null;

  // Com varios setores na folha, o setor vai na celula de identificacao.
  const mostrarSetor = new Set(eligible.map((p) => p.sectorName || p.sector)).size > 1;
  const dateStr = new Date().toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });

  const handlePrint = () => {
    // Nunca imprime folha incompleta: a tela e o papel tem de ser iguais.
    if (!imprimivel) return;
    const el = printRef.current;
    if (!el) return;
    const w = window.open("", "_blank", "width=1300,height=850");
    if (!w) {
      alert("Por favor, permita pop-ups para imprimir a passagem de plantao.");
      return;
    }
    w.document.write(
      `<!DOCTYPE html><html><head><meta charset="utf-8"/>` +
        `<title>Passagem de Plantao — ${sectorLabel || "Setor"}</title>` +
        `<style>${HANDOVER_CSS}</style></head><body>${el.outerHTML}</body></html>`,
    );
    w.document.close();
    w.focus();
    // pequeno atraso para o layout assentar antes de imprimir
    setTimeout(() => { w.print(); }, 250);
  };

  return (
    <div className="fixed inset-0 z-[9999] flex flex-col bg-black/60">
      <style>{HANDOVER_CSS}</style>

      {/* Moldura (nao impressa) */}
      <div className="flex items-center justify-between gap-3 px-4 py-2 bg-background border-b shrink-0">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground min-w-0">
          <ClipboardList className="h-4 w-4 text-primary shrink-0" />
          <span className="truncate">
            Passagem de Plantão — {sectorLabel || "Setor"} · {eligible.length} paciente{eligible.length !== 1 ? "s" : ""}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {statusAntecedentes === "erro" && (
            <span className="text-xs text-warning-on-soft">Antecedentes da evolução indisponíveis: exibindo o campo da admissão</span>
          )}
          <Button size="sm" onClick={handlePrint} disabled={!imprimivel}>
            {carregando
              ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Carregando…</>
              : <><Printer className="h-4 w-4 mr-1" /> Imprimir</>}
          </Button>
          <Button size="sm" variant="outline" onClick={onClose}>
            <X className="h-4 w-4 mr-1" /> Fechar
          </Button>
        </div>
      </div>

      {/* Preview */}
      <div className="flex-1 overflow-auto p-4">
        <div ref={printRef} className="pdp-root">
          {/* Cabeçalho padronizado (sem grade de paciente: documento agregado). */}
          <DocumentHeader
            model="semPaciente"
            title={`Passagem de plantão — ${sectorLabel || "Setor"}`}
            complement={`${eligible.length} paciente${eligible.length !== 1 ? "s" : ""}`}
            emission={dateStr}
            width="100%"
          />
          <div style={{ height: "6px" }} />
          {statusAntecedentes === "erro" && eligible.length > 0 && (
            <div style={{ fontSize: "9px", color: "#92400e", margin: "0 0 4px" }}>
              Antecedentes das evoluções indisponíveis no momento da emissão: a coluna mostra o campo da admissão.
            </div>
          )}

          {eligible.length === 0 ? (
            <div className="pdp-none">Nenhum paciente ativo neste setor.</div>
          ) : (
            <table className="pdp-table">
              <colgroup>
                <col className="pdp-col-id" /><col className="pdp-col-hd" /><col className="pdp-col-ant" />
                <col className="pdp-col-plano" /><col className="pdp-col-pend" />
              </colgroup>
              <thead>
                <tr>
                  <th>Leito · Paciente</th>
                  <th>Hipóteses / Diagnósticos</th>
                  <th>Antecedentes / Comorbidades</th>
                  <th>Plano Terapêutico</th>
                  <th>Programações / Pendências</th>
                </tr>
              </thead>
              <tbody>
                {eligible.map((p) => {
                  const dih = calcDIH(getEffectiveAdmissionDate(p));
                  const setor = mostrarSetor ? (getSectorDisplayLabel(p.sector) || p.sectorName || "") : "";
                  return (
                    <tr key={p.id}>
                      <td>
                        <div><span className="pdp-bed">{p.bedNumber}</span><span className="pdp-name">{p.name}</span></div>
                        <div className="pdp-meta">
                          {[p.age ? String(p.age) : "", dih !== null ? formatDIHLabel(dih) : "", setor].filter(Boolean).join(" · ")}
                        </div>
                        {(hasActivePrecaution(p.isolationPrecautions) || p.isPalliative) && (
                          <div>
                            {hasActivePrecaution(p.isolationPrecautions) && (
                              <span className="pdp-tag pdp-tag-prec">{p.isolationPrecautions}</span>
                            )}
                            {p.isPalliative && <span className="pdp-tag">Paliativo</span>}
                          </div>
                        )}
                      </td>
                      <td><Cell items={p.diagnoses} highlighted={p.highlightedDiagnoses} /></td>
                      {/* Antecedentes da evolucao; sem registro em evolucao, reserva no
                          campo antigo (destaques so valem para a lista antiga). */}
                      <td>{carregando
                        ? <span className="pdp-none">carregando…</span>
                        : antecedentesEvo[p.id]
                          ? <Cell items={antecedentesEvo[p.id]} />
                          : <Cell items={p.medicalHistory} highlighted={p.highlightedMedicalHistory} />}</td>
                      <td><Cell items={p.therapeuticPlan} highlighted={p.highlightedConducts} /></td>
                      <td><Cell items={p.pendencies?.map(stripPendencyMarker)} highlighted={p.highlightedPendencies} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

export default PassagemPlantaoDialog;
