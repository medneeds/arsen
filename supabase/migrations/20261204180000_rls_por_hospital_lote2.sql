-- RLS por hospital, lote 2.
-- Tabelas: internacoes, pre_admissoes, documentos_medicos, receituarios,
-- guias_regulatorias, pacientes_dhd, sessoes_visita, modelos, logs_auditoria.
-- Fora deste lote: pacientes (criado antes da internacao; precisa de regra propria).
--
-- Regra: super admin ve tudo; linha cuja ancora de hospital nao resolve (nula)
-- continua visivel a todo autenticado, como hoje, para nao sumir em silencio;
-- linha com hospital resolvido so e visivel/gravavel por quem e daquele hospital.
--
-- internacoes usa as colunas da propria linha (leito_id / setor_classificacao_id),
-- nao hospital_da_internacao(id): no INSERT a linha nova ainda nao e visivel para
-- a funcao, e o WITH CHECK falharia.
--
-- Reversao: para cada tabela, drop policy <t>_mesmo_hospital + disable row level security;
-- drop function hospital_do_setor, hospital_do_leito.

create or replace function public.hospital_do_setor(_setor_id uuid)
returns uuid language sql stable security definer set search_path to 'public' as $$
  select a.hospital_id from setores s join alas a on a.id = s.ala_id where s.id = _setor_id
$$;

create or replace function public.hospital_do_leito(_leito_id uuid)
returns uuid language sql stable security definer set search_path to 'public' as $$
  select a.hospital_id from leitos l join setores s on s.id = l.setor_id join alas a on a.id = s.ala_id
  where l.id = _leito_id
$$;

revoke all on function public.hospital_do_setor(uuid) from anon;
revoke all on function public.hospital_do_leito(uuid) from anon;

-- internacoes
alter table public.internacoes enable row level security;
create policy internacoes_mesmo_hospital on public.internacoes for all to authenticated
  using (eh_super_admin(auth.uid())
    or coalesce(hospital_do_leito(leito_id), hospital_do_setor(setor_classificacao_id)) is null
    or coalesce(hospital_do_leito(leito_id), hospital_do_setor(setor_classificacao_id)) in (select hospitais_do_usuario(auth.uid())))
  with check (eh_super_admin(auth.uid())
    or coalesce(hospital_do_leito(leito_id), hospital_do_setor(setor_classificacao_id)) is null
    or coalesce(hospital_do_leito(leito_id), hospital_do_setor(setor_classificacao_id)) in (select hospitais_do_usuario(auth.uid())));

-- pre_admissoes (setor de destino; senao a internacao gerada)
alter table public.pre_admissoes enable row level security;
create policy pre_admissoes_mesmo_hospital on public.pre_admissoes for all to authenticated
  using (eh_super_admin(auth.uid())
    or coalesce(hospital_do_setor(setor_destino_id), hospital_da_internacao(internacao_id)) is null
    or coalesce(hospital_do_setor(setor_destino_id), hospital_da_internacao(internacao_id)) in (select hospitais_do_usuario(auth.uid())))
  with check (eh_super_admin(auth.uid())
    or coalesce(hospital_do_setor(setor_destino_id), hospital_da_internacao(internacao_id)) is null
    or coalesce(hospital_do_setor(setor_destino_id), hospital_da_internacao(internacao_id)) in (select hospitais_do_usuario(auth.uid())));

-- tabelas com hospital_id e internacao_id: hospital_id gravado, senao o da internacao
do $$
declare t text;
begin
  foreach t in array array['documentos_medicos','receituarios','guias_regulatorias','pacientes_dhd','sessoes_visita','logs_auditoria'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy %I on public.%I for all to authenticated
      using (eh_super_admin(auth.uid())
        or coalesce(hospital_id, hospital_da_internacao(internacao_id)) is null
        or coalesce(hospital_id, hospital_da_internacao(internacao_id)) in (select hospitais_do_usuario(auth.uid())))
      with check (eh_super_admin(auth.uid())
        or coalesce(hospital_id, hospital_da_internacao(internacao_id)) is null
        or coalesce(hospital_id, hospital_da_internacao(internacao_id)) in (select hospitais_do_usuario(auth.uid())))$p$,
      t || '_mesmo_hospital', t);
  end loop;
end $$;

-- modelos (hospital_id nulo = modelo global, visivel a todos)
alter table public.modelos enable row level security;
create policy modelos_mesmo_hospital on public.modelos for all to authenticated
  using (eh_super_admin(auth.uid()) or hospital_id is null
    or hospital_id in (select hospitais_do_usuario(auth.uid())))
  with check (eh_super_admin(auth.uid()) or hospital_id is null
    or hospital_id in (select hospitais_do_usuario(auth.uid())));
