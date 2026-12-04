-- RLS por hospital, lote 4: tabelas clinicas filhas.
-- validacoes_prescricao e dispensacoes herdam o acesso da prescricao;
-- respostas_visita e metas_secao_visita herdam o da sessao de visita (round).
--
-- A politica so exige que a linha-mae seja visivel ao usuario. Como prescricoes
-- (lote 1) e sessoes_visita (lote 2) ja tem RLS por hospital, o exists abaixo
-- roda sob a mesma regra, sem funcao nova. Linha sem mae (id nulo) fica visivel,
-- como nos lotes anteriores.
--
-- Fora deste lote: passagens_plantao (sem ancora de hospital; so criado_por),
-- tabelas pessoais (consentimentos, LGPD, redefinicao de senha, favoritos,
-- notas), configuracao e backup, e catalogos. Pedem regra por papel.
--
-- Reversao: para cada tabela, drop policy <t>_mesmo_hospital +
-- disable row level security.

alter table public.validacoes_prescricao enable row level security;
create policy validacoes_prescricao_mesmo_hospital on public.validacoes_prescricao for all to authenticated
  using (eh_super_admin(auth.uid()) or prescricao_id is null
    or exists (select 1 from prescricoes p where p.id = prescricao_id))
  with check (eh_super_admin(auth.uid()) or prescricao_id is null
    or exists (select 1 from prescricoes p where p.id = prescricao_id));

alter table public.dispensacoes enable row level security;
create policy dispensacoes_mesmo_hospital on public.dispensacoes for all to authenticated
  using (eh_super_admin(auth.uid()) or prescricao_id is null
    or exists (select 1 from prescricoes p where p.id = prescricao_id))
  with check (eh_super_admin(auth.uid()) or prescricao_id is null
    or exists (select 1 from prescricoes p where p.id = prescricao_id));

alter table public.respostas_visita enable row level security;
create policy respostas_visita_mesmo_hospital on public.respostas_visita for all to authenticated
  using (eh_super_admin(auth.uid()) or sessao_id is null
    or exists (select 1 from sessoes_visita s where s.id = sessao_id))
  with check (eh_super_admin(auth.uid()) or sessao_id is null
    or exists (select 1 from sessoes_visita s where s.id = sessao_id));

alter table public.metas_secao_visita enable row level security;
create policy metas_secao_visita_mesmo_hospital on public.metas_secao_visita for all to authenticated
  using (eh_super_admin(auth.uid()) or sessao_id is null
    or exists (select 1 from sessoes_visita s where s.id = sessao_id))
  with check (eh_super_admin(auth.uid()) or sessao_id is null
    or exists (select 1 from sessoes_visita s where s.id = sessao_id));
