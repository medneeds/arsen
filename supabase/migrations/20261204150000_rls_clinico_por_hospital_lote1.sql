-- Seguranca, etapa 2 / lote 1 (04/12/2026): RLS por hospital nas tabelas
-- clinicas ancoradas em internacao_id. Hoje elas estao com RLS desligado: todo
-- usuario logado, de qualquer perfil e de qualquer hospital, le e altera tudo.
--
-- 1) hospital_da_internacao ganha o caminho pelo setor de classificacao.
--    Antes so achava o hospital pelo leito (internacoes.leito_id); internacao
--    sem leito (19 ativas no banco de teste) devolvia NULL e ficava invisivel
--    nas 12 tabelas multiprofissionais que ja usam a funcao (aprazamentos,
--    administracoes, balanco, nutricao, fisio...). Corrige isso tambem.
--    Definicao anterior salva antes de aplicar (pg_get_functiondef).
--
-- 2) Liga RLS em 11 tabelas com uma politica unica para authenticated:
--    super_admin ou mesmo hospital da internacao. NAO restringe por papel
--    (o comportamento das telas nao muda dentro do hospital). service_role
--    (edge functions) ignora RLS. anon ja foi revogado (20261204120000).
--
-- Fora deste lote: internacoes, pacientes, pre_admissoes (internacao_id nulo),
-- documentos, receituarios, cadastros e logs - cada um com regra propria.
--
-- Aplicado no banco de teste em 04/12/2026 com aval. Conferido por leitura:
-- RLS ligado e politica criada nas 11; nenhuma internacao sem hospital; um
-- medico do hospital (role authenticated simulada) ve 100% das linhas de
-- altas, SAPS 3, evolucoes, prescricoes e exames; usuario sem hospital ve 0.
--
-- Reversao: ver bloco no fim do arquivo.

begin;

create or replace function public.hospital_da_internacao(_internacao_id uuid)
 returns uuid
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select coalesce(
    (select a.hospital_id
       from internacoes i
       join leitos l  on l.id = i.leito_id
       join setores s on s.id = l.setor_id
       join alas a    on a.id = s.ala_id
      where i.id = _internacao_id),
    (select a.hospital_id
       from internacoes i
       join setores s on s.id = i.setor_classificacao_id
       join alas a    on a.id = s.ala_id
      where i.id = _internacao_id)
  )
$function$;

do $$
declare t text;
begin
  foreach t in array array['altas','avaliacoes_saps3','evolucoes','prescricoes','protocolos_sepse',
    'regulacoes','resultados_cultura','sinais_vitais','solicitacoes_exame','solicitacoes_leito','transferencias']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy %I on public.%I for all to authenticated
      using (public.eh_super_admin(auth.uid()) or public.hospital_da_internacao(internacao_id) in (select public.hospitais_do_usuario(auth.uid())))
      with check (public.eh_super_admin(auth.uid()) or public.hospital_da_internacao(internacao_id) in (select public.hospitais_do_usuario(auth.uid())))$p$,
      t || '_mesmo_hospital', t);
  end loop;
end $$;

commit;

-- Reversao:
-- begin;
-- do $$ declare t text; begin foreach t in array array['altas','avaliacoes_saps3','evolucoes','prescricoes',
--   'protocolos_sepse','regulacoes','resultados_cultura','sinais_vitais','solicitacoes_exame','solicitacoes_leito','transferencias']
--   loop execute format('drop policy %I on public.%I', t || '_mesmo_hospital', t);
--        execute format('alter table public.%I disable row level security', t); end loop; end $$;
-- (recriar hospital_da_internacao pela definicao anterior: so o caminho pelo leito)
-- commit;
