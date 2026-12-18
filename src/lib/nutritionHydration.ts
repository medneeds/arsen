// ════════════════════════════════════════════════════════════════════════
// NUTRIÇÃO & HIDRATAÇÃO — fonte única do detalhamento nas 3 superfícies
// ════════════════════════════════════════════════════════════════════════
// Unificado em 21/07/2026 (auditoria de inconsistências pedida pelo gestor:
// "não podemos deixar passar nenhuma inconsistência").
//
// ANTES havia QUATRO implementações divergentes do detalhamento de nutrição:
//   1. Tela compacta (PrescricaoPage ~1980): telegráfica, única com
//      nutConsistency (oral), sem dietProfile/composition/monitoring.
//   2. PrintItemRow (código MORTO, removido): a mais completa — única com
//      nutProgression; serviu de referência para este superconjunto.
//   3. PrintablePrescription (impresso principal): SEM nutConsistency (!) e
//      sem nutProgression.
//   4. printExtraPrescription: a mais pobre (9 campos), rótulos divergentes
//      ("Vol/dia:" vs "Vol:", "Vazão:" vs "Correr em:", "Cab:" vs
//      "Cabeceira:", "Jejum:" vs "Motivo jejum:").
//
// ACHADO DE SEGURANÇA: nutConsistency (textura IDDSI — segurança de
// disfagia/broncoaspiração) era configurada no wizard e exibida na tela,
// mas NÃO saía em NENHUM impresso vivo. A copeira/enfermagem que executa a
// dieta usa o papel. Corrigido: entra no superconjunto, em posição de
// destaque (logo após o tipo de dieta).
//
// Hidratação: a frase com FASES e TOTAL/24h (balanço hídrico) existia só na
// tela compacta; os impressos mostravam apenas Vol/tempo/vazão genéricos.
// buildHydrationLine unifica — mesma frase nas 3 superfícies.

import { intervalToPhases, etapasLivres } from '@/lib/prescriptionIntervals';
import { DRIP_FACTOR_MACRO, roundGtsToHospital, isOralLikeRoute } from '@/lib/solutoToken';

export interface NutritionPrintFields {
  nutritionType?: string;     // diet_enteral | diet_oral | diet_parenteral | water | npt | zero | supplement
  dietType?: string;
  dietProfile?: string;
  nutConsistency?: string;    // IDDSI / textura (oral) — SEGURANÇA disfagia
  nutComposition?: string;
  nutVolDay?: string;
  nutScheduleMode?: string;   // 'interval' | 'steps'
  nutSteps?: string;
  dietInterval?: string;
  nutRateMode?: string;       // 'mlh' | 'gtt'
  infusionRate?: string;
  nutMode?: string;
  nutFraction?: string;
  nutProgression?: string;
  nutNightPause?: string;
  nutBedHead?: string;
  nutAccess?: string;
  nutMonitoring?: string;
  nutResidualCheck?: string;
  nutWaterVolPerAdmin?: string;
  nutWaterFreq?: string;
  nutZeroReason?: string;
  // NPT usa volume/tempo do frasco:
  volumeTotal?: string;
  infusionTime?: string;
  infusionTimeUnit?: string;  // 'h' | 'min'
  // Água: fallback legado (dose/posology quando campos nutWater* vazios)
  dose?: string;
  posology?: string;
}

/**
 * Superconjunto ordenado do detalhamento de nutrição. Rótulos completos
 * (padrão dos impressos) — usado por tela compacta, impresso principal e
 * impresso extra, garantindo que o médico veja o MESMO item em qualquer
 * superfície. Campos vazios são omitidos.
 */
/**
 * Tipos em que vazão/tempo de infusão NÃO têm sentido clínico: água e dieta
 * oral vão de copo ou seringa, suplemento é tomado, jejum não infunde nada.
 * Gotejamento é grandeza de infusão contínua — sinalizá-lo aqui é ruído que
 * confunde a equipe (e "Correr em: 30 gts/min" numa água oral é erro visível
 * no impresso).
 *
 * Só filtra tipos EXPLICITAMENTE não-infusionais: item legado sem
 * nutritionType mantém o comportamento anterior, para não esconder dado que
 * alguém preencheu de propósito.
 */
const NON_INFUSION_TYPES = new Set(['diet_oral', 'water', 'supplement', 'zero']);

// Volume de bolsa e tempo de infusao so existem na NPT. Na enteral o campo
// volumeTotal fica com sobra de fluxos antigos (300, 50, 1500 com 500 mL/dia),
// invisivel na tela e impresso como "Vol: 50 mL" / "bolsa 50 mL" (18/12/2026).
const BOLSA_TYPES = new Set(['diet_parenteral', 'npt']);

export function buildNutritionParts(f: NutritionPrintFields): string[] {
  const scheduleText = f.nutScheduleMode === 'steps'
    ? (f.nutSteps ? `${f.nutSteps} ${f.nutSteps === '1' ? 'etapa/dia' : 'etapas/dia'}` : null)
    : (f.dietInterval ? `Intervalo: ${f.dietInterval}` : null);
  const rateUnit = f.nutRateMode === 'gtt' ? 'gts/min' : 'mL/h';
  const tUnit = f.infusionTimeUnit === 'h' ? 'h' : 'min';
  // Campos de infusão residuais (ex.: item criado como enteral e depois
  // trocado para água) não devem vazar para tipos que não infundem.
  const isInfusion = !NON_INFUSION_TYPES.has(f.nutritionType ?? '');

  const parts: Array<string | null> = [
    f.dietType || null,
    // Consistência logo após o tipo — dado de SEGURANÇA (disfagia,
    // broncoaspiração). Só aparece quando difere de dietType: desde a
    // unificação do vocabulário (17/09/2026) os dois campos guardam a mesma
    // consistência, e imprimir "Pastosa · Pastosa" no papel que a copeira lê
    // não ajuda ninguém. A verificação preserva itens antigos, em que os dois
    // campos podem de fato divergir.
    (() => {
      if (!f.nutConsistency) return null;
      const limpo = f.nutConsistency.replace(/\s*\(IDDSI[^)]*\)/i, '');
      const tipo = (f.dietType || '').trim().toLowerCase();
      return limpo.trim().toLowerCase() === tipo ? null : limpo;
    })(),
    f.dietProfile ? `Perfil: ${f.dietProfile}` : null,
    f.nutComposition || null,
    f.nutVolDay ? `Vol/dia: ${f.nutVolDay} mL` : null,
    scheduleText,
    isInfusion && f.infusionRate ? `Correr em: ${f.infusionRate} ${rateUnit}` : null,
    // NPT: volume do frasco + tempo de infusão
    isInfusion && f.volumeTotal && (BOLSA_TYPES.has(f.nutritionType ?? '') || !f.nutritionType) ? `Vol: ${f.volumeTotal} mL` : null,
    isInfusion && f.infusionTime && (BOLSA_TYPES.has(f.nutritionType ?? '') || !f.nutritionType) ? `Tempo: ${f.infusionTime}${tUnit}` : null,
    f.nutMode || null,
    f.nutFraction ? `Fração: ${f.nutFraction}` : null,
    f.nutProgression ? `Progressão: ${f.nutProgression}` : null,
    f.nutNightPause ? `Pausa noturna: ${f.nutNightPause}` : null,
    f.nutBedHead ? `Cabeceira: ${f.nutBedHead}°` : null,
    f.nutAccess ? `Acesso: ${f.nutAccess}` : null,
    f.nutMonitoring ? `Monit: ${f.nutMonitoring}` : null,
    f.nutResidualCheck ? `Resíduo: ${f.nutResidualCheck}` : null,
    f.nutWaterVolPerAdmin
      ? `Vol/adm: ${f.nutWaterVolPerAdmin} mL`
      : (f.nutritionType === 'water' && f.dose && f.dose !== '-' ? `Vol/adm: ${f.dose}` : null),
    f.nutWaterFreq
      ? `Freq: ${f.nutWaterFreq}`
      : (f.nutritionType === 'water' && f.posology && f.posology !== '-' ? `Freq: ${f.posology}` : null),
    f.nutZeroReason ? `Motivo jejum: ${f.nutZeroReason}` : null,
  ];
  return parts.filter((p): p is string => !!p);
}

// ─── Impresso da nutrição (18/12/2026) ──────────────────────────────────
// No papel a dieta sai em duas linhas, cada uma com um papel:
//   linha 1 (o quê / por onde): tipo · via · cabeceira   [perfil em cinza]
//   linha 2 (quanto / como):    volume e etapas · vazão · modo
// Sem rótulos ("Vol/dia:", "Acesso:") e sem repetir o que o nome do item
// já diz. A tela compacta continua em buildNutritionParts, inalterada.
// Água, dieta oral, suplemento e jejum cabem numa linha só.

export interface NutritionPrintLines {
  linha1: string[];
  linha2: string[];
  perfil: string | null;
}

function normTxt(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Apresentação que só repete o nome ("Água filtrada (Água filtrada)") não sai no papel. */
export function apresentacaoRepeteNome(nome?: string, apresentacao?: string): boolean {
  if (!nome || !apresentacao) return false;
  return normTxt(nome) === normTxt(apresentacao);
}

/** Primeira letra minúscula, exceto sigla ("VO fracionada" fica como está). */
function minusc(s: string): string {
  return /^[A-ZÀ-Ý][a-zà-ÿ]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

function numPos(v?: string): number | null {
  const n = parseFloat((v || '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const LINHA_UNICA_TYPES = new Set(['diet_oral', 'water', 'supplement', 'zero']);

export function buildNutritionPrintLines(f: NutritionPrintFields, nome = ''): NutritionPrintLines {
  const nomeNorm = normTxt(nome);
  // Palavra inteira, sem acento e sem caixa: "SN" não casa com "via SNE".
  const noNome = (v?: string) => {
    if (!v || !nomeNorm) return false;
    const n = normTxt(v);
    if (!n) return false;
    const esc = n.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
    return new RegExp('(^|[^a-z0-9])' + esc + '($|[^a-z0-9])').test(nomeNorm);
  };
  const tipo = f.nutritionType ?? '';
  const isInfusion = !NON_INFUSION_TYPES.has(tipo);
  const rateUnit = f.nutRateMode === 'gtt' ? 'gts/min' : 'mL/h';
  const vazao = isInfusion && f.infusionRate ? `${f.infusionRate} ${rateUnit}` : null;
  const linha1: string[] = [];
  const linha2: string[] = [];

  // ── Água: quantidade primeiro, depois a via ──
  if (tipo === 'water') {
    const vol = f.nutWaterVolPerAdmin ? `${f.nutWaterVolPerAdmin} mL` : (f.dose && f.dose !== '-' ? f.dose : null);
    const freq = f.nutWaterFreq || (f.posology && f.posology !== '-' ? f.posology : null);
    const qtd = vol && freq ? `${vol} de ${freq}` : (vol || freq);
    if (qtd) linha1.push(qtd);
    if (f.nutAccess && !noNome(f.nutAccess)) linha1.push(f.nutAccess);
    return { linha1, linha2, perfil: null };
  }

  // ── Linha 1: o quê / por onde ──
  if (f.dietType && !noNome(f.dietType)) linha1.push(f.dietType);
  if (f.nutConsistency) {
    // Consistência é dado de SEGURANÇA (disfagia): só some quando repete o tipo ou o nome.
    const limpo = f.nutConsistency.replace(/\s*\(IDDSI[^)]*\)/i, '').trim();
    if (limpo && normTxt(limpo) !== normTxt(f.dietType || '') && !noNome(limpo)) linha1.push(`consistência ${minusc(limpo)}`);
  }
  if (f.nutComposition) linha1.push(f.nutComposition);
  if (f.nutAccess && !noNome(f.nutAccess)) linha1.push(`via ${minusc(f.nutAccess)}`);
  if (f.nutBedHead) linha1.push(`cabeceira ${f.nutBedHead}°`);

  // ── Linha 2: quanto / como ──
  const vd = numPos(f.nutVolDay);
  const st = f.nutScheduleMode === 'steps' ? parseInt(f.nutSteps || '', 10) : NaN;
  const etapas = st > 0 ? `${st} ${st === 1 ? 'etapa' : 'etapas'}` : null;
  if (f.nutVolDay && vd) {
    // Mesmo "≈ X mL/etapa" que a tela mostra (Math.round(vd / st)).
    if (etapas) linha2.push(st === 1 ? `${f.nutVolDay} mL/dia em 1 etapa` : `${f.nutVolDay} mL/dia em ${etapas} de ${Math.round(vd / st)} mL`);
    else linha2.push(`${f.nutVolDay} mL/dia`);
  } else if (etapas) {
    linha2.push(`${etapas}/dia`);
  }
  // NPT: volume da bolsa + tempo
  const temBolsa = BOLSA_TYPES.has(tipo) || (!tipo && /\b(npt|parenteral)\b/.test(nomeNorm));
  if (temBolsa && (f.volumeTotal || f.infusionTime)) {
    const tUnit = f.infusionTimeUnit === 'h' ? 'h' : 'min';
    const tempo = f.infusionTime ? `${f.infusionTime}${tUnit}` : null;
    if (f.volumeTotal) linha2.push(`bolsa ${f.volumeTotal} mL${tempo ? ` em ${tempo}` : ''}`);
    else if (tempo) linha2.push(`correr em ${tempo}`);
  }
  const modoBic = f.nutMode === 'Contínua BIC';
  const intervalo = f.nutScheduleMode !== 'steps' && f.dietInterval
    && !(f.nutMode && normTxt(f.nutMode).includes(normTxt(f.dietInterval)))
    && !(modoBic && /cont[ií]nua/i.test(f.dietInterval))
    ? f.dietInterval : null;
  if (intervalo) linha2.push(intervalo);
  if (modoBic) {
    linha2.push(vazao ? `contínua em BIC a ${vazao}` : 'contínua em BIC');
  } else {
    if (vazao) linha2.push(vazao);
    // "Gravitacional intermitente" e o modo de rotina: no papel so polui (Artur, 18/12/2026).
    if (f.nutMode && f.nutMode !== 'Gravitacional intermitente') linha2.push(minusc(f.nutMode));
  }
  if (f.nutFraction) linha2.push(`fração ${f.nutFraction}`);
  if (f.nutProgression) linha2.push(`progressão: ${f.nutProgression}`);
  if (f.nutNightPause) linha2.push(`pausa noturna: ${f.nutNightPause}`);
  if (f.nutMonitoring) linha2.push(`monit.: ${f.nutMonitoring}`);
  if (f.nutResidualCheck) linha2.push(`resíduo: ${f.nutResidualCheck}`);
  if (f.nutZeroReason) linha1.push(`motivo do jejum: ${f.nutZeroReason}`);

  if (LINHA_UNICA_TYPES.has(tipo)) {
    return { linha1: [...linha1, ...linha2], linha2: [], perfil: f.dietProfile || null };
  }
  return { linha1, linha2, perfil: f.dietProfile || null };
}

export interface HydrationLineFields {
  volumeTotal?: string;       // volume por fase (mL)
  posology?: string;          // intervalo (define nº de fases)
  infusionTime?: string;
  infusionTimeUnit?: string;  // 'h' | 'min'
  infusionRate?: string;      // vazão digitada (sincronizada pela tela)
  infusionMode?: string;      // 'BIC' | 'gts'
  /** Via de administração — oral suprime tempo/gotejamento */
  route?: string;
  /** Correr em fluxo livre (aberto): suprime vazão/tempo, mostra "correr ABERTO". */
  hydrationOpen?: boolean;
}

/**
 * Frase única de hidratação — fases + tempo + vazão + TOTAL/24h (balanço
 * hídrico). Mesma frase na tela compacta e nos dois impressos. A vazão usa
 * o valor digitado/sincronizado; sem ele, calcula de volume ÷ tempo (mesma
 * regra do buildPrepSegments).
 *
 * BUGFIX (07/08/2026): vias orais (VO, livre demanda) não têm gotejamento
 * nem tempo de infusão — esses campos são suprimidos quando route é oral.
 *
 * `impresso` (Direcao Clinica, 18/12/2026): no papel o TOTAL/24h sai fora —
 * poluia a linha e empurrava a via para a linha de baixo. A tela compacta
 * continua com o total (balanco hidrico).
 */
export function buildHydrationLine(f: HydrationLineFields, opts: { impresso?: boolean } = {}): string {
  const isOral = isOralLikeRoute(f.route);
  const phases = intervalToPhases(f.posology);
  const interval = f.posology || '24/24h';
  const vol = parseFloat((f.volumeTotal || '0').replace(',', '.')) || 0;
  const hasPhases = phases >= 1;
  const total24 = hasPhases ? vol * phases : 0;
  const tVal = f.infusionTime || '';
  const tUnit = f.infusionTimeUnit === 'h' ? 'h' : 'min';
  const rateLabel = f.infusionMode === 'gts' ? 'gts/min' : 'mL/h';
  let rate = '';
  if (!isOral && !f.hydrationOpen) {
    rate = f.infusionRate ? `${f.infusionRate} ${rateLabel}` : '';
    if (!rate && vol > 0 && tVal) {
      const tRaw = parseFloat(tVal.replace(',', '.'));
      const tMin = f.infusionTimeUnit === 'h' ? tRaw * 60 : tRaw;
      if (tMin > 0) {
        const mlh = `${(vol / (tMin / 60)).toFixed(1).replace(/\.0$/, '')} mL/h`;
        rate = f.infusionMode === 'gts'
          ? `${mlh} · ${roundGtsToHospital((vol * DRIP_FACTOR_MACRO) / tMin)} gts/min`
          : mlh;
      }
    }
  }
  return [
    vol ? (hasPhases ? `${vol}mL/fase` : `${vol}mL`) : '',
    // Etapas sem intervalo fixo: os horarios vem do aprazamento, nao da posologia.
    etapasLivres(f.posology) ? `${phases} etapas (horários no aprazamento)`
      : hasPhases ? `${phases} fase${phases > 1 ? 's' : ''} (${interval})` : (f.posology || ''),
    !isOral && f.hydrationOpen ? 'correr ABERTO' : '',
    !isOral && !f.hydrationOpen && tVal ? `correr em ${tVal}${tUnit}` : '',
    rate ? `(${rate})` : '',
    total24 && !opts.impresso ? `total ${total24}mL/24h` : '',
  ].filter(Boolean).join(' · ');
}
