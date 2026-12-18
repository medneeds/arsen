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
    isInfusion && f.volumeTotal ? `Vol: ${f.volumeTotal} mL` : null,
    isInfusion && f.infusionTime ? `Tempo: ${f.infusionTime}${tUnit}` : null,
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
