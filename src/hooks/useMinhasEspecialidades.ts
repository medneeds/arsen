import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { listarEspecialidades, type EspecialidadeProfissional } from "@/lib/especialidadesDb";

export interface MeuCadastroEspecialista {
  profissionalId: string | null;
  nome: string;
  conselho: string | null;
  especialidades: EspecialidadeProfissional[];
  loading: boolean;
  erro: string | null;
}

/**
 * Profissional logado + especialidades cadastradas pelo admin
 * (profissionais_especialidades). A propria linha de profissionais e sempre
 * legivel pela RLS (user_id = auth.uid()).
 */
export function useMinhasEspecialidades(): MeuCadastroEspecialista {
  const { user } = useAuth();
  const [estado, setEstado] = useState<MeuCadastroEspecialista>({
    profissionalId: null, nome: "", conselho: null, especialidades: [], loading: true, erro: null,
  });

  useEffect(() => {
    let cancelado = false;
    if (!user) {
      setEstado({ profissionalId: null, nome: "", conselho: null, especialidades: [], loading: false, erro: null });
      return;
    }
    (async () => {
      try {
        const { data: prof, error } = await supabase
          .from("profissionais")
          .select("id, nome, numero_conselho")
          .eq("user_id", user.id)
          .maybeSingle();
        if (error) throw error;
        const p = prof as { id: string; nome: string; numero_conselho: string | null } | null;
        const especialidades = p ? await listarEspecialidades([p.id]) : [];
        if (cancelado) return;
        setEstado({
          profissionalId: p?.id ?? null,
          nome: p?.nome ?? "",
          conselho: p?.numero_conselho ?? null,
          especialidades,
          loading: false,
          erro: null,
        });
      } catch (e) {
        if (cancelado) return;
        const msg = e instanceof Error ? e.message : "Falha ao carregar especialidades";
        console.error("[useMinhasEspecialidades]", msg);
        setEstado((s) => ({ ...s, loading: false, erro: msg }));
      }
    })();
    return () => { cancelado = true; };
  }, [user]);

  return estado;
}
