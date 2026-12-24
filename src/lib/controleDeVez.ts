/**
 * Coordenacao de cargas assincronas que se sobrepoem (24/12/2026), usada no
 * usePatients. Regras:
 *  - DADOS: vence a resposta bem-sucedida mais NOVA; uma mais antiga que chega
 *    depois nao sobrescreve. Uma recarga nova que falha NAO descarta a resposta
 *    boa de uma carga anterior (antes, "so a ultima vale" deixava o mapa vazio).
 *  - ERRO: avisa quando uma carga EXPLICITA (nao silenciosa) ficou sem dados e
 *    ja nao ha nenhuma carga em voo que ainda possa entrega-los. Falha de
 *    recarga silenciosa com dados ja na tela continua sem aviso.
 *  - LOADER: so desliga quando nao ha carga explicita pendente ou nada em voo.
 *  - invalidar(): troca de setor/desmontagem; tudo em voo e descartado.
 */
export interface Ticket { readonly id: number; readonly epoca: number }
export interface Conclusao {
  aplicar: boolean;
  avisarErro: boolean;
  desligarLoader: boolean;
  /**
   * true: esta carga falhou, nada mais esta em voo e o que esta na tela e
   * MAIS ANTIGO do que esta tentativa -> a tela deve avisar que os dados podem
   * estar desatualizados. false: dados novos aplicados (limpa o aviso).
   * null: sem mudanca no aviso.
   */
  desatualizado: boolean | null;
}

export function criarControleDeVez() {
  let epoca = 0;
  let seq = 0;
  let ultimoAplicado = 0;
  let ultimaExplicita = 0;
  const emVoo = new Set<number>();
  return {
    iniciar(silent: boolean): Ticket {
      const id = ++seq;
      emVoo.add(id);
      if (!silent) ultimaExplicita = id;
      return { id, epoca };
    },
    concluir(t: Ticket, ok: boolean): Conclusao {
      if (t.epoca !== epoca) return { aplicar: false, avisarErro: false, desligarLoader: false, desatualizado: null };
      emVoo.delete(t.id);
      const aplicar = ok && t.id > ultimoAplicado;
      if (aplicar) ultimoAplicado = t.id;
      const explicitaPendente = ultimaExplicita > ultimoAplicado;
      const nadaEmVoo = emVoo.size === 0;
      return {
        aplicar,
        avisarErro: !ok && explicitaPendente && nadaEmVoo,
        desligarLoader: nadaEmVoo || !explicitaPendente,
        desatualizado: aplicar ? false : (!ok && nadaEmVoo && t.id > ultimoAplicado ? true : null),
      };
    },
    invalidar(): void {
      epoca++;
      emVoo.clear();
      ultimoAplicado = seq;
      ultimaExplicita = seq;
    },
  };
}

/**
 * Barreira de ESCOPO (hospital + departamento + setor + estado + usuario). Os dados guardam o
 * escopo em que foram carregados; no primeiro render apos trocar de setor o
 * estado ainda e do setor anterior (o efeito so roda depois) — nesse quadro a
 * lista nao e exibida e o hook se declara carregando.
 */
export const escopoDe = (
  hospitalId: string | null | undefined, department?: string | null, sector?: string | null,
  extra: { estadoId?: string | null; usuarioId?: string | null } = {},
): string =>
  // usuario entra na chave: o resultado depende do papel (RLS) mesmo sem mudar
  // a consulta; trocar de conta sem desmontar nao pode mostrar a lista anterior.
  hospitalId ? `${hospitalId}|${department ?? ""}|${sector ?? ""}|${extra.estadoId ?? ""}|${extra.usuarioId ?? ""}` : "";

export function visaoDoEscopo<T>(lista: T[], escopoDados: string | null, escopoAtual: string, carregando: boolean, carregar: boolean):
  { lista: T[]; carregando: boolean; mesmoEscopo: boolean } {
  if (!carregar) return { lista, carregando: false, mesmoEscopo: true };
  const mesmo = escopoDados !== null && escopoDados === escopoAtual;
  return mesmo ? { lista, carregando, mesmoEscopo: true } : { lista: [], carregando: true, mesmoEscopo: false };
}
