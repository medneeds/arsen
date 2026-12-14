/**
 * Regulacao externa (C1b/ARS-05) — dados do pacote REQ-REG com os 3 modelos
 * institucionais: Anamnese CRLM (SEMUS/SCRAA, itens 1–8), Laudo AIH SUS
 * (campos 1–52) e Ficha de transferencia externa HMDM. Puro, testavel via tsx.
 *
 * Regras herdadas que nao podem quebrar: campo vazio sai "—" no impresso;
 * exame ausente sai "não realizado" (a Central nao confunde esquecimento com
 * ausencia); sexo nunca presumido; o texto-padrao da conclusao CRLM e literal.
 */

export type TipoRegulacao = "transferencia" | "vaga";

export const TIPOS_REGULACAO: Record<TipoRegulacao, { label: string; desc: string }> = {
  transferencia: { label: "Transferência externa", desc: "Encaminhamento para outro serviço" },
  vaga: { label: "Vaga de maior complexidade", desc: "UTI ou serviço especializado" },
};

// ── Opcoes dos modelos (numeracao e textos preservados) ────────────────────
export const CONSCIENCIA = ["Lúcido", "Confuso", "Sonolento", "Comatoso"] as const;
export const VENTILACAO = ["Espontânea", "O₂ suplementar em cateter", "O₂ suplementar em máscara", "VNI (ventilação não invasiva)", "Ventilação mecânica invasiva"] as const;
export const HEMODINAMICA = ["Estável", "Hipotenso com reposição volêmica", "Necessita de drogas vasoativas"] as const;
export const FUNCAO_RENAL = ["Preservada", "Insuficiência sem indicação de diálise", "Insuficiência com indicação de diálise"] as const;
export const ELIMINACOES = ["Diurese espontânea", "Diurese por SVD", "Anúrica", "Parada de eliminação de flatos e fezes"] as const;
export const ECOG = [
  { v: "0", d: "Completamente ativo, capaz de realizar todas as suas atividades sem restrição", k: "90–100%" },
  { v: "1", d: "Restrição a atividades físicas rigorosas; capaz de trabalhos leves e de natureza sedentária", k: "70–80%" },
  { v: "2", d: "Capaz de todos os autocuidados, incapaz de atividade de trabalho; em pé cerca de 50% do tempo acordado", k: "50–60%" },
  { v: "3", d: "Autocuidados limitados; no leito ou cadeira mais de 50% do tempo acordado", k: "30–40%" },
  { v: "4", d: "Incapaz de autocuidados básicos; totalmente confinado ao leito ou à cadeira", k: "< 30%" },
] as const;
export const PRECAUCAO = ["Padrão", "Contato", "Gotículas", "Aerossóis"] as const;
export const INDICADORES_GRAVIDADE = [
  "Necessidade de suporte ventilatório ou oxigenação avançada",
  "Uso de noradrenalina/dobutamina ou outras aminas",
  "Disfunção de múltiplos órgãos",
  "Rebaixamento importante do nível de consciência",
  "Insuficiência renal aguda grave",
  "Risco cirúrgico elevado com instabilidade",
  "Antibioticoterapia venosa de amplo espectro",
  "Investigação diagnóstica especializada",
  "Falência de acesso vascular",
  "Impossibilidade de suporte adequado na unidade de origem",
] as const;
export const TIPOS_LEITO = ["Leito de UTI (adulto, pediátrico, obstétrico...)", "Leito clínico de enfermaria", "Leito cirúrgico", "Cuidados paliativos", "Oncológico", "Ortopédico", "Cardiológico", "Neurológico"] as const;
export const SINAIS_SRAG = ["Febre (referida ou aferida)", "Tosse ou desconforto respiratório", "Saturação < 95% em ar ambiente", "Taquipneia ou tiragem / batimento de asa nasal", "RX/TC com infiltrado pulmonar"] as const;
export const DIAG_PROVAVEL_SRAG = ["COVID-19", "Influenza", "Outros"] as const;
export const VSR = ["Suspeito", "Confirmado", "Não se aplica"] as const;
export const PRIORIDADES = [
  { v: "Prioridade alta", d: "risco iminente de vida ou agravamento súbito" },
  { v: "Prioridade moderada", d: "necessita de internação, mas sem risco imediato" },
  { v: "Prioridade baixa", d: "condição estável, sem necessidade urgente" },
  { v: "Cuidados paliativos / terminalidade", d: "" },
] as const;
export const PROCEDENCIA = ["Domicílio", "Home care", "Unidade de saúde", "Outro"] as const;
export const DISPOSITIVOS_FICHA = ["AVP", "CVC", "SVD", "TOT", "TQT", "Dreno", "Outro"] as const;
export const CAUSAS_EXTERNAS = ["Acidente de trânsito", "Acidente de trabalho típico", "Acidente de trabalho trajeto"] as const;

import { unirAntimicrobianos, type DadosEvolucao } from "./evolucaoFontes.ts";
import { dataBR as dataBRCurso, dataTermino } from "./atbCurso.ts";
import { normalizeDiagnosisText, parseDiagnosesText } from "./diagnosesText.ts";

export interface DispositivoFicha { tipo: string; inicio: string; fim: string }
export interface CulturaFicha { data: string; material: string; microrganismo: string; perfil: string }
export interface AntimicrobianoFicha { nome: string; inicio: string; fim: string }

export interface RegulacaoExternaData {
  tipo: TipoRegulacao;
  unidadeDestino: string;
  especialidadeDestino: string;
  // CRLM 1 — informacoes pessoais
  nome: string; nascimento: string; idade: string; sexo: "" | "Masculino" | "Feminino";
  comorbidades: string; municipioOrigem: string; admissaoHosp: string;
  unidadeSolicitante: string; setorOrigem: string; dataHoraSolicitacao: string;
  medicoNome: string; medicoCrm: string;
  // CRLM 2 — historico clinico atual
  motivoInternacao: string; sintomas: string; tempoInicio: string;
  consciencia: string; glasgow: string; ventilacao: string; hemodinamica: string; dva: string;
  pa: string; fc: string; fr: string; tax: string;
  funcaoRenal: string; deficitNeuro: "" | "Não" | "Sim"; deficitNeuroQual: string;
  eliminacoes: string[]; ecog: string; precaucao: string;
  // CRLM 3–5
  indicadores: string[]; indicadorQual: string; tipoLeito: string;
  srag: "" | "Sim" | "Não"; sragGrave: "" | "Sim" | "Não"; sragSinais: string[];
  diagProvavel: string[]; diagProvavelOutros: string; vsr: string;
  // CRLM 6 — exames (ultimo resultado + data)
  gasometria: string; pcrProcalcitonina: string; creatinina: string; imagem: string; outrosExames: string;
  // CRLM 7–8
  conclusaoQuadro: string; conclusaoSinais: string; conclusaoDestino: string; conclusaoIndicacao: string;
  prioridade: string;
  // Laudo AIH (campos 1–35; 46–52 pela Central)
  aih: {
    estabelecimento: string; cnes: string; executante: string; cnesExecutante: string;
    prontuario: string; cns: string; cpf: string; racaCor: string; nomeMae: string; telefone: string;
    responsavel: string; telefoneResponsavel: string; endereco: string; municipio: string; ibge: string; uf: string; cep: string;
    sinaisSintomas: string; condicoes: string; resultados: string;
    diagnosticoInicial: string; cidPrincipal: string; cidSecundario: string; cidAssociadas: string;
    procedimento: string; codigoProcedimento: string; clinica: string; carater: "Urgência" | "Eletiva";
    docTipo: "CNS" | "CPF"; docNumero: string; profissional: string; dataSolicitacao: string;
    causaExterna: string[];
  };
  // Ficha de transferencia HMDM
  ficha: {
    diagnostico: string; motivoInternacao: string; motivoTransferencia: string;
    infeccaoAdmissao: "" | "Sim" | "Não"; infeccaoQual: string;
    procedencia: string; procedenciaQual: string;
    dispositivos: DispositivoFicha[]; cirurgia30d: "" | "Sim" | "Não"; protese: "" | "Sim" | "Não";
    culturas: CulturaFicha[]; antimicrobianos: AntimicrobianoFicha[];
  };
}

// ── Fontes para o pre-preenchimento ─────────────────────────────────────────
export interface FontesRegulacao {
  agora: Date;
  hospitalNome: string;
  cnesHospital?: string | null;
  medico: { nome: string; crm: string; cns?: string | null; cpf?: string | null };
  paciente: { nome: string; nascimento: string | null; sexo: string | null; cns: string | null; cpf: string | null; nomeMae: string | null; telefone: string | null; endereco: string | null; comorbidades: string | null; prontuario: string | null };
  internacao: { dataEntrada: string | null; motivo: string | null; hipotese: string | null; historia: string | null; setor: string | null; precaucao: string | null; numeroAtendimento: string | null };
  cidPrincipal?: string | null;
  cidSecundario?: string | null;
  dispositivos: { id: string; label: string; insertedAt?: string | null; removedAt?: string | null }[];
  ssvv?: { pas?: number | null; pad?: number | null; fc?: number | null; fr?: number | null; temp?: number | null; spo2?: number | null; o2?: boolean | null; consciencia?: string | null } | null;
  prescricao: { nome: string; categoria: string; atbInicio?: string | null; atbDias?: string | number | null; status?: string }[];
  culturas: { data: string | null; material: string | null; microrganismo: string | null; perfil: string | null; status: string | null }[];
  /** Campos clinicos da evolucao mais recente que os tenha (comorbidades, hipoteses, exames, culturas, ATB). */
  evolucao?: DadosEvolucao | null;
}

const t = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v));
const pad2 = (n: number) => String(n).padStart(2, "0");

/** "2026-11-22" ou ISO -> "22/11/2026". Vazio/invalido -> "". */
export function dataBR(v: string | null | undefined): string {
  const s = t(v);
  if (!s) return "";
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

export function idadeAnos(nascimento: string | null | undefined, agora: Date): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t(nascimento));
  if (!m) return "";
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let a = agora.getUTCFullYear() - y;
  if (agora.getUTCMonth() + 1 < mo || (agora.getUTCMonth() + 1 === mo && agora.getUTCDate() < d)) a--;
  return a >= 0 && a < 130 ? String(a) : "";
}

/** Sexo do cadastro; nunca presumido. */
export function sexoCadastro(v: string | null | undefined): "" | "Masculino" | "Feminino" {
  const s = t(v).toLowerCase();
  if (s === "m" || s.startsWith("masc")) return "Masculino";
  if (s === "f" || s.startsWith("fem")) return "Feminino";
  return "";
}

/** Primeira frase (ate 200 caracteres) de um texto longo. */
export function primeiraFrase(s: string): string {
  const txt = s.replace(/\s+/g, " ").trim();
  if (!txt) return "";
  const m = /^(.{10,}?[.;!?])(\s|$)/.exec(txt);
  const f = m ? m[1] : txt;
  return f.length > 200 ? `${f.slice(0, 197).trimEnd()}…` : f;
}

/** Nome institucional por extenso (o cadastro pode ter so a sigla). */
export function nomeInstitucional(nome: string | null | undefined): string {
  const n = t(nome);
  if (!n || /^hmdm$/i.test(n) || /socorr[aã]o/i.test(n) && n.length < 15) return "Hospital Municipal Djalma Marques – Socorrão I";
  return n;
}

const DVA_RE = /noradrenalina|norepinefrina|dobutamina|vasopressina|adrenalina|epinefrina|dopamina|milrinona/i;

const DISP_MAP: Record<string, string> = { avp: "AVP", acesso_periferico: "AVP", cvc: "CVC", svd: "SVD", iot: "TOT", tot: "TOT", tqt: "TQT", dreno: "Dreno" };

export function vazioRegulacao(tipo: TipoRegulacao): RegulacaoExternaData {
  return {
    tipo, unidadeDestino: "", especialidadeDestino: "",
    nome: "", nascimento: "", idade: "", sexo: "", comorbidades: "", municipioOrigem: "", admissaoHosp: "",
    unidadeSolicitante: "", setorOrigem: "", dataHoraSolicitacao: "", medicoNome: "", medicoCrm: "",
    motivoInternacao: "", sintomas: "", tempoInicio: "", consciencia: "", glasgow: "", ventilacao: "", hemodinamica: "", dva: "",
    pa: "", fc: "", fr: "", tax: "", funcaoRenal: "", deficitNeuro: "", deficitNeuroQual: "", eliminacoes: [], ecog: "", precaucao: "",
    indicadores: [], indicadorQual: "", tipoLeito: "", srag: "", sragGrave: "", sragSinais: [], diagProvavel: [], diagProvavelOutros: "", vsr: "",
    gasometria: "", pcrProcalcitonina: "", creatinina: "", imagem: "", outrosExames: "",
    conclusaoQuadro: "", conclusaoSinais: "", conclusaoDestino: "", conclusaoIndicacao: "", prioridade: "",
    aih: {
      estabelecimento: "", cnes: "", executante: "Definido pela Central de Regulação", cnesExecutante: "",
      prontuario: "", cns: "", cpf: "", racaCor: "", nomeMae: "", telefone: "", responsavel: "", telefoneResponsavel: "",
      endereco: "", municipio: "", ibge: "", uf: "", cep: "", sinaisSintomas: "", condicoes: "", resultados: "",
      diagnosticoInicial: "", cidPrincipal: "", cidSecundario: "", cidAssociadas: "", procedimento: "", codigoProcedimento: "",
      clinica: "", carater: "Urgência", docTipo: "CNS", docNumero: "", profissional: "", dataSolicitacao: "", causaExterna: [],
    },
    ficha: {
      diagnostico: "", motivoInternacao: "", motivoTransferencia: "", infeccaoAdmissao: "", infeccaoQual: "",
      procedencia: "", procedenciaQual: "", dispositivos: [], cirurgia30d: "", protese: "", culturas: [], antimicrobianos: [],
    },
  };
}

/**
 * Pre-preenche o pacote com o que o Arsen ja sabe. Tudo continua editavel;
 * o que nao tem fonte fica em branco para o medico (nunca inventado).
 */
export function prefillRegulacao(tipo: TipoRegulacao, f: FontesRegulacao): RegulacaoExternaData {
  const d = vazioRegulacao(tipo);
  const p = f.paciente; const i = f.internacao;
  const agora = f.agora;
  const dataHora = `${pad2(agora.getDate())}/${pad2(agora.getMonth() + 1)}/${agora.getFullYear()} ${pad2(agora.getHours())}:${pad2(agora.getMinutes())}`;
  d.nome = t(p.nome).toUpperCase();
  d.nascimento = dataBR(p.nascimento);
  d.idade = idadeAnos(p.nascimento, agora);
  d.sexo = sexoCadastro(p.sexo);
  const ev = f.evolucao ?? null;
  // Comorbidades: antecedentes da evolucao (o cadastro quase nunca as tem).
  d.comorbidades = ev?.comorbidades.length ? ev.comorbidades.join(", ") : t(p.comorbidades);
  d.admissaoHosp = dataBR(i.dataEntrada);
  d.unidadeSolicitante = nomeInstitucional(f.hospitalNome);
  d.setorOrigem = t(i.setor);
  d.dataHoraSolicitacao = dataHora;
  d.medicoNome = f.medico.nome; d.medicoCrm = f.medico.crm;
  // 2.1 Motivo da internacao: em branco, para o medico escrever (decisao do
  // diretor clinico em 10/12/2026 — o texto automatico nao servia).
  d.motivoInternacao = "";
  d.precaucao = (() => {
    const s = t(i.precaucao).toLowerCase();
    if (!s || s.startsWith("sem")) return "Padrão";
    const hit = PRECAUCAO.find((x) => s.includes(x.toLowerCase().slice(0, 5)));
    return hit ?? "Padrão";
  })();

  // Dispositivos ativos -> ventilacao, eliminacoes e ficha
  const disp = (ev?.dispositivos ?? f.dispositivos).map((x) => ({ ...x, tipo: DISP_MAP[x.id] ?? x.label }));
  const temVM = disp.some((x) => (x.tipo === "TOT" || x.tipo === "TQT") && !t(x.removedAt));
  if (temVM) d.ventilacao = "Ventilação mecânica invasiva";
  else if (f.ssvv?.o2 === true) d.ventilacao = "O₂ suplementar em cateter";
  else if (f.ssvv?.o2 === false) d.ventilacao = "Espontânea";
  if (disp.some((x) => x.tipo === "SVD" && !t(x.removedAt))) d.eliminacoes = ["Diurese por SVD"];
  d.ficha.dispositivos = disp.map((x) => ({ tipo: x.tipo, inicio: t(x.insertedAt), fim: t(x.removedAt) || "em uso" }));

  // Prescricao -> DVA, ATB
  const ativos = f.prescricao.filter((x) => x.status !== "suspended");
  const dvas = ativos.filter((x) => DVA_RE.test(x.nome)).map((x) => x.nome);
  if (dvas.length) { d.hemodinamica = "Necessita de drogas vasoativas"; d.dva = [...new Set(dvas)].join(", "); }
  const atbs = ativos.filter((x) => x.categoria === "antimicrobial");
  const atbPrescricao = atbs.map((x) => {
    const ini = dataBR(x.atbInicio);
    // Termino = ultimo dia de tratamento (inicio + N - 1), fonte unica atbCurso.
    // Antes era inicio + N: 7 dias a partir de 22/11 saiam como 29/11, um dia a
    // mais que a prescricao e a Guia ATM (28/11).
    const ultimo = dataTermino(t(x.atbInicio), x.atbDias);
    const fim = ultimo ? `${dataBRCurso(ultimo)} (previsto)` : "";
    return { nome: x.nome, inicio: ini, fim };
  });
  // Prescricao + o que a evolucao registra (ATB ja suspensos nos ultimos dias).
  d.ficha.antimicrobianos = unirAntimicrobianos(atbPrescricao, ev?.antimicrobianos ?? []);

  // Sinais vitais
  const v = f.ssvv;
  if (v) {
    d.pa = v.pas != null ? `${v.pas}x${v.pad ?? "—"}` : "";
    d.fc = v.fc != null ? String(v.fc) : "";
    d.fr = v.fr != null ? String(v.fr) : "";
    d.tax = v.temp != null ? String(v.temp).replace(".", ",") : "";
    const c = t(v.consciencia);
    d.consciencia = c === "alert" ? "Lúcido" : c === "voice" ? "Sonolento" : c === "pain" || c === "unresponsive" ? "Comatoso" : "";
  }

  // Indicadores pre-marcados pelos dados (o medico confirma)
  const ind: string[] = [];
  if (d.ventilacao === "Ventilação mecânica invasiva" || d.ventilacao.startsWith("VNI")) ind.push(INDICADORES_GRAVIDADE[0]);
  if (dvas.length) ind.push(INDICADORES_GRAVIDADE[1]);
  if (d.consciencia === "Comatoso") ind.push(INDICADORES_GRAVIDADE[3]);
  if (atbs.length) ind.push(INDICADORES_GRAVIDADE[6]);
  d.indicadores = ind;
  if (tipo === "vaga") d.tipoLeito = TIPOS_LEITO[0];

  // Culturas: as cadastradas em resultados_cultura; sem elas, o campo de
  // culturas da evolucao (texto livre, linha a linha).
  d.ficha.culturas = f.culturas.length
    ? f.culturas.map((c) => ({
      data: dataBR(c.data), material: t(c.material), microrganismo: t(c.microrganismo) || (t(c.status) === "concluido" ? "Sem crescimento" : "Em andamento"), perfil: t(c.perfil),
    }))
    : (ev?.culturas ?? []).map((c) => ({ ...c }));

  // AIH
  d.aih.estabelecimento = nomeInstitucional(f.hospitalNome);
  d.aih.cnes = t(f.cnesHospital);
  d.aih.prontuario = t(p.prontuario);
  d.aih.cns = t(p.cns);
  d.aih.cpf = t(p.cpf);
  d.aih.nomeMae = t(p.nomeMae);
  d.aih.telefone = t(p.telefone);
  d.aih.endereco = t(p.endereco);
  // Diagnostico: hipoteses diagnosticas da evolucao (mesma fonte do round);
  // reserva: a hipotese da internacao. Nunca a historia/queixa.
  d.aih.diagnosticoInicial = diagnosticoDasHipoteses(ev?.hipoteses ?? [], i.hipotese);
  d.aih.cidPrincipal = t(ev?.cidPrincipal) || t(f.cidPrincipal);
  d.aih.cidSecundario = t(ev?.cidSecundario) || t(f.cidSecundario);
  d.aih.profissional = f.medico.nome;
  d.aih.docTipo = t(f.medico.cns) ? "CNS" : "CPF";
  d.aih.docNumero = t(f.medico.cns) || t(f.medico.cpf);
  d.aih.dataSolicitacao = dataHora.slice(0, 10);

  // Ficha HMDM
  d.ficha.diagnostico = [d.aih.diagnosticoInicial, [d.aih.cidPrincipal, d.aih.cidSecundario].filter(Boolean).join(" / ")].filter(Boolean).join(" · ");
  d.ficha.motivoInternacao = "";
  return d;
}

/** Hipoteses (uma por item) -> "a; b; c". Sem elas, a hipotese da internacao normalizada. */
export function diagnosticoDasHipoteses(hipoteses: string[], hipoteseInternacao: string | null | undefined): string {
  const hs = hipoteses.map((x) => t(x)).filter(Boolean);
  if (hs.length) return hs.join("; ");
  return parseDiagnosesText(normalizeDiagnosisText(t(hipoteseInternacao))).join("; ");
}

// ── Conclusao CRLM (texto-padrao literal) ───────────────────────────────────
export function conclusaoTexto(d: RegulacaoExternaData): string {
  const b = (s: string) => t(s) || "—";
  return `Paciente com quadro clínico de ${b(d.conclusaoQuadro)}, apresentando sinais de gravidade como ${b(d.conclusaoSinais)}, com exames laboratoriais e/ou de imagem compatíveis. Necessita de transferência para ${b(d.conclusaoDestino)} por indicação clínica de ${b(d.conclusaoIndicacao)}, visando suporte terapêutico não disponível na unidade atual.`;
}

/** Exame vazio sai "não realizado" (nunca em branco). */
export function exameOuNaoRealizado(v: string): string {
  return t(v) || "não realizado";
}

// ── Conferencia antes de enviar ─────────────────────────────────────────────
export interface ItemConferencia { nivel: "bloqueia" | "atencao"; texto: string }

export function conferirRegulacao(d: RegulacaoExternaData): ItemConferencia[] {
  const out: ItemConferencia[] = [];
  const req = (v: string, texto: string) => { if (!t(v)) out.push({ nivel: "bloqueia", texto }); };
  req(d.nome, "CRLM 1: nome do paciente");
  if (!t(d.motivoInternacao)) out.push({ nivel: "atencao", texto: "CRLM 2.1: motivo da internação em branco" });
  req(d.conclusaoQuadro, "CRLM 7: quadro clínico da conclusão médica");
  req(d.conclusaoDestino, "CRLM 7: destino da transferência");
  req(d.prioridade, "CRLM 8: classificação de prioridade");
  req(d.aih.diagnosticoInicial, "AIH 23: diagnóstico inicial");
  req(d.aih.cidPrincipal, "AIH 24: CID 10 principal");
  req(d.aih.procedimento, "AIH 27: procedimento solicitado");
  if (!t(d.aih.codigoProcedimento)) out.push({ nivel: "atencao", texto: "AIH 28: código do procedimento (SIGTAP) em branco — a Central pode pedir" });
  if (d.tipo === "vaga") req(d.tipoLeito, "CRLM 4: tipo de leito");
  if (!t(d.aih.cns)) out.push({ nivel: "atencao", texto: "AIH 7: CNS ausente no cadastro — completar antes de enviar à Central" });
  if (!t(d.aih.cnes)) out.push({ nivel: "atencao", texto: "AIH 2: CNES do estabelecimento solicitante em branco" });
  if (!d.sexo) out.push({ nivel: "atencao", texto: "CRLM 1 / AIH 9: sexo não registrado no cadastro (não é presumido)" });
  if (!t(d.ecog)) out.push({ nivel: "atencao", texto: "CRLM 2.10: ECOG prévio não informado" });
  if (d.indicadores.length === 0) out.push({ nivel: "atencao", texto: "CRLM 3: nenhum indicador de gravidade marcado" });
  for (const [k, l] of [["gasometria", "6.1 Gasometria"], ["pcrProcalcitonina", "6.2 PCR/procalcitonina"], ["creatinina", "6.3 Creatinina"], ["imagem", "6.4 Imagem"]] as const) {
    if (!t(d[k])) out.push({ nivel: "atencao", texto: `CRLM ${l}: sairá como "não realizado"` });
  }
  if (d.ficha.dispositivos.some((x) => x.tipo === "TOT" && x.fim === "em uso") && d.ventilacao !== "Ventilação mecânica invasiva") {
    out.push({ nivel: "atencao", texto: "Ficha HMDM: TOT em uso, mas CRLM 2.5 não marca ventilação mecânica invasiva" });
  }
  if (d.ficha.antimicrobianos.length > 0 && !d.indicadores.includes(INDICADORES_GRAVIDADE[6])) {
    out.push({ nivel: "atencao", texto: "Antimicrobiano em uso sem o indicador \"Antibioticoterapia venosa de amplo espectro\" marcado (confirme)" });
  }
  return out;
}

export function podeEnviar(d: RegulacaoExternaData): boolean {
  return conferirRegulacao(d).every((x) => x.nivel !== "bloqueia");
}

export const REGULACAO_EXTERNA_VERSAO = 1;

/**
 * Prioridade CRLM (Portaria 1.559/2008) -> regulacoes.prioridade
 * (CHECK: eletiva | urgente | emergencia). Alta = risco iminente de vida.
 */
export function prioridadeRegulacao(p: string): "emergencia" | "urgente" | "eletiva" | null {
  if (p === "Prioridade alta") return "emergencia";
  if (p === "Prioridade moderada") return "urgente";
  if (p === "Prioridade baixa" || p.startsWith("Cuidados paliativos")) return "eletiva";
  return null;
}

/** Prioridade da solicitacao (solicitacoes_exame): urgente para alta/moderada. */
export function prioridadeSolicitacao(p: string): "urgente" | "rotina" {
  return p === "Prioridade alta" || p === "Prioridade moderada" ? "urgente" : "rotina";
}
