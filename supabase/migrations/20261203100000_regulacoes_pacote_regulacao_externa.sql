-- C1b/ARS-05 — regulacao externa: vinculo da solicitacao, codigo do pacote
-- REQ-REG, especialidade de destino e linha do tempo do acompanhamento.
-- Aditiva (tabela vazia na aplicacao). APLICADA no banco de teste da staging em
-- 03/12/2026 com aval do Artur e conferida via information_schema.
--
-- Reversivel com:
--   alter table public.regulacoes drop column if exists solicitacao_id,
--     drop column if exists pacote_doc_code, drop column if exists especialidade_destino,
--     drop column if exists acompanhamento;

alter table public.regulacoes
  add column if not exists solicitacao_id uuid references public.solicitacoes_exame(id),
  add column if not exists pacote_doc_code text,
  add column if not exists especialidade_destino text,
  add column if not exists acompanhamento jsonb not null default '[]'::jsonb;

-- Verificacao pos-aplicacao (rodar isolada; espera 4 linhas):
-- select column_name, data_type from information_schema.columns
--  where table_schema = 'public' and table_name = 'regulacoes'
--    and column_name in ('solicitacao_id', 'pacote_doc_code', 'especialidade_destino', 'acompanhamento');
