-- RLS por hospital em pacientes (lote 3).
--
-- pacientes e o cadastro permanente da pessoa e nao tem coluna de hospital.
-- O hospital vem das internacoes dela.
--
-- Regra:
--   - super admin ve tudo;
--   - paciente sem nenhuma internacao (recem-cadastrado na recepcao ou na
--     alocacao da pre-admissao) fica visivel a todo autenticado; sem isso o
--     .insert().select("id") do cadastro voltaria vazio e a admissao quebraria;
--   - paciente com internacao fica visivel/gravavel por quem e de algum
--     hospital em que ele tem (ou teve) internacao.
-- INSERT e livre para autenticado (o paciente novo ainda nao tem internacao).
--
-- Limite conhecido: com mais de um hospital, a busca por CPF/CNS nao acha
-- paciente que so teve internacao em outro hospital, e a recepcao pode criar
-- cadastro duplicado. Hoje ha um hospital so. Quando houver o segundo, a busca
-- de duplicidade deve passar por uma funcao security definer que devolva so o id.
--
-- Reversao: drop policy pacientes_mesmo_hospital, pacientes_insert on public.pacientes;
-- alter table public.pacientes disable row level security;
-- drop function public.paciente_do_usuario(uuid, uuid).

create or replace function public.paciente_do_usuario(_paciente_id uuid, _uid uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select not exists (select 1 from internacoes i where i.paciente_id = _paciente_id)
      or exists (
        select 1 from internacoes i
        where i.paciente_id = _paciente_id
          and coalesce(hospital_do_leito(i.leito_id), hospital_do_setor(i.setor_classificacao_id)) is null
      )
      or exists (
        select 1 from internacoes i
        where i.paciente_id = _paciente_id
          and coalesce(hospital_do_leito(i.leito_id), hospital_do_setor(i.setor_classificacao_id))
              in (select hospitais_do_usuario(_uid))
      )
$$;

revoke all on function public.paciente_do_usuario(uuid, uuid) from anon;

alter table public.pacientes enable row level security;

create policy pacientes_mesmo_hospital on public.pacientes for all to authenticated
  using (eh_super_admin(auth.uid()) or paciente_do_usuario(id, auth.uid()))
  with check (eh_super_admin(auth.uid()) or paciente_do_usuario(id, auth.uid()));

-- INSERT: a politica "for all" acima ja cobre (paciente novo nao tem internacao,
-- logo paciente_do_usuario devolve true). Politica explicita para deixar a regra
-- legivel e nao depender desse detalhe.
create policy pacientes_insert on public.pacientes for insert to authenticated
  with check (true);
