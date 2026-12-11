/**
 * Busca o CID e as hipoteses diagnosticas de uma internacao para o cabecalho da
 * prescricao (regra em diagnosticoCabecalho.ts). `ate` (ISO) limita as
 * evolucoes as registradas ate aquele momento — usado na reimpressao de uma
 * prescricao antiga, para o cabecalho mostrar o diagnostico DA EPOCA e nao o de hoje.
 *
 * Tolerante a falha: nunca lanca; sem dados devolve vazio (o cabecalho omite as linhas).
 */
import { supabase } from "@/integrations/supabase/client";
import { DIAGNOSTICO_VAZIO, diagnosticoParaCabecalho, type DiagnosticoCabecalho } from "@/lib/diagnosticoCabecalho";

export async function fetchDiagnosticoCabecalho(
  internacaoId: string | null | undefined,
  ate?: string | null,
): Promise<DiagnosticoCabecalho> {
  if (!internacaoId) return DIAGNOSTICO_VAZIO;
  try {
    let q = supabase
      .from("evolucoes")
      .select("soap, data_hora")
      .eq("internacao_id", internacaoId)
      .order("data_hora", { ascending: false })
      .limit(15);
    if (ate) q = q.lte("data_hora", ate);
    const [evo, int] = await Promise.all([
      q,
      supabase.from("internacoes").select("hipotese_diagnostica").eq("id", internacaoId).maybeSingle(),
    ]);
    const soaps = ((evo.data ?? []) as { soap?: unknown }[])
      .map((r) => (r.soap && typeof r.soap === "object" ? (r.soap as Record<string, unknown>) : {}));
    const hip = (int.data as { hipotese_diagnostica?: string | null } | null)?.hipotese_diagnostica ?? null;
    return diagnosticoParaCabecalho(soaps, hip);
  } catch {
    return DIAGNOSTICO_VAZIO;
  }
}
