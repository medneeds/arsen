-- Etapa 4e (com banco): prescricao de enfermagem aprazada e checada como os
-- demais itens. O enfermeiro prescreve cuidados (diagnostico de enfermagem,
-- cuidado, frequencia); o item entra no MESMO aprazamento/checagem da
-- prescricao medica, ancorado na internacao.
--
-- aprazamentos e administracoes passam a aceitar a origem "prescricao de
-- enfermagem": prescricao_id fica opcional e exatamente UMA das duas origens
-- e obrigatoria (check). Linhas existentes ja tem prescricao_id: o check vale
-- para elas sem migracao de dados.
--
-- As guardas apz_guarda e adm_guarda foram copiadas da definicao ATUAL do banco
-- (pg_get_functiondef em 03/12/2026) e so ganham o ramo da nova origem.
--
-- Reversao: ver bloco no fim do arquivo.

begin;

create table public.prescricoes_enfermagem (
  id uuid primary key default gen_random_uuid(),
  internacao_id uuid not null references public.internacoes(id),
  diagnostico text,
  cuidado text not null check (btrim(cuidado) <> ''),
  frequencia text not null check (frequencia in
    ('1/1h','2/2h','3/3h','4/4h','6/6h','8/8h','12/12h','1x/dia','2x/dia','3x/dia','Agora','Contínuo','S/N')),
  observacao text,
  origem text not null default 'manual' check (origem in ('manual','protocolo')),
  prescrito_por uuid not null references public.profissionais(id),
  prescrito_por_nome text,
  criado_em timestamptz not null default now(),
  suspenso_em timestamptz,
  suspenso_por uuid references public.profissionais(id),
  suspenso_por_nome text,
  motivo_suspensao text,
  constraint penf_suspensao_com_motivo check (suspenso_em is null or (suspenso_por is not null and coalesce(btrim(motivo_suspensao), '') <> ''))
);
create index prescricoes_enfermagem_ativas_idx on public.prescricoes_enfermagem (internacao_id) where suspenso_em is null;

alter table public.prescricoes_enfermagem enable row level security;
create policy penf_select on public.prescricoes_enfermagem for select
  using (eh_super_admin(auth.uid()) or hospital_da_internacao(internacao_id) in (select hospitais_do_usuario(auth.uid())));
create policy penf_insert on public.prescricoes_enfermagem for insert
  with check (hospital_da_internacao(internacao_id) in (select hospitais_do_usuario(auth.uid()))
    and tem_papel(auth.uid(), 'enfermeiro'::papel_profissional)
    and prescrito_por = profissional_do_usuario(auth.uid())
    and suspenso_em is null);
create policy penf_update on public.prescricoes_enfermagem for update
  using (hospital_da_internacao(internacao_id) in (select hospitais_do_usuario(auth.uid()))
    and tem_papel(auth.uid(), 'enfermeiro'::papel_profissional));

-- Conteudo imutavel: so a suspensao (uma vez, com motivo) altera a linha.
create or replace function public.penf_guarda()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from internacoes i where i.id = new.internacao_id and i.status <> 'ativa') then
      raise exception 'Internação encerrada: não aceita nova prescrição de enfermagem';
    end if;
    new.prescrito_por_nome := public.nome_profissional(new.prescrito_por);
    new.criado_em := now();
    return new;
  end if;
  if old.suspenso_em is not null then
    raise exception 'Cuidado suspenso não pode ser alterado';
  end if;
  if (to_jsonb(new) - array['suspenso_em','suspenso_por','suspenso_por_nome','motivo_suspensao'])
     is distinct from (to_jsonb(old) - array['suspenso_em','suspenso_por','suspenso_por_nome','motivo_suspensao']) then
    raise exception 'Prescrição de enfermagem não é editável: suspenda e prescreva de novo';
  end if;
  if new.suspenso_em is not null then
    new.suspenso_em := now();
    new.suspenso_por := public.profissional_do_usuario(auth.uid());
    new.suspenso_por_nome := public.nome_profissional(new.suspenso_por);
  end if;
  return new;
end $function$;
create trigger penf_guarda before insert or update on public.prescricoes_enfermagem
  for each row execute function public.penf_guarda();

alter publication supabase_realtime add table public.prescricoes_enfermagem;

-- Origem do horario e da checagem: prescricao medica OU de enfermagem.
alter table public.aprazamentos alter column prescricao_id drop not null;
alter table public.aprazamentos add column prescricao_enfermagem_id uuid references public.prescricoes_enfermagem(id);
alter table public.aprazamentos add constraint apz_uma_origem check (num_nonnulls(prescricao_id, prescricao_enfermagem_id) = 1);

alter table public.administracoes alter column prescricao_id drop not null;
alter table public.administracoes add column prescricao_enfermagem_id uuid references public.prescricoes_enfermagem(id);
alter table public.administracoes add constraint adm_uma_origem check (num_nonnulls(prescricao_id, prescricao_enfermagem_id) = 1);

create or replace function public.apz_guarda()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if tg_op = 'INSERT' then
    new.aprazado_por_nome := public.nome_profissional(new.aprazado_por);
    if new.prescricao_enfermagem_id is not null then
      if not exists (select 1 from prescricoes_enfermagem e where e.id = new.prescricao_enfermagem_id
                     and e.internacao_id = new.internacao_id and e.suspenso_em is null) then
        raise exception 'Prescrição de enfermagem não pertence a esta internação ou está suspensa';
      end if;
    elsif not exists (select 1 from prescricoes p where p.id = new.prescricao_id and p.internacao_id = new.internacao_id) then
      raise exception 'Prescrição não pertence a esta internação';
    end if;
    return new;
  end if;
  if old.cancelado_em is not null then
    raise exception 'Horário cancelado não pode ser alterado';
  end if;
  if new.internacao_id is distinct from old.internacao_id or new.prescricao_id is distinct from old.prescricao_id
     or new.prescricao_enfermagem_id is distinct from old.prescricao_enfermagem_id
     or new.item_id is distinct from old.item_id or new.item_nome is distinct from old.item_nome
     or new.item_resumo is distinct from old.item_resumo
     or new.janela_inicio is distinct from old.janela_inicio or new.horario is distinct from old.horario
     or new.modo is distinct from old.modo or new.motivo is distinct from old.motivo or new.mav is distinct from old.mav
     or new.volume_ml is distinct from old.volume_ml or new.bh_categoria is distinct from old.bh_categoria
     or new.aprazado_por is distinct from old.aprazado_por or new.aprazado_em is distinct from old.aprazado_em then
    raise exception 'Aprazamento não é editável: cancele o horário e aprace de novo';
  end if;
  if new.cancelado_em is not null then
    new.cancelado_por := public.profissional_do_usuario(auth.uid());
    new.cancelado_por_nome := public.nome_profissional(new.cancelado_por);
  end if;
  return new;
end $function$;

create or replace function public.adm_guarda()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare a record;
begin
  if tg_op = 'INSERT' then
    if new.realizado_em > now() + interval '10 minutes' then
      raise exception 'Checagem não pode ter horário no futuro';
    end if;
    if new.aprazamento_id is not null then
      select * into a from aprazamentos where id = new.aprazamento_id;
      if a.id is null or a.internacao_id <> new.internacao_id then
        raise exception 'Horário aprazado não pertence a esta internação';
      end if;
      if a.cancelado_em is not null then
        raise exception 'Horário cancelado não pode ser checado';
      end if;
      new.mav := new.mav or a.mav;
    elsif new.prescricao_enfermagem_id is not null then
      if not exists (select 1 from prescricoes_enfermagem e where e.id = new.prescricao_enfermagem_id
                     and e.internacao_id = new.internacao_id) then
        raise exception 'Prescrição de enfermagem não pertence a esta internação';
      end if;
    end if;
    new.registrado_por_nome := public.nome_profissional(new.registrado_por);
    new.dupla_checagem_por := null; new.dupla_checagem_por_nome := null; new.dupla_checagem_em := null;
    return new;
  end if;
  -- UPDATE: so dupla checagem (uma vez, outro profissional) ou anulacao.
  if old.anulado_em is not null then
    raise exception 'Checagem anulada não pode ser alterada';
  end if;
  if new.internacao_id is distinct from old.internacao_id or new.aprazamento_id is distinct from old.aprazamento_id
     or new.prescricao_id is distinct from old.prescricao_id or new.prescricao_enfermagem_id is distinct from old.prescricao_enfermagem_id
     or new.item_id is distinct from old.item_id
     or new.item_nome is distinct from old.item_nome or new.status is distinct from old.status
     or new.realizado_em is distinct from old.realizado_em or new.motivo is distinct from old.motivo
     or new.volume_ml is distinct from old.volume_ml or new.bh_categoria is distinct from old.bh_categoria
     or new.mav is distinct from old.mav or new.registrado_por is distinct from old.registrado_por
     or new.criado_em is distinct from old.criado_em then
    raise exception 'Checagem não é editável: anule e registre de novo';
  end if;
  if new.dupla_checagem_em is not null and old.dupla_checagem_em is null then
    if not old.mav then raise exception 'Dupla checagem só se aplica a medicamento de alta vigilância'; end if;
    if old.status <> 'realizado' then raise exception 'Dupla checagem só em dose realizada'; end if;
    new.dupla_checagem_por := public.profissional_do_usuario(auth.uid());
    if new.dupla_checagem_por is null or new.dupla_checagem_por = old.registrado_por then
      raise exception 'A dupla checagem deve ser feita por outro profissional';
    end if;
    new.dupla_checagem_por_nome := public.nome_profissional(new.dupla_checagem_por);
    new.dupla_checagem_em := now();
  elsif new.dupla_checagem_em is distinct from old.dupla_checagem_em
        or new.dupla_checagem_por is distinct from old.dupla_checagem_por then
    raise exception 'Dupla checagem já registrada';
  else
    new.dupla_checagem_por := old.dupla_checagem_por;
    new.dupla_checagem_por_nome := old.dupla_checagem_por_nome;
  end if;
  if new.anulado_em is not null then
    new.anulado_por := public.profissional_do_usuario(auth.uid());
  end if;
  return new;
end $function$;

commit;

-- Reversao (so se nenhuma linha usar a nova origem):
-- begin;
-- (recriar apz_guarda e adm_guarda pela versao anterior: migration 4b / pg_get_functiondef salvo)
-- alter table administracoes drop constraint adm_uma_origem, drop column prescricao_enfermagem_id, alter column prescricao_id set not null;
-- alter table aprazamentos drop constraint apz_uma_origem, drop column prescricao_enfermagem_id, alter column prescricao_id set not null;
-- alter publication supabase_realtime drop table prescricoes_enfermagem;
-- drop table prescricoes_enfermagem; drop function penf_guarda();
-- commit;
