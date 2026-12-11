-- REGISTRO do que ja foi aplicado direto no banco da staging em 11/12/2026,
-- com aval da Direcao Clinica. Nao reaplicar sem conferir o estado do banco
-- (git != banco). Conferido apos aplicacao com consultas de leitura.

-- 1) Especialidades do profissional (mantidas so pelo admin do hospital).
create table if not exists public.profissionais_especialidades (
  id uuid primary key default gen_random_uuid(),
  profissional_id uuid not null references public.profissionais(id) on delete cascade,
  hospital_id uuid not null,
  especialidade text not null,
  subespecialidade text,
  rqe text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid()
);
create unique index if not exists profissionais_especialidades_unica
  on public.profissionais_especialidades (profissional_id, especialidade, coalesce(subespecialidade, ''));
alter table public.profissionais_especialidades enable row level security;

create policy prof_esp_select on public.profissionais_especialidades
  for select to authenticated
  using (public.eh_super_admin(auth.uid())
         or hospital_id in (select public.hospitais_do_usuario(auth.uid())));

create policy prof_esp_admin on public.profissionais_especialidades
  for all to authenticated
  using (public.eh_admin_do_hospital(auth.uid(), hospital_id))
  with check (
    public.eh_admin_do_hospital(auth.uid(), hospital_id)
    and exists (select 1 from public.profissionais p
                where p.id = profissionais_especialidades.profissional_id
                  and p.hospital_id = profissionais_especialidades.hospital_id));

grant select, insert, update, delete on public.profissionais_especialidades to authenticated;

-- 2) Diretorio de profissionais do mesmo hospital, sem CPF/telefone/e-mail.
-- A RLS de profissionais so libera a propria linha para medico comum.
create function public.diretorio_profissionais(
  _termo text default null, _papel text default null, _ids uuid[] default null)
returns table (id uuid, nome text, conselho text, numero_conselho text, papel text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nome, p.conselho, p.numero_conselho, p.papel::text
  from profissionais p
  where p.hospital_id in (select hospitais_do_usuario(auth.uid()))
    and (p.ativo or _ids is not null)
    and (_termo is null or p.nome ilike '%' || _termo || '%')
    and (_papel is null or p.papel::text = _papel)
    and (_ids is null or p.id = any(_ids))
  order by p.nome
  limit 200;
$$;
revoke all on function public.diretorio_profissionais(text, text, uuid[]) from public, anon;
grant execute on function public.diretorio_profissionais(text, text, uuid[]) to authenticated;

-- 3) Papel da fonoaudiologia (fila de parecer de Fonoaudiologia).
alter type public.papel_profissional add value if not exists 'fonoaudiologo';
