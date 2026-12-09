-- C3 / ARS-07 (capitulo multiprofissional, fase Nutricao): avaliacao e
-- monitoramento em terapia nutricional.
--
-- avaliacoes_nutricionais: triagem NRS-2002, antropometria, exame fisico,
--   necessidades (GET, proteina), diagnostico e conduta. Cada avaliacao ou
--   reavaliacao e uma linha nova; registrada nao muda (erro = anular com motivo
--   e registrar de novo). So nutricionista registra.
-- monitoramentos_nutricionais: um por internacao por dia do balanco (07h-07h,
--   data = dia do inicio). Volume infundido vem dos lancamentos de dieta enteral
--   do balanco hidrico (mesmo numero do ENF-BH), gravado no momento da
--   confirmacao. Rascunho editavel; confirmado ("Confirmar dia e assinar") trava.
--   So nutricionista registra.
-- Autoria e nome preenchidos pelo banco. Aditiva: nao toca tabela existente.
--
-- Reversivel com:
--   drop table if exists public.monitoramentos_nutricionais;
--   drop table if exists public.avaliacoes_nutricionais;
--   drop function if exists public.nut_ava_guarda();
--   drop function if exists public.nut_mon_guarda();

create table if not exists public.avaliacoes_nutricionais (
  id uuid primary key default gen_random_uuid(),
  internacao_id uuid not null references public.internacoes(id),
  data_hora timestamptz not null,
  tipo text not null default 'avaliacao' check (tipo in ('avaliacao', 'reavaliacao')),
  nrs2002 jsonb,
  nrs_escore integer check (nrs_escore between 0 and 7),
  nivel_assistencia text check (nivel_assistencia in ('primario', 'secundario', 'terciario')),
  proxima_reavaliacao date,
  antropometria jsonb,
  exame_fisico jsonb,
  peso_usado_kg numeric(5,1),
  meta_kcal_kg numeric(4,1),
  meta_ptn_g_kg numeric(3,1),
  get_kcal integer,
  meta_kcal integer,
  meta_ptn_g integer,
  via text,
  dieta_prescrita text,
  diagnostico_nutricional text,
  conduta text,
  status text not null default 'registrado' check (status in ('registrado')),
  registrado_por uuid not null default public.profissional_do_usuario(auth.uid()) references public.profissionais(id),
  registrado_por_nome text,
  doc_code text,
  anulado_em timestamptz,
  anulado_por uuid references public.profissionais(id),
  motivo_anulacao text,
  criado_em timestamptz not null default now(),
  constraint nut_ava_anulacao_com_motivo check (anulado_em is null or (anulado_por is not null and coalesce(btrim(motivo_anulacao), '') <> ''))
);
create index if not exists nut_ava_internacao_idx on public.avaliacoes_nutricionais (internacao_id, data_hora desc);

create or replace function public.nut_ava_guarda()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.data_hora > now() + interval '10 minutes' then
      raise exception 'Avaliação não pode ter horário no futuro';
    end if;
    new.registrado_por_nome := public.nome_profissional(new.registrado_por);
    return new;
  end if;
  if old.anulado_em is not null then raise exception 'Avaliação anulada não pode ser alterada'; end if;
  if (to_jsonb(new) - array['anulado_em','anulado_por','motivo_anulacao'])
     is distinct from (to_jsonb(old) - array['anulado_em','anulado_por','motivo_anulacao']) then
    raise exception 'Avaliação registrada não é editável: anule e registre de novo';
  end if;
  if new.anulado_em is not null then
    new.anulado_por := public.profissional_do_usuario(auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists nut_ava_guarda on public.avaliacoes_nutricionais;
create trigger nut_ava_guarda before insert or update on public.avaliacoes_nutricionais
  for each row execute function public.nut_ava_guarda();

create table if not exists public.monitoramentos_nutricionais (
  id uuid primary key default gen_random_uuid(),
  internacao_id uuid not null references public.internacoes(id),
  data date not null,
  dieta jsonb,
  tgi jsonb,
  glicemias jsonb,
  pausas jsonb,
  volume_infundido_ml numeric(7,1),
  kcal_ofertada integer,
  ptn_ofertada_g integer,
  meta_kcal integer,
  meta_ptn_g integer,
  adequacao_pct integer,
  adequacao_ptn_pct integer,
  conduta text,
  status text not null default 'rascunho' check (status in ('rascunho', 'confirmado')),
  registrado_por uuid not null default public.profissional_do_usuario(auth.uid()) references public.profissionais(id),
  registrado_por_nome text,
  confirmado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (internacao_id, data)
);

create or replace function public.nut_mon_guarda()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'confirmado' then raise exception 'Monitoramento confirmado não pode ser alterado'; end if;
    if new.internacao_id is distinct from old.internacao_id or new.data is distinct from old.data then
      raise exception 'Monitoramento: paciente e data não mudam';
    end if;
    new.registrado_por := public.profissional_do_usuario(auth.uid());
    new.criado_em := old.criado_em;
    new.atualizado_em := now();
  end if;
  if new.data > (now() at time zone 'America/Fortaleza')::date then
    raise exception 'Monitoramento não pode ser de data futura';
  end if;
  if new.status = 'confirmado' then
    new.confirmado_em := now();
  else
    new.confirmado_em := null;
  end if;
  new.registrado_por_nome := public.nome_profissional(new.registrado_por);
  return new;
end $$;
drop trigger if exists nut_mon_guarda on public.monitoramentos_nutricionais;
create trigger nut_mon_guarda before insert or update on public.monitoramentos_nutricionais
  for each row execute function public.nut_mon_guarda();

alter table public.avaliacoes_nutricionais enable row level security;
alter table public.monitoramentos_nutricionais enable row level security;

drop policy if exists nut_ava_select on public.avaliacoes_nutricionais;
create policy nut_ava_select on public.avaliacoes_nutricionais for select to authenticated
  using (public.eh_super_admin(auth.uid())
         or public.hospital_da_internacao(internacao_id) in (select public.hospitais_do_usuario(auth.uid())));
drop policy if exists nut_ava_insert on public.avaliacoes_nutricionais;
create policy nut_ava_insert on public.avaliacoes_nutricionais for insert to authenticated
  with check (
    public.hospital_da_internacao(internacao_id) in (select public.hospitais_do_usuario(auth.uid()))
    and public.tem_papel(auth.uid(), 'nutricionista')
    and registrado_por = public.profissional_do_usuario(auth.uid())
    and anulado_em is null
  );
drop policy if exists nut_ava_update on public.avaliacoes_nutricionais;
create policy nut_ava_update on public.avaliacoes_nutricionais for update to authenticated
  using (public.hospital_da_internacao(internacao_id) in (select public.hospitais_do_usuario(auth.uid()))
         and public.tem_papel(auth.uid(), 'nutricionista'))
  with check (public.tem_papel(auth.uid(), 'nutricionista'));

drop policy if exists nut_mon_select on public.monitoramentos_nutricionais;
create policy nut_mon_select on public.monitoramentos_nutricionais for select to authenticated
  using (public.eh_super_admin(auth.uid())
         or public.hospital_da_internacao(internacao_id) in (select public.hospitais_do_usuario(auth.uid())));
drop policy if exists nut_mon_insert on public.monitoramentos_nutricionais;
create policy nut_mon_insert on public.monitoramentos_nutricionais for insert to authenticated
  with check (
    public.hospital_da_internacao(internacao_id) in (select public.hospitais_do_usuario(auth.uid()))
    and public.tem_papel(auth.uid(), 'nutricionista')
  );
drop policy if exists nut_mon_update on public.monitoramentos_nutricionais;
create policy nut_mon_update on public.monitoramentos_nutricionais for update to authenticated
  using (public.hospital_da_internacao(internacao_id) in (select public.hospitais_do_usuario(auth.uid()))
         and public.tem_papel(auth.uid(), 'nutricionista'))
  with check (public.tem_papel(auth.uid(), 'nutricionista'));

-- Sem delete: nada se apaga.

-- Verificacao (rodar depois de aplicar):
-- select table_name, count(*) from information_schema.columns
--  where table_name in ('avaliacoes_nutricionais','monitoramentos_nutricionais') group by 1;
-- select tablename, policyname, cmd from pg_policies
--  where tablename in ('avaliacoes_nutricionais','monitoramentos_nutricionais') order by 1,2;
