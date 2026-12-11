/**
 * Acesso ao banco para especialidades do profissional e diretorio de nomes.
 *
 * profissionais_especialidades e a funcao diretorio_profissionais foram criadas
 * em 11/12/2026 e ainda nao estao no types.ts gerado; por isso o cliente e usado
 * sem tipagem de tabela aqui, isolado neste arquivo.
 *
 * RLS: leitura para todo o hospital; escrita so admin do hospital.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as unknown as SupabaseClient;

export interface EspecialidadeProfissional {
  id: string;
  profissional_id: string;
  hospital_id: string;
  especialidade: string;
  subespecialidade: string | null;
  rqe: string | null;
  ativo: boolean;
}

export interface ProfissionalDiretorio {
  id: string;
  nome: string;
  conselho: string | null;
  numero_conselho: string | null;
  papel: string;
}

const COLS = "id, profissional_id, hospital_id, especialidade, subespecialidade, rqe, ativo";

export async function listarEspecialidades(profissionalIds: string[]): Promise<EspecialidadeProfissional[]> {
  if (profissionalIds.length === 0) return [];
  const { data, error } = await db
    .from("profissionais_especialidades")
    .select(COLS)
    .in("profissional_id", profissionalIds)
    .eq("ativo", true)
    .order("especialidade");
  if (error) throw error;
  return (data ?? []) as EspecialidadeProfissional[];
}

export async function adicionarEspecialidade(input: {
  profissional_id: string;
  hospital_id: string;
  especialidade: string;
  subespecialidade?: string | null;
  rqe?: string | null;
}): Promise<void> {
  const { error } = await db.from("profissionais_especialidades").insert({
    profissional_id: input.profissional_id,
    hospital_id: input.hospital_id,
    especialidade: input.especialidade,
    subespecialidade: input.subespecialidade?.trim() || null,
    rqe: input.rqe?.trim() || null,
  });
  if (error) {
    if (error.code === "23505") throw new Error("Essa especialidade já está cadastrada para este profissional.");
    throw error;
  }
}

/**
 * Remove a especialidade. Confere o retorno: RLS que bloqueia DELETE nao da erro,
 * so apaga zero linhas — sem a conferencia a tela diria "removido" sem remover.
 */
export async function removerEspecialidade(id: string): Promise<void> {
  const { data, error } = await db.from("profissionais_especialidades").delete().eq("id", id).select("id");
  if (error) throw error;
  if (!data || data.length === 0) throw new Error("Sem permissão para remover (apenas o administrador do hospital).");
}

/** Nome/conselho de profissionais do mesmo hospital (inclui inativos quando por id). */
export async function diretorioPorIds(ids: string[]): Promise<Map<string, ProfissionalDiretorio>> {
  const m = new Map<string, ProfissionalDiretorio>();
  const unicos = [...new Set(ids.filter(Boolean))];
  if (unicos.length === 0) return m;
  const { data, error } = await db.rpc("diretorio_profissionais", { _ids: unicos });
  if (error) {
    console.error("[especialidadesDb] diretorio_profissionais falhou:", error.message);
    return m;
  }
  for (const p of (data ?? []) as ProfissionalDiretorio[]) m.set(p.id, p);
  return m;
}
