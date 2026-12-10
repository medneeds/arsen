/**
 * Laudo AIH (regulacao: procedimento/exame externo, transferencia, vaga) em
 * HTML proprio, impresso em JANELA SEPARADA — mesmo padrao do Laudo APAC.
 * Puro, testavel via tsx.
 *
 * Antes o laudo vivia dentro do dialogo e saia por window.print() da pagina
 * inteira: o que estava na tela atras dele (seletor "Tipo de solicitacao",
 * "Historico de solicitacoes") ia junto para o papel, empurrava o laudo de
 * altura fixa e o partia em duas folhas. Em janela propria so o laudo existe.
 *
 * A 2a via usa esta mesma funcao com o snapshot gravado no envio.
 */
import { lerSnapshotAih, type AihFormulario } from "./aihSnapshot.ts";

export const AIH_ESTABELECIMENTO = {
  solicitante: "HOSPITAL MUNICIPAL DJALMA MARQUES",
  cnesSolicitante: "2308762",
  executante: "HOSPITAL MUNICIPAL DJALMA MARQUES",
  cnesExecutante: "2308762",
};

const VINCULOS = ["Empregado", "Empregador", "Autônomo", "Desempregado", "Aposentado", "Não Segurado"];

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const up = (s: unknown) => esc(String(s ?? "").toUpperCase());
const x = (on: boolean) => (on ? "X" : "&nbsp;&nbsp;");
const chk = (on: boolean, rot: string) => `<span class="op">(${x(on)}) ${esc(rot)}</span>`;

/** "1974-03-10" -> "10/03/1974"; outro formato volta como veio. */
export function dataNascBR(v: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((v || "").trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (v || "");
}

export interface AihLaudoExtra {
  /** CPF do paciente (snapshots antigos nao tem: sai em branco). */
  patientCPF?: string;
  /** Data da solicitacao dd/mm/aaaa (2a via: a data do envio). */
  dataSolicitacao: string;
  /** Marca "2a via" no cabecalho. */
  segundaVia?: boolean;
}

export function buildAihLaudoHtml(f: AihFormulario, extra: AihLaudoExtra): string {
  const sexo = (f.patientSex || "").toUpperCase();
  const masc = sexo === "M" || sexo.startsWith("MASC");
  const fem = sexo === "F" || sexo.startsWith("FEM");
  const docCns = f.doctorDocType === "CNS";
  const just = (s: string) => esc((s || "").trim());
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Laudo AIH${extra.segundaVia ? " — 2ª via" : ""}</title>
<style>
  @page { size: A4 portrait; margin: 10mm 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .aih-root { width: 186mm; margin: 0 auto; }
  .hdr { text-align: center; border-bottom: 2px solid #000; padding-bottom: 3px; position: relative; }
  .hdr .sus { font-size: 6.5pt; margin: 0; color: #333; }
  .hdr .tit { font-size: 9pt; font-weight: 700; margin: 2px 0 0; letter-spacing: .3px; }
  .hdr .via { position: absolute; right: 0; top: 0; font-size: 7pt; font-weight: 700; border: 1px solid #000; padding: 1px 4px; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  td { border: .5pt solid #000; padding: 2px 4px; vertical-align: top; font-size: 8pt; line-height: 1.2; }
  .sec { background: #1e293b; color: #fff; font-weight: 700; font-size: 7.5pt; padding: 2.5px 4px; text-transform: uppercase; letter-spacing: .3px; text-align: center; }
  .lbl { font-size: 6.5pt; color: #555; display: block; line-height: 1.1; margin-bottom: .5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .val { font-size: 8.5pt; font-weight: 500; min-height: 11px; }
  .mono { font-family: 'Courier New', monospace; font-size: 8.5pt; font-weight: 600; min-height: 11px; }
  .just { min-height: 34px; white-space: pre-wrap; font-size: 8pt; line-height: 1.3; }
  .op { white-space: nowrap; margin-right: 8px; font-size: 8pt; }
  .sig { height: 14px; }
  @media screen { body { background: #e2e8f0; } .aih-root { background: #fff; padding: 10mm 12mm; width: 210mm; margin: 10px auto; box-shadow: 0 1px 4px rgba(0,0,0,.2); } }
</style></head><body>
<div class="aih-root">
  <div class="hdr">
    <p class="sus">SISTEMA ÚNICO DE SAÚDE — SUS &nbsp;·&nbsp; MINISTÉRIO DA SAÚDE</p>
    <p class="tit">LAUDO PARA SOLICITAÇÃO DE AUTORIZAÇÃO DE INTERNAÇÃO HOSPITALAR</p>
    ${extra.segundaVia ? `<span class="via">2ª VIA</span>` : ""}
  </div>
  <table>
    <colgroup><col><col><col><col><col><col></colgroup>
    <tbody>
      <tr><td colspan="6" class="sec">Identificação do Estabelecimento de Saúde</td></tr>
      <tr>
        <td colspan="4"><span class="lbl">1 — Nome do Estabelecimento Solicitante</span><div class="val">${esc(AIH_ESTABELECIMENTO.solicitante)}</div></td>
        <td colspan="2"><span class="lbl">2 — CNES</span><div class="mono">${esc(AIH_ESTABELECIMENTO.cnesSolicitante)}</div></td>
      </tr>
      <tr>
        <td colspan="4"><span class="lbl">3 — Nome do Estabelecimento Executante</span><div class="val">${esc(AIH_ESTABELECIMENTO.executante)}</div></td>
        <td colspan="2"><span class="lbl">4 — CNES</span><div class="mono">${esc(AIH_ESTABELECIMENTO.cnesExecutante)}</div></td>
      </tr>

      <tr><td colspan="6" class="sec">Identificação do Paciente</td></tr>
      <tr>
        <td colspan="4"><span class="lbl">5 — Nome do Paciente</span><div class="val">${up(f.aihPatientName)}</div></td>
        <td colspan="2"><span class="lbl">6 — Nº do Prontuário</span><div class="val">${esc(f.patientRecord)}</div></td>
      </tr>
      <tr>
        <td colspan="2"><span class="lbl">7 — Cartão Nacional de Saúde (CNS)</span><div class="mono">${esc(f.patientCNS)}</div></td>
        <td><span class="lbl">CPF</span><div class="mono">${esc(extra.patientCPF ?? f.patientCPF ?? "")}</div></td>
        <td><span class="lbl">8 — Data de Nascimento</span><div class="val">${esc(dataNascBR(f.patientDOB))}</div></td>
        <td colspan="2"><span class="lbl">9 — Sexo</span><div class="val">${chk(masc, "1 Masc.")}${chk(fem, "3 Fem.")}</div></td>
      </tr>
      <tr>
        <td colspan="4"><span class="lbl">10 — Nome da Mãe ou Responsável</span><div class="val">${up(f.patientMotherName)}</div></td>
        <td colspan="2"><span class="lbl">11 — Telefone de Contato</span><div class="val">${esc(f.patientPhone)}</div></td>
      </tr>
      <tr><td colspan="6"><span class="lbl">12 — Endereço (Rua, Nº, Bairro)</span><div class="val">${up(f.patientAddress)}</div></td></tr>
      <tr>
        <td colspan="2"><span class="lbl">13 — Município de Residência</span><div class="val">${up(f.patientCity)}</div></td>
        <td><span class="lbl">14 — Cód. IBGE</span><div class="val"></div></td>
        <td><span class="lbl">15 — UF</span><div class="val">${esc(f.patientUF)}</div></td>
        <td colspan="2"><span class="lbl">16 — CEP</span><div class="val">${esc(f.patientCEP)}</div></td>
      </tr>

      <tr><td colspan="6" class="sec">Justificativa da Internação</td></tr>
      <tr><td colspan="6"><span class="lbl">17 — Principais Sinais e Sintomas Clínicos</span><div class="just">${just(f.signsSymptoms)}</div></td></tr>
      <tr><td colspan="6"><span class="lbl">18 — Condições que Justificam a Internação</span><div class="just">${just(f.conditions)}</div></td></tr>
      <tr><td colspan="6"><span class="lbl">19 — Principais Resultados de Provas Diagnósticas (Resultados de Exames Realizados)</span><div class="just">${just(f.examResults)}</div></td></tr>
      <tr><td colspan="6"><span class="lbl">20 — Diagnóstico Inicial</span><div class="val">${up(f.diagnosisInitial)}</div></td></tr>
      <tr>
        <td colspan="2"><span class="lbl">21 — CID 10 Principal</span><div class="mono">${up(f.cidPrimary)}</div></td>
        <td colspan="2"><span class="lbl">22 — CID 10 Secundário</span><div class="mono">${up(f.cidSecondary)}</div></td>
        <td colspan="2"><span class="lbl">23 — CID 10 Causas Associadas</span><div class="mono">${up(f.cidAssociated)}</div></td>
      </tr>

      <tr><td colspan="6" class="sec">Procedimento Solicitado</td></tr>
      <tr>
        <td colspan="4"><span class="lbl">24 — Descrição do Procedimento Solicitado</span><div class="val">${up(f.procedureDescription)}</div></td>
        <td colspan="2"><span class="lbl">25 — Código do Procedimento</span><div class="mono">${esc(f.procedureCode)}</div></td>
      </tr>
      <tr>
        <td><span class="lbl">26 — Clínica</span><div class="val">${up(f.clinica)}</div></td>
        <td colspan="2"><span class="lbl">27 — Caráter da Internação</span><div class="val">${chk(f.caraterInternacao !== "eletiva", "Urgência")}${chk(f.caraterInternacao === "eletiva", "Eletiva")}</div></td>
        <td><span class="lbl">28 — Documento</span><div class="val">${chk(docCns, "CNS")}${chk(!docCns, "CPF")}</div></td>
        <td colspan="2"><span class="lbl">29 — Nº Documento do Profissional</span><div class="mono">${esc(f.doctorCPF)}</div></td>
      </tr>
      <tr>
        <td colspan="3"><span class="lbl">30 — Nome do Profissional Solicitante</span><div class="val">${up(f.doctorName)}</div></td>
        <td><span class="lbl">31 — Data da Solicitação</span><div class="val">${esc(extra.dataSolicitacao)}</div></td>
        <td colspan="2"><span class="lbl">32 — Assinatura e Carimbo (Nº Registro Conselho)</span><div class="sig"></div><div class="mono" style="font-size:6.5pt">CRM: ${esc(f.doctorCRM)}</div></td>
      </tr>

      <tr><td colspan="6" class="sec">Preencher em caso de Causas Externas (Acidentes ou Violências)</td></tr>
      <tr>
        <td colspan="2"><div>33 — ${chk(f.acidenteTransito, "Acidente de Trânsito")}</div><div>34 — ${chk(f.acidenteTrabalhoTipico, "Acidente Trabalho Típico")}</div><div>35 — ${chk(f.acidenteTrabalhoTrajeto, "Acidente Trabalho Trajeto")}</div></td>
        <td colspan="2"><span class="lbl">36 — CNPJ da Seguradora</span><div class="val">${esc(f.cnpjSeguradora)}</div></td>
        <td colspan="2"><span class="lbl">39 — CNPJ Empresa</span><div class="val">${esc(f.cnpjEmpresa)}</div></td>
      </tr>
      <tr><td colspan="6"><span class="lbl">42 — Vínculo com a Previdência</span><div>${VINCULOS.map((v) => chk(f.vinculoPrevidencia === v, v)).join("")}</div></td></tr>

      <tr><td colspan="6" class="sec">Autorização</td></tr>
      <tr>
        <td colspan="2"><span class="lbl">43 — Nome do Profissional Autorizador</span><div class="sig"></div></td>
        <td><span class="lbl">44 — Cód. Órgão Emissor</span><div class="sig"></div></td>
        <td colspan="3"><span class="lbl">49 — Nº da Autorização de Internação Hospitalar</span><div class="sig"></div></td>
      </tr>
      <tr>
        <td><span class="lbl">45 — Documento</span><div class="val">( ) CNS ( ) CPF</div></td>
        <td colspan="2"><span class="lbl">46 — Nº Documento do Autorizador</span><div class="sig"></div></td>
        <td><span class="lbl">47 — Data da Autorização</span><div class="sig"></div></td>
        <td colspan="2"><span class="lbl">48 — Assinatura e Carimbo</span><div class="sig"></div></td>
      </tr>
    </tbody>
  </table>
</div>
<script>window.onload = function(){ setTimeout(function(){ window.print(); }, 350); };</script>
</body></html>`;
}

/** Abre o laudo em janela propria e imprime. Precisa ser chamado num clique (bloqueio de pop-up). */
export function printAihLaudo(f: AihFormulario, extra: AihLaudoExtra): boolean {
  const win = window.open("", "_blank", "width=820,height=1123");
  if (!win) return false;
  win.document.open();
  win.document.write(buildAihLaudoHtml(f, extra));
  win.document.close();
  return true;
}

/** dd/mm/aaaa de um ISO; vazio se invalido. */
function dataDoIso(iso: string | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!m) return "";
  const d = new Date(iso as string);
  if (Number.isNaN(d.getTime())) return `${m[3]}/${m[2]}/${m[1]}`;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Parametros da 2a via a partir do snapshot gravado no envio (puro). */
export function segundaViaAih(snapshotData: unknown): { form: AihFormulario; extra: AihLaudoExtra } {
  const { form, meta } = lerSnapshotAih(snapshotData);
  return { form, extra: { patientCPF: form.patientCPF, dataSolicitacao: dataDoIso(meta.emitidoEm), segundaVia: true } };
}

/** 2a via direta (historico / Ver detalhes): imprime o laudo gravado, sem reabrir o formulario. */
export function printAihSegundaVia(snapshotData: unknown): boolean {
  const { form, extra } = segundaViaAih(snapshotData);
  return printAihLaudo(form, extra);
}
