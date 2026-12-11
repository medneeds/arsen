/**
 * Lista unica de especialidades (fonte unica para pedido de parecer,
 * cadastro do especialista pelo admin e fila "Pareceres da minha especialidade").
 *
 * Os pedidos antigos de parecer foram gravados como texto livre
 * (ex.: "ENDOSCOPIA", "Endoscopia Digestiva Alta", "Oftamologia").
 * `canonizarEspecialidade` leva qualquer grafia conhecida ao nome canonico,
 * para que pedido e cadastro se encontrem. Texto que nao casa com nada
 * devolve null — quem chama decide (ex.: mostrar como "outra").
 *
 * Pura, sem dependencias: testada em src/tests/especialidades.test.ts.
 */

export type TipoEspecialidade = "medica" | "apoio";

export interface Especialidade {
  nome: string;
  tipo: TipoEspecialidade;
  /** grafias alternativas ja vistas nos pedidos (comparadas apos normalizar) */
  apelidos?: string[];
}

export const ESPECIALIDADES: readonly Especialidade[] = [
  { nome: "Anestesiologia", tipo: "medica" },
  { nome: "Cardiologia", tipo: "medica" },
  { nome: "Cirurgia Bucomaxilofacial", tipo: "medica", apelidos: ["bucomaxilo", "bucomaxilofacial", "cirurgia buco maxilo facial"] },
  { nome: "Cirurgia Cardiovascular", tipo: "medica", apelidos: ["cirurgia cardiaca"] },
  { nome: "Cirurgia de Cabeça e Pescoço", tipo: "medica", apelidos: ["cabeca e pescoco", "ccp"] },
  { nome: "Cirurgia Geral", tipo: "medica" },
  { nome: "Cirurgia Pediátrica", tipo: "medica" },
  { nome: "Cirurgia Plástica", tipo: "medica" },
  { nome: "Cirurgia Torácica", tipo: "medica" },
  { nome: "Cirurgia Vascular", tipo: "medica" },
  { nome: "Clínica Médica", tipo: "medica" },
  { nome: "Coloproctologia", tipo: "medica" },
  { nome: "Dermatologia", tipo: "medica" },
  { nome: "Endocrinologia", tipo: "medica" },
  {
    nome: "Endoscopia Digestiva",
    tipo: "medica",
    apelidos: [
      "endoscopia",
      "endoscopia digestiva alta",
      "colonoscopia",
      "gastroenterologia endoscopia",
      "gastrologia endoscopia",
    ],
  },
  { nome: "Gastroenterologia", tipo: "medica", apelidos: ["gastrologia"] },
  { nome: "Geriatria", tipo: "medica" },
  { nome: "Ginecologia e Obstetrícia", tipo: "medica", apelidos: ["ginecologia", "obstetricia", "go"] },
  { nome: "Hematologia", tipo: "medica" },
  { nome: "Infectologia", tipo: "medica" },
  { nome: "Mastologia", tipo: "medica" },
  { nome: "Medicina Intensiva", tipo: "medica", apelidos: ["medicina intensiva uti", "uti", "terapia intensiva"] },
  { nome: "Nefrologia", tipo: "medica" },
  { nome: "Neurocirurgia", tipo: "medica", apelidos: ["neurocirugia"] },
  { nome: "Neurologia", tipo: "medica" },
  { nome: "Oftalmologia", tipo: "medica", apelidos: ["oftamologia"] },
  { nome: "Oncologia", tipo: "medica", apelidos: ["oncologia clinica"] },
  { nome: "Ortopedia e Traumatologia", tipo: "medica", apelidos: ["ortopedia", "traumatologia"] },
  { nome: "Otorrinolaringologia", tipo: "medica", apelidos: ["otorrino"] },
  { nome: "Pediatria", tipo: "medica" },
  { nome: "Pneumologia", tipo: "medica" },
  { nome: "Psiquiatria", tipo: "medica" },
  { nome: "Reumatologia", tipo: "medica" },
  { nome: "Urologia", tipo: "medica" },
  { nome: "Assistência Social", tipo: "apoio", apelidos: ["servico social"] },
  { nome: "Comissão de Curativos", tipo: "apoio", apelidos: ["curativos"] },
  { nome: "Cuidados Paliativos", tipo: "apoio" },
  { nome: "Farmácia Clínica", tipo: "apoio" },
  { nome: "Fisioterapia", tipo: "apoio" },
  { nome: "Fonoaudiologia", tipo: "apoio", apelidos: ["fono", "fonoterapia"] },
  { nome: "Nutrição", tipo: "apoio", apelidos: ["nutricao clinica"] },
  { nome: "Psicologia", tipo: "apoio" },
];

/** minusculas, sem acento, pontuacao vira espaco, espacos colapsados */
export function normalizarTexto(texto: string): string {
  return (texto || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const INDICE: Map<string, string> = (() => {
  const m = new Map<string, string>();
  for (const e of ESPECIALIDADES) {
    m.set(normalizarTexto(e.nome), e.nome);
    for (const a of e.apelidos ?? []) m.set(normalizarTexto(a), e.nome);
  }
  return m;
})();

/** chaves ordenadas da mais longa para a mais curta (prefixo mais especifico vence) */
const CHAVES_POR_TAMANHO = [...INDICE.keys()].sort((a, b) => b.length - a.length);

/**
 * Nome canonico para um texto livre, ou null se nao reconhecido.
 * 1) casamento exato (nome ou apelido normalizados);
 * 2) o texto comeca com um nome/apelido seguido de espaco
 *    (ex.: "ENDOSCOPIA - GTT" -> "Endoscopia Digestiva").
 *    Chaves de ate 3 letras (ex.: "go", "uti") so valem no casamento exato.
 */
export function canonizarEspecialidade(texto: string | null | undefined): string | null {
  const n = normalizarTexto(texto ?? "");
  if (!n) return null;
  const exato = INDICE.get(n);
  if (exato) return exato;
  for (const chave of CHAVES_POR_TAMANHO) {
    if (chave.length <= 3) continue;
    if (n.startsWith(chave + " ")) return INDICE.get(chave)!;
  }
  return null;
}

export function mesmaEspecialidade(a: string | null | undefined, b: string | null | undefined): boolean {
  const ca = canonizarEspecialidade(a);
  return ca !== null && ca === canonizarEspecialidade(b);
}

export function especialidadesDoTipo(tipo: TipoEspecialidade): string[] {
  return ESPECIALIDADES.filter((e) => e.tipo === tipo).map((e) => e.nome);
}
