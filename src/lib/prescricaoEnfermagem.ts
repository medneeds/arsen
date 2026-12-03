/**
 * Prescricao de enfermagem (etapa 4e): cuidados prescritos pelo enfermeiro,
 * aprazados e checados no MESMO fluxo da prescricao medica. Puro, testavel via tsx.
 *
 * O item vira ItemAprazavel com categoria "nursing", itemId = id da linha e
 * prescricaoEnfermagemId preenchido: o aprazamento e a checagem gravam a origem
 * em prescricao_enfermagem_id (e prescricao_id nulo).
 */
import { parseFrequencia } from "./aprazamentoHmdm.ts";
import { classificarCuidado, divergenciaFrequencia, type ItemAprazavel } from "./aprazamentoItens.ts";

/** Mesma lista do check do banco (prescricoes_enfermagem.frequencia). */
export const FREQUENCIAS_ENF = ["1/1h", "2/2h", "3/3h", "4/4h", "6/6h", "8/8h", "12/12h", "1x/dia", "2x/dia", "3x/dia", "Agora", "Contínuo", "S/N"] as const;
export type FrequenciaEnf = (typeof FREQUENCIAS_ENF)[number];

/** Cuidados frequentes de enfermagem (atalhos; o texto e livre). */
export const CUIDADOS_SUGERIDOS = [
  "Mudança de decúbito", "Higiene oral", "Higiene corporal no leito", "Curativo de prevenção de LPP",
  "Hidratação da pele com creme barreira", "Troca de fixação do TOT", "Aspiração de vias aéreas",
  "Avaliar sítio de inserção do cateter", "Elevar grades do leito", "Medir e registrar diurese",
] as const;

export interface PrescricaoEnfermagemRow {
  id: string; internacao_id: string; diagnostico: string | null; cuidado: string; frequencia: string;
  observacao: string | null; origem: string; prescrito_por_nome: string | null; criado_em: string;
  suspenso_em: string | null; suspenso_por_nome: string | null; motivo_suspensao: string | null;
}

export interface NovaPrescricaoEnf { diagnostico: string; cuidado: string; frequencia: string; observacao: string }

/** Medicamento e prescricao medica: o enfermeiro nao prescreve (Lei 7.498/86, so em protocolo institucional). */
const MEDICAMENTO_RE = /insulin|heparin|enoxaparin|dipirona|paracetamol|morfin|fentanil|noradrenalin|antibi[oó]tic|\b\d+\s?ui\b/i;

export function validarPrescricaoEnf(p: NovaPrescricaoEnf): string[] {
  const erros: string[] = [];
  const cuidado = p.cuidado.trim();
  if (cuidado.length < 3) erros.push("informe o cuidado");
  if (cuidado.length > 200) erros.push("cuidado com mais de 200 caracteres");
  if (!(FREQUENCIAS_ENF as readonly string[]).includes(p.frequencia)) erros.push("escolha a frequência");
  if (MEDICAMENTO_RE.test(cuidado)) erros.push("medicamento e dose são prescrição médica: use a prescrição médica");
  return erros;
}

/** Cuidados ativos da prescricao de enfermagem como itens do aprazamento. */
export function itensDaPrescricaoEnfermagem(rows: PrescricaoEnfermagemRow[] | null | undefined): ItemAprazavel[] {
  return (rows ?? [])
    .filter((r) => !r.suspenso_em && r.cuidado?.trim())
    .sort((a, b) => a.criado_em.localeCompare(b.criado_em))
    .map((r) => {
      const frequencia = parseFrequencia(r.frequencia);
      // mesma regra dos cuidados medicos, sem o ramo de insulina (nao e prescrita aqui)
      const c = classificarCuidado(r.cuidado, frequencia, { insulina: false });
      return {
        itemId: r.id,
        nome: r.cuidado.trim(),
        resumo: [r.frequencia, r.diagnostico?.trim() ? `Dx: ${r.diagnostico.trim()}` : ""].filter(Boolean).join(" · "),
        categoria: "nursing",
        posologia: r.frequencia,
        frequencia,
        tipo: c.tipo,
        classe: "outro",
        novoAntibiotico: false,
        recomendacao: [],
        volumeMl: null,
        bhCategoria: null,
        mav: false,
        nota: c.nota,
        alerta: divergenciaFrequencia(r.cuidado, frequencia),
        prescricaoEnfermagemId: r.id,
      } satisfies ItemAprazavel;
    });
}
