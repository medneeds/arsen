-- RLS por papel, lote 5: as tabelas do schema public que ainda estavam sem RLS.
--
-- "Gestor do sistema" = profissional ativo com papel super_admin, admin, dev ou
-- coordenador (quem usa Gestao de Usuarios, Console Dev, allowlist de IP e
-- catalogos). Funcao nova: eh_gestor_sistema(uid).
--
-- Regras:
--   pessoais (o proprio usuario ou o gestor):
--     consentimentos_usuario, solicitacoes_dados_lgpd, solicitacoes_redefinicao_senha
--       -> usuario_id = auth.uid()
--     medicamentos_favoritos -> profissional_id do proprio usuario
--   por hospital:
--     sessoes_recepcao -> hospital_id
--     notas_lembretes  -> hospital do setor (setor nulo = visivel a todos)
--     passagens_plantao -> hospital do autor (autor nulo = visivel a todos)
--   catalogos (leitura para todo autenticado; escrita gestor ou farmacia):
--     catalogo_medicamentos, apresentacoes_medicamento, sinonimos_medicamento,
--     cid10_codes, codigos_referencia
--   configuracao (leitura para todo autenticado; escrita so gestor):
--     profissionais_setores, config_ip_permitido, config_ip_modulo,
--     politicas_retencao_dados, modo_manutencao (este tambem lido pelo anon,
--     que ja tinha SELECT para o aviso de manutencao antes do login)
--   logs (insert livre para autenticado; leitura so gestor):
--     log_acesso_ip, log_limpeza_setor_bloqueado
--   so gestor:
--     jobs_backup, jobs_restauracao, auditoria_backup, contadores,
--     _backup_data_entrada_seed
--
-- Funcoes security definer (track_medication_use) e edge functions com
-- service_role nao sao afetadas.
--
-- Reversao: para cada tabela, drop das politicas criadas aqui + disable row
-- level security; drop function public.eh_gestor_sistema(uuid).

create or replace function public.eh_gestor_sistema(_user_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.profissionais
    where user_id = _user_id and ativo = true
      and papel in ('super_admin','admin','dev','coordenador')
  )
$$;
revoke all on function public.eh_gestor_sistema(uuid) from anon;

-- pessoais por usuario_id
do $$
declare t text;
begin
  foreach t in array array['consentimentos_usuario','solicitacoes_dados_lgpd','solicitacoes_redefinicao_senha'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy %I on public.%I for all to authenticated
      using (usuario_id = auth.uid() or eh_gestor_sistema(auth.uid()))
      with check (usuario_id = auth.uid() or eh_gestor_sistema(auth.uid()))$p$,
      t || '_proprio_ou_gestor', t);
  end loop;
end $$;

alter table public.medicamentos_favoritos enable row level security;
create policy medicamentos_favoritos_proprio_ou_gestor on public.medicamentos_favoritos for all to authenticated
  using (eh_gestor_sistema(auth.uid())
    or profissional_id in (select id from profissionais where user_id = auth.uid()))
  with check (eh_gestor_sistema(auth.uid())
    or profissional_id in (select id from profissionais where user_id = auth.uid()));

-- por hospital
alter table public.sessoes_recepcao enable row level security;
create policy sessoes_recepcao_mesmo_hospital on public.sessoes_recepcao for all to authenticated
  using (eh_super_admin(auth.uid()) or hospital_id is null
    or hospital_id in (select hospitais_do_usuario(auth.uid())))
  with check (eh_super_admin(auth.uid()) or hospital_id is null
    or hospital_id in (select hospitais_do_usuario(auth.uid())));

alter table public.notas_lembretes enable row level security;
create policy notas_lembretes_mesmo_hospital on public.notas_lembretes for all to authenticated
  using (eh_super_admin(auth.uid()) or hospital_do_setor(setor_id) is null
    or hospital_do_setor(setor_id) in (select hospitais_do_usuario(auth.uid())))
  with check (eh_super_admin(auth.uid()) or hospital_do_setor(setor_id) is null
    or hospital_do_setor(setor_id) in (select hospitais_do_usuario(auth.uid())));

alter table public.passagens_plantao enable row level security;
create policy passagens_plantao_mesmo_hospital on public.passagens_plantao for all to authenticated
  using (eh_super_admin(auth.uid()) or criado_por is null or criado_por = auth.uid()
    or exists (select 1 from hospitais_do_usuario(criado_por) h(id)
               where h.id in (select hospitais_do_usuario(auth.uid()))))
  with check (eh_super_admin(auth.uid()) or criado_por is null or criado_por = auth.uid()
    or exists (select 1 from hospitais_do_usuario(criado_por) h(id)
               where h.id in (select hospitais_do_usuario(auth.uid()))));

-- catalogos: leitura livre, escrita gestor ou farmacia
do $$
declare t text;
begin
  foreach t in array array['catalogo_medicamentos','apresentacoes_medicamento','sinonimos_medicamento','cid10_codes','codigos_referencia'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_leitura', t);
    execute format($p$create policy %I on public.%I for all to authenticated
      using (eh_gestor_sistema(auth.uid()) or tem_papel(auth.uid(), 'farmacia'))
      with check (eh_gestor_sistema(auth.uid()) or tem_papel(auth.uid(), 'farmacia'))$p$,
      t || '_escrita', t);
  end loop;
end $$;

-- configuracao: leitura livre, escrita gestor
do $$
declare t text;
begin
  foreach t in array array['profissionais_setores','config_ip_permitido','config_ip_modulo','politicas_retencao_dados','modo_manutencao'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_leitura', t);
    execute format($p$create policy %I on public.%I for all to authenticated
      using (eh_gestor_sistema(auth.uid())) with check (eh_gestor_sistema(auth.uid()))$p$,
      t || '_escrita', t);
  end loop;
end $$;
create policy modo_manutencao_leitura_anon on public.modo_manutencao for select to anon using (true);

-- logs: insert livre, leitura gestor
do $$
declare t text;
begin
  foreach t in array array['log_acesso_ip','log_limpeza_setor_bloqueado'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (true)', t || '_insert', t);
    execute format($p$create policy %I on public.%I for all to authenticated
      using (eh_gestor_sistema(auth.uid())) with check (eh_gestor_sistema(auth.uid()))$p$,
      t || '_gestor', t);
  end loop;
end $$;

-- so gestor
do $$
declare t text;
begin
  foreach t in array array['jobs_backup','jobs_restauracao','auditoria_backup','contadores','_backup_data_entrada_seed'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy %I on public.%I for all to authenticated
      using (eh_gestor_sistema(auth.uid())) with check (eh_gestor_sistema(auth.uid()))$p$,
      t || '_gestor', t);
  end loop;
end $$;
