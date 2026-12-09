-- Desempenho do RLS: filtro por hospital em conjunto, nao linha a linha.
--
-- Causa: as politicas de leitura testavam hospital_da_internacao(internacao_id)
-- para CADA linha. A funcao e SECURITY DEFINER (nao e "inlinada") e faz duas
-- buscas com joins por chamada. Medido em 07/12/2026, como medico:
--   evolucoes  (2.774 linhas): 245 ms -> 3,2 ms
--   prescricoes(2.083 linhas): 211 ms -> 2,5 ms
-- com a MESMA contagem de linhas visiveis nos dois casos (conferido tabela a tabela).
--
-- Correcao: internacoes_do_usuario(uid) devolve, uma vez por consulta, o conjunto
-- de internacoes dos hospitais do usuario (mesma regra de hospital_da_internacao:
-- hospital pelo leito; se nao houver, pelo setor de classificacao). A politica
-- passa a ser "internacao_id in (conjunto)" -> hash, custo O(1) por linha.
-- pacientes: idem com pacientes_do_usuario(uid), mesma regra de paciente_do_usuario
-- (sem internacao, internacao sem ancora, ou internacao no hospital do usuario).
--
-- Escopo: SO a clausula USING (leitura/alvo de update/delete). WITH CHECK fica como
-- esta (escrita e de uma linha; o custo nao importa, e o paciente recem-inserido
-- ainda nao estaria no conjunto). Politicas com ancora mista (documentos_medicos,
-- pre_admissoes, receituarios, guias, sessoes_visita, pacientes_dhd, logs) ficam
-- como estao. hospital_da_internacao e paciente_do_usuario continuam existindo.
--
-- Reversao: blocos comentados no fim do arquivo (USING original de cada politica)
-- e "drop function internacoes_do_usuario, pacientes_do_usuario".

create or replace function public.internacoes_do_usuario(_uid uuid)
returns setof uuid
language sql
stable security definer
set search_path to 'public'
as $$
  select i.id
  from internacoes i
  left join leitos  l  on l.id  = i.leito_id
  left join setores sl on sl.id = l.setor_id
  left join alas    al on al.id = sl.ala_id
  left join setores sc on sc.id = i.setor_classificacao_id
  left join alas    ac on ac.id = sc.ala_id
  where coalesce(al.hospital_id, ac.hospital_id) in (select hospitais_do_usuario(_uid))
$$;

create or replace function public.pacientes_do_usuario(_uid uuid)
returns setof uuid
language sql
stable security definer
set search_path to 'public'
as $$
  -- sem internacao nenhuma
  select p.id from pacientes p
  where not exists (select 1 from internacoes i where i.paciente_id = p.id)
  union
  -- internacao sem ancora (sem leito e sem setor com hospital)
  select i.paciente_id
  from internacoes i
  left join leitos  l  on l.id  = i.leito_id
  left join setores sl on sl.id = l.setor_id
  left join alas    al on al.id = sl.ala_id
  left join setores sc on sc.id = i.setor_classificacao_id
  left join alas    ac on ac.id = sc.ala_id
  where i.paciente_id is not null
    and (coalesce(al.hospital_id, ac.hospital_id) is null
         or coalesce(al.hospital_id, ac.hospital_id) in (select hospitais_do_usuario(_uid)))
$$;

revoke all on function public.internacoes_do_usuario(uuid) from public, anon;
revoke all on function public.pacientes_do_usuario(uuid) from public, anon;
grant execute on function public.internacoes_do_usuario(uuid) to authenticated, service_role;
grant execute on function public.pacientes_do_usuario(uuid) to authenticated, service_role;

alter policy adm_select on public.administracoes
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy adm_update on public.administracoes
  using (((internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario)) AND (tem_papel(uid(), 'tecnico'::papel_profissional) OR tem_papel(uid(), 'enfermeiro'::papel_profissional))));

alter policy altas_mesmo_hospital on public.altas
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy anot_select on public.anotacoes_enfermagem
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy anot_update on public.anotacoes_enfermagem
  using (((internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario)) AND (tem_papel(uid(), 'tecnico'::papel_profissional) OR tem_papel(uid(), 'enfermeiro'::papel_profissional))));

alter policy apz_select on public.aprazamentos
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy apz_update on public.aprazamentos
  using (((internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario)) AND tem_papel(uid(), 'enfermeiro'::papel_profissional)));

alter policy nut_ava_select on public.avaliacoes_nutricionais
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy nut_ava_update on public.avaliacoes_nutricionais
  using (((internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario)) AND tem_papel(uid(), 'nutricionista'::papel_profissional)));

alter policy avaliacoes_saps3_mesmo_hospital on public.avaliacoes_saps3
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy bh_fech_select on public.balanco_hidrico_fechamentos
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy bh_fech_update on public.balanco_hidrico_fechamentos
  using (((internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario)) AND (tem_papel(uid(), 'tecnico'::papel_profissional) OR tem_papel(uid(), 'enfermeiro'::papel_profissional))));

alter policy bh_lanc_select on public.balanco_hidrico_lancamentos
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy bh_lanc_update on public.balanco_hidrico_lancamentos
  using (((internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario)) AND (tem_papel(uid(), 'tecnico'::papel_profissional) OR tem_papel(uid(), 'enfermeiro'::papel_profissional))));

alter policy fis_pav_select on public.bundle_pav_registros
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy fis_pav_update on public.bundle_pav_registros
  using (((internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario)) AND (tem_papel(uid(), 'fisioterapeuta'::papel_profissional) OR tem_papel(uid(), 'enfermeiro'::papel_profissional))));

alter policy fug_select on public.classificacoes_cuidado
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy fug_update on public.classificacoes_cuidado
  using (((internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario)) AND tem_papel(uid(), 'enfermeiro'::papel_profissional)));

alter policy evolucoes_mesmo_hospital on public.evolucoes
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy fis_evo_select on public.evolucoes_fisioterapia
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy fis_evo_update on public.evolucoes_fisioterapia
  using (((internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario)) AND tem_papel(uid(), 'fisioterapeuta'::papel_profissional)));

alter policy nut_mon_select on public.monitoramentos_nutricionais
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy nut_mon_update on public.monitoramentos_nutricionais
  using (((internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario)) AND tem_papel(uid(), 'nutricionista'::papel_profissional)));

alter policy pacientes_mesmo_hospital on public.pacientes
  using ((eh_super_admin(uid()) OR id IN ( SELECT pacientes_do_usuario(uid()) AS pacientes_do_usuario)));

alter policy pl_select on public.plantao_leitos
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy prescricoes_mesmo_hospital on public.prescricoes
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy penf_select on public.prescricoes_enfermagem
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy penf_update on public.prescricoes_enfermagem
  using (((internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario)) AND tem_papel(uid(), 'enfermeiro'::papel_profissional)));

alter policy protocolos_sepse_mesmo_hospital on public.protocolos_sepse
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy regulacoes_mesmo_hospital on public.regulacoes
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy resultados_cultura_mesmo_hospital on public.resultados_cultura
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy sinais_vitais_mesmo_hospital on public.sinais_vitais
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy solicitacoes_exame_mesmo_hospital on public.solicitacoes_exame
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy solicitacoes_leito_mesmo_hospital on public.solicitacoes_leito
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy transferencias_mesmo_hospital on public.transferencias
  using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

-- ===== REVERSAO (USING original) =====
-- alter policy adm_select on public.administracoes
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy adm_update on public.administracoes
--   using (((hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)) AND (tem_papel(uid(), 'tecnico'::papel_profissional) OR tem_papel(uid(), 'enfermeiro'::papel_profissional))));
-- alter policy altas_mesmo_hospital on public.altas
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy anot_select on public.anotacoes_enfermagem
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy anot_update on public.anotacoes_enfermagem
--   using (((hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)) AND (tem_papel(uid(), 'tecnico'::papel_profissional) OR tem_papel(uid(), 'enfermeiro'::papel_profissional))));
-- alter policy apz_select on public.aprazamentos
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy apz_update on public.aprazamentos
--   using (((hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)) AND tem_papel(uid(), 'enfermeiro'::papel_profissional)));
-- alter policy nut_ava_select on public.avaliacoes_nutricionais
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy nut_ava_update on public.avaliacoes_nutricionais
--   using (((hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)) AND tem_papel(uid(), 'nutricionista'::papel_profissional)));
-- alter policy avaliacoes_saps3_mesmo_hospital on public.avaliacoes_saps3
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy bh_fech_select on public.balanco_hidrico_fechamentos
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy bh_fech_update on public.balanco_hidrico_fechamentos
--   using (((hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)) AND (tem_papel(uid(), 'tecnico'::papel_profissional) OR tem_papel(uid(), 'enfermeiro'::papel_profissional))));
-- alter policy bh_lanc_select on public.balanco_hidrico_lancamentos
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy bh_lanc_update on public.balanco_hidrico_lancamentos
--   using (((hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)) AND (tem_papel(uid(), 'tecnico'::papel_profissional) OR tem_papel(uid(), 'enfermeiro'::papel_profissional))));
-- alter policy fis_pav_select on public.bundle_pav_registros
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy fis_pav_update on public.bundle_pav_registros
--   using (((hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)) AND (tem_papel(uid(), 'fisioterapeuta'::papel_profissional) OR tem_papel(uid(), 'enfermeiro'::papel_profissional))));
-- alter policy fug_select on public.classificacoes_cuidado
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy fug_update on public.classificacoes_cuidado
--   using (((hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)) AND tem_papel(uid(), 'enfermeiro'::papel_profissional)));
-- alter policy evolucoes_mesmo_hospital on public.evolucoes
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy fis_evo_select on public.evolucoes_fisioterapia
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy fis_evo_update on public.evolucoes_fisioterapia
--   using (((hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)) AND tem_papel(uid(), 'fisioterapeuta'::papel_profissional)));
-- alter policy nut_mon_select on public.monitoramentos_nutricionais
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy nut_mon_update on public.monitoramentos_nutricionais
--   using (((hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)) AND tem_papel(uid(), 'nutricionista'::papel_profissional)));
-- alter policy pacientes_mesmo_hospital on public.pacientes
--   using ((eh_super_admin(uid()) OR paciente_do_usuario(id, uid())));
-- alter policy pl_select on public.plantao_leitos
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy prescricoes_mesmo_hospital on public.prescricoes
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy penf_select on public.prescricoes_enfermagem
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy penf_update on public.prescricoes_enfermagem
--   using (((hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)) AND tem_papel(uid(), 'enfermeiro'::papel_profissional)));
-- alter policy protocolos_sepse_mesmo_hospital on public.protocolos_sepse
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy regulacoes_mesmo_hospital on public.regulacoes
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy resultados_cultura_mesmo_hospital on public.resultados_cultura
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy sinais_vitais_mesmo_hospital on public.sinais_vitais
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy solicitacoes_exame_mesmo_hospital on public.solicitacoes_exame
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy solicitacoes_leito_mesmo_hospital on public.solicitacoes_leito
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy transferencias_mesmo_hospital on public.transferencias
--   using ((eh_super_admin(uid()) OR (hospital_da_internacao(internacao_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
