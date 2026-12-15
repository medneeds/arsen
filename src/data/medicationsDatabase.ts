// Database de medicamentos para prescrição médica
// Categorias inspiradas no modelo Medora, adaptadas para o Socorrão I

export type PrescriptionCategory =
  | 'nutrition'       // Dietas e suplementos nutricionais
  | 'hydration'       // Soluções de hidratação
  | 'replacement'     // Reposição / correção eletrolítica
  | 'medication'      // Medicamentos gerais
  | 'antimicrobial'   // Antimicrobianos (antibióticos, antifúngicos, antivirais)
  | 'high_alert'      // Medicamentos de alta vigilância
  | 'inhalation'      // Inalatórios e nebulizações
  | 'hemotherapy'     // Hemocomponentes
  | 'care'            // Cuidados de enfermagem
  | 'nonstandard';    // Itens não padronizados

export interface MedicationEntry {
  id: string;
  name: string;
  presentation: string;
  defaultDose: string;
  defaultRoute: string;
  defaultPosology: string;
  defaultSchedule: string;
  instructions?: string;
  /**
   * Orientação clínica DERIVADA, montada pelos assistentes (protocolo de
   * reposição, cuidados com a sonda, total hídrico). Separada de
   * `instructions`, que é a nota do médico.
   *
   * Os dois disputavam o mesmo campo, e createItem zera `instructions` para
   * tudo que não é esquema de insulina — então toda orientação de assistente
   * era descartada na conversão para item, sem aviso.
   */
  guidance?: string;
  category: PrescriptionCategory;
  highAlert?: boolean;
  aliases?: string[]; // Nomes alternativos para busca
  isStandard?: boolean; // Padronizado HMDM 2026 (catálogo institucional)
  /**
   * Quantidade padrão (nº de ampolas/frascos) ao adicionar o item, quando
   * diferente de 1. Uso: quando `defaultDose` descreve o conteúdo de UMA
   * unidade (ex.: "4mg (4mL)" = 1 ampola) mas o preparo padrão do serviço
   * usa mais de uma (ex.: Noradrenalina BIC = 2 ampolas/8mg). Sem isto, o
   * item nasceria com Qtd.=1 mostrando "1 AMP" para um volume que na
   * verdade representa 2 ampolas — ver auditoria de 16/07/2026.
   */
  defaultQuantity?: string;
}

export const CATEGORY_CONFIG: Record<PrescriptionCategory, {
  label: string;
  shortLabel?: string;
  icon: string;
  color: string;
  bgColor: string;
}> = {
  // Identidade visual UNIFICADA no AZUL INSTITUCIONAL (hsl 217 ~ slate-50 + blue-700).
  // Apenas `high_alert` permanece vermelho por convenção ISMP-Brasil (sinal de segurança).
  // Sutis variações de saturação/lightness preservam leitura entre categorias sem ruído cromático.
  nutrition:     { label: 'Nutrição',          icon: 'UtensilsCrossed', color: 'text-[hsl(217,55%,38%)]', bgColor: 'bg-[hsl(217,55%,45%)]/10' },
  hydration:     { label: 'Hidratação',         icon: 'Droplets',       color: 'text-[hsl(217,60%,42%)]', bgColor: 'bg-[hsl(217,60%,45%)]/10' },
  replacement:   { label: 'Reposição',          icon: 'FlaskConical',   color: 'text-[hsl(217,65%,38%)]', bgColor: 'bg-[hsl(217,65%,45%)]/10' },
  medication:    { label: 'Medicamentos',      icon: 'Pill',           color: 'text-[hsl(217,55%,35%)]', bgColor: 'bg-[hsl(217,55%,45%)]/10' },
  antimicrobial: { label: 'Antimicrobianos',   shortLabel: 'ATB', icon: 'Shield',         color: 'text-[hsl(217,70%,36%)]', bgColor: 'bg-[hsl(217,70%,42%)]/10' },
  high_alert:    { label: 'Alta Vigilância',   shortLabel: 'MAV', icon: 'AlertTriangle',  color: 'text-red-500',      bgColor: 'bg-red-500/10' },
  inhalation:    { label: 'Inalação',          icon: 'Wind',           color: 'text-[hsl(217,50%,42%)]', bgColor: 'bg-[hsl(217,50%,48%)]/10' },
  hemotherapy:   { label: 'Hemoterapia',       icon: 'TestTube',       color: 'text-[hsl(217,55%,40%)]', bgColor: 'bg-[hsl(217,55%,46%)]/10' },
  care:          { label: 'Cuidados',          icon: 'ClipboardList',  color: 'text-[hsl(217,45%,40%)]', bgColor: 'bg-[hsl(217,45%,48%)]/10' },
  nonstandard:   { label: 'Não Padrão',        icon: 'FileText',       color: 'text-[hsl(217,25%,42%)]', bgColor: 'bg-[hsl(217,25%,50%)]/10' },
};

// Marcações de item da prescrição.
// Unificação 22/07/2026 (decisão do gestor): SN, ACM e AG SAÍRAM daqui e
// passaram a viver no campo INTERVALO — eram ruído comunicativo, duplicavam a
// posologia (SN ↔ SOS/S-N, ACM ↔ ACM) e exigiam um remendo de sincronização
// para não sair repetido no impresso.
// Permanecem apenas as marcações que NÃO são tempo:
//  • BI — equipamento (bomba de infusão)
//  • CP — proveniência (carro de parada)
export const PRESCRIPTION_FLAGS = [
  { key: 'bi',  label: 'BI',  fullLabel: 'Bomba de Infusão',    color: 'bg-blue-500/20 text-blue-700 border-blue-300' },
  { key: 'cp',  label: 'CP',  fullLabel: 'Carro de Parada',      color: 'bg-teal-500/20 text-teal-700 border-teal-300' },
] as const;

/**
 * Compatibilidade: prescrições gravadas ANTES da unificação carregam as flags
 * 'sn' | 'acm' | 'ag'. Este mapa converte cada uma no valor de intervalo
 * equivalente, para que nenhuma marcação se perca ao abrir um item antigo.
 */
export const LEGACY_FLAG_TO_INTERVAL: Record<string, string> = {
  sn:  'S/N',
  acm: 'ACM',
  ag:  'Agora',
};

export type PrescriptionFlag = typeof PRESCRIPTION_FLAGS[number]['key'];

export const ROUTES: string[] = [
  'Oral', 'Intravenosa', 'Intramuscular', 'Subcutânea', 'Retal',
  'Sublingual', 'Tópica', 'Inalatória', 'Nasal', 'Oftálmica',
  'Otológica', 'Transdérmica', 'Enteral (SNE/SNG)', 'Sonda orogástrica',
  'Gastrostomia', 'Jejunostomia',
];

// Siglas hospitalares amplamente conhecidas (display-only — values preservados)
export const ROUTE_SHORT: Record<string, string> = {
  'Oral': 'VO',
  'Intravenosa': 'EV',
  'Intramuscular': 'IM',
  'Subcutânea': 'SC',
  'Retal': 'VR',
  'Sublingual': 'SL',
  'Tópica': 'TOP',
  'Inalatória': 'INAL',
  'Nasal': 'NAS',
  'Oftálmica': 'OFT',
  'Otológica': 'OT',
  'Transdérmica': 'TD',
  'Enteral (SNE/SNG)': 'SNE',
  'Sonda orogástrica': 'SOG',
  'Gastrostomia': 'GTT',
  'Jejunostomia': 'JJT',
};
export const routeShort = (r?: string): string => (r ? (ROUTE_SHORT[r] || r) : '');

/** Rótulo legível para o select de via — sem redundância entre sigla e nome.
 *  Ex: mostra "SNE — Enteral" em vez de "SNE — Enteral (SNE/SNG)". */
export const ROUTE_LABEL: Record<string, string> = {
  'Enteral (SNE/SNG)': 'Enteral',
  'Sonda orogástrica': 'Orogástrica',
};
export const routeLabel = (r?: string): string => (r ? (ROUTE_LABEL[r] || r) : '');

export const POSOLOGIES: string[] = [
  '1x/dia', '2x/dia', '3x/dia', '4x/dia',
  '6/6h', '8/8h', '12/12h', '24/24h', '48/48h', '4/4h', '2/2h',
  'ACM', 'SOS', 'Agora', 'Dose única', 'Contínuo',
];

export const COMMON_SCHEDULES: string[] = [
  '06h', '08h', '10h', '12h', '14h', '16h',
  '18h', '20h', '22h', '00h', '02h', '04h', 'ACM',
];

// ========== NUTRIÇÃO ==========
export const DIET_OPTIONS: MedicationEntry[] = [
  { id: 'd1', name: 'Dieta zero', presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '-', defaultSchedule: '-', category: 'nutrition' },
  { id: 'd2', name: 'Dieta via oral livre', presentation: '-', defaultDose: '-', defaultRoute: 'Oral', defaultPosology: '-', defaultSchedule: '-', category: 'nutrition' },
  { id: 'd3', name: 'Dieta via oral para DM', presentation: '-', defaultDose: 'TN', defaultRoute: 'Oral', defaultPosology: '-', defaultSchedule: '-', category: 'nutrition' },
  { id: 'd4', name: 'Dieta via oral para DM2', presentation: '-', defaultDose: 'TN', defaultRoute: 'Oral', defaultPosology: '-', defaultSchedule: '-', category: 'nutrition' },
  { id: 'd5', name: 'Dieta via oral hipossódica', presentation: '-', defaultDose: '-', defaultRoute: 'Oral', defaultPosology: '-', defaultSchedule: '-', category: 'nutrition' },
  { id: 'd6', name: 'Dieta via oral pastosa', presentation: '-', defaultDose: '-', defaultRoute: 'Oral', defaultPosology: '-', defaultSchedule: '-', category: 'nutrition' },
  { id: 'd7', name: 'Dieta via oral branda', presentation: '-', defaultDose: '-', defaultRoute: 'Oral', defaultPosology: '-', defaultSchedule: '-', category: 'nutrition' },
  { id: 'd8', name: 'Dieta via oral líquida', presentation: '-', defaultDose: '-', defaultRoute: 'Oral', defaultPosology: '-', defaultSchedule: '-', category: 'nutrition' },
  { id: 'd9', name: 'Dieta enteral via SNE', presentation: '-', defaultDose: '-', defaultRoute: 'Enteral (SNE/SNG)', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'nutrition' },
  { id: 'd10', name: 'Água oral livre', presentation: '-', defaultDose: '-', defaultRoute: 'Oral', defaultPosology: '-', defaultSchedule: '-', category: 'nutrition' },
  { id: 'd11', name: 'Dieta hipercalórica e hiperproteica', presentation: '-', defaultDose: '-', defaultRoute: 'Oral', defaultPosology: '-', defaultSchedule: '-', category: 'nutrition' },
];

// ========== HIDRATAÇÃO / REPOSIÇÃO ==========
export const SOLUTION_OPTIONS: MedicationEntry[] = [
  // Soluções de hidratação
  { id: 's1', name: 'Soro Fisiológico 0,9%', presentation: '500mL', defaultDose: '500mL', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', aliases: ['Cloreto de Sódio 0,9%', 'NaCl 0,9%', 'SF 0,9%', 'SF'], category: 'hydration' },
  { id: 's2', name: 'Soro Fisiológico 0,9%', presentation: '250mL', defaultDose: '250mL', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', aliases: ['Cloreto de Sódio 0,9%', 'NaCl 0,9%', 'SF 0,9%', 'SF'], category: 'hydration' },
  { id: 's3', name: 'Soro Fisiológico 0,9%', presentation: '100mL', defaultDose: '100mL', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', aliases: ['Cloreto de Sódio 0,9%', 'NaCl 0,9%', 'SF 0,9%', 'SF'], category: 'hydration' },
  { id: 's4', name: 'Soro Glicosado 5%', presentation: '500mL', defaultDose: '500mL', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', aliases: ['SG5%', 'SG 5%', 'Glicose 5%'], category: 'hydration' },
  { id: 's5', name: 'Soro Glicosado 5%', presentation: '250mL', defaultDose: '250mL', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', aliases: ['SG5%', 'SG 5%', 'Glicose 5%'], category: 'hydration' },
  { id: 's6', name: 'Ringer Lactato', presentation: '500mL', defaultDose: '500mL', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', aliases: ['RL'], category: 'hydration' },
  { id: 's7', name: 'Soro Glicofisiológico', presentation: '500mL', defaultDose: '500mL', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', aliases: ['SGF'], category: 'hydration' },
  { id: 's8', name: 'Água Destilada', presentation: '10mL - Ampola', defaultDose: '10mL', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', instructions: 'Diluente/reconstituição. NÃO infundir pura por via IV (risco de hemólise).', aliases: ['AD', 'Água Bidestilada', 'ABD'], category: 'hydration' },
  { id: 's9', name: 'Água Destilada', presentation: '500mL - Frasco', defaultDose: '500mL', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', instructions: 'Diluente/irrigação. NÃO infundir pura por via IV (risco de hemólise).', aliases: ['AD', 'Água Bidestilada', 'ABD'], category: 'hydration' },
  { id: 's10', name: 'Soro Fisiológico 0,9%', presentation: '1000mL', defaultDose: '1000mL', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', aliases: ['Cloreto de Sódio 0,9%', 'NaCl 0,9%', 'SF 0,9%', 'SF'], category: 'hydration' },
  { id: 's11', name: 'Água Destilada', presentation: '100mL - Frasco', defaultDose: '100mL', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', instructions: 'Diluente/irrigação. NÃO infundir pura por via IV (risco de hemólise).', aliases: ['AD', 'Água Bidestilada', 'ABD'], category: 'hydration' },
  { id: 's12', name: 'Água Destilada', presentation: '250mL - Frasco', defaultDose: '250mL', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', instructions: 'Diluente/irrigação. NÃO infundir pura por via IV (risco de hemólise).', aliases: ['AD', 'Água Bidestilada', 'ABD'], category: 'hydration' },
  { id: 's13', name: 'Água Destilada', presentation: '1000mL - Frasco', defaultDose: '1000mL', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', instructions: 'Diluente/irrigação. NÃO infundir pura por via IV (risco de hemólise).', aliases: ['AD', 'Água Bidestilada', 'ABD'], category: 'hydration' },
  { id: 's14', name: 'Ringer Lactato', presentation: '1000mL', defaultDose: '1000mL', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', aliases: ['RL', 'Ringer com Lactato', 'Solução de Ringer Lactato'], category: 'hydration' },
  { id: 's15', name: 'Ringer Lactato', presentation: '250mL', defaultDose: '250mL', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', aliases: ['RL', 'Ringer com Lactato', 'Solução de Ringer Lactato'], category: 'hydration' },
  { id: 's16', name: 'Ringer Simples', presentation: '500mL', defaultDose: '500mL', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', instructions: 'Solução de Ringer sem lactato.', aliases: ['Ringer', 'Solução de Ringer', 'Ringer sem lactato'], category: 'hydration' },
  { id: 's17', name: 'Ringer Simples', presentation: '1000mL', defaultDose: '1000mL', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', instructions: 'Solução de Ringer sem lactato.', aliases: ['Ringer', 'Solução de Ringer', 'Ringer sem lactato'], category: 'hydration' },
  // Reposições eletrolíticas
  { id: 'rep1', name: 'Cloreto de Potássio (KCl) 19,1%', presentation: '10mL - Ampola', defaultDose: '1 amp', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '-', instructions: 'Diluir em 100mL de SF0,9%. Infundir em 1-2h. NUNCA em bolus.', category: 'replacement' },
  { id: 'rep2', name: 'Cloreto de Potássio (KCl) 10%', presentation: '10mL - Ampola', defaultDose: '1 amp', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '-', instructions: 'Diluir em 100mL de SF0,9%. Infundir em 1-2h. NUNCA em bolus.', category: 'replacement' },
  { id: 'rep3', name: 'Sulfato de Magnésio 50%', presentation: '10mL - Ampola', defaultDose: '1 amp', defaultRoute: 'Intravenosa', defaultPosology: '24/24h', defaultSchedule: '-', instructions: 'Diluir em 100mL de SF0,9%. Infundir em 1h.', category: 'replacement' },
  { id: 'rep4', name: 'Sulfato de Magnésio 10%', presentation: '10mL - Ampola', defaultDose: '1 amp', defaultRoute: 'Intravenosa', defaultPosology: '24/24h', defaultSchedule: '-', instructions: 'Diluir em 100mL de SF0,9%. Infundir em 1h.', category: 'replacement' },
  { id: 'rep5', name: 'Gluconato de Cálcio 10%', presentation: '10mL - Ampola', defaultDose: '1g (10mL)', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '-', instructions: 'Diluir em 100mL de SG5%. Infundir em 30-60 min. Incompatível com bicarbonato.', category: 'replacement' },
  { id: 'rep6', name: 'Cloreto de Cálcio 10%', presentation: '10mL - Ampola', defaultDose: '1 amp', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '-', instructions: 'Acesso central preferencial. Infundir lentamente. Vesicante.', category: 'replacement' },
  { id: 'rep7', name: 'Fosfato de Potássio 2mEq/mL', presentation: '10mL - Ampola', defaultDose: '1 amp', defaultRoute: 'Intravenosa', defaultPosology: '12/12h', defaultSchedule: '-', instructions: 'Diluir em 250mL de SF0,9%. Infundir em 4-6h.', category: 'replacement' },
  { id: 'rep8', name: 'Cloreto de Sódio 20%', presentation: '10mL - Ampola', defaultDose: '1 amp', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '-', instructions: 'Diluir em solução de hidratação. Acesso central para concentrações >3%.', aliases: ['NaCl 20%'], category: 'replacement' },
  { id: 'rep8b', name: 'Cloreto de Sódio 10%', presentation: '10mL - Ampola', defaultDose: '1 amp', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '-', instructions: 'Diluir em solução de hidratação. Acesso central para concentrações >3%.', aliases: ['NaCl 10%'], category: 'replacement' },
  { id: 'rep9', name: 'Bicarbonato de Sódio 8,4%', presentation: '250mL - Frasco', defaultDose: '250mL', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', instructions: 'Infundir conforme gasometria. Incompatível com cálcio.', category: 'replacement' },
  { id: 'rep10', name: 'Bicarbonato de Sódio 8,4%', presentation: '10mL - Ampola', defaultDose: '1 amp', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', instructions: 'Diluir em SF0,9% ou SG5%. Incompatível com cálcio.', category: 'replacement' },
  { id: 'rep11', name: 'Glicose 50%', presentation: '10mL - Ampola', defaultDose: '4 amp', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', instructions: 'Aplicação lenta (3-5 min). Para hipoglicemia.', category: 'replacement' },
];

// ========== ANTIMICROBIANOS ==========
export const ANTIMICROBIAL_OPTIONS: MedicationEntry[] = [
  { id: 'atm1', name: 'Ceftriaxona', presentation: '1g - Frasco-ampola', defaultDose: '1g', defaultRoute: 'Intravenosa', defaultPosology: '12/12h', defaultSchedule: '08h', instructions: 'Diluir em 100mL de SF0,9%. Infundir em 30 min.', category: 'antimicrobial' },
  { id: 'atm2', name: 'Ceftriaxona', presentation: '2g - Frasco-ampola', defaultDose: '2g', defaultRoute: 'Intravenosa', defaultPosology: '24/24h', defaultSchedule: '08h', instructions: 'Diluir em 100mL de SF0,9%. Infundir em 30 min.', category: 'antimicrobial' },
  { id: 'atm3', name: 'Amoxicilina + Clavulanato', presentation: '1g - Frasco-ampola', defaultDose: '1g', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'antimicrobial' },
  { id: 'atm4', name: 'Piperacilina + Tazobactam', presentation: '4,5g - Frasco-ampola', defaultDose: '4,5g', defaultRoute: 'Intravenosa', defaultPosology: '6/6h', defaultSchedule: '06h', instructions: 'Diluir em 100mL de SF0,9%. Infundir em 30 min.', category: 'antimicrobial' },
  { id: 'atm5', name: 'Meropenem', presentation: '1g - Frasco-ampola', defaultDose: '1g', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', instructions: 'Diluir em 100mL de SF0,9%. Infundir em 30 min a 3h.', category: 'antimicrobial' },
  { id: 'atm6', name: 'Vancomicina', presentation: '500mg - Frasco-ampola', defaultDose: '1g', defaultRoute: 'Intravenosa', defaultPosology: '12/12h', defaultSchedule: '08h', instructions: 'Diluir em 250mL de SF0,9%. Infundir em 60 min. NUNCA em bolus.', category: 'antimicrobial' },
  { id: 'atm7', name: 'Metronidazol', presentation: '500mg/100mL - Bolsa', defaultDose: '500mg', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', instructions: 'Infundir em 30-60 min.', category: 'antimicrobial' },
  { id: 'atm8', name: 'Ciprofloxacino', presentation: '200mg/100mL - Bolsa', defaultDose: '200mg (100mL)', defaultQuantity: '2', defaultRoute: 'Intravenosa', defaultPosology: '12/12h', defaultSchedule: '08h', instructions: 'Infundir em 60 min. Bolsa de 200mg/100mL — usar 2 bolsas para completar 400mg (infundir sequencialmente).', category: 'antimicrobial', aliases: ['Ciprofloxacino 200mg/100mL'] },
  { id: 'atm8b', name: 'Ciprofloxacino', presentation: '400mg/200mL - Bolsa', defaultDose: '400mg (200mL)', defaultQuantity: '1', defaultRoute: 'Intravenosa', defaultPosology: '12/12h', defaultSchedule: '08h', instructions: 'Infundir em 60 min. Bolsa pronta de 400mg — não requer segunda bolsa.', category: 'antimicrobial', aliases: ['Ciprofloxacino 400mg/200mL', 'Ciprofloxacino 400mg'] },
  { id: 'atm9', name: 'Azitromicina', presentation: '500mg - Frasco-ampola', defaultDose: '500mg', defaultRoute: 'Intravenosa', defaultPosology: '24/24h', defaultSchedule: '08h', category: 'antimicrobial' },
  { id: 'atm10', name: 'Fluconazol', presentation: '200mg/100mL - Bolsa EV', defaultDose: '200mg', defaultRoute: 'Intravenosa', defaultPosology: '24/24h', defaultSchedule: '08h', instructions: 'Infundir em 60-120 min. Não requer diluição adicional — bolsa pronta para uso.', category: 'antimicrobial', aliases: ['Fluconazol EV', 'Fluconazol injetável'] },
  { id: 'atm10b', name: 'Fluconazol', presentation: '150mg - Cápsula', defaultDose: '150mg', defaultRoute: 'Oral', defaultPosology: '24/24h', defaultSchedule: '08h', instructions: '', category: 'antimicrobial', aliases: ['Fluconazol VO', 'Fluconazol cápsula', 'Fluconazol oral'] },
  { id: 'atm11', name: 'Aciclovir', presentation: '250mg - Frasco-ampola', defaultDose: '250mg', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', instructions: 'Diluir em 100mL de SF0,9%. Infundir em 60 min.', category: 'antimicrobial' },
  { id: 'atm12', name: 'Oxacilina', presentation: '500mg - Frasco-ampola', defaultDose: '2g', defaultRoute: 'Intravenosa', defaultPosology: '4/4h', defaultSchedule: '06h', instructions: 'Diluir em 100mL de SF0,9%. Infundir em 30 min.', category: 'antimicrobial' },
  { id: 'atm13', name: 'Polimixina B', presentation: '500.000 UI - Frasco-ampola', defaultDose: '25.000 UI/kg', defaultRoute: 'Intravenosa', defaultPosology: '12/12h', defaultSchedule: '08h', instructions: 'Diluir em 250mL de SG5%. Infundir em 60 min.', category: 'antimicrobial' },
  { id: 'atm14', name: 'Linezolida', presentation: '600mg/300mL - Bolsa', defaultDose: '600mg', defaultRoute: 'Intravenosa', defaultPosology: '12/12h', defaultSchedule: '08h', instructions: 'Infundir em 30-120 min.', category: 'antimicrobial' },
  
  { id: 'atm16', name: 'Teicoplanina', presentation: '400mg - Frasco-ampola', defaultDose: '400mg', defaultRoute: 'Intravenosa', defaultPosology: '12/12h', defaultSchedule: '08h', instructions: 'Dose de ataque: 400mg 12/12h (3 doses). Manutenção: 400mg 24/24h. Diluir em 100mL de SF0,9%. Infundir em 30 min.', category: 'antimicrobial', aliases: ['Targocid'] },
  { id: 'atm16b', name: 'Teicoplanina', presentation: '200mg - Frasco-ampola', defaultDose: '200mg', defaultRoute: 'Intravenosa', defaultPosology: '24/24h', defaultSchedule: '08h', instructions: 'Apresentação para ajuste de dose: paciente de baixo peso (6mg/kg) ou disfunção renal. Ataque em dose plena antes de reduzir. Diluir em 100mL de SF0,9%. Infundir em 30 min.', category: 'antimicrobial', aliases: ['Targocid'] },
];

// ========== ALTA VIGILÂNCIA ==========
export const HIGH_ALERT_OPTIONS: MedicationEntry[] = [
  { id: 'ha1', name: 'Noradrenalina', presentation: '1mg/mL - Ampola 4mL', defaultDose: '4mg (4mL)', defaultQuantity: '2', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', instructions: 'Diluir 8mL (2 ampolas) em 92mL SG5% — volume final 100mL. Uso em bomba de infusão. Vesicante.', category: 'high_alert', highAlert: true },
  { id: 'ha2', name: 'Dobutamina', presentation: '250mg - Ampola 20mL', defaultDose: '1 amp', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', instructions: 'Diluir em 230mL de SG5%. Uso em bomba de infusão.', category: 'high_alert', highAlert: true },
  { id: 'ha3', name: 'Insulina Regular', presentation: '100UI/mL - Frasco', defaultDose: 'Conforme esquema', defaultRoute: 'Subcutânea', defaultPosology: '6/6h', defaultSchedule: '-', instructions: 'Conforme protocolo de controle glicêmico.', category: 'high_alert', highAlert: true },
  { id: 'ha4', name: 'Insulina NPH', presentation: '100UI/mL - Frasco', defaultDose: 'Conforme esquema', defaultRoute: 'Subcutânea', defaultPosology: '12/12h', defaultSchedule: '-', category: 'high_alert', highAlert: true },
  { id: 'ha-ins-glargina', name: 'Insulina Glargina (Lantus / Toujeo / Basaglar)', presentation: '100UI/mL ou 300UI/mL - Caneta/Frasco', defaultDose: 'Conforme esquema', defaultRoute: 'Subcutânea', defaultPosology: '1x/dia', defaultSchedule: '-', instructions: 'Insulina basal de ação prolongada. Abre o assistente de insulinoterapia.', category: 'high_alert', highAlert: true },
  { id: 'ha-ins-detemir', name: 'Insulina Detemir (Levemir)', presentation: '100UI/mL - Caneta/Frasco', defaultDose: 'Conforme esquema', defaultRoute: 'Subcutânea', defaultPosology: '12/12h ou 1x/dia', defaultSchedule: '-', instructions: 'Insulina basal de ação prolongada. Abre o assistente de insulinoterapia.', category: 'high_alert', highAlert: true },
  { id: 'ha-ins-degludeca', name: 'Insulina Degludeca (Tresiba)', presentation: '100UI/mL ou 200UI/mL - Caneta', defaultDose: 'Conforme esquema', defaultRoute: 'Subcutânea', defaultPosology: '1x/dia', defaultSchedule: '-', instructions: 'Insulina basal ultraprolongada. Abre o assistente de insulinoterapia.', category: 'high_alert', highAlert: true },
  { id: 'ha-ins-lispro', name: 'Insulina Lispro (Humalog / Liprolog)', presentation: '100UI/mL - Caneta/Frasco', defaultDose: 'Conforme esquema', defaultRoute: 'Subcutânea', defaultPosology: 'Antes das refeições', defaultSchedule: '-', instructions: 'Insulina ultrarrápida (bolus). Abre o assistente de insulinoterapia.', category: 'high_alert', highAlert: true },
  { id: 'ha-ins-aspart', name: 'Insulina Aspart (NovoRapid / Fiasp)', presentation: '100UI/mL - Caneta/Frasco', defaultDose: 'Conforme esquema', defaultRoute: 'Subcutânea', defaultPosology: 'Antes das refeições', defaultSchedule: '-', instructions: 'Insulina ultrarrápida (bolus). Abre o assistente de insulinoterapia.', category: 'high_alert', highAlert: true },
  { id: 'ha-ins-glulisina', name: 'Insulina Glulisina (Apidra)', presentation: '100UI/mL - Caneta/Frasco', defaultDose: 'Conforme esquema', defaultRoute: 'Subcutânea', defaultPosology: 'Antes das refeições', defaultSchedule: '-', instructions: 'Insulina ultrarrápida (bolus). Abre o assistente de insulinoterapia.', category: 'high_alert', highAlert: true },
  { id: 'ha5', name: 'KCl 19,1%', presentation: '10mL - Ampola', defaultDose: '10mL', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', instructions: 'NUNCA em bolus. Diluir em 500mL de SF0,9%. Infundir em 4-6h.', category: 'high_alert', highAlert: true },
  { id: 'ha6', name: 'Heparina Sódica', presentation: '5.000UI/0,25mL - Ampola', defaultDose: '5.000UI', defaultRoute: 'Subcutânea', defaultPosology: '8/8h', defaultSchedule: '-', category: 'high_alert', highAlert: true },
  { id: 'ha7', name: 'Midazolam', presentation: '5mg/mL - Ampola 3mL', defaultDose: '15mg', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', instructions: 'Uso em bomba de infusão conforme protocolo de sedação.', category: 'high_alert', highAlert: true },
  { id: 'ha8', name: 'Fentanil', presentation: '50mcg/mL - Ampola 10mL', defaultDose: '500mcg', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', instructions: 'Uso em bomba de infusão conforme protocolo de sedação.', category: 'high_alert', highAlert: true },
  { id: 'ha9', name: 'Propofol', presentation: '10mg/mL - Frasco 20mL', defaultDose: '200mg', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', instructions: 'Uso em bomba de infusão. Não misturar com outras drogas.', category: 'high_alert', highAlert: true },
  { id: 'ha10', name: 'Nitroprussiato de Sódio', presentation: '50mg - Ampola', defaultDose: '50mg', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', instructions: 'Diluir em 250mL de SG5%. Fotossensível. Bomba de infusão.', category: 'high_alert', highAlert: true },
  { id: 'ha11', name: 'Nitroglicerina', presentation: '50mg/10mL - Ampola', defaultDose: '50mg', defaultRoute: 'Intravenosa', defaultPosology: 'Contínuo', defaultSchedule: '-', instructions: 'Diluir em 240mL de SG5%. Bomba de infusão.', category: 'high_alert', highAlert: true },
  { id: 'ha12', name: 'Morfina', presentation: '10mg/mL - Ampola 1mL', defaultDose: '1-5mg', defaultRoute: 'Intravenosa', defaultPosology: 'SOS', defaultSchedule: '-', instructions: 'Diluir 1mL em 9mL de SF0,9% (1mg/mL). Aplicar lentamente.', category: 'high_alert', highAlert: true },
  { id: 'ha13', name: 'Cetamina (Ketamina)', presentation: '50mg/mL - Frasco 10mL', defaultDose: '1-2mg/kg', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', category: 'high_alert', highAlert: true },
  { id: 'ha14', name: 'Amiodarona', presentation: '150mg/3mL - Ampola', defaultDose: '150mg (3mL)', defaultQuantity: '2', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', instructions: 'Diluir em 100mL de SG5%.', category: 'high_alert', highAlert: true },
  { id: 'ha15', name: 'Terlipressina', presentation: '1mg - Frasco-ampola', defaultDose: '1mg', defaultRoute: 'Intravenosa', defaultPosology: '6/6h', defaultSchedule: '06h', instructions: 'Diluir em 10mL de SF0,9%. Infundir em bolus lento.', category: 'high_alert', highAlert: true },
  { id: 'ha16', name: 'Glicose 50%', presentation: '20mL - Ampola', defaultDose: '10g (20mL)', defaultQuantity: '2', defaultRoute: 'Intravenosa', defaultPosology: 'SOS', defaultSchedule: '-', instructions: 'Se glicemia menor que 70mg/dL. Se ampola de 10mL (variante existente na farmácia), usar 4 ampolas para totalizar 40mL.', category: 'high_alert', highAlert: true },
];

// ========== INALAÇÃO ==========
export const INHALATION_OPTIONS: MedicationEntry[] = [
  { id: 'inh1', name: 'Salbutamol (Aerolin)', presentation: '5mg/mL - Frasco', defaultDose: '10 gotas', defaultRoute: 'Inalatória', defaultPosology: '6/6h', defaultSchedule: '06h', instructions: 'Diluir em 3mL de SF0,9%. Nebulização.', category: 'inhalation' },
  { id: 'inh2', name: 'Ipratrópio (Atrovent)', presentation: '0,25mg/mL - Frasco', defaultDose: '20 gotas', defaultRoute: 'Inalatória', defaultPosology: '6/6h', defaultSchedule: '06h', instructions: 'Nebulização associada ao salbutamol.', category: 'inhalation' },
  { id: 'inh3', name: 'Salbutamol + Ipratrópio', presentation: 'Nebulização combinada', defaultDose: '10gts + 20gts', defaultRoute: 'Inalatória', defaultPosology: '6/6h', defaultSchedule: '06h', instructions: 'Diluir em 3mL de SF0,9%. Nebulização.', category: 'inhalation' },
  { id: 'inh4', name: 'Budesonida', presentation: '0,25mg/mL - Frasco', defaultDose: '2mL', defaultRoute: 'Inalatória', defaultPosology: '12/12h', defaultSchedule: '08h', instructions: 'Nebulização.', category: 'inhalation' },
  { id: 'inh5', name: 'Adrenalina (NBZ)', presentation: '1mg/mL - Ampola', defaultDose: '3-5mL', defaultRoute: 'Inalatória', defaultPosology: 'SOS', defaultSchedule: '-', instructions: 'Diluir em 3mL de SF0,9%. Nebulização para laringite/estridor.', category: 'inhalation' },
  { id: 'inh6', name: 'Soro Fisiológico 0,9% (NBZ)', presentation: '0,9% - Frasco', defaultDose: '3-5mL', defaultRoute: 'Inalatória', defaultPosology: 'SOS', defaultSchedule: '-', instructions: 'Nebulização isolada para umidificação e fluidificação de secreções. Não requer diluição.', category: 'inhalation' },
  { id: 'inh7', name: 'Solução Salina Hipertônica 3% (NBZ)', presentation: 'NaCl 3% - Frasco', defaultDose: '3-4mL', defaultRoute: 'Inalatória', defaultPosology: '8/8h', defaultSchedule: '08h', instructions: 'Nebulização para fluidificação de secreções espessas. Atenção a broncoespasmo em asmáticos/DPOC.', category: 'inhalation' },
  { id: 'inh8', name: 'Fenoterol (Berotec)', presentation: '5mg/mL - Frasco (gotas)', defaultDose: '5-10 gotas', defaultRoute: 'Inalatória', defaultPosology: '6/6h', defaultSchedule: '06h', instructions: 'Diluir em 3mL de SF0,9%. Nebulização. Beta-2 agonista de curta duração.', category: 'inhalation' },
  { id: 'inh9', name: 'Fenoterol + Ipratrópio (Berotec + Atrovent)', presentation: 'Nebulização combinada', defaultDose: '10gts + 20-40gts', defaultRoute: 'Inalatória', defaultPosology: '6/6h', defaultSchedule: '06h', instructions: 'Diluir em 3mL de SF0,9%. Nebulização combinada broncodilatadora.', category: 'inhalation' },
  { id: 'inh10', name: 'Acetilcisteína (Fluimucil) NBZ', presentation: '100mg/mL (10%) - Ampola', defaultDose: '3mL', defaultRoute: 'Inalatória', defaultPosology: '8/8h', defaultSchedule: '08h', instructions: 'Nebulização mucolítica. Pode causar broncoespasmo; associar broncodilatador se necessário.', category: 'inhalation' },
  { id: 'inh11', name: 'Sulfato de Magnésio (NBZ)', presentation: '50% - Ampola', defaultDose: '150mg', defaultRoute: 'Inalatória', defaultPosology: 'SOS', defaultSchedule: '-', instructions: 'Adjuvante na asma grave refrataria ao beta-2. Diluir conforme protocolo. Uso off-label; revisar dose.', category: 'inhalation' },
  { id: 'inh12', name: 'Lidocaína 2% (NBZ)', presentation: '2% sem vasoconstritor - Frasco', defaultDose: '3-5mL', defaultRoute: 'Inalatória', defaultPosology: 'SOS', defaultSchedule: '-', instructions: 'Anestesia topica de via aerea (pre-broncoscopia) / tosse refrataria. SEM vasoconstritor. Monitorar.', category: 'inhalation' },
  { id: 'inh13', name: 'Colistina / Colistimetato (NBZ)', presentation: 'Frasco-ampola', defaultDose: '1-2 MUI', defaultRoute: 'Inalatória', defaultPosology: '12/12h', defaultSchedule: '08h', instructions: 'Antibiotico inalatorio (pneumonia/VAP por Gram-negativo MDR). Diluir em 3-4mL de SF0,9%. CONFORME PROTOCOLO CCIH; nao substitui a guia de antimicrobianos.', category: 'inhalation' },
  { id: 'inh14', name: 'Tobramicina (NBZ)', presentation: '300mg - Ampola', defaultDose: '300mg', defaultRoute: 'Inalatória', defaultPosology: '12/12h', defaultSchedule: '08h', instructions: 'Antibiotico inalatorio (Pseudomonas). CONFORME PROTOCOLO CCIH; nao substitui a guia de antimicrobianos.', category: 'inhalation' },
  { id: 'inh15', name: 'Amicacina (NBZ)', presentation: '500mg - Ampola', defaultDose: '400mg', defaultRoute: 'Inalatória', defaultPosology: '12/12h', defaultSchedule: '08h', instructions: 'Antibiotico inalatorio (Gram-negativo MDR), uso off-label. Diluir em SF0,9%. CONFORME PROTOCOLO CCIH; nao substitui a guia de antimicrobianos.', category: 'inhalation' },
];

// ========== HEMOTERAPIA ==========
export const HEMOTHERAPY_OPTIONS: MedicationEntry[] = [
  { id: 'hem1', name: 'Concentrado de Hemácias', presentation: 'Bolsa', defaultDose: '1 unidade', defaultRoute: 'Intravenosa', defaultPosology: 'Dose única', defaultSchedule: '-', instructions: 'Transfundir em 2-4h. Tipagem ABO/Rh obrigatória.', category: 'hemotherapy' },
  { id: 'hem2', name: 'Concentrado de Hemácias Lavadas', presentation: 'Bolsa', defaultDose: '1 unidade', defaultRoute: 'Intravenosa', defaultPosology: 'Dose única', defaultSchedule: '-', instructions: 'Transfundir em 2-4h. Tipagem ABO/Rh obrigatória.', category: 'hemotherapy' },
  { id: 'hem3', name: 'Plasma Fresco Congelado', presentation: 'Bolsa', defaultDose: '1 unidade', defaultRoute: 'Intravenosa', defaultPosology: 'Dose única', defaultSchedule: '-', instructions: 'Descongelar antes. Transfundir em até 30 min após descongelamento.', category: 'hemotherapy' },
  { id: 'hem4', name: 'Concentrado de Plaquetas', presentation: 'Bolsa', defaultDose: '1 unidade/10kg', defaultRoute: 'Intravenosa', defaultPosology: 'Dose única', defaultSchedule: '-', instructions: 'Transfundir em 30-60 min.', category: 'hemotherapy' },
  { id: 'hem5', name: 'Crioprecipitado', presentation: 'Bolsa', defaultDose: '1 unidade/10kg', defaultRoute: 'Intravenosa', defaultPosology: 'Dose única', defaultSchedule: '-', instructions: 'Transfundir em 30-60 min.', category: 'hemotherapy' },
];

// ========== CUIDADOS ==========
// CUIDADOS = SUPORTE ASSISTENCIAL (sinais vitais, decúbito, fisio, fono, curativos,
// prevenção de LPP, comunicação). NÃO inclui medicação, ATB, exames laboratoriais
// ou de imagem — esses pertencem às suas próprias categorias.
// Catálogo amplo organizado por subgrupo (campo opcional `group`) usado pelo
// assistente de cuidados para agrupar visualmente as opções rápidas.
export const CARE_OPTIONS: (MedicationEntry & { group?: string })[] = [
  // ===== Monitorização =====
  { id: 'c1',   group: 'Monitorização',  name: 'Sinais vitais',                              presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '6/6h',     defaultSchedule: '-', category: 'care' },
  { id: 'c1a',  group: 'Monitorização',  name: 'Sinais vitais',                              presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '4/4h',     defaultSchedule: '-', category: 'care' },
  { id: 'c1b',  group: 'Monitorização',  name: 'Sinais vitais',                              presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '2/2h',     defaultSchedule: '-', category: 'care' },
  { id: 'c1c',  group: 'Monitorização',  name: 'Sinais vitais',                              presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1/1h',     defaultSchedule: '-', category: 'care' },
  { id: 'c1d',  group: 'Monitorização',  name: 'Monitorização cardíaca contínua',            presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'c1e',  group: 'Monitorização',  name: 'Oximetria de pulso contínua',                presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'c1f',  group: 'Monitorização',  name: 'PA não invasiva (PANI)',                     presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1/1h',     defaultSchedule: '-', category: 'care' },
  { id: 'c1g',  group: 'Monitorização',  name: 'PA invasiva (PAi)',                          presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'c1h',  group: 'Monitorização',  name: 'Glicemia capilar (HGT)',                     presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '6/6h',     defaultSchedule: '-', category: 'care' },
  { id: 'c1i',  group: 'Monitorização',  name: 'Glicemia capilar (HGT) — protocolo intensivo', presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '2/2h',   defaultSchedule: '-', category: 'care' },
  { id: 'c1i2', group: 'Monitorização',  name: 'Esquema de correção de insulina (Regular SC conforme HGT)',
    presentation: 'Insulina Regular 100 UI/mL', defaultDose: 'Conforme HGT', defaultRoute: 'Subcutânea',
    defaultPosology: 'Conforme glicemia capilar', defaultSchedule: 'Atrelado ao HGT',
    instructions:
      '<70 mg/dL: SG 50% 40 mL EV + reavaliar em 15 min | 70-149: não administrar | ' +
      '150-200: 2 UI SC | 201-250: 4 UI SC | 251-300: 6 UI SC | 301-350: 8 UI SC | ' +
      '351-400: 10 UI SC + comunicar médico | >400: chamar médico imediatamente',
    category: 'care' },
  { id: 'c9',   group: 'Monitorização',  name: 'Balanço hídrico',                            presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '6/6h',     defaultSchedule: '-', category: 'care' },
  { id: 'c9b',  group: 'Monitorização',  name: 'Balanço hídrico horário',                    presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1/1h',     defaultSchedule: '-', category: 'care' },
  { id: 'c1j',  group: 'Monitorização',  name: 'Diurese horária quantificada',               presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1/1h',     defaultSchedule: '-', category: 'care' },
  { id: 'c1k',  group: 'Monitorização',  name: 'Escala de dor (EVA)',                        presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '4/4h',     defaultSchedule: '-', category: 'care' },
  { id: 'c1l',  group: 'Monitorização',  name: 'Escala de Glasgow',                          presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '2/2h',     defaultSchedule: '-', category: 'care' },
  { id: 'c1m',  group: 'Monitorização',  name: 'Avaliação RASS (sedação)',                   presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '4/4h',     defaultSchedule: '-', category: 'care' },
  { id: 'c1n',  group: 'Monitorização',  name: 'Avaliação CAM-ICU (delirium)',               presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '12/12h',   defaultSchedule: '-', category: 'care' },
  { id: 'c1o',  group: 'Monitorização',  name: 'Pesar paciente',                             presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1x/dia',   defaultSchedule: '-', category: 'care' },

  // ===== Posicionamento =====
  { id: 'c2',   group: 'Posicionamento', name: 'Cabeceira elevada 30-45°',                   presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'c2b',  group: 'Posicionamento', name: 'Decúbito dorsal (0°)',                       presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'c3',   group: 'Posicionamento', name: 'Mudança de decúbito',                        presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '2/2h',     defaultSchedule: '-', category: 'care' },
  { id: 'c3b',  group: 'Posicionamento', name: 'Mudança de decúbito em bloco',               presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '2/2h',     defaultSchedule: '-', category: 'care' },
  { id: 'c3c',  group: 'Posicionamento', name: 'Posição prona assistida',                    presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Conforme protocolo', defaultSchedule: '-', category: 'care' },
  { id: 'c3d',  group: 'Posicionamento', name: 'Centralização cefálica',                     presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'c3e',  group: 'Posicionamento', name: 'Colar cervical',                             presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'c3f',  group: 'Posicionamento', name: 'Elevação de membros inferiores',             presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'c3g',  group: 'Posicionamento', name: 'Restrição mecânica de membros',              presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Conforme avaliação', defaultSchedule: '-', category: 'care' },

  // ===== Reabilitação =====
  { id: 'c4',   group: 'Reabilitação',   name: 'Fisioterapia motora e respiratória',         presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '3x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'c4b',  group: 'Reabilitação',   name: 'Fisioterapia respiratória',                  presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '3x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'c4c',  group: 'Reabilitação',   name: 'Fisioterapia motora',                        presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '2x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'c4d',  group: 'Reabilitação',   name: 'Mobilização passiva no leito',               presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '2x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'c4e',  group: 'Reabilitação',   name: 'Mobilização precoce (sentar/deambular)',     presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Conforme tolerância', defaultSchedule: '-', category: 'care' },
  { id: 'c4f',  group: 'Reabilitação',   name: 'Tosse assistida e incentivador inspiratório',presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '4/4h',    defaultSchedule: '-', category: 'care' },
  { id: 'c5',   group: 'Reabilitação',   name: 'Avaliação fonoaudiológica',                  presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'c5b',  group: 'Reabilitação',   name: 'Avaliação de deglutição (fono)',             presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Antes de VO', defaultSchedule: '-', category: 'care' },
  { id: 'c5c',  group: 'Reabilitação',   name: 'Acompanhamento de psicologia',               presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Conforme demanda', defaultSchedule: '-', category: 'care' },
  { id: 'c5d',  group: 'Reabilitação',   name: 'Acompanhamento de serviço social',           presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Conforme demanda', defaultSchedule: '-', category: 'care' },

  // ===== Pele e curativos =====
  { id: 'c6',   group: 'Pele e curativos', name: 'Curativo de prevenção de LPP',             presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'c6b',  group: 'Pele e curativos', name: 'Colchão pneumático/de pressão alternada', presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'c6c',  group: 'Pele e curativos', name: 'Curativo de ferida operatória',           presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'c6d',  group: 'Pele e curativos', name: 'Curativo de inserção de CVC/PICC',        presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Conforme protocolo', defaultSchedule: '-', category: 'care' },
  { id: 'c6e',  group: 'Pele e curativos', name: 'Hidratação da pele com creme barreira',   presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '2x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'c6f',  group: 'Pele e curativos', name: 'Avaliação diária de pele (escala Braden)',presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1x/dia',   defaultSchedule: '-', category: 'care' },

  // ===== Higiene =====
  { id: 'c7',   group: 'Higiene',        name: 'Higiene oral com clorexidina 0,12%',         presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '3x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'c7b',  group: 'Higiene',        name: 'Higiene oral simples',                       presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '3x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'c7c',  group: 'Higiene',        name: 'Higiene corporal no leito',                  presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'c7d',  group: 'Higiene',        name: 'Banho de aspersão com auxílio',              presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'c7e',  group: 'Higiene',        name: 'Higiene corporal com clorexidina degermante',presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'c7f',  group: 'Higiene',        name: 'Higiene perineal',                           presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'A cada troca', defaultSchedule: '-', category: 'care' },
  { id: 'c7g',  group: 'Higiene',        name: 'Tricotomia conforme indicação',              presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Conforme indicação', defaultSchedule: '-', category: 'care' },

  // ===== Vias aéreas =====
  { id: 'c8',   group: 'Vias aéreas',    name: 'Aspiração de vias aéreas',                   presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'SOS',      defaultSchedule: '-', category: 'care' },
  { id: 'c8b',  group: 'Vias aéreas',    name: 'Aspiração traqueal (técnica estéril)',       presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'SOS',      defaultSchedule: '-', category: 'care' },
  { id: 'c8c',  group: 'Vias aéreas',    name: 'Verificar pressão do cuff (20-30 cmH₂O)',    presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '12/12h',   defaultSchedule: '-', category: 'care' },
  { id: 'c8d',  group: 'Vias aéreas',    name: 'Trocar fixação de TOT/TQT',                  presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'c8e',  group: 'Vias aéreas',    name: 'Anotar nível de TOT na rima labial',         presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'A cada turno', defaultSchedule: '-', category: 'care' },
  { id: 'c8f',  group: 'Vias aéreas',    name: 'Trocar circuitos do ventilador',             presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Conforme rotina', defaultSchedule: '-', category: 'care' },
  { id: 'c8g',  group: 'Vias aéreas',    name: 'O₂ por cateter nasal (1-3 L/min)',           presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'c8h',  group: 'Vias aéreas',    name: 'O₂ por máscara de Venturi',                  presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },

  // ===== Acessos e dispositivos =====
  { id: 'cd1',  group: 'Acessos e dispositivos', name: 'Inspecionar acessos venosos periféricos', presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'A cada turno', defaultSchedule: '-', category: 'care' },
  { id: 'cd2',  group: 'Acessos e dispositivos', name: 'Reavaliar necessidade de SVD diariamente',presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1x/dia',     defaultSchedule: '-', category: 'care' },
  { id: 'cd3',  group: 'Acessos e dispositivos', name: 'Cuidados com SVD (sistema fechado, fixação)', presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'A cada turno', defaultSchedule: '-', category: 'care' },
  { id: 'cd4',  group: 'Acessos e dispositivos', name: 'Cuidados com SNE/SNG (fixação, lavagem)', presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'A cada turno', defaultSchedule: '-', category: 'care' },
  { id: 'cd5',  group: 'Acessos e dispositivos', name: 'Quantificar débito de drenos por turno', presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'A cada turno', defaultSchedule: '-', category: 'care' },
  { id: 'cd6',  group: 'Acessos e dispositivos', name: 'Reavaliar diariamente cateteres invasivos',presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1x/dia',     defaultSchedule: '-', category: 'care' },

  // ===== Prevenção =====
  { id: 'cp1',  group: 'Prevenção',      name: 'Profilaxia mecânica de TEV (compressor pneumático)', presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'cp2',  group: 'Prevenção',      name: 'Meias elásticas de compressão',              presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'cp3',  group: 'Prevenção',      name: 'Avaliação de risco de queda (Morse)',        presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1x/dia',   defaultSchedule: '-', category: 'care' },
  { id: 'cp4',  group: 'Prevenção',      name: 'Manter grades do leito elevadas',            presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'cp5',  group: 'Prevenção',      name: 'Precauções padrão',                          presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'cp6',  group: 'Prevenção',      name: 'Precauções de contato',                      presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'cp7',  group: 'Prevenção',      name: 'Precauções para gotículas',                  presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'cp8',  group: 'Prevenção',      name: 'Precauções para aerossóis',                  presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },

  // ===== Comunicação =====
  { id: 'c10',  group: 'Comunicação',    name: 'Comunicar plantonista se instabilidade',     presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '-',         defaultSchedule: '-', category: 'care' },
  { id: 'cc1',  group: 'Comunicação',    name: 'Comunicar se PAS < 90 ou > 180 mmHg',        presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '-',         defaultSchedule: '-', category: 'care' },
  { id: 'cc2',  group: 'Comunicação',    name: 'Comunicar se FC < 50 ou > 130 bpm',          presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '-',         defaultSchedule: '-', category: 'care' },
  { id: 'cc3',  group: 'Comunicação',    name: 'Comunicar se SpO₂ < 92%',                    presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '-',         defaultSchedule: '-', category: 'care' },
  { id: 'cc4',  group: 'Comunicação',    name: 'Comunicar se Tax > 38°C',                    presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '-',         defaultSchedule: '-', category: 'care' },
  { id: 'cc5',  group: 'Comunicação',    name: 'Comunicar se diurese < 0,5 mL/kg/h',         presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '-',         defaultSchedule: '-', category: 'care' },
  { id: 'cc6',  group: 'Comunicação',    name: 'Comunicar se queda de Glasgow ≥ 2 pontos',   presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '-',         defaultSchedule: '-', category: 'care' },
  { id: 'cc7',  group: 'Comunicação',    name: 'Comunicar se sangramento ativo',             presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '-',         defaultSchedule: '-', category: 'care' },
  { id: 'cc8',  group: 'Comunicação',    name: 'Comunicar se dor refratária',                presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '-',         defaultSchedule: '-', category: 'care' },

  // ===== Conforto e família =====
  { id: 'cf1',  group: 'Conforto e família', name: 'Permitir acompanhante em período integral', presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '-', defaultSchedule: '-', category: 'care' },
  { id: 'cf2',  group: 'Conforto e família', name: 'Ambiente calmo, iluminação suave',       presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'cf3',  group: 'Conforto e família', name: 'Orientação têmporo-espacial a cada turno',presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'A cada turno', defaultSchedule: '-', category: 'care' },
  { id: 'cf4',  group: 'Conforto e família', name: 'Evitar despertar para procedimentos não essenciais', presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: 'Contínuo', defaultSchedule: '-', category: 'care' },
  { id: 'cf5',  group: 'Conforto e família', name: 'Atualizar família sobre estado clínico',  presentation: '-', defaultDose: '-', defaultRoute: '-', defaultPosology: '1x/dia',   defaultSchedule: '-', category: 'care' },
];

// ========== MEDICAMENTOS GERAIS ==========
export const MEDICATIONS_DATABASE: MedicationEntry[] = [
  // ===== Analgésicos e Antipiréticos =====
  { id: 'm1', name: 'Dipirona', presentation: '500mg/mL - Ampola 2mL', defaultDose: '1g (2mL)', defaultRoute: 'Intravenosa', defaultPosology: '6/6h', defaultSchedule: '06h', instructions: 'Diluir em 18mL de SF0,9%. Infundir lentamente.', category: 'medication', aliases: ['Metamizol', 'Novalgina'] },
  { id: 'm2', name: 'Dipirona', presentation: '500mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '6/6h', defaultSchedule: '06h', category: 'medication', aliases: ['Metamizol', 'Novalgina'] },
  { id: 'm3', name: 'Paracetamol', presentation: '500mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '6/6h', defaultSchedule: '06h', category: 'medication', aliases: ['Tylenol', 'Acetaminofeno'] },
  { id: 'm4', name: 'Paracetamol', presentation: '750mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '6/6h', defaultSchedule: '06h', category: 'medication', aliases: ['Tylenol', 'Acetaminofeno'] },
  { id: 'm5', name: 'Tramadol', presentation: '50mg/mL - Ampola 2mL', defaultDose: '100mg (2mL)', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', instructions: 'Diluir em 100mL de SF0,9%. Infundir em 30 min.', category: 'medication', aliases: ['Tramal'] },
  { id: 'm6', name: 'Tramadol', presentation: '50mg cápsula', defaultDose: '1 cáps', defaultRoute: 'Oral', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication' },
  { id: 'm7', name: 'Codeína', presentation: '30mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '6/6h', defaultSchedule: '06h', category: 'medication' },
  { id: 'm8', name: 'Cetoprofeno', presentation: '100mg - Frasco-ampola', defaultDose: '100mg', defaultRoute: 'Intravenosa', defaultPosology: '12/12h', defaultSchedule: '08h', instructions: 'Diluir em 100mL de SF0,9%. Infundir em 20 min.', category: 'medication', aliases: ['Profenid'] },
  { id: 'm9', name: 'Ibuprofeno', presentation: '600mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Alivium', 'Advil'] },
  { id: 'm10', name: 'Tenoxicam', presentation: '20mg/2mL - Ampola', defaultDose: '20mg', defaultRoute: 'Intravenosa', defaultPosology: '24/24h', defaultSchedule: '08h', category: 'medication', aliases: ['Tilatil'] },
  { id: 'm11', name: 'Cetorolaco', presentation: '30mg/mL - Ampola', defaultDose: '30mg', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Toragesic'] },
  { id: 'm12', name: 'Nimesulida', presentation: '100mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication' },

  // ===== Cardiovascular =====
  { id: 'm20', name: 'AAS', presentation: '100mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '13h', category: 'medication', aliases: ['Aspirina', 'Ácido Acetilsalicílico'] },
  { id: 'm20b', name: 'AAS', presentation: '300mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '13h', category: 'medication', aliases: ['Aspirina'] },
  { id: 'm21', name: 'Clopidogrel', presentation: '75mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication', aliases: ['Plavix'] },
  { id: 'm22', name: 'Sinvastatina', presentation: '40mg comprimido', defaultDose: '2 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '22h', category: 'medication', aliases: ['Zocor'] },
  { id: 'm22b', name: 'Atorvastatina', presentation: '40mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '22h', category: 'medication', aliases: ['Lipitor', 'Citalor'] },
  { id: 'm22c', name: 'Rosuvastatina', presentation: '20mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '22h', category: 'medication', aliases: ['Crestor'] },
  { id: 'm23', name: 'Enalapril', presentation: '10mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication', aliases: ['Renitec'] },
  { id: 'm23b', name: 'Captopril', presentation: '25mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication' },
  { id: 'm24', name: 'Losartana', presentation: '50mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication', aliases: ['Cozaar', 'Losartan'] },
  { id: 'm24b', name: 'Valsartana', presentation: '160mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication', aliases: ['Diovan'] },
  { id: 'm25', name: 'Anlodipino', presentation: '5mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication', aliases: ['Norvasc', 'Amlodipino'] },
  { id: 'm25b', name: 'Anlodipino', presentation: '10mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication' },
  { id: 'm25c', name: 'Hidralazina', presentation: '20mg/mL - Ampola', defaultDose: '20mg', defaultRoute: 'Intravenosa', defaultPosology: '6/6h', defaultSchedule: '06h', instructions: 'Diluir em 10mL SF0,9%. Aplicar lentamente.', category: 'medication', aliases: ['Apresolina'] },
  { id: 'm25d', name: 'Metoprolol', presentation: '5mg/5mL - Ampola', defaultDose: '5mg', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Seloken'] },
  { id: 'm25e', name: 'Metoprolol', presentation: '50mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication' },
  { id: 'm25f', name: 'Carvedilol', presentation: '6,25mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication', aliases: ['Coreg'] },
  { id: 'm25g', name: 'Atenolol', presentation: '25mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication' },
  { id: 'm25h', name: 'Propranolol', presentation: '40mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication' },
  { id: 'm25i', name: 'Digoxina', presentation: '0,25mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication' },
  { id: 'm25j', name: 'Espironolactona', presentation: '25mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication', aliases: ['Aldactone'] },
  { id: 'm25k', name: 'Hidroclorotiazida', presentation: '25mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication', aliases: ['HCTZ'] },
  { id: 'm25l', name: 'Isossorbida (Mononitrato)', presentation: '40mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication', aliases: ['Monocordil'] },
  { id: 'm25m', name: 'Isossorbida (Dinitrato) Sublingual', presentation: '5mg comprimido', defaultDose: '1 comp', defaultRoute: 'Sublingual', defaultPosology: 'SOS', defaultSchedule: '-', category: 'medication', aliases: ['Isordil'] },

  // ===== Anticoagulantes =====
  { id: 'm26b', name: 'Enoxaparina (Clexane)', presentation: '20mg/0,2mL - Seringa', defaultDose: '20mg', defaultRoute: 'Subcutânea', defaultPosology: '24/24h', defaultSchedule: '-', instructions: 'Profilaxia TEV pacientes de baixo peso.', category: 'medication', aliases: ['Clexane', 'Enoxa'] },
  { id: 'm26', name: 'Enoxaparina (Clexane)', presentation: '40mg/0,4mL - Seringa', defaultDose: '40mg', defaultRoute: 'Subcutânea', defaultPosology: '24/24h', defaultSchedule: '-', instructions: 'Profilaxia TEV.', category: 'medication', aliases: ['Clexane', 'Enoxa'] },
  { id: 'm27', name: 'Enoxaparina (Clexane)', presentation: '60mg/0,6mL - Seringa', defaultDose: '60mg', defaultRoute: 'Subcutânea', defaultPosology: '12/12h', defaultSchedule: '-', category: 'medication', aliases: ['Clexane'] },
  { id: 'm27b', name: 'Enoxaparina (Clexane)', presentation: '80mg/0,8mL - Seringa', defaultDose: '80mg', defaultRoute: 'Subcutânea', defaultPosology: '12/12h', defaultSchedule: '-', category: 'medication', aliases: ['Clexane'] },
  { id: 'm27c', name: 'Varfarina', presentation: '5mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '18h', instructions: 'Monitorar INR.', category: 'medication', aliases: ['Marevan', 'Warfarin'] },
  { id: 'm27d', name: 'Rivaroxabana', presentation: '20mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication', aliases: ['Xarelto'] },
  { id: 'm27e', name: 'Apixabana', presentation: '5mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication', aliases: ['Eliquis'] },

  // ===== Diuréticos =====
  { id: 'm28', name: 'Furosemida', presentation: '20mg/2mL - Ampola', defaultDose: '20mg', defaultRoute: 'Intravenosa', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication', aliases: ['Lasix'] },
  { id: 'm29', name: 'Furosemida', presentation: '40mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication', aliases: ['Lasix'] },
  { id: 'm29b', name: 'Manitol 20%', presentation: '250mL - Frasco', defaultDose: '125mL', defaultRoute: 'Intravenosa', defaultPosology: '6/6h', defaultSchedule: '06h', instructions: 'Infundir em 30 min. Filtro de linha recomendado.', category: 'medication' },

  // ===== Gastrointestinal =====
  { id: 'm30', name: 'Omeprazol', presentation: '40mg - Frasco-ampola', defaultDose: '1 frasco', defaultRoute: 'Intravenosa', defaultPosology: '1x/dia', defaultSchedule: '06h', instructions: 'Diluir 01 frasco em diluente próprio. Via Intravenosa.', category: 'medication', aliases: ['Losec'] },
  { id: 'm31', name: 'Omeprazol', presentation: '40mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '24/24h', defaultSchedule: '06h', category: 'medication', aliases: ['Losec'] },
  { id: 'm31b', name: 'Omeprazol', presentation: '20mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '24/24h', defaultSchedule: '06h', category: 'medication' },
  { id: 'm32', name: 'Pantoprazol', presentation: '40mg - Frasco-ampola', defaultDose: '1 frasco', defaultRoute: 'Intravenosa', defaultPosology: '24/24h', defaultSchedule: '06h', category: 'medication', aliases: ['Pantozol'] },
  { id: 'm32b', name: 'Esomeprazol', presentation: '40mg - Frasco-ampola', defaultDose: '1 frasco', defaultRoute: 'Intravenosa', defaultPosology: '24/24h', defaultSchedule: '06h', category: 'medication', aliases: ['Nexium'] },
  { id: 'm32c', name: 'Ranitidina', presentation: '50mg/2mL - Ampola', defaultDose: '50mg', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication' },
  { id: 'm33', name: 'Metoclopramida (Plasil)', presentation: '10mg/2mL - Ampola', defaultDose: '10mg', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Plasil'] },
  { id: 'm34', name: 'Ondansetrona', presentation: '4mg/2mL - Ampola', defaultDose: '4mg', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Zofran', 'Vonau'] },
  { id: 'm34b', name: 'Ondansetrona', presentation: '8mg/4mL - Ampola', defaultDose: '8mg', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Zofran'] },
  { id: 'm35', name: 'Bromoprida', presentation: '10mg/2mL - Ampola', defaultDose: '10mg', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Digesan'] },
  { id: 'm36', name: 'Lactulose', presentation: '667mg/mL - Frasco', defaultDose: '15-30mL', defaultRoute: 'Oral', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Lactopurga'] },
  { id: 'm36b', name: 'Bisacodil', presentation: '5mg comprimido', defaultDose: '2 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '20h', category: 'medication', aliases: ['Dulcolax'] },
  { id: 'm36c', name: 'Hioscina (Buscopan) Composto', presentation: '20mg/2,5g - Ampola', defaultDose: '1 amp', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', instructions: 'Diluir em 100mL SF0,9%. Infundir em 30 min.', category: 'medication', aliases: ['Buscopan Composto', 'Buscofem'] },
  { id: 'm36d', name: 'Hioscina (Buscopan) Simples', presentation: '20mg/mL - Ampola', defaultDose: '1 amp', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Buscopan'] },
  { id: 'm36e', name: 'Loperamida', presentation: '2mg comprimido', defaultDose: '2 comp', defaultRoute: 'Oral', defaultPosology: 'SOS', defaultSchedule: '-', category: 'medication', aliases: ['Imosec'] },
  { id: 'm36f', name: 'Simeticona', presentation: '40mg/mL - Frasco', defaultDose: '40 gotas', defaultRoute: 'Oral', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Luftal'] },
  { id: 'm36g', name: 'Sulfato Ferroso', presentation: '40mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication' },

  // ===== Corticosteróides =====
  { id: 'm42', name: 'Hidrocortisona', presentation: '100mg - Frasco-ampola', defaultDose: '100mg', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Solu-Cortef'] },
  { id: 'm42b', name: 'Hidrocortisona', presentation: '500mg - Frasco-ampola', defaultDose: '500mg', defaultRoute: 'Intravenosa', defaultPosology: '6/6h', defaultSchedule: '06h', category: 'medication' },
  { id: 'm43', name: 'Dexametasona', presentation: '4mg/mL - Ampola 2,5mL', defaultDose: '10mg', defaultRoute: 'Intravenosa', defaultPosology: '24/24h', defaultSchedule: '08h', category: 'medication', aliases: ['Decadron'] },
  { id: 'm43b', name: 'Metilprednisolona', presentation: '500mg - Frasco-ampola', defaultDose: '500mg', defaultRoute: 'Intravenosa', defaultPosology: '24/24h', defaultSchedule: '08h', instructions: 'Pulsoterapia.', category: 'medication', aliases: ['Solu-Medrol'] },
  { id: 'm44', name: 'Prednisona', presentation: '20mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication', aliases: ['Meticorten'] },
  { id: 'm44b', name: 'Prednisona', presentation: '5mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication' },

  // ===== Anticonvulsivantes / Neurológicos =====
  { id: 'm47', name: 'Fenitoína', presentation: '250mg/5mL - Ampola', defaultDose: '250mg', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', instructions: 'Diluir em 250mL de SF0,9%. Infundir lentamente (máx 50mg/min).', category: 'medication', aliases: ['Hidantal'] },
  { id: 'm48', name: 'Diazepam', presentation: '10mg/2mL - Ampola', defaultDose: '10mg', defaultRoute: 'Intravenosa', defaultPosology: 'SOS', defaultSchedule: '-', instructions: 'Aplicar lentamente. Não diluir.', category: 'medication', aliases: ['Valium'] },
  { id: 'm48b', name: 'Clonazepam', presentation: '2mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication', aliases: ['Rivotril'] },
  { id: 'm48c', name: 'Lorazepam', presentation: '2mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: 'SOS', defaultSchedule: '-', category: 'medication', aliases: ['Lorax'] },
  { id: 'm48d', name: 'Ácido Valproico', presentation: '500mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication', aliases: ['Depakene', 'Valpakine'] },
  { id: 'm48e', name: 'Carbamazepina', presentation: '200mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Tegretol'] },
  { id: 'm48f', name: 'Levetiracetam', presentation: '500mg/5mL - Frasco-ampola', defaultDose: '500mg', defaultRoute: 'Intravenosa', defaultPosology: '12/12h', defaultSchedule: '08h', instructions: 'Diluir em 100mL SF0,9%. Infundir em 15 min.', category: 'medication', aliases: ['Keppra'] },
  { id: 'm48g', name: 'Haloperidol', presentation: '5mg/mL - Ampola', defaultDose: '1 amp', defaultRoute: 'Intramuscular', defaultPosology: 'SOS', defaultSchedule: '-', category: 'medication', aliases: ['Haldol'] },
  { id: 'm48h', name: 'Quetiapina', presentation: '25mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication', aliases: ['Seroquel'] },
  { id: 'm48i', name: 'Risperidona', presentation: '2mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication', aliases: ['Risperdal'] },
  { id: 'm48j', name: 'Sertralina', presentation: '50mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication', aliases: ['Zoloft'] },
  { id: 'm48k', name: 'Amitriptilina', presentation: '25mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '22h', category: 'medication', aliases: ['Tryptanol'] },

  // ===== Eletrólitos / Reposições adicionais =====
  { id: 'm50', name: 'Sulfato de Magnésio 50%', presentation: '10mL - Ampola', defaultDose: '2g', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', instructions: 'Diluir em 100mL de SF0,9%. Infundir em 30 min.', category: 'medication' },
  { id: 'm51', name: 'Gluconato de Cálcio 10%', presentation: '10mL - Ampola', defaultDose: '1g (10mL)', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', instructions: 'Infundir lentamente em 10-20 min. Monitorar FC.', category: 'medication' },

  // ===== Antialérgicos =====
  { id: 'm52', name: 'Prometazina', presentation: '50mg/2mL - Ampola', defaultDose: '25-50mg', defaultRoute: 'Intramuscular', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Fenergan'] },
  { id: 'm53', name: 'Difenidramina', presentation: '50mg/mL - Ampola', defaultDose: '50mg', defaultRoute: 'Intravenosa', defaultPosology: '6/6h', defaultSchedule: '06h', category: 'medication', aliases: ['Difenidrin'] },
  { id: 'm54', name: 'Loratadina', presentation: '10mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication', aliases: ['Claritin'] },
  { id: 'm55', name: 'Dexclorfeniramina', presentation: '2mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Polaramine'] },

  // ===== Endócrino =====
  { id: 'm60', name: 'Levotiroxina', presentation: '50mcg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '06h', instructions: 'Em jejum, 30 min antes do desjejum.', category: 'medication', aliases: ['Puran T4', 'Synthroid'] },
  { id: 'm61', name: 'Levotiroxina', presentation: '100mcg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '06h', category: 'medication', aliases: ['Puran T4'] },
  { id: 'm62', name: 'Metformina', presentation: '850mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication', aliases: ['Glifage', 'Glucoformin'] },
  { id: 'm63', name: 'Glibenclamida', presentation: '5mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication', aliases: ['Daonil'] },
  { id: 'm64', name: 'Glimepirida', presentation: '2mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '1x/dia', defaultSchedule: '08h', category: 'medication', aliases: ['Amaryl'] },

  // ===== Antimicrobianos extras (orais) =====
  { id: 'm70', name: 'Amoxicilina', presentation: '500mg cápsula', defaultDose: '1 cáps', defaultRoute: 'Oral', defaultPosology: '8/8h', defaultSchedule: '08h', category: 'medication' },
  { id: 'm71', name: 'Amoxicilina + Clavulanato', presentation: '875+125mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication', aliases: ['Clavulin'] },
  { id: 'm72', name: 'Cefalexina', presentation: '500mg cápsula', defaultDose: '1 cáps', defaultRoute: 'Oral', defaultPosology: '6/6h', defaultSchedule: '06h', category: 'medication', aliases: ['Keflex'] },
  { id: 'm73', name: 'Sulfametoxazol + Trimetoprima', presentation: '800+160mg comprimido', defaultDose: '1 comp', defaultRoute: 'Oral', defaultPosology: '12/12h', defaultSchedule: '08h', category: 'medication', aliases: ['Bactrim'] },

  // ===== Outros =====
  { id: 'm56', name: 'Tiamina (Vitamina B1)', presentation: '100mg/mL - Ampola', defaultDose: '1 amp', defaultRoute: 'Intravenosa', defaultPosology: '24/24h', defaultSchedule: '08h', category: 'medication' },
  { id: 'm57', name: 'Ácido Tranexâmico', presentation: '250mg/5mL - Ampola', defaultDose: '250mg (5mL)', defaultQuantity: '4', defaultRoute: 'Intravenosa', defaultPosology: '8/8h', defaultSchedule: '08h', instructions: 'Diluir em 100mL de SF0,9%. Infundir em 10 min.', category: 'medication', aliases: ['Transamin'] },
  { id: 'm58', name: 'Vitamina K (Fitomenadiona)', presentation: '10mg/mL - Ampola', defaultDose: '10mg', defaultRoute: 'Intravenosa', defaultPosology: '24/24h', defaultSchedule: '08h', category: 'medication', aliases: ['Kanakion'] },
  { id: 'm59', name: 'Naloxona', presentation: '0,4mg/mL - Ampola', defaultDose: '0,4mg', defaultRoute: 'Intravenosa', defaultPosology: 'SOS', defaultSchedule: '-', instructions: 'Antagonista opioide.', category: 'medication', aliases: ['Narcan'] },
  { id: 'm65', name: 'Flumazenil', presentation: '0,5mg/5mL - Ampola', defaultDose: '0,2mg', defaultRoute: 'Intravenosa', defaultPosology: 'SOS', defaultSchedule: '-', instructions: 'Antagonista benzodiazepínico.', category: 'medication', aliases: ['Lanexat'] },
  { id: 'm66', name: 'Adenosina', presentation: '6mg/2mL - Ampola', defaultDose: '6mg', defaultRoute: 'Intravenosa', defaultPosology: 'SOS', defaultSchedule: '-', instructions: 'Bolus rápido + flush 20mL SF0,9%.', category: 'medication' },
  { id: 'm67', name: 'Atropina', presentation: '0,25mg/mL - Ampola', defaultDose: '0,5-1mg', defaultRoute: 'Intravenosa', defaultPosology: 'SOS', defaultSchedule: '-', category: 'medication' },
  { id: 'm68', name: 'Adrenalina (Epinefrina)', presentation: '1mg/mL - Ampola', defaultDose: '1mg', defaultRoute: 'Intravenosa', defaultPosology: 'SOS', defaultSchedule: '-', instructions: 'PCR conforme ACLS.', category: 'medication', aliases: ['Epinefrina'] },
  { id: 'm69', name: 'Gluconato de Cálcio para Hipercalemia', presentation: '10mL - Ampola', defaultDose: '1g (10mL)', defaultQuantity: '2', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', category: 'medication' },
  { id: 'm75', name: 'Insulina Regular SOS Hipercalemia', presentation: '100UI/mL - Frasco', defaultDose: '10UI', defaultRoute: 'Intravenosa', defaultPosology: 'ACM', defaultSchedule: '-', instructions: 'Com 50mL de Glicose 50%. Hipercalemia.', category: 'medication' },
];

// ════════════════════════════════════════════════════════════════════════
// CHECAGEM PREVENTIVA (dev-only) — mesma família do bug da Noradrenalina
// ════════════════════════════════════════════════════════════════════════
// Auditoria de 16/07/2026 encontrou medicações onde `defaultDose` descreve
// o TOTAL de mais de uma unidade (ampola/frasco/bolsa) da `presentation`,
// sem `defaultQuantity` — a UI então mostra "1 AMP (Xml)" afirmando,
// incorretamente, que UMA unidade contém o volume/massa total (risco real:
// subdosagem se alguém ler "1 AMP" e preparar só uma). Ex.: Noradrenalina
// tinha presentation 'Ampola 4mL' + defaultDose '8mL' sem defaultQuantity.
//
// Esta função roda só em desenvolvimento (nunca em produção, nunca visível
// ao usuário) e apenas AVISA no console — não bloqueia nada, não corrige
// nada sozinha. O objetivo é pegar o próximo caso assim que alguém cadastrar
// uma medicação nova, em vez de esperar um médico notar em produção.
function toMg(amount: number, unit: string): number | null {
  const u = unit.toLowerCase();
  if (u === 'g') return amount * 1000;
  if (u === 'mg') return amount;
  if (u === 'mcg' || u === 'µg' || u === 'ug') return amount / 1000;
  return null;
}

function auditMedicationQuantityConsistency(entries: MedicationEntry[]): void {
  for (const med of entries) {
    if (med.defaultQuantity) continue; // já declarado explicitamente — nada a checar
    const { presentation: pres, defaultDose: dose, name } = med;
    if (!pres || !dose) continue;

    // Caso A: presentation menciona Ampola/Frasco/Bolsa + volume próprio
    // (em qualquer ordem: "Ampola 4mL" ou "4mL - Ampola"), e defaultDose é
    // um volume puro em mL maior que esse volume unitário.
    const containerRx = /(Ampola|Frasco-ampola|Frasco|Bolsa)\D{0,3}(\d+(?:[.,]\d+)?)\s*mL|(\d+(?:[.,]\d+)?)\s*mL\D{0,3}(Ampola|Frasco-ampola|Frasco|Bolsa)/i;
    const cm = pres.match(containerRx);
    const unitVol = cm ? parseFloat((cm[2] ?? cm[3]).replace(',', '.')) : null;
    const doseVolMatch = dose.match(/^\s*(\d+(?:[.,]\d+)?)\s*mL\s*$/i);
    if (unitVol && doseVolMatch) {
      const doseVol = parseFloat(doseVolMatch[1].replace(',', '.'));
      if (doseVol > unitVol + 0.001) {
        console.warn(
          `[catálogo] "${name}": defaultDose ('${dose}') é ${(doseVol / unitVol).toFixed(2)}x o volume unitário da apresentação ('${pres}'). ` +
          `Se isso representa mais de 1 unidade, declare defaultQuantity (e ajuste defaultDose para o valor POR unidade) — ver Noradrenalina como referência.`
        );
        continue;
      }
    }

    // Caso B: presentation no formato "Xunidade/YmL" (ex.: "150mg/3mL"),
    // onde X é a massa TOTAL contida no volume Y — e defaultDose pede mais
    // massa (ou volume) do que essa unidade fornece.
    const massRx = /(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|ug|g)\s*\/\s*(\d+(?:[.,]\d+)?)\s*mL/i;
    const mm = pres.match(massRx);
    if (mm) {
      const unitMg = toMg(parseFloat(mm[1].replace(',', '.')), mm[2]);
      const unitVolB = parseFloat(mm[3].replace(',', '.'));
      const doseMassMatch = dose.match(/(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|ug|g)\b/i);
      const doseMg = doseMassMatch ? toMg(parseFloat(doseMassMatch[1].replace(',', '.')), doseMassMatch[2]) : null;
      if (unitMg && doseMg && doseMg > unitMg * 1.05) {
        console.warn(
          `[catálogo] "${name}": defaultDose ('${dose}') pede ${(doseMg / unitMg).toFixed(2)}x a massa de 1 unidade da apresentação ('${pres}', ${unitVolB}mL). ` +
          `Declare defaultQuantity (e ajuste defaultDose para o valor POR unidade) — ver Noradrenalina como referência.`
        );
      }
    }
  }
}

// ========== TODOS OS ITENS POR CATEGORIA ==========
export const ALL_ITEMS_BY_CATEGORY: Record<PrescriptionCategory, MedicationEntry[]> = {
  nutrition: DIET_OPTIONS,
  hydration: SOLUTION_OPTIONS.filter(s => s.category === 'hydration'),
  replacement: SOLUTION_OPTIONS.filter(s => s.category === 'replacement'),
  medication: MEDICATIONS_DATABASE,
  antimicrobial: ANTIMICROBIAL_OPTIONS,
  high_alert: HIGH_ALERT_OPTIONS,
  inhalation: INHALATION_OPTIONS,
  hemotherapy: HEMOTHERAPY_OPTIONS,
  care: CARE_OPTIONS,
  nonstandard: [],
};

// A checagem preventiva roda sobre TODOS os arrays de medicação do catálogo
// estático — não só MEDICATIONS_DATABASE. O primeiro rascunho desta função
// escaneava só esse array e não pegou Amiodarona/Glicose 50%/Ciprofloxacino,
// que vivem em HIGH_ALERT_OPTIONS e ANTIMICROBIAL_OPTIONS.
// `?.` porque import.meta.env só existe sob o Vite. Sem isso, importar este
// módulo fora do bundler (ex.: os testes rodados via tsx) estoura em
// "Cannot read properties of undefined (reading 'DEV')" — e o catálogo ficava
// impossível de testar, justamente o arquivo onde um erro vira dose errada.
if (import.meta.env?.DEV) {
  auditMedicationQuantityConsistency([
    ...MEDICATIONS_DATABASE,
    ...ANTIMICROBIAL_OPTIONS,
    ...HIGH_ALERT_OPTIONS,
    ...SOLUTION_OPTIONS,
    ...HEMOTHERAPY_OPTIONS,
  ]);
}

// ========== RECOMENDAÇÕES (mantidas como estavam) ==========
export const RECOMMENDATION_TEMPLATES: string[] = [
  'Insulina regular SC conforme esquema: 150-200: 2 unidades | 201-250: 4 unidades | 251-300: 6 unidades | >300: Chamar',
  'Jejum para procedimento',
  'Centralização cefálica e colar cervical',
  'Neurocheck 4/4h',
  'Comunicar médico plantonista se instabilidade hemodinâmica',
];

// ========== PERFIS DE CUIDADOS ==========
export interface CareProfile {
  id: string;
  label: string;
  icon: string;
  description: string;
  items: string[]; // IDs dos CARE_OPTIONS a incluir
  extraItems: string[]; // Cuidados adicionais como texto livre
}

export const CARE_PROFILES: CareProfile[] = [
  {
    id: 'geral',
    label: 'Padrão Geral',
    icon: 'Shield',
    description: 'Cuidados essenciais de enfermaria clínica',
    // 5 itens essenciais: cabeceira, SV, decúbito, fisio resp+motora 3x/dia, acesso salinizado
    items: ['c2', 'c1', 'c3', 'c4'],
    extraItems: [
      'Acesso venoso periférico salinizado',
    ],
  },
  {
    id: 'neurocritico',
    label: 'Neurocrítico',
    icon: 'Zap',
    description: 'AVC, TCE, pós-operatório de neurocirurgia',
    // 10 itens: cabeceira 30-45, SV 2/2h, decúbito em bloco, centralização cefálica, Glasgow 2/2h, LPP + 4 extras
    items: ['c2', 'c1b', 'c3b', 'c3d', 'c1l', 'c6'],
    extraItems: [
      'Neurocheck (pupilas, déficit motor) 2/2h — comunicar queda de Glasgow ≥ 2 pontos ou anisocoria',
      'Comunicar se PAS < 100 mmHg ou crise hipertensiva',
      'Manter normotermia com medidas físicas',
      'Avaliação fonoaudiológica para deglutição antes de reintroduzir dieta VO',
    ],
  },
  {
    id: 'pos-op-medio-grande',
    label: 'Pós-Op Médio/Grande Porte',
    icon: 'Syringe',
    description: 'Pós-operatório de cirurgias de médio a grande porte',
    // 10 itens: SV 2/2h, EVA, cabeceira, fisio, LPP, higiene oral + 4 extras
    items: ['c1b', 'c1k', 'c2', 'c4', 'c6', 'c7'],
    extraItems: [
      'Inspeção do sítio cirúrgico e curativo a cada 6h (sangramento, deiscência, hiperemia)',
      'Quantificar débito de drenos (volume e aspecto) a cada turno',
      'Mobilização precoce conforme liberação da equipe cirúrgica',
      'Comunicar dor refratária, sangramento ativo ou distensão abdominal',
    ],
  },
  {
    id: 'choque-septico',
    label: 'Sepse / Choque Séptico',
    icon: 'AlertTriangle',
    description: 'Suporte assistencial ao paciente séptico',
    // 10 itens: SV 1/1h, diurese horária, decúbito, LPP + 6 extras
    items: ['c1c', 'c1j', 'c3', 'c6'],
    extraItems: [
      'Avaliar perfusão periférica (TEC, temperatura de extremidades, marmoreio) a cada 2h',
      'Higiene corporal com clorexidina degermante diária',
      'Comunicar imediatamente: PAM < 65, queda de diurese ou alteração de consciência',
      'Curativo de inserção de acessos (CVC, PAi) com técnica estéril',
      'Reavaliar diariamente necessidade de manter cateteres invasivos',
      'Posicionamento prono assistido pela fisioterapia se indicado',
    ],
  },
  {
    id: 'ventilacao-mecanica',
    label: 'Ventilação Mecânica',
    icon: 'Wind',
    description: 'Bundle de prevenção de PAV e cuidados em VM',
    // 10 itens: cabeceira, higiene oral clorexidina, aspiração, fisio + 6 extras
    items: ['c2', 'c7', 'c8', 'c4'],
    extraItems: [
      'Verificar pressão do cuff 20-30 cmH₂O a cada 12h',
      'Fixação adequada do TOT/TQT — anotar nível na rima labial',
      'Trocar circuitos do ventilador conforme rotina institucional',
      'Avaliar diariamente prontidão para despertar e teste de respiração espontânea',
      'Comunicar dessincronia com VM, queda de SpO₂ ou aumento de pressão de pico',
      'Posicionamento adequado (evitar extensão cervical)',
    ],
  },
  {
    id: 'egresso-uti',
    label: 'Egresso de UTI / Transição',
    icon: 'Shield',
    description: 'Enfermaria: paciente recém-saído da UTI, vigilância intermediária',
    // SV 4/4h, HGT, BH, cabeceira, decubito, mobilizacao, fisio, tosse, degluticao,
    // Braden + LPP, Morse + grades, AVP, SVD, comunicar instabilidade, acompanhante
    items: ['c1a', 'c1h', 'c9', 'c2', 'c3', 'c4e', 'c4', 'c4f', 'c5b', 'c6f', 'c6', 'cp3', 'cp4', 'cd1', 'cd2', 'c10', 'cf1'],
    extraItems: [],
  },
  {
    id: 'neurologico-enfermaria',
    label: 'Neurológico de Enfermaria',
    icon: 'Zap',
    description: 'Enfermaria: AVC/TCE estável, egresso de neurocrítico',
    // Intensidade de enfermaria (4/4h), diferente do Neurocritico de UTI (2/2h)
    items: ['c1a', 'cc6', 'c2', 'c3', 'c5b', 'c5', 'c4e', 'c6f', 'c6', 'cp3', 'cp4', 'cf3', 'c7b', 'cf5'],
    extraItems: [
      'Escala de Glasgow 4/4h',
    ],
  },
  {
    id: 'idoso-acamado',
    label: 'Idoso Acamado (LPP e Queda)',
    icon: 'ClipboardList',
    description: 'Enfermaria: prevenção de lesão por pressão e de queda',
    items: ['c1', 'c3', 'c6b', 'c6f', 'c6', 'c6e', 'c7f', 'cp3', 'cp4', 'cf3', 'cf1', 'c4'],
    extraItems: [],
  },
  // ----- Clinica cirurgica / vascular / RPA -----
  {
    id: 'pos-op-enfermaria',
    label: 'Pós-Op Enfermaria',
    icon: 'Syringe',
    description: 'Clínica cirúrgica: pós-operatório estável na enfermaria',
    items: ['c1a', 'c1k', 'cc8', 'c6c', 'cd5', 'cc7', 'c4e', 'c4f', 'cp2', 'cd1', 'cd2', 'c10'],
    extraItems: [
      'Comunicar distensão abdominal, vômitos persistentes ou ausência de flatos',
    ],
  },
  {
    id: 'vascular',
    label: 'Vascular',
    icon: 'Droplets',
    description: 'Enfermaria vascular: membro isquêmico, pé diabético, pós-op vascular',
    // Sem compressao mecanica de TEV (meias/compressor): contraindicada na doenca arterial
    items: ['c1a', 'c1h', 'c1k', 'c6c', 'c6f', 'c4e', 'cp3', 'cp4', 'cc4', 'c10'],
    extraItems: [
      'Avaliar pulsos distais, perfusão, cor e temperatura do membro a cada turno — comunicar piora',
      'Posicionar o membro conforme orientação da cirurgia vascular (elevado ou pendente)',
      'Inspecionar os pés diariamente (lesões, áreas de pressão, sinais de infecção)',
    ],
  },
  {
    id: 'rpa',
    label: 'Recuperação Pós-Anestésica',
    icon: 'Syringe',
    description: 'CC RPA: vigilância até a alta da sala de recuperação',
    items: ['c1d', 'c1e', 'c1k', 'cc3', 'cc7', 'cc8', 'cp4', 'c10'],
    extraItems: [
      'Sinais vitais 15/15 min na 1ª hora, depois 30/30 min até a alta da RPA',
      'Escala de Aldrete-Kroulik na admissão e a cada 15 min — alta com Aldrete ≥ 9',
      'Avaliar náusea, vômito e nível de consciência',
      'Avaliar curativos e drenos quanto a sangramento',
      'Avaliar retorno de sensibilidade e motricidade após bloqueio neuroaxial',
    ],
  },
  // ----- Emergencia -----
  {
    id: 'sala-vermelha',
    label: 'Sala Vermelha',
    icon: 'AlertTriangle',
    description: 'Emergência: paciente crítico, vigilância contínua',
    items: ['c1d', 'c1e', 'c1f', 'c1h', 'c1j', 'c9', 'c2', 'cp4', 'cc1', 'cc3', 'cc6', 'c10'],
    extraItems: [
      'Escala de Glasgow 1/1h',
      'Manter 2 acessos venosos periféricos calibrosos',
      'Jejum até reavaliação médica',
      'Material de via aérea e carro de emergência checados à beira do leito',
    ],
  },
  {
    id: 'sala-laranja',
    label: 'Sala Laranja',
    icon: 'ClipboardList',
    description: 'Emergência: urgente estável, reavaliação frequente',
    items: ['c1b', 'c1h', 'cd1', 'cp3', 'cp4', 'cc1', 'cc2', 'cc3', 'c10', 'cf1'],
    extraItems: [
      'Acesso venoso periférico salinizado',
      'Reavaliação médica a cada 2h ou se piora',
    ],
  },
  {
    id: 'trauma',
    label: 'Trauma / Politrauma',
    icon: 'Shield',
    description: 'Emergência: vítima de trauma até liberação da coluna',
    items: ['c3e', 'c3b', 'c1c', 'c1e', 'c1k', 'cc7', 'cc6', 'cp4', 'c10'],
    extraItems: [
      'Escala de Glasgow 1/1h',
      'Manter restrição de movimento da coluna até liberação clínica ou radiológica',
      'Prevenir hipotermia (manta térmica, fluidos aquecidos)',
      'Avaliar curativos e compressões quanto a sangramento a cada 1h',
    ],
  },
  {
    id: 'avc-agudo',
    label: 'AVC Agudo',
    icon: 'Zap',
    description: 'Emergência: AVC na fase aguda, candidato ou pós-trombólise',
    items: ['c1d', 'c1e', 'c1h', 'cc6', 'c5b', 'cp4', 'c10'],
    extraItems: [
      'Neurocheck (Glasgow, pupilas, força) e NIHSS conforme protocolo',
      'Se trombolisado: PA e neurocheck 15/15 min por 2h, 30/30 min por 6h, depois 1/1h até 24h',
      'Comunicar PA > 180/105 mmHg se trombolisado, ou > 220/120 mmHg se não trombolisado',
      'Jejum até avaliação de deglutição',
      'Cabeceira conforme orientação médica (0–30°)',
    ],
  },
  {
    id: 'dor-toracica',
    label: 'Dor Torácica / SCA',
    icon: 'AlertTriangle',
    description: 'Emergência: dor torácica em investigação ou síndrome coronariana',
    items: ['c1d', 'c1e', 'c1f', 'cc2', 'cc3', 'cp4', 'c10'],
    extraItems: [
      'ECG de 12 derivações na chegada (até 10 min) e seriado conforme protocolo',
      'Repouso no leito',
      'O₂ apenas se SpO₂ < 90%',
      'Comunicar dor torácica recorrente, arritmia ou hipotensão',
    ],
  },
  {
    id: 'sepse-primeira-hora',
    label: 'Sepse — Primeira Hora',
    icon: 'FlaskConical',
    description: 'Emergência: pacote da primeira hora após reconhecimento da sepse',
    items: ['c1c', 'c1e', 'c1j', 'c9', 'cc1', 'cc5', 'c10'],
    extraItems: [
      'Coletar lactato e 2 pares de hemoculturas antes do antimicrobiano',
      'Administrar o antimicrobiano prescrito na primeira hora',
      'Reavaliar perfusão (TEC, extremidades, consciência) a cada 1h',
      'Comunicar PAM < 65 mmHg',
    ],
  },
  {
    id: 'cuidados-paliativos',
    label: 'Cuidados Paliativos',
    icon: 'ClipboardList',
    description: 'Conforto e qualidade de vida — paciente paliativo',
    // 5 itens: EVA dor 4/4h, LPP, higiene oral + 2 extras
    items: ['c1k', 'c6', 'c7'],
    extraItems: [
      'Priorizar conforto — evitar procedimentos invasivos fúteis',
      'Permitir acompanhante em período integral',
    ],
  },
];


