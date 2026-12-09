-- C4 / ARS-08 (capitulo multiprofissional, fase Fisioterapia): evolucao de
-- fisioterapia por turno (mapa do turno + procedimento SIGTAP) e checklist do
-- bundle PAV por turno.
--
-- evolucoes_fisioterapia: uma linha por atendimento. Registrada nao muda
--   (erro = anular com motivo e registrar de novo). So fisioterapeuta registra.
--   Dispositivos e dias de VM nao sao gravados aqui como fonte: vem da evolucao
--   medica (soap.devices); o snapshot do turno fica em ventilacao jsonb.
-- bundle_pav_registros: um por internacao, dia e turno (M/T/N). Editavel ate
--   o dia seguinte; fisioterapeuta e enfermeiro registram.
-- Autoria e nome preenchidos pelo banco. Aditiva: nao toca tabela existente.
--
-- Reversivel com:
--   drop table if exists public.bundle_pav_registros;
--   drop table if exists public.evolucoes_fisioterapia;
--   drop function if exists public.fis_evo_guarda();
--   drop function if exists public.fis_pav_guarda();

create table if not exists public.evolucoes_fisioterapia (
  id uuid primary key default gen_random_uuid(),
  internacao_id uuid not null references public.internacoes(id),
  data_hora timestamptz not null,
  turno text not null check (turno in ('M', 'T', 'N')),
  avaliacao jsonb,
  ventilacao jsonb,
  condutas jsonb,
  procedimentos_sigtap text[] not null default '{}',
  texto_gerado text,
  status text not null default 'registrado' check (status in ('registrado')),
  registrado_por uuid not null default public.profissional_do_usuario(auth.uid()) references public.profissionais(id),
  registrado_por_nome text,
  doc_code text,
  anulado_em timestamptz,
  anulado_por uuid references public.profissionais(id),
  motivo_anulacao text,
  criado_em timestamptz not null default now(),
  constraint fis_evo_anulacao_com_motivo check (anulado_em is null or (anulado_por is not null and coalesce(btrim(motivo_anulacao), '') <> ''))
);
create index if not exists fis_evo_internacao_idx on public.evolucoes_fisioterapia (internacao_id, data_hora desc);

create or replace function public.fis_evo_guarda()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.data_hora > now() + interval '10 minutes' then
      raise exception 'Evolução não pode ter horário no futuro';
    end if;
    new.registrado_por_nome := public.nome_profissional(new.registrado_por);
    return new;
  end if;
  if old.anulado_em is not null then raise exception 'Evolução anulada não pode ser alterada'; end if;
  if (to_jsonb(new) - array['anulado_em','anulado_por','motivo_anulacao'])
     is distinct from (to_jsonb(old) - array['anulado_em','anulado_por','motivo_anulacao']) then
    raise exception 'Evolução registrada não é editável: anule e registre de novo';
  end if;
  if new.anulado_em is not null then
    new.anulado_por := public.profissional_do_usuario(auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists fis_evo_guarda on public.evolucoes_fisioterapia;
create trigger fis_evo_guarda before insert or update on public.evolucoes_fisioterapia
  for each row execute function public.fis_evo_guarda();

create table if not exists public.bundle_pav_registros (
  id uuid primary key default gen_random_uuid(),
  internacao_id uuid not null references public.internacoes(id),
  data date not null,
  turno text not null check (turno in ('M', 'T', 'N')),
  itens jsonb not null,
  conforme integer not null default 0,
  total integer not null default 0,
  registrado_por uuid not null default public.profissional_do_usuario(auth.uid()) references public.profissionais(id),
  registrado_por_nome text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (internacao_id, data, turno)
);

create or replace function public.fis_pav_guarda()
returns trigger language plpgsql security definer set search_path = public as $$
declare hoje date := (now() at time zone 'America/Fortaleza')::date;
begin
  if new.data > hoje then raise exception 'Bundle PAV não pode ser de data futura'; end if;
  if tg_op = 'UPDATE' then
    if new.internacao_id is distinct from old.internacao_id or new.data is distinct from old.data or new.turno is distinct from old.turno then
      raise exception 'Bundle PAV: paciente, data e turno não mudam';
    end if;
    if old.data < hoje - 1 then raise exception 'Bundle PAV de dias anteriores não pode ser alterado'; end if;
    new.registrado_por := public.profissional_do_usuario(auth.uid());
    new.criado_em := old.criado_em;
    new.atualizado_em := now();
  end if;
  new.registrado_por_nome := public.nome_profissional(new.registrado_por);
  return new;
end $$;
drop trigger if exists fis_pav_guarda on public.bundle_pav_registros;
create trigger fis_pav_guarda before insert or update on public.bundle_pav_registros
  for each row execute function public.fis_pav_guarda();

alter table public.evolucoes_fisioterapia enable row level security;
alter table public.bundle_pav_registros enable row level security;

drop policy if exists fis_evo_select on public.evolucoes_fisioterapia;
create policy fis_evo_select on public.evolucoes_fisioterapia for select to authenticated
  using (public.eh_super_admin(auth.uid())
         or public.hospital_da_internacao(internacao_id) in (select public.hospitais_do_usuario(auth.uid())));
drop policy if exists fis_evo_insert on public.evolucoes_fisioterapia;
create policy fis_evo_insert on public.evolucoes_fisioterapia for insert to authenticated
  with check (
    public.hospital_da_internacao(internacao_id) in (select public.hospitais_do_usuario(auth.uid()))
    and public.tem_papel(auth.uid(), 'fisioterapeuta')
    and registrado_por = public.profissional_do_usuario(auth.uid())
    and anulado_em is null
  );
drop policy if exists fis_evo_update on public.evolucoes_fisioterapia;
create policy fis_evo_update on public.evolucoes_fisioterapia for update to authenticated
  using (public.hospital_da_internacao(internacao_id) in (select public.hospitais_do_usuario(auth.uid()))
         and public.tem_papel(auth.uid(), 'fisioterapeuta'))
  with check (public.tem_papel(auth.uid(), 'fisioterapeuta'));

drop policy if exists fis_pav_select on public.bundle_pav_registros;
create policy fis_pav_select on public.bundle_pav_registros for select to authenticated
  using (public.eh_super_admin(auth.uid())
         or public.hospital_da_internacao(internacao_id) in (select public.hospitais_do_usuario(auth.uid())));
drop policy if exists fis_pav_insert on public.bundle_pav_registros;
create policy fis_pav_insert on public.bundle_pav_registros for insert to authenticated
  with check (
    public.hospital_da_internacao(internacao_id) in (select public.hospitais_do_usuario(auth.uid()))
    and (public.tem_papel(auth.uid(), 'fisioterapeuta') or public.tem_papel(auth.uid(), 'enfermeiro'))
  );
drop policy if exists fis_pav_update on public.bundle_pav_registros;
create policy fis_pav_update on public.bundle_pav_registros for update to authenticated
  using (public.hospital_da_internacao(internacao_id) in (select public.hospitais_do_usuario(auth.uid()))
         and (public.tem_papel(auth.uid(), 'fisioterapeuta') or public.tem_papel(auth.uid(), 'enfermeiro')))
  with check (public.tem_papel(auth.uid(), 'fisioterapeuta') or public.tem_papel(auth.uid(), 'enfermeiro'));

-- Sem delete: nada se apaga.

-- Verificacao (rodar depois de aplicar):
-- select table_name, count(*) from information_schema.columns
--  where table_name in ('evolucoes_fisioterapia','bundle_pav_registros') group by 1;
-- select tablename, policyname, cmd from pg_policies
--  where tablename in ('evolucoes_fisioterapia','bundle_pav_registros') order by 1,2;
