// Atualizacao da Guia ATM (Direcao Clinica, 28/12/2026).
//
// A guia de antimicrobiano vive no proprio item da prescricao (atbStartDate,
// atbPlannedDays, ... e atbGuideSnapshot, a copia que sai na reimpressao).
// "Atualizar" tem dois caminhos, ambos registrados no historico do item:
//  - extensao: so aumenta a duracao (como o Estender de antes);
//  - edicao: muda inicio, duracao/termino, sitio, justificativa clinica e
//    cultura, com justificativa da edicao e confirmacao por senha (na tela).
// A mesma funcao atualiza o item E o snapshot: card, D3/7, alertas de fim de
// esquema e impresso passam a ler as datas novas (sem dessincronia).
// O registro em logs_auditoria acontece ao salvar a prescricao (linhasAuditoria).
import { dataBR, dataCivil, dataTermino, diaDeTerapia, duracaoDias } from "./atbCurso.ts";
import type { AtmPrintEntry } from "./printAtmGuide.ts";

export type CampoGuiaAtm =
  | "atbStartDate" | "atbPlannedDays" | "atbInfectionSite"
  | "atbJustification" | "atbCultureCollected" | "atbCultureResult";

export const ROTULO_CAMPO_GUIA: Record<CampoGuiaAtm, string> = {
  atbStartDate: "Início",
  atbPlannedDays: "Duração (dias)",
  atbInfectionSite: "Sítio de infecção",
  atbJustification: "Justificativa clínica",
  atbCultureCollected: "Cultura colhida",
  atbCultureResult: "Resultado de cultura",
};

/** Campo do item -> campo do snapshot impresso. */
const CAMPO_SNAPSHOT: Record<CampoGuiaAtm, keyof AtmPrintEntry> = {
  atbStartDate: "startDate",
  atbPlannedDays: "plannedDuration",
  atbInfectionSite: "infectionSite",
  atbJustification: "justification",
  atbCultureCollected: "cultureCollected",
  atbCultureResult: "cultureResult",
};

export interface MudancaGuiaAtm { campo: CampoGuiaAtm; antes: string; depois: string }

export interface EdicaoGuiaAtm {
  /** Identificador da edicao (dedupe da auditoria entre salvamentos). */
  id: string;
  tipo: "edicao" | "extensao";
  /** ISO do momento da confirmacao. */
  em: string;
  motivo: string;
  por: { nome: string; crm?: string; userId?: string | null; email?: string | null };
  mudancas: MudancaGuiaAtm[];
  /** Edicao exigiu e passou pela confirmacao de senha. */
  senhaConfirmada: boolean;
}

export interface ItemGuiaAtm {
  id: string;
  name?: string;
  atbStartDate?: string;
  atbPlannedDays?: string;
  atbInfectionSite?: string;
  atbJustification?: string;
  atbCultureCollected?: string;
  atbCultureResult?: string;
  atbGuideSnapshot?: AtmPrintEntry;
  atbEdicoes?: EdicaoGuiaAtm[];
  instructions?: string;
}

export type NovosValoresGuia = Partial<Record<CampoGuiaAtm, string>>;

export const MOTIVO_MINIMO = 10;
/** Inicio adiado (ATB indisponivel): ate 7 dias a frente. */
export const MAX_DIAS_FUTURO = 7;
/** Correcao de inicio retroativo: ate 60 dias atras. */
export const MAX_DIAS_PASSADO = 60;
export const MAX_DURACAO = 90;

const txt = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
const isoValido = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && dataBR(s) !== "";

/** Depois da 1a guia emitida, inicio e duracao so mudam por "Atualizar". */
export function guiaAtmEmitida(item: Pick<ItemGuiaAtm, "atbGuideSnapshot"> | null | undefined): boolean {
  return !!item?.atbGuideSnapshot;
}

/** Mudancas reais (campo a campo) entre o item e os valores do formulario. */
export function mudancasGuia(item: ItemGuiaAtm, novos: NovosValoresGuia): MudancaGuiaAtm[] {
  const out: MudancaGuiaAtm[] = [];
  for (const campo of Object.keys(ROTULO_CAMPO_GUIA) as CampoGuiaAtm[]) {
    if (!(campo in novos)) continue;
    const antes = txt(item[campo]);
    let depois = txt(novos[campo]);
    if (campo === "atbPlannedDays") depois = String(duracaoDias(depois) ?? depois);
    if (antes !== depois) out.push({ campo, antes, depois });
  }
  return out;
}

export interface ResultadoValidacao { erro: string | null; avisos: string[] }

/**
 * Valida a edicao. `hoje` = data civil de Fortaleza (padrao: agora).
 * Erro bloqueia; aviso so informa (ex.: termino ja passou).
 */
export function validarEdicaoGuia(
  item: ItemGuiaAtm,
  novos: NovosValoresGuia,
  motivo: string,
  tipo: "edicao" | "extensao",
  hoje: string = dataCivil(),
): ResultadoValidacao {
  const avisos: string[] = [];
  const inicio = "atbStartDate" in novos ? txt(novos.atbStartDate) : txt(item.atbStartDate);
  const diasTxt = "atbPlannedDays" in novos ? txt(novos.atbPlannedDays) : txt(item.atbPlannedDays);
  const dias = duracaoDias(diasTxt);

  if (tipo === "extensao") {
    const atual = duracaoDias(item.atbPlannedDays) ?? 0;
    if (!dias || dias <= atual) return { erro: `A nova duração deve ser maior que a atual (${atual || "não definida"} dias).`, avisos };
    if (Object.keys(novos).some((c) => c !== "atbPlannedDays")) return { erro: "Extensão muda só a duração. Para mudar outros campos use Editar.", avisos };
  }
  if (!inicio || !isoValido(inicio)) return { erro: "Informe uma data de início válida.", avisos };
  const dIni = diaDeTerapia(inicio, hoje);
  if (dIni !== null && dIni < 1 - MAX_DIAS_FUTURO) return { erro: `Início no máximo ${MAX_DIAS_FUTURO} dias à frente.`, avisos };
  if (dIni !== null && dIni > MAX_DIAS_PASSADO + 1) return { erro: `Início no máximo ${MAX_DIAS_PASSADO} dias atrás.`, avisos };
  if (!dias || dias > MAX_DURACAO || String(dias) !== diasTxt.replace(/^0+/, "")) return { erro: `Duração deve ser um número inteiro de 1 a ${MAX_DURACAO} dias.`, avisos };
  if (txt(motivo).length < MOTIVO_MINIMO) return { erro: `Justificativa ${tipo === "edicao" ? "da edição" : "da extensão"} obrigatória (mínimo ${MOTIVO_MINIMO} caracteres).`, avisos };
  if (!mudancasGuia(item, novos).length) return { erro: "Nenhum campo foi alterado.", avisos };

  const fim = dataTermino(inicio, dias);
  if (dIni !== null && dIni < 1) avisos.push(`Início futuro: o antibiótico aparece como "inicia ${dataBR(inicio)}" até lá.`);
  if (fim && fim < hoje) avisos.push(`Término previsto (${dataBR(fim)}) já passou: a prescrição vai pedir a decisão de fim de esquema.`);
  else if (fim && fim === hoje) avisos.push("Término previsto é hoje (último dia).");
  return { erro: null, avisos };
}

const fmtNota = (e: EdicaoGuiaAtm) => {
  const dia = dataBR(dataCivil(new Date(e.em)));
  if (e.tipo === "extensao") {
    const m = e.mudancas.find((x) => x.campo === "atbPlannedDays");
    return `[${dia}] Extensão de ${m?.antes || "?"} para ${m?.depois} dias — ${e.motivo}`;
  }
  const partes = e.mudancas
    .filter((m) => m.campo === "atbStartDate" || m.campo === "atbPlannedDays")
    .map((m) => m.campo === "atbStartDate" ? `início ${dataBR(m.antes) || "—"} → ${dataBR(m.depois)}` : `duração ${m.antes || "—"} → ${m.depois} dias`);
  const resumo = partes.length ? partes.join(", ") : e.mudancas.map((m) => ROTULO_CAMPO_GUIA[m.campo].toLowerCase()).join(", ");
  return `[${dia}] Guia atualizada (${resumo}) — ${e.motivo}`;
};

/**
 * Aplica a atualizacao no item: campos, snapshot da guia (o que a reimpressao
 * le), historico (atbEdicoes) e nota em instructions. Nao valida: chame
 * validarEdicaoGuia antes.
 */
export function aplicarEdicaoGuia<T extends ItemGuiaAtm>(
  item: T,
  novos: NovosValoresGuia,
  edicao: Omit<EdicaoGuiaAtm, "mudancas">,
): T {
  const mudancas = mudancasGuia(item, novos);
  if (!mudancas.length) return item;
  const reg: EdicaoGuiaAtm = { ...edicao, mudancas };
  const nota = fmtNota(reg);
  const prox: T = { ...item };
  for (const m of mudancas) (prox as ItemGuiaAtm)[m.campo] = m.depois;
  // Justificativa clinica: na extensao (sem campo editado) acumula a nota, como antes.
  const justificativaEditada = mudancas.some((m) => m.campo === "atbJustification");
  if (reg.tipo === "extensao" && !justificativaEditada) {
    prox.atbJustification = [txt(item.atbJustification), nota.replace(/^\[[^\]]+\] /, "")].filter(Boolean).join("\n");
  }
  if (item.atbGuideSnapshot) {
    const snap: AtmPrintEntry = { ...item.atbGuideSnapshot };
    for (const m of mudancas) (snap as unknown as Record<string, string>)[CAMPO_SNAPSHOT[m.campo]] = m.depois;
    if (reg.tipo === "extensao" && !justificativaEditada) {
      snap.justification = [txt(item.atbGuideSnapshot.justification), nota].filter(Boolean).join("\n");
    }
    snap.updatedAt = reg.em;
    snap.updateKind = reg.tipo;
    snap.updateReason = reg.motivo;
    snap.updatedBy = reg.por.nome;
    prox.atbGuideSnapshot = snap;
  }
  prox.atbEdicoes = [...(item.atbEdicoes ?? []), reg];
  prox.instructions = item.instructions ? `${item.instructions}\n${nota}` : nota;
  return prox;
}

/** Linhas para logs_auditoria (uma por campo) das edicoes ainda nao auditadas. */
export function linhasAuditoriaGuia(
  itens: ItemGuiaAtm[],
  jaAuditadas: ReadonlySet<string>,
  ctx: { prescricaoId: string | null; internacaoId: string; pacienteId?: string | null; hospitalId?: string | null },
): { edicaoIds: string[]; linhas: Record<string, unknown>[] } {
  const edicaoIds: string[] = [];
  const linhas: Record<string, unknown>[] = [];
  for (const it of itens) {
    for (const e of it.atbEdicoes ?? []) {
      if (jaAuditadas.has(e.id)) continue;
      edicaoIds.push(e.id);
      for (const m of e.mudancas) {
        linhas.push({
          tipo_evento: e.tipo === "edicao" ? "edicao_guia_atm" : "extensao_guia_atm",
          nome_tabela: "prescricoes",
          registro_id: ctx.prescricaoId,
          internacao_id: ctx.internacaoId,
          paciente_id: ctx.pacienteId ?? null,
          hospital_id: ctx.hospitalId ?? null,
          campo_alterado: m.campo,
          campos_alterados: [m.campo],
          valor_antigo: m.antes || null,
          valor_novo: m.depois || null,
          motivo: e.motivo,
          ator_user_id: e.por.userId ?? null,
          email_ator: e.por.email ?? null,
          dados_novos: { edicao_id: e.id, item_id: it.id, medicamento: it.name ?? null, em: e.em, senha_confirmada: e.senhaConfirmada, por: e.por.nome, crm: e.por.crm ?? null },
        });
      }
    }
  }
  return { edicaoIds, linhas };
}
