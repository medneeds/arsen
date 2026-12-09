-- Corrige INSERT ... RETURNING em pacientes sob RLS.
-- pacientes_do_usuario() e STABLE: nao enxerga a linha que o proprio comando
-- acabou de inserir, e o RETURNING era recusado para quem nao e super_admin.
-- Regra inalterada: paciente sem nenhuma internacao e visivel ao autenticado.
-- Reversao: alter policy com o USING de 20261207140000 e drop function.
create or replace function public.paciente_sem_internacao(_paciente_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select not exists (select 1 from internacoes i where i.paciente_id = _paciente_id)
$$;
revoke all on function public.paciente_sem_internacao(uuid) from public, anon;
grant execute on function public.paciente_sem_internacao(uuid) to authenticated, service_role;

alter policy pacientes_mesmo_hospital on public.pacientes
  using ((select eh_super_admin(auth.uid()))
    or id in (select pacientes_do_usuario(auth.uid()))
    or paciente_sem_internacao(id));
