/**
 * Pacotes de cuidados sugeridos por setor. Fonte unica para o Assistente de
 * Cuidados e para o painel de perfis da prescricao: os pacotes do setor do
 * paciente vem primeiro, os demais continuam disponiveis logo abaixo.
 *
 * Casa pelo NOME do setor (tabela setores), normalizado. A ordem das regras
 * importa: a primeira que casar vence.
 */

const norm = (s: string) =>
  (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

const REGRAS: Array<{ casa: RegExp; perfis: string[] }> = [
  // Bloco e preparo do centro cirurgico: sem pacote de enfermaria (nao casar com /cirurgic/)
  { casa: /^cc (bloco|preparo)/, perfis: [] },
  { casa: /vermelha/, perfis: ['sala-vermelha', 'trauma', 'avc-agudo', 'dor-toracica', 'sepse-primeira-hora'] },
  { casa: /laranja/, perfis: ['sala-laranja', 'avc-agudo', 'dor-toracica', 'sepse-primeira-hora', 'trauma'] },
  { casa: /\brpa\b|recuperacao pos/, perfis: ['rpa', 'pos-op-medio-grande'] },
  { casa: /vascular/, perfis: ['vascular', 'pos-op-enfermaria', 'idoso-acamado'] },
  { casa: /cirurgic/, perfis: ['pos-op-enfermaria', 'pos-op-medio-grande', 'idoso-acamado'] },
  { casa: /neuro/, perfis: ['neurologico-enfermaria', 'neurocritico', 'idoso-acamado'] },
  { casa: /transicao|\bucc\b|cuidados clinicos/, perfis: ['egresso-uti', 'neurologico-enfermaria', 'idoso-acamado', 'cuidados-paliativos'] },
  { casa: /^(uti|uci)\b/, perfis: ['neurocritico', 'ventilacao-mecanica', 'choque-septico', 'cuidados-paliativos'] },
  { casa: /posto de internacao/, perfis: ['geral', 'idoso-acamado'] },
];

/** IDs dos perfis sugeridos para o setor, em ordem de prioridade ([] se nenhum). */
export function perfisSugeridosDoSetor(setor: string | null | undefined): string[] {
  const n = norm(setor ?? '');
  if (!n) return [];
  const regra = REGRAS.find((r) => r.casa.test(n));
  return regra ? [...regra.perfis] : [];
}

/** Separa os perfis em sugeridos (na ordem da regra) e demais (ordem original). */
export function separarPerfisPorSetor<T extends { id: string }>(
  perfis: readonly T[],
  setor: string | null | undefined,
): { sugeridos: T[]; outros: T[] } {
  const ids = perfisSugeridosDoSetor(setor);
  const porId = new Map(perfis.map((p) => [p.id, p]));
  const sugeridos = ids.map((id) => porId.get(id)).filter((p): p is T => !!p);
  const usados = new Set(sugeridos.map((p) => p.id));
  return { sugeridos, outros: perfis.filter((p) => !usados.has(p.id)) };
}
