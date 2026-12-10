/**
 * Pacote REQ-REG (C1b/ARS-05): 4 paginas A4 retrato no layout dos modelos de
 * referencia — Anamnese CRLM (pags. 1–2), Laudo AIH SUS (pag. 3), Ficha de
 * transferencia HMDM (pag. 4). Cada pagina mantem o layout do orgao emissor e
 * ganha a rastreabilidade Norma Zero no rodape (codigo, paciente, pag. n/4).
 * Texto longo nunca e cortado: a folha cresce e o navegador continua na
 * seguinte (a anamnese pode ir a 3 folhas).
 * Puro: recebe os dados gravados e devolve o HTML completo.
 */
import {
  CONSCIENCIA, VENTILACAO, HEMODINAMICA, FUNCAO_RENAL, ELIMINACOES, ECOG, PRECAUCAO, INDICADORES_GRAVIDADE,
  TIPOS_LEITO, SINAIS_SRAG, DIAG_PROVAVEL_SRAG, VSR, PRIORIDADES, PROCEDENCIA, CAUSAS_EXTERNAS,
  conclusaoTexto, exameOuNaoRealizado, type RegulacaoExternaData,
} from "./regulacaoExterna.ts";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
const v = (s: unknown) => (String(s ?? "").trim() ? esc(String(s).trim()) : "—");
const box = (on: boolean) => `<span class="rg-box${on ? " on" : ""}">${on ? "✕" : ""}</span>`;
const opt = (label: string, on: boolean) => `<span class="rg-opt">${box(on)}${esc(label)}</span>`;
const opts = (lista: readonly string[], sel: string | string[]) => lista.map((o) => opt(o, Array.isArray(sel) ? sel.includes(o) : sel === o)).join("");
const sec = (titulo: string) => `<div class="rg-sec">${esc(titulo)}</div>`;
const campo = (rotulo: string, valor: string, cls = "") => `<div class="rg-f ${cls}"><span>${esc(rotulo)}</span><b>${valor}</b></div>`;

export interface PacoteMeta { docCode: string; emissao: string; logoDataUrl?: string | null; hospitalNome: string }

function cabecalho(meta: PacoteMeta, titulo: string, direita: string, origem?: string): string {
  return `<div class="rg-top">
    ${meta.logoDataUrl ? `<img src="${meta.logoDataUrl}" alt="" class="rg-logo">` : `<span class="rg-logo"></span>`}
    <div class="rg-inst"><div>Prefeitura de São Luís · Secretaria Municipal de Saúde</div><b>${esc(meta.hospitalNome)}</b></div>
    <div class="rg-em"><span>Emissão</span><b>${esc(meta.emissao)}</b></div>
  </div>
  <div class="rg-stripe"><i style="background:#E31E24"></i><i style="background:#F47920"></i><i style="background:#FFC20E"></i><i style="background:#00A651"></i><i style="background:#0054A6"></i></div>
  <div class="rg-band"><b>${esc(titulo)}</b><span>${esc(direita)}</span></div>
  ${origem ? `<div class="rg-origem">${esc(origem)}</div>` : ""}`;
}

function rodape(d: RegulacaoExternaData, meta: PacoteMeta, pag: number): string {
  const pac = [d.nome || "—", d.idade ? `${d.idade} anos` : "", d.nascimento, d.aih.prontuario ? `Pront. ${d.aih.prontuario}` : ""].filter(Boolean).join(" · ");
  return `<div class="rg-foot"><div class="rg-pac">${esc(pac)}</div>
    <div class="rg-nz"><span>Documento: ${esc(meta.docCode)}</span><span><b>HMDM</b> — Arsen 2.0 · MAN.05-001 v05 • Lei 13.709/2018 (LGPD) • CFM 1.821/2007</span><span>Pág. ${pag}/${TOTAL_PAGINAS}</span></div></div>`;
}

const TOTAL_PAGINAS = 4;

const ORIGEM_CRLM = "Modelo de origem: Prefeitura de São Luís · SEMUS · SCRAA · Central de Regulação de Leitos Municipal (CRLM) — numeração e opções preservadas";

function pagina1(d: RegulacaoExternaData, meta: PacoteMeta): string {
  const ecogTab = `<table class="rg-tab"><thead><tr><th>ECOG</th><th>Descrição</th><th>Karnofsky</th></tr></thead><tbody>${ECOG.map((e) => `<tr><td>${e.v}</td><td>${esc(e.d)}</td><td>${e.k}</td></tr>`).join("")}</tbody></table>`;
  return `<section class="rg-page">${cabecalho(meta, "Anamnese para regulação — versão universal", "Modelo CRLM · 1/2", ORIGEM_CRLM)}
  ${sec("1. Informações pessoais")}
  <div class="rg-grid">
    ${campo("Nome completo", v(d.nome), "c4")}
    ${campo("Data de nasc.", v(d.nascimento))}${campo("Idade", d.idade ? `${esc(d.idade)} anos` : "—")}
    <div class="rg-f c2"><span>Sexo</span><b>${opt("Masculino", d.sexo === "Masculino")}${opt("Feminino", d.sexo === "Feminino")}</b></div>
    ${campo("Comorbidades", v(d.comorbidades), "c4")}
    ${campo("Município de origem", v(d.municipioOrigem), "c2")}${campo("Adm. hosp.", v(d.admissaoHosp), "c2")}
    ${campo("Unidade solicitante", v(d.unidadeSolicitante), "c2")}${campo("Setor de origem", v(d.setorOrigem), "c2")}
    ${campo("Data/hora da solicitação", v(d.dataHoraSolicitacao), "c2")}${campo("Médico · CRM", v([d.medicoNome, d.medicoCrm ? `CRM ${d.medicoCrm}` : ""].filter(Boolean).join(" · ")), "c2")}
  </div>
  ${sec("2. Histórico clínico atual")}
  <div class="rg-list">
    ${campo("2.1 Motivo/causa da internação", v(d.motivoInternacao), "c4")}
    ${campo("2.2 Sintomas associados", v(d.sintomas), "c4")}
    ${campo("2.3 Tempo de início dos sintomas", v(d.tempoInicio), "c4")}
    <div class="rg-q"><span>2.4 Nível de consciência</span><div>${opts(CONSCIENCIA, d.consciencia)}</div><small>Glasgow: ${v(d.glasgow)}</small></div>
    <div class="rg-q"><span>2.5 Ventilação</span><div>${opts(VENTILACAO, d.ventilacao)}</div></div>
    <div class="rg-q"><span>2.6 Hemodinâmica</span><div>${opts(HEMODINAMICA, d.hemodinamica)}</div><small>Quais? ${v(d.dva)} · PA ${v(d.pa)} mmHg · FC ${v(d.fc)} bpm · FR ${v(d.fr)} irpm · Tax ${v(d.tax)} °C</small></div>
    <div class="rg-q"><span>2.7 Função renal</span><div>${opts(FUNCAO_RENAL, d.funcaoRenal)}</div></div>
    <div class="rg-q"><span>2.8 Déficit neurológico agudo</span><div>${opt("Não", d.deficitNeuro === "Não")}${opt("Sim — qual?", d.deficitNeuro === "Sim")} ${d.deficitNeuro === "Sim" ? v(d.deficitNeuroQual) : ""}</div></div>
    <div class="rg-q"><span>2.9 Eliminações</span><div>${opts(ELIMINACOES, d.eliminacoes)}</div></div>
    <div class="rg-q"><span>2.10 Capacidade funcional (ECOG)</span><div>${opts(ECOG.map((e) => e.v), d.ecog)}</div></div>
  </div>
  <div class="rg-mini">Escala de performance ECOG (referência do modelo)</div>${ecogTab}
  <div class="rg-q rg-q-top"><span>2.11 Precaução</span><div>${opts(PRECAUCAO, d.precaucao)}</div></div>
  ${sec("3. Indicadores de gravidade (clínicos e terapêuticos)")}
  <div class="rg-col2">${INDICADORES_GRAVIDADE.map((x) => opt(x, d.indicadores.includes(x))).join("")}</div>
  <small class="rg-small">Qual: ${v(d.indicadorQual)}</small>
  ${rodape(d, meta, 1)}</section>`;
}

function pagina2(d: RegulacaoExternaData, meta: PacoteMeta): string {
  return `<section class="rg-page">${cabecalho(meta, "Anamnese para regulação — versão universal", "Modelo CRLM · 2/2", ORIGEM_CRLM)}
  ${sec("4. Tipo de leito")}
  <div class="rg-col2">${opts(TIPOS_LEITO, d.tipoLeito)}</div>
  ${sec("5. Caso suspeito ou confirmado de SRAG/VRS?")}
  <div class="rg-q"><span>5.1 Suspeito ou confirmado de SRAG/VRS</span><div>${opts(["Sim", "Não"], d.srag)}</div></div>
  <div class="rg-q"><span>5.2 Situação respiratória aguda grave</span><div>${opts(["Sim", "Não"], d.sragGrave)}</div></div>
  <div class="rg-q"><span>Sinais</span><div>${opts(SINAIS_SRAG, d.sragSinais)}</div></div>
  <div class="rg-q"><span>Diagnóstico provável</span><div>${opts(DIAG_PROVAVEL_SRAG, d.diagProvavel)} ${d.diagProvavel.includes("Outros") ? v(d.diagProvavelOutros) : ""}</div></div>
  <div class="rg-q"><span>VSR (vírus sincicial respiratório)</span><div>${opts(VSR, d.vsr)}</div></div>
  ${sec("6. Exames complementares comprovando gravidade")}
  <div class="rg-list">
    ${campo("6.1 Gasometria", esc(exameOuNaoRealizado(d.gasometria)), "c4")}
    ${campo("6.2 PCR ou procalcitonina", esc(exameOuNaoRealizado(d.pcrProcalcitonina)), "c2")}${campo("6.3 Creatinina", esc(exameOuNaoRealizado(d.creatinina)), "c2")}
    ${campo("6.4 Imagem relevante", esc(exameOuNaoRealizado(d.imagem)), "c4")}
    ${campo("6.5 Outros exames", esc(exameOuNaoRealizado(d.outrosExames)), "c4")}
  </div>
  ${sec("7. Conclusão médica")}
  <div class="rg-texto">${esc(conclusaoTexto(d))}</div>
  ${sec("8. Classificação de prioridade assistencial (Portaria nº 1.559/2008)")}
  <div class="rg-col1">${PRIORIDADES.map((p) => `<span class="rg-opt">${box(d.prioridade === p.v)}<b>${esc(p.v)}</b>${p.d ? ` — ${esc(p.d)}` : ""}</span>`).join("")}</div>
  <div class="rg-sign"><div class="rg-line"></div><b>Médico solicitante</b><span>${v([d.medicoNome, d.medicoCrm ? `CRM ${d.medicoCrm}` : ""].filter(Boolean).join(" · "))} · assinatura e carimbo</span></div>
  ${rodape(d, meta, 2)}</section>`;
}

function pagina3(d: RegulacaoExternaData, meta: PacoteMeta): string {
  const a = d.aih;
  const n = (num: string, rot: string, val: string, cls = "") => campo(`${num} · ${rot}`, val, cls);
  return `<section class="rg-page">${cabecalho(meta, "Laudo para solicitação de autorização de internação hospitalar", "SUS · AIH", "Modelo de origem: Sistema Único de Saúde · Ministério da Saúde — 52 campos numerados preservados")}
  ${sec("Identificação do estabelecimento de saúde")}
  <div class="rg-grid">${n("1", "Nome do estabelecimento solicitante", v(a.estabelecimento), "c3")}${n("2", "CNES", v(a.cnes))}${n("3", "Nome do estabelecimento executante", v(a.executante), "c3")}${n("4", "CNES", v(a.cnesExecutante))}</div>
  ${sec("Identificação do paciente")}
  <div class="rg-grid">
    ${n("5", "Nome do paciente", v(d.nome), "c3")}${n("6", "Nº do prontuário", v(a.prontuario))}
    ${n("7", "Cartão Nacional de Saúde (CNS)", v(a.cns))}${campo("CPF", v(a.cpf))}${n("8", "Data de nascimento", v(d.nascimento))}
    <div class="rg-f"><span>9 · Sexo</span><b class="rg-inl">${opt("1 Masc.", d.sexo === "Masculino")}${opt("3 Fem.", d.sexo === "Feminino")}</b></div>
    ${n("10", "Raça/cor", v(a.racaCor))}${n("11", "Nome da mãe", v(a.nomeMae), "c2")}${n("12", "Telefone de contato", v(a.telefone))}
    ${n("13", "Nome do responsável", v(a.responsavel), "c3")}${n("14", "Telefone de contato", v(a.telefoneResponsavel))}
    ${n("15", "Endereço (rua, nº, bairro)", v(a.endereco), "c4")}
    ${n("16", "Município de residência", v(a.municipio))}${n("17", "Cód. IBGE município", v(a.ibge))}${n("18", "UF", v(a.uf))}${n("19", "CEP", v(a.cep))}
  </div>
  ${sec("Justificativa da internação")}
  <div class="rg-list">
    ${n("20", "Principais sinais e sintomas clínicos", v(a.sinaisSintomas), "c4")}
    ${n("21", "Condições que justificam a internação", v(a.condicoes), "c4")}
    ${n("22", "Principais resultados de provas diagnósticas", v(a.resultados), "c4")}
  </div>
  <div class="rg-grid">${n("23", "Diagnóstico inicial", v(a.diagnosticoInicial), "c4")}${n("24", "CID 10 principal", v(a.cidPrincipal))}${n("25", "CID 10 secundário", v(a.cidSecundario))}${n("26", "CID 10 causas associadas", v(a.cidAssociadas), "c2")}</div>
  ${sec("Procedimento solicitado")}
  <div class="rg-grid">
    ${n("27", "Descrição do procedimento solicitado", v(a.procedimento), "c2")}${n("28", "Código do procedimento", v(a.codigoProcedimento))}${n("29", "Clínica", v(a.clinica))}
    <div class="rg-f"><span>30 · Caráter da internação</span><b class="rg-inl">${opt("Urgência", a.carater === "Urgência")}${opt("Eletiva", a.carater === "Eletiva")}</b></div>
    <div class="rg-f"><span>31 · Documento</span><b class="rg-inl">${opt("CNS", a.docTipo === "CNS")}${opt("CPF", a.docTipo === "CPF")}</b></div>
    ${n("32", "Nº documento do profissional", v(a.docNumero))}${n("34", "Data da solicitação", v(a.dataSolicitacao))}
    ${n("33", "Nome do profissional solicitante/assistente", v(a.profissional), "c2")}${n("35", "Assinatura e carimbo (nº do registro no conselho)", d.medicoCrm ? `CRM ${esc(d.medicoCrm)}` : "—", "c2 rg-ass")}
  </div>
  ${sec("Preencher em caso de causas externas (acidentes ou violências)")}
  <div>${CAUSAS_EXTERNAS.map((c, i) => opt(`${36 + i} ${c}`, a.causaExterna.includes(c))).join("")}</div>
  <small class="rg-small">Campos 39 a 45 (seguradora, bilhete, série, empresa, CNAE, CBOR, vínculo com a previdência): ${a.causaExterna.length ? "preencher conforme o caso" : "não se aplica — causa clínica"}.</small>
  ${sec("Autorização")}
  <div class="rg-grid rg-aut">${["46 · Nome do profissional autorizador", "47 · Cód. órgão emissor", "48–49 · Documento e nº do autorizador", "50 · Data da autorização", "51 · Assinatura e carimbo", "52 · Nº da autorização de internação hospitalar"].map((r) => `<div class="rg-f c2"><span>${esc(r)}</span><b>&nbsp;</b></div>`).join("")}</div>
  <small class="rg-small">Campos 46 a 52 em branco: preenchidos pelo autorizador da Central.</small>
  ${rodape(d, meta, 3)}</section>`;
}

function pagina4(d: RegulacaoExternaData, meta: PacoteMeta): string {
  const f = d.ficha;
  const linhas = <T,>(xs: T[], cols: (x: T) => string[], vazio: number) =>
    (xs.length ? xs.map((x) => `<tr>${cols(x).map((c) => `<td>${v(c)}</td>`).join("")}</tr>`).join("") : `<tr>${Array.from({ length: vazio }, () => "<td>—</td>").join("")}</tr>`);
  return `<section class="rg-page">${cabecalho(meta, "Ficha de transferência externa", "Controle de infecção")}
  <div class="rg-grid">${campo("Paciente", v(d.nome), "c2")}${campo("Prontuário", v(d.aih.prontuario))}${campo("Setor", v(d.setorOrigem))}
    ${campo("Idade", d.idade ? `${esc(d.idade)} anos` : "—")}${campo("Sexo", v(d.sexo))}${campo("Nascimento", v(d.nascimento))}${campo("Adm.", v(d.admissaoHosp))}</div>
  ${sec("Dados da transferência")}
  <div class="rg-list">${campo("Diagnóstico", v(f.diagnostico), "c4")}${campo("Motivo da internação", v(f.motivoInternacao), "c4")}${campo("Motivo da transferência", v(f.motivoTransferencia), "c4")}</div>
  <div class="rg-q"><span>Presença de infecção na admissão?</span><div>${opts(["Sim", "Não"], f.infeccaoAdmissao)} ${f.infeccaoAdmissao === "Sim" ? `Especifique: ${v(f.infeccaoQual)}` : ""}</div></div>
  <div class="rg-q"><span>Procedência</span><div>${opts(PROCEDENCIA, f.procedencia)} ${["Unidade de saúde", "Outro"].includes(f.procedencia) ? v(f.procedenciaQual) : ""}</div></div>
  ${sec("Dispositivos invasivos")}
  <div class="rg-q"><span>Faz uso de algum dispositivo invasivo?</span><div>${opts(["Sim", "Não"], f.dispositivos.length ? "Sim" : "Não")}</div></div>
  <table class="rg-tab"><thead><tr><th>Dispositivo</th><th>Data de início</th><th>Data de término</th></tr></thead><tbody>${linhas(f.dispositivos, (x) => [x.tipo, x.inicio, x.fim], 3)}</tbody></table>
  ${sec("Cirurgia, prótese e culturas")}
  <div class="rg-q"><span>Realizou cirurgia nos últimos 30 dias?</span><div>${opts(["Sim", "Não"], f.cirurgia30d)}</div></div>
  <div class="rg-q"><span>Utilizou prótese?</span><div>${opts(["Sim", "Não"], f.protese)}</div></div>
  <div class="rg-q"><span>Coletou culturas?</span><div>${opts(["Sim", "Não"], f.culturas.length ? "Sim" : "Não")}</div></div>
  <table class="rg-tab"><thead><tr><th>Data da coleta</th><th>Material coletado</th><th>Microrganismo isolado</th><th>Perfil de resistência</th></tr></thead><tbody>${linhas(f.culturas, (x) => [x.data, x.material, x.microrganismo, x.perfil], 4)}</tbody></table>
  ${sec("Antimicrobianos")}
  <div class="rg-q"><span>Fez uso de antimicrobiano nos últimos 30 dias?</span><div>${opts(["Sim", "Não"], f.antimicrobianos.length ? "Sim" : "Não")}</div></div>
  <table class="rg-tab"><thead><tr><th>Antimicrobiano</th><th>Data de início</th><th>Data de término</th></tr></thead><tbody>${linhas(f.antimicrobianos, (x) => [x.nome, x.inicio, x.fim], 3)}</tbody></table>
  <div class="rg-sign"><div class="rg-line"></div><b>Responsável pelo preenchimento</b><span>Nome · conselho profissional · assinatura e carimbo</span></div>
  ${rodape(d, meta, 4)}</section>`;
}

export function buildPacoteRegulacaoHtml(d: RegulacaoExternaData, meta: PacoteMeta): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(meta.docCode)} — Pacote de regulação</title><style>${PACOTE_STYLES}</style></head><body>
  ${pagina1(d, meta)}${pagina2(d, meta)}${pagina3(d, meta)}${pagina4(d, meta)}
  </body></html>`;
}

export const PACOTE_STYLES = `
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Helvetica Neue', 'Segoe UI', Inter, Arial, sans-serif; color: #0f172a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .rg-page { width: 210mm; min-height: 297mm; padding: 9mm 12mm 6mm; display: flex; flex-direction: column; page-break-after: always; break-after: page; }
  .rg-page:last-child { page-break-after: auto; break-after: auto; }
  .rg-top { display: flex; align-items: center; gap: 10px; padding-bottom: 5px; }
  .rg-logo { width: 42px; height: 42px; object-fit: contain; }
  .rg-inst { flex: 1; text-align: center; } .rg-inst div { font-size: 8.5px; font-weight: 600; color: #475569; letter-spacing: .5px; text-transform: uppercase; }
  .rg-inst b { display: block; font-size: 13px; font-weight: 800; color: #0a1628; letter-spacing: .7px; text-transform: uppercase; margin-top: 2px; }
  .rg-em { min-width: 118px; text-align: right; border-left: 1px solid #cbd5e1; padding-left: 10px; }
  .rg-em span { display: block; font-size: 8px; color: #94a3b8; letter-spacing: .8px; text-transform: uppercase; font-weight: 700; } .rg-em b { font-size: 12px; color: #0a1628; }
  .rg-stripe { display: flex; height: 3px; } .rg-stripe i { flex: 1; }
  .rg-band { background: #1f4e9c; color: #fff; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; padding: 5px 9px; margin-top: 4px; }
  .rg-band b { grid-column: 2; text-align: center; font-size: 11.5px; letter-spacing: .9px; text-transform: uppercase; } .rg-band span { grid-column: 3; justify-self: end; font-size: 8.5px; text-transform: uppercase; }
  .rg-origem { background: #f8fafc; border: .5px solid #cbd5e1; border-top: 0; padding: 3px 8px; font-size: 8.5px; color: #475569; text-align: center; }
  .rg-sec { margin: 7px 0 0; padding: 3px 7px; background: #0054A6; color: #fff; font-size: 10px; font-weight: 700; letter-spacing: .5px; text-transform: uppercase; border-radius: 3px 3px 0 0; text-align: center; }
  .rg-grid { display: grid; grid-template-columns: repeat(4, 1fr); border-left: .5px solid #94a3b8; border-top: .5px solid #94a3b8; }
  .rg-list { display: grid; grid-template-columns: repeat(4, 1fr); border-left: .5px solid #94a3b8; border-top: .5px solid #94a3b8; }
  .rg-f { border-right: .5px solid #94a3b8; border-bottom: .5px solid #94a3b8; padding: 2px 5px; min-height: 24px; }
  .rg-f > span { display: block; font-size: 7.5px; color: #475569; text-transform: uppercase; letter-spacing: .2px; }
  .rg-f > b { display: block; font-size: 10px; color: #0a1628; font-weight: 600; line-height: 1.3; white-space: pre-line; }
  .rg-f > b.rg-inl { display: flex; flex-wrap: wrap; gap: 0 2px; } .rg-inl .rg-opt { margin-right: 8px; line-height: 1.5; }
  .rg-q-top { border-top: .5px solid #94a3b8; margin-top: 5px; }
  .rg-ass { min-height: 34px; }
  .c2 { grid-column: span 2; } .c3 { grid-column: span 3; } .c4 { grid-column: span 4; }
  .rg-q { border: .5px solid #94a3b8; border-top: 0; padding: 3px 6px; font-size: 10px; } .rg-q > span { display: block; font-size: 8px; color: #475569; text-transform: uppercase; }
  .rg-q small, .rg-small { display: block; font-size: 9px; color: #334155; margin-top: 2px; }
  .rg-opt { display: inline-flex; align-items: center; margin-right: 10px; font-size: 10px; line-height: 1.6; }
  .rg-box { display: inline-flex; align-items: center; justify-content: center; width: 10px; height: 10px; border: 1px solid #334155; margin-right: 4px; font-size: 8px; line-height: 1; }
  .rg-box.on { background: #0a1628; color: #fff; }
  .rg-col2 { border: .5px solid #94a3b8; border-top: 0; padding: 4px 6px; display: grid; grid-template-columns: 1fr 1fr; }
  .rg-col1 { border: .5px solid #94a3b8; border-top: 0; padding: 6px 8px; display: flex; flex-direction: column; gap: 3px; }
  .rg-texto { border: .5px solid #94a3b8; padding: 10px 12px; font-size: 11.5px; line-height: 1.8; text-align: justify; }
  .rg-tab { width: 100%; border-collapse: collapse; font-size: 9px; } .rg-tab th, .rg-tab td { border: .5px solid #94a3b8; padding: 2px 5px; text-align: left; } .rg-tab th { background: #f1f5f9; font-size: 8px; text-transform: uppercase; }
  .rg-mini { font-size: 8.5px; color: #475569; margin-top: 5px; }
  .rg-aut .rg-f { min-height: 30px; }
  .rg-sign { margin: 18px auto 0; width: 300px; text-align: center; font-size: 10px; } .rg-sign .rg-line { border-top: 1px solid #475569; margin-top: 30px; margin-bottom: 3px; }
  .rg-sign b { display: block; } .rg-sign span { color: #64748b; font-size: 9px; }
  .rg-foot { margin-top: auto; } .rg-pac { font-size: 8px; font-weight: 600; color: #64748b; text-align: center; border-top: .5px dotted #cbd5e1; padding-top: 2px; }
  .rg-nz { display: flex; justify-content: space-between; font-size: 8px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 3px; margin-top: 2px; }
  @media screen { body { background: #e2e8f0; } .rg-page { background: #fff; margin: 10px auto; box-shadow: 0 1px 4px rgba(0,0,0,.2); } }
`;
