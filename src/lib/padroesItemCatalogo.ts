/**
 * Padroes clinicos aplicados ao ADICIONAR um item do catalogo (createItem).
 *
 * Funcoes puras, sem React, para poderem ser testadas com tsx. So entram aqui
 * regras pontuais pedidas pela direcao clinica; o resto do preenchimento
 * automatico continua em applyIvClinicalAutofills (PrescricaoPage).
 *
 * Nao vale para modelos salvos nem para "repetir prescricao": esses caminhos
 * nao passam por createItem, e o que o medico salvou prevalece.
 */

import { getReconstitutionDefault } from "./ivMedicationFlags.ts";

const semAcento = (s?: string) =>
  (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const numBR = (s: string) => parseFloat(s.replace(",", "."));

/** 0.4 -> "0,4"; 1.2 -> "1,2"; 1 -> "1". Duas casas no maximo. */
function fmtBR(n: number): string {
  return String(Math.round(n * 100) / 100).replace(".", ",");
}

// ─── Enoxaparina ───────────────────────────────────────────────────────────
//
// Antes: o item nascia com Qtd "1 mL" para qualquer seringa (createItem usa
// defaultQuantity || '1', e o calculo de unidades nao trata seringa). A
// seringa de 40 mg tem 0,4 mL.
//
// Concentracoes comerciais da enoxaparina: 100 mg/mL (20, 40, 60, 80, 100 mg e
// o frasco multidose) e 150 mg/mL (120 e 150 mg). A apresentacao informa a
// razao ("40mg/0,4mL"); quando ela bate com uma dessas duas, e usada. Quando
// nao bate (cadastro inconsistente, ex. "40MG/0,3ML"), so se assume 100 mg/mL
// para doses ate 100 mg, que so existem nessa concentracao. Fora disso a Qtd
// fica em branco para o medico preencher: nunca se inventa volume.

export interface PadraoEnoxaparina {
  dose?: string;
  doseValue?: string;
  doseUnit?: string;
  quantity: string;
  quantityUnit: "mL";
}

export function ehEnoxaparina(nome?: string): boolean {
  return /enoxa|clexane/.test(semAcento(nome));
}

function concentracaoEnoxa(presentation?: string): number | null {
  const m = semAcento(presentation).match(/(\d+(?:[.,]\d+)?)\s*mg\s*\/\s*(\d+(?:[.,]\d+)?)\s*ml/);
  if (!m) return null;
  const mg = numBR(m[1]);
  const ml = numBR(m[2]);
  if (!(mg > 0) || !(ml > 0)) return null;
  const c = mg / ml;
  for (const valida of [100, 150]) if (Math.abs(c - valida) / valida < 0.01) return valida;
  return null;
}

function mgDaApresentacao(presentation?: string): number | null {
  const m = semAcento(presentation).match(/(\d+(?:[.,]\d+)?)\s*mg\b/);
  return m ? numBR(m[1]) : null;
}

function mgDaDose(dose?: string): number | null {
  // So dose fixa em mg ("40 mg", "40mg"). "1 mg/kg" nao e dose fixa.
  const d = semAcento(dose);
  if (/\/\s*kg/.test(d)) return null;
  const m = d.match(/^(\d+(?:[.,]\d+)?)\s*mg\b/);
  return m ? numBR(m[1]) : null;
}

/**
 * Qtd em mL (e a dose em mg, se vier vazia) para um item de enoxaparina.
 * Retorna null quando nao e enoxaparina ou nao ha como calcular com seguranca.
 */
export function padraoEnoxaparina(args: {
  name?: string;
  presentation?: string;
  dose?: string;
}): PadraoEnoxaparina | null {
  if (!ehEnoxaparina(args.name)) return null;
  const doseVazia = !semAcento(args.dose) || semAcento(args.dose) === "-";
  const mg = doseVazia ? mgDaApresentacao(args.presentation) : mgDaDose(args.dose);
  if (!mg || !(mg > 0)) return null;
  const conc = concentracaoEnoxa(args.presentation) ?? (mg <= 100 ? 100 : null);
  const out: PadraoEnoxaparina = {
    quantity: conc ? fmtBR(mg / conc) : "",
    quantityUnit: "mL",
  };
  if (doseVazia) {
    out.dose = `${fmtBR(mg)} mg`;
    out.doseValue = fmtBR(mg);
    out.doseUnit = "mg";
  }
  return out;
}

// ─── Dipirona EV ───────────────────────────────────────────────────────────
//
// Pedido da direcao clinica (16/12/2026): dipirona EV entra marcada como
// bolus, sem o "diluir em 100 mL" que vinha do cadastro (apresentacoes do
// banco e sugestao por evidencia). Volume de bolus: o padrao HMDM 2026 do
// proprio cadastro ("Diluir em 10 mL SF 0,9% (bolus lento)"). Um volume de
// bolus que a apresentacao ja trouxe (ate 20 mL, ex. 18 mL da base local) e
// mantido. Tempo e vazao saem: bolus nao tem tempo de infusao.
//
// So a dipirona isolada. "Escopolamina + Dipirona" nao entra.

export const DIPIRONA_BOLUS_VOLUME_PADRAO = "10";
const VOLUME_MAX_BOLUS_ML = 20;

export function ehDipirona(nome?: string): boolean {
  const n = semAcento(nome);
  return /^(dipirona|metamizol)/.test(n) && !/\+/.test(n);
}

export interface ItemDiluicao {
  route?: string;
  diluent?: string;
  diluentVolume?: string;
  volumeTotal?: string;
  infusionTime?: string;
  infusionRate?: string;
  ivBolus?: boolean;
}

/**
 * Campos a sobrescrever para dipirona EV. `ehIV` vem de createItem (via
 * efetiva). Retorna null quando a regra nao se aplica.
 */
export function padraoDipironaEV(
  nome: string | undefined,
  ehIV: boolean,
  item: ItemDiluicao,
): Partial<ItemDiluicao> | null {
  if (!ehIV || !ehDipirona(nome)) return null;
  const vol = numBR(item.diluentVolume || "");
  const manterVolume = vol > 0 && vol <= VOLUME_MAX_BOLUS_ML;
  const out: Partial<ItemDiluicao> = {
    ivBolus: true,
    infusionTime: "",
    infusionRate: "",
    diluent: item.diluent && item.diluent !== "sem_diluente" ? item.diluent : "SF0,9%",
    diluentVolume: manterVolume ? item.diluentVolume : DIPIRONA_BOLUS_VOLUME_PADRAO,
    // Vol. final no bolus e opcional; o "100" da sugestao por evidencia sai.
    volumeTotal: "",
  };
  // Cadastro do banco grava a via como "IV": nessa grafia o tipo de
  // apresentacao nao e reconhecido como EV intermitente e a chave
  // Tempo/Bolus nem aparece. Escreve por extenso para o medico poder
  // desligar o bolus.
  if (/^\s*iv\s*$/i.test(item.route || "")) out.route = "Intravenosa";
  return out;
}

// ─── Observacao padrao de administracao ────────────────────────────────────
//
// Orientacao da farmacia (chefe de farmacia, 16/12/2026): domperidona por VIA
// ORAL sai com a observacao de administrar 30 minutos antes das principais
// refeicoes, para a enfermagem aprazar nesse horario. Em sonda/enteral
// (dieta em etapas continuas) a orientacao nao se aplica e nao aparece.
// So preenche observacao vazia; o medico pode editar ou apagar.

const OBSERVACOES_PADRAO_ORAL: Array<{ re: RegExp; texto: string }> = [
  { re: /^domperidona/, texto: "Administrar 30 minutos antes das principais refeições." },
];

/** Via oral propriamente dita (VO/Oral). Sonda, enteral, gastro/jejunostomia nao contam. */
export function ehViaOral(via?: string): boolean {
  const v = semAcento(via);
  if (/(sonda|sne|sng|enteral|gastro|jejuno)/.test(v)) return false;
  return /\b(oral|vo)\b/.test(v);
}

export function observacaoPadrao(nome: string | undefined, via: string | undefined): string | null {
  if (!ehViaOral(via)) return null;
  const n = semAcento(nome);
  return OBSERVACOES_PADRAO_ORAL.find((o) => o.re.test(n))?.texto ?? null;
}

/**
 * Ao trocar a via de um item ja na prescricao: passou a oral com observacao
 * vazia -> poe a orientacao; saiu da oral com a observacao padrao intacta ->
 * tira. Texto editado pelo medico nunca e tocado. undefined = nao mexer.
 */
export function observacaoAoTrocarVia(
  nome: string | undefined,
  viaAnterior: string | undefined,
  viaNova: string | undefined,
  observacaoAtual: string | undefined,
): string | undefined {
  const atual = (observacaoAtual || "").trim();
  const nova = observacaoPadrao(nome, viaNova);
  if (nova && !atual) return nova;
  const antiga = observacaoPadrao(nome, viaAnterior);
  if (!nova && antiga && atual === antiga) return "";
  return undefined;
}

// ─── Antibioticos: padrao institucional HMDM ───────────────────────────────
//
// Definido pela direcao clinica com a farmacia clinica (16/12/2026), com a
// regra de estender o tempo de infusao. Os valores vivem na lista de
// reconstituicao (ivMedicationFlags, entradas institucional: true), que tambem
// pre-preenche a Guia ATB. Aqui eles PREVALECEM sobre o perfil generico de
// infusao (30 min) e a diluicao do cadastro do banco.

/** Valor ausente na lista ("—", vazio). */
const vazio = (v?: string) => !v || !v.trim() || v.trim() === "—" || v.trim() === "-";

/** Minutos -> campo do item: 240 -> 4 h; 180 -> 3 h; 90 -> 90 min. */
export function tempoInfusaoItem(minutos?: string): { infusionTime: string; infusionTimeUnit: "min" | "h" } | null {
  const m = numBR(minutos || "");
  if (!(m > 0)) return null;
  if (m >= 120 && m % 60 === 0) return { infusionTime: String(m / 60), infusionTimeUnit: "h" };
  return { infusionTime: fmtBR(m), infusionTimeUnit: "min" };
}

/** Diluente final da lista/Guia -> campos do item. "Ja pronto (...)" = bolsa/frasco pronto. */
export function diluenteFinalItem(diluente?: string, volume?: string): { diluent: string; diluentVolume: string; volumeTotal: string } | null {
  if (vazio(diluente)) return null;
  const vol = vazio(volume) ? "" : (volume as string).trim();
  if (/^j[aá] pront/i.test((diluente as string).trim())) return { diluent: "sem_diluente", diluentVolume: "", volumeTotal: vol };
  return { diluent: (diluente as string).trim(), diluentVolume: vol, volumeTotal: vol };
}

export interface CamposPreparoAtb {
  reconstitutionSolvent?: string;
  reconstitutionVolume?: string;
  diluent?: string;
  diluentVolume?: string;
  volumeTotal?: string;
  infusionTime?: string;
  infusionTimeUnit?: "min" | "h";
}

/** Campos do padrao institucional para o antibiotico EV, ou null se nao houver padrao. */
export function padraoAtbInstitucional(nome?: string): CamposPreparoAtb | null {
  if (!nome) return null;
  const r = getReconstitutionDefault(nome);
  if (!r.institucional) return null;
  const out: CamposPreparoAtb = {};
  if (r.required && !vazio(r.solvent) && !vazio(r.volumeMl)) {
    out.reconstitutionSolvent = r.solvent;
    out.reconstitutionVolume = r.volumeMl;
  }
  const dil = diluenteFinalItem(r.finalDiluent, r.finalVolumeMl);
  if (dil) Object.assign(out, dil);
  const t = tempoInfusaoItem(r.infusionTimeMin);
  if (t) Object.assign(out, t);
  return out;
}

/** "2 g", "2g", "1500 mg", "1,5 g" -> mg. */
function mgDeTexto(texto?: string): number | null {
  const m = semAcento(texto).match(/^(\d+(?:[.,]\d+)?)\s*(mg|g)\b/);
  if (!m) return null;
  const v = numBR(m[1]);
  return m[2] === "g" ? v * 1000 : v;
}

/**
 * Vancomicina acima de 1 g: o padrao (250 mL, 90 min) vale para 1 g. Acima
 * disso, mantem concentracao <= 5 mg/mL (500 mL) e 90 min por grama (2 g ->
 * 3 h), na direcao de estender a infusao. So mexe se o item ainda esta no
 * padrao (o medico nao alterou volume e tempo).
 */
export function ajusteVancomicinaPorDose(
  nome: string | undefined,
  doseTotal: string | undefined,
  item: { diluentVolume?: string; volumeTotal?: string; infusionTime?: string; infusionTimeUnit?: string },
): CamposPreparoAtb | null {
  if (!/vancomicin/.test(semAcento(nome))) return null;
  const mg = mgDeTexto(doseTotal);
  if (!mg || mg <= 1000) return null;
  const noPadrao = item.diluentVolume === "250" && item.infusionTime === "90" && (item.infusionTimeUnit || "min") === "min";
  if (!noPadrao) return null;
  const min = Math.ceil((mg / 1000) * 90);
  return {
    diluentVolume: mg <= 1250 ? "250" : "500",
    volumeTotal: mg <= 1250 ? "250" : "500",
    ...(tempoInfusaoItem(String(min)) as { infusionTime: string; infusionTimeUnit: "min" | "h" }),
  };
}

/**
 * Enoxaparina: ao mudar a dose (campo dose total, texto livre ou protocolo),
 * a Qtd em mL acompanha, se ainda era a automatica (ou estava vazia). Sem
 * isto, 40 -> 60 mg mantinha 0,4 mL. Dose que nao da para calcular (ex.
 * "1 mg/kg") limpa a Qtd automatica em vez de deixar um volume errado.
 * Retorna undefined quando nao deve mexer (outro farmaco, Qtd editada a mao).
 */
export function qtdEnoxaparinaAoMudarDose(
  antes: { name?: string; presentation?: string; dose?: string; quantity?: string },
  doseNova: string | undefined,
): string | undefined {
  if (!ehEnoxaparina(antes.name)) return undefined;
  const autoAntes = padraoEnoxaparina({ name: antes.name, presentation: antes.presentation, dose: antes.dose })?.quantity ?? "";
  const atual = (antes.quantity || "").trim();
  if (atual && atual !== autoAntes) return undefined;
  const nova = padraoEnoxaparina({ name: antes.name, presentation: antes.presentation, dose: doseNova });
  if (!nova) return "";
  return nova.quantity;
}
