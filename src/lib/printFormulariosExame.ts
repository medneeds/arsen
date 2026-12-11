/**
 * Impressos anexos a pedidos de exame, no padrao Norma Zero:
 *  - Questionario de antecedentes alergicos (TC com contraste iodado);
 *  - Checklist de seguranca para endoscopia digestiva.
 *
 * Saem de dois jeitos, com o mesmo HTML:
 *  1. anexados a requisicao (paginas extras na mesma janela), quando o pedido
 *     tem exame elegivel — ver formulariosAnexosDoPedido;
 *  2. avulsos, pelo dialogo "Emitir documento" do paciente.
 *
 * Pre-preenchimento: identificacao pelo cabecalho padronizado (mesma fonte dos
 * outros impressos) e dados clinicos do sistema impressos como "conferir" ao lado
 * da pergunta. As caixas Sim/Nao ficam SEMPRE em branco: quem checa responde com
 * o paciente. Nada disso grava no banco. Se a busca falhar ou demorar, o impresso
 * sai so com o que a tela informou (nunca prende a impressao).
 */
import { supabase } from "@/integrations/supabase/client";
import { buildNormaZeroDocument, buildStandardHeaderHtml, openPrintWindow, prepareLogo } from "@/lib/printNormaZero";
import type { HeaderInput, HeaderPatient } from "@/lib/documentHeaderLayout";
import { resolveHeaderPatient } from "@/lib/headerPatient";
import { withTimeout } from "@/lib/resolvePatientHeader";
import { extrairDaEvolucao, type Soap } from "@/lib/evolucaoFontes";
import {
  alergiaRegistrada, antitromboticosNaPrescricao, entradasDaCondicao, examesContrasteDoPedido,
  metforminaNaPrescricao, precisaChecklistEndoscopia, precisaQuestionarioContraste, resumir,
  separarComorbidades, tiposEndoscopiaDoPedido, unirComorbidades,
  type Condicao, type ItemPedido, type ItemPrescricao,
} from "@/lib/formulariosExame";

export type FormularioExame = "contraste" | "endoscopia";

export interface FontesFormulario {
  paciente: HeaderPatient;
  diagnostico: string;
  comorbidades: string[];
  alergia: string | null;
  antitromboticos: string[];
  metformina: boolean;
  /** Ultimo texto de "exames" registrado na evolucao. */
  exames: string;
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Busca o que existir no sistema. `internacaoId` e internacoes.id. */
export async function carregarFontesFormulario(internacaoId: string | null | undefined, base: HeaderPatient): Promise<FontesFormulario> {
  const vazio: FontesFormulario = {
    paciente: base, diagnostico: "", comorbidades: [], alergia: alergiaRegistrada(base.allergies),
    antitromboticos: [], metformina: false, exames: "",
  };
  if (!internacaoId) return vazio;

  const clinico = (async () => {
    try {
      const { data: int } = await supabase.from("internacoes")
        .select("paciente_id, hipotese_diagnostica").eq("id", internacaoId).maybeSingle();
      const i = (int ?? {}) as { paciente_id?: string | null; hipotese_diagnostica?: string | null };
      const [pac, evo, presc] = await Promise.all([
        i.paciente_id ? supabase.from("pacientes").select("comorbidades").eq("id", i.paciente_id).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from("evolucoes").select("soap").eq("internacao_id", internacaoId).order("data_hora", { ascending: false }).limit(12),
        supabase.from("prescricoes").select("itens").eq("internacao_id", internacaoId).neq("status", "draft").order("criado_em", { ascending: false }).limit(1),
      ]);
      const soaps = ((evo.data ?? []) as { soap?: Soap | null }[]).map((r) => r.soap).filter((x): x is Soap => !!x && typeof x === "object");
      const ev = extrairDaEvolucao(soaps);
      const itens = ((((presc.data ?? []) as { itens?: unknown }[])[0]?.itens) ?? []) as ItemPrescricao[];
      const cadastro = (pac.data as { comorbidades?: string | null } | null)?.comorbidades ?? null;
      return {
        diagnostico: ev.hipoteses.length ? ev.hipoteses.join(" / ") : (i.hipotese_diagnostica ?? ""),
        comorbidades: unirComorbidades(separarComorbidades(cadastro), ev.comorbidades),
        antitromboticos: antitromboticosNaPrescricao(Array.isArray(itens) ? itens : []),
        metformina: metforminaNaPrescricao(Array.isArray(itens) ? itens : []),
        exames: ev.exames ?? "",
      };
    } catch {
      return null;
    }
  })();

  const [paciente, cli] = await Promise.all([
    resolveHeaderPatient(internacaoId, base),
    withTimeout(clinico, 7000, null),
  ]);
  return {
    ...vazio,
    ...(cli ?? {}),
    paciente,
    alergia: alergiaRegistrada(paciente.allergies),
  };
}

/* ─────────────────────────── HTML ─────────────────────────── */

export const FORMULARIOS_STYLES = `
  .fx-form { font-size:9pt; line-height:1.3; color:#0a1628; }
  .fx-form .fx-intro { font-size:8pt; color:#334155; margin:2pt 0 5pt; text-align:justify; }
  .fx-form table.fx-id { width:100%; border-collapse:collapse; margin-bottom:4pt; font-size:8.5pt; }
  .fx-form table.fx-id th, .fx-form table.fx-id td { border:0.75pt solid #1e293b; padding:2.5pt 6pt; text-align:left; vertical-align:top; }
  .fx-form table.fx-id th { width:20%; background:#f8fafc; font-weight:600; white-space:nowrap; }
  .fx-form .fx-sec { font-size:8pt; font-weight:700; text-transform:uppercase; letter-spacing:0.4pt; color:#fff; background:#0054A6; padding:2.5pt 6pt; margin:5pt 0 0; border-radius:2pt 2pt 0 0; }
  .fx-form .fx-q { display:grid; grid-template-columns: 18pt 1fr auto; column-gap:6pt; align-items:start; padding:2.2pt 4pt; border-bottom:0.5pt solid #e2e8f0; break-inside:avoid; }
  .fx-form .fx-n { font-weight:700; text-align:right; }
  .fx-form .fx-opts { white-space:nowrap; font-size:8.5pt; }
  .fx-form .fx-opts span { margin-left:10pt; }
  .fx-form .cb { display:inline-block; width:8.5pt; height:8.5pt; border:1pt solid #0a1628; margin-right:3pt; vertical-align:-1pt; }
  .fx-form .cb.on { background:#0a1628; }
  .fx-form .fx-line { display:inline-block; border-bottom:0.75pt solid #0a1628; min-width:120pt; height:11pt; vertical-align:bottom; }
  .fx-form .fx-sub { grid-column: 2 / 4; margin-top:2pt; }
  .fx-form .fx-hint { grid-column: 2 / 4; margin-top:1pt; font-size:7.5pt; color:#1e3a8a; background:#eff6ff; border-left:2pt solid #3b82f6; padding:0.5pt 5pt; }
  .fx-form .fx-hint b { font-weight:700; }
  .fx-form .fx-nota { font-size:7.5pt; color:#475569; font-style:italic; margin-top:4pt; }
  .fx-form .fx-consent { font-size:8.5pt; text-align:justify; margin:4pt 0; }
  .fx-form .fx-grid2 { display:grid; grid-template-columns:1fr 1fr; gap:4pt 14pt; margin:4pt 0; font-size:8.5pt; }
  .fx-form .fx-sig { margin-top:18pt; display:grid; grid-template-columns:1fr 1fr; gap:24pt; text-align:center; font-size:8.5pt; }
  .fx-form .fx-sig.um { grid-template-columns:1fr; padding:0 25%; }
  .fx-form .fx-sig div { border-top:0.75pt solid #0a1628; padding-top:3pt; }
  .fx-annex .fx-page { break-before: page; page-break-before: always; }
`;

const cb = (on = false) => `<span class="cb${on ? " on" : ""}"></span>`;
const simNao = (extra = "") => `<div class="fx-opts"><span>${cb()}Sim</span><span>${cb()}Não</span>${extra}</div>`;
const linha = (min = "120pt") => `<span class="fx-line" style="min-width:${min}"></span>`;
const dica = (txt: string | null | undefined) =>
  txt ? `<div class="fx-hint"><b>No sistema (conferir):</b> ${esc(txt)}</div>` : "";
const q = (n: number, texto: string, opts = simNao(), extras = "") =>
  `<div class="fx-q"><div class="fx-n">${n}.</div><div>${texto}</div>${opts}${extras}</div>`;

function dicaCondicao(f: FontesFormulario, c: Condicao): string {
  const e = entradasDaCondicao(f.comorbidades, c);
  return dica(e.length ? e.join(", ") : null);
}

/** Corpo do questionario de antecedentes alergicos (sem o cabecalho). */
export function htmlQuestionarioContraste(f: FontesFormulario, itens: ItemPedido[] = []): string {
  const exames = examesContrasteDoPedido(itens);
  const meds = [...f.antitromboticos, ...(f.metformina ? ["Metformina"] : [])];
  return `
  <div class="fx-form">
    <div class="fx-intro">Este questionário identifica pacientes alérgicos (ou potencialmente alérgicos) e outras condições de importância
    para quem vai realizar tomografia, raio-X contrastado ou exame vascular invasivo com <b>contraste iodado</b>, e que possam precisar de preparo
    e atendimento adequados.</div>
    <table class="fx-id"><tbody>
      <tr><th>Exame solicitado</th><td>${exames.length ? esc(exames.join("; ")) : "&nbsp;"}</td></tr>
      <tr><th>Informações obtidas com</th><td>${cb()}Paciente &nbsp;&nbsp; ${cb()}Responsável &nbsp;&nbsp; ${cb()}Prontuário</td></tr>
    </tbody></table>

    <div class="fx-sec">Antecedentes</div>
    ${q(1, "Está de jejum?", simNao(`<span>Quantas horas? ${linha("40pt")}</span>`))}
    ${q(2, "Tem algum tipo de alergia? (medicamento, pó, pelo de animais, esmalte)", simNao(), dica(f.alergia ? `alergia registrada: ${f.alergia}` : null))}
    ${q(3, "Já fez algum exame com contraste pela veia ou por via oral? (tomografia, urografia, arteriografia ou cateterismo cardíaco)")}
    ${q(4, "Apresentou reação alérgica ao usar contraste?")}
    ${q(5, "Tem alergia a alimentos como camarão, peixes ou frutos do mar?")}
    ${q(6, "Tem asma brônquica ou bronquite?", simNao(), dicaCondicao(f, "asma"))}
    ${q(7, `Já teve alergia a algum medicamento? Qual? ${linha("150pt")}`, simNao(), dica(f.alergia))}
    ${q(8, `Tem problemas de coração? Qual? ${linha("150pt")}`, simNao(), dicaCondicao(f, "cardiaca"))}
    ${q(9, `Já fez algum tipo de cirurgia? Qual? ${linha("150pt")}`)}
    ${q(10, "Tem diabetes?", simNao(), dicaCondicao(f, "diabetes"))}
    ${q(11, "Tem pressão alta?", simNao(), dicaCondicao(f, "hipertensao"))}
    ${q(12, "Tem insuficiência renal?", simNao(), dicaCondicao(f, "renal"))}
    ${q(13, "Há suspeita de gravidez?", simNao(`<span>${cb()}Não se aplica</span>`))}
    ${q(14, `Está usando algum medicamento no momento? Qual? ${linha("110pt")}`, simNao(), dica(meds.length ? `na prescrição ativa: ${meds.join(", ")}` : null))}

    <div class="fx-sec">Consentimento</div>
    <div class="fx-consent">Declaro que fui informado(a) de que o exame de tomografia computadorizada será realizado com uso de contraste iodado
    e de que o contraste pode causar reações adversas, principalmente alérgicas, em geral leves e, raramente, graves. Tive a oportunidade de
    esclarecer minhas dúvidas e autorizo a equipe do serviço de imagem a realizar o exame e a adotar as medidas necessárias para o tratamento
    de eventual reação.</div>

    <div class="fx-sec">Registro da administração (serviço de imagem)</div>
    <div class="fx-grid2">
      <div>Nome do contraste: ${linha("150pt")}</div>
      <div>Via: ${cb()}Endovenosa &nbsp; ${cb()}Oral</div>
      <div>Lote: ${linha("90pt")} &nbsp; Validade: ${linha("60pt")}</div>
      <div>Data e horário: ____/____/______ às ____:____</div>
    </div>

    <div class="fx-sig">
      <div>Assinatura do paciente ou responsável<br><span style="font-size:7.5pt;color:#475569">Nome legível / parentesco</span></div>
      <div>Profissional que aplicou o questionário<br><span style="font-size:7.5pt;color:#475569">Nome / conselho</span></div>
    </div>
    <div class="fx-nota">São Luís, ____/____/______. As linhas "No sistema (conferir)" vêm do prontuário eletrônico e não substituem a resposta do paciente.</div>
  </div>`;
}

/** Corpo do checklist de seguranca de endoscopia digestiva (sem o cabecalho). */
export function htmlChecklistEndoscopia(f: FontesFormulario, itens: ItemPedido[] = []): string {
  const { tipos, outros } = tiposEndoscopiaDoPedido(itens);
  return `
  <div class="fx-form">
    <table class="fx-id"><tbody>
      <tr><th>Diagnóstico</th><td>${f.diagnostico ? esc(resumir(f.diagnostico, 220)) : "&nbsp;"}</td></tr>
      <tr><th>Data da avaliação</th><td>____/____/______ &nbsp;&nbsp; às ____:____</td></tr>
    </tbody></table>

    <div class="fx-sec">Checklist</div>
    ${q(1, "Tipo de exame", `<div class="fx-opts"><span>${cb(tipos.has("eda"))}EDA</span><span>${cb(tipos.has("colonoscopia"))}Colonoscopia</span><span>${cb(tipos.has("gtt"))}GTT</span><span>${cb(tipos.has("sne"))}SNE pós-pilórica</span></div>`,
      `<div class="fx-sub">${cb(tipos.has("outro"))}Outro: ${outros.length ? esc(outros.join("; ")) : linha("200pt")}</div>`)}
    ${q(2, "Paciente com pulseira de identificação?")}
    ${q(3, "Paciente informado do procedimento a ser realizado?")}
    ${q(4, "Em caso de corpo estranho:", `<div class="fx-opts"><span>${cb()}Não se aplica</span></div>`,
      `<div class="fx-sub">Data e horário da ocorrência ____/____/______ às ____:____<br>
       Ingestão em qual etapa da refeição? ${cb()}Início &nbsp; ${cb()}Meio &nbsp; ${cb()}Final<br>
       Após a ingestão, houve ingestão de outro alimento ou líquido (ex.: água, farinha, banana)? ${cb()}Sim &nbsp; ${cb()}Não</div>`)}
    ${q(5, "Data e horário da última refeição: ____/____/______ às ____:____", `<div class="fx-opts"><span>${cb()}Dieta enteral / zero</span></div>`)}
    ${q(6, `O paciente tem comorbidades? Quais? ${linha("170pt")}`, simNao(), dica(f.comorbidades.length ? f.comorbidades.join(", ") : null))}
    ${q(7, "Tem queixa de vômitos com sangue ou fezes escurecidas?")}
    ${q(8, "Suspenso antiagregante plaquetário / anticoagulante?", simNao(`<span>${cb()}Não usa</span>`),
      dica(f.antitromboticos.length ? `na prescrição ativa: ${f.antitromboticos.join(", ")}` : null))}
    ${q(9, `O paciente possui alergias? Quais? ${linha("170pt")}`, simNao(), dica(f.alergia ? `alergia registrada: ${f.alergia}` : null))}
    ${q(10, "Confirmada a retirada de prótese dentária?", simNao(`<span>${cb()}Não se aplica</span>`))}
    ${q(11, "Paciente com acompanhante?")}
    ${q(12, "Resultados de exames mais recentes", `<div class="fx-opts">Data: ____/____/______</div>`,
      `<div class="fx-sub">Hemoglobina ______ g/dL &nbsp; Hematócrito ______ % &nbsp; Leucócitos __________ /mm³<br>
       Coagulograma ${linha("230pt")}<br>TGO ______ U/L &nbsp; TGP ______ U/L</div>
       ${dica(f.exames ? `última evolução: ${resumir(f.exames, 360)}` : null)}`)}
    ${q(13, "Informações coletadas com:", `<div class="fx-opts"><span>${cb()}Paciente</span><span>${cb()}Acompanhante</span><span>${cb()}Prontuário</span></div>`)}

    <div class="fx-sig um"><div>Assinatura e carimbo do enfermeiro</div></div>
    <div class="fx-nota">As linhas "No sistema (conferir)" vêm do prontuário eletrônico e não substituem a checagem com o paciente.</div>
  </div>`;
}

const TITULOS: Record<FormularioExame, { titulo: string; prefixo: string }> = {
  contraste: { titulo: "Questionário de antecedentes alérgicos — contraste iodado", prefixo: "QAC" },
  endoscopia: { titulo: "Checklist de segurança para endoscopia digestiva", prefixo: "CKL-END" },
};

function headerDo(tipo: FormularioExame, paciente: HeaderPatient): HeaderInput {
  return { model: "assistencial", title: TITULOS[tipo].titulo, emission: "", patient: paciente };
}

const corpoDo = (tipo: FormularioExame, f: FontesFormulario, itens: ItemPedido[]) =>
  tipo === "contraste" ? htmlQuestionarioContraste(f, itens) : htmlChecklistEndoscopia(f, itens);

/** Quais formularios o pedido exige. */
export function formulariosDoPedido(itens: ItemPedido[] | null | undefined): FormularioExame[] {
  const out: FormularioExame[] = [];
  if (precisaQuestionarioContraste(itens)) out.push("contraste");
  if (precisaChecklistEndoscopia(itens)) out.push("endoscopia");
  return out;
}

/**
 * Paginas extras para anexar a requisicao (cada formulario em pagina propria,
 * com o seu cabecalho). Vazio quando o pedido nao tem exame elegivel.
 */
export async function htmlAnexosDoPedido(
  itens: ItemPedido[] | null | undefined,
  internacaoId: string | null | undefined,
  base: HeaderPatient,
  logoDataUrl?: string,
): Promise<string> {
  const tipos = formulariosDoPedido(itens);
  if (!tipos.length) return "";
  const f = await carregarFontesFormulario(internacaoId, base);
  const paginas = tipos.map((t) =>
    `<section class="fx-page">${buildStandardHeaderHtml(headerDo(t, f.paciente), logoDataUrl)}${corpoDo(t, f, itens ?? [])}</section>`,
  ).join("");
  return `<style>${FORMULARIOS_STYLES}</style><div class="fx-annex">${paginas}</div>`;
}

/** Insere os anexos no fim do corpo de um documento HTML ja montado. */
export function anexarAoDocumento(html: string, anexos: string): string {
  if (!anexos) return html;
  const i = html.lastIndexOf("<script>window.onload");
  if (i >= 0) return html.slice(0, i) + anexos + "\n" + html.slice(i);
  const j = html.lastIndexOf("</body>");
  return j >= 0 ? html.slice(0, j) + anexos + html.slice(j) : html + anexos;
}

/** Impressao avulsa (dialogo "Emitir documento"). */
export async function imprimirFormularioAvulso(
  tipo: FormularioExame,
  internacaoId: string | null | undefined,
  base: HeaderPatient,
  itens: ItemPedido[] = [],
): Promise<void> {
  const [f, logoDataUrl] = await Promise.all([carregarFontesFormulario(internacaoId, base), prepareLogo()]);
  const html = buildNormaZeroDocument({
    title: TITULOS[tipo].titulo,
    sectorLabel: f.paciente.sector || "Assistência Hospitalar",
    docCodePrefix: TITULOS[tipo].prefixo,
    bodyHtml: corpoDo(tipo, f, itens),
    signatures: [],
    logoDataUrl,
    extraStyles: FORMULARIOS_STYLES,
    standardHeader: headerDo(tipo, f.paciente),
  });
  const w = openPrintWindow(html, "Preparando formulário…");
  if (!w) alert("Permita pop-ups para imprimir.");
}

