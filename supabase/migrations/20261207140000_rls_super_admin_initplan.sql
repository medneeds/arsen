-- Desempenho do RLS: eh_super_admin avaliado uma vez por consulta.
--
-- Causa: nas politicas "eh_super_admin(uid()) OR <filtro>", a funcao (SECURITY
-- DEFINER, nao inlinada) roda para CADA linha. Depois de 20261207120000 ela virou
-- o custo dominante. Medido em 07/12/2026, como medico:
--   evolucoes:   161 ms -> 8,5 ms
--   prescricoes: 108 ms -> 5,5 ms
--
-- Correcao: envolver em subconsulta escalar, "(select eh_super_admin(uid()))".
-- O Postgres a executa uma vez (InitPlan) e reaproveita o resultado. Padrao
-- recomendado pela documentacao do Supabase para RLS. Resultado identico: a
-- expressao nao depende da linha.
--
-- Escopo: so a clausula USING das politicas que contem eh_super_admin(uid()).
-- WITH CHECK inalterado (escrita de uma linha).
--
-- Reversao: blocos comentados no fim do arquivo (USING original).

alter policy "adm_select" on public.administracoes
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "alas_select" on public.alas
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (hospital_id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));

alter policy "altas_mesmo_hospital" on public.altas
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "anot_select" on public.anotacoes_enfermagem
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "apz_select" on public.aprazamentos
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "nut_ava_select" on public.avaliacoes_nutricionais
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "avaliacoes_saps3_mesmo_hospital" on public.avaliacoes_saps3
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "bh_fech_select" on public.balanco_hidrico_fechamentos
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "bh_lanc_select" on public.balanco_hidrico_lancamentos
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "fis_pav_select" on public.bundle_pav_registros
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "fug_select" on public.classificacoes_cuidado
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "dispensacoes_mesmo_hospital" on public.dispensacoes
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (prescricao_id IS NULL) OR (EXISTS ( SELECT 1
   FROM prescricoes p
  WHERE (p.id = dispensacoes.prescricao_id)))));

alter policy "documentos_medicos_mesmo_hospital" on public.documentos_medicos
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));

alter policy "evolucoes_mesmo_hospital" on public.evolucoes
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "fis_evo_select" on public.evolucoes_fisioterapia
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "guias_regulatorias_mesmo_hospital" on public.guias_regulatorias
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));

alter policy "hospitais_delete_super_admin" on public.hospitais
  using (( SELECT eh_super_admin(uid()) AS eh_super_admin));

alter policy "hospitais_select" on public.hospitais
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));

alter policy "identidade_visual_select" on public.identidade_visual_hospital
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (hospital_id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));

alter policy "internacoes_mesmo_hospital" on public.internacoes
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (COALESCE(hospital_do_leito(leito_id), hospital_do_setor(setor_classificacao_id)) IS NULL) OR (COALESCE(hospital_do_leito(leito_id), hospital_do_setor(setor_classificacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));

alter policy "leitos_select" on public.leitos
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (EXISTS ( SELECT 1
   FROM (setores s
     JOIN alas a ON ((a.id = s.ala_id)))
  WHERE ((s.id = leitos.setor_id) AND (a.hospital_id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)))))));

alter policy "logs_auditoria_mesmo_hospital" on public.logs_auditoria
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));

alter policy "metas_secao_visita_mesmo_hospital" on public.metas_secao_visita
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (sessao_id IS NULL) OR (EXISTS ( SELECT 1
   FROM sessoes_visita s
  WHERE (s.id = metas_secao_visita.sessao_id)))));

alter policy "modelos_mesmo_hospital" on public.modelos
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (hospital_id IS NULL) OR (hospital_id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));

alter policy "nut_mon_select" on public.monitoramentos_nutricionais
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "notas_lembretes_mesmo_hospital" on public.notas_lembretes
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (hospital_do_setor(setor_id) IS NULL) OR (hospital_do_setor(setor_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));

alter policy "pacientes_mesmo_hospital" on public.pacientes
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (id IN ( SELECT pacientes_do_usuario(uid()) AS pacientes_do_usuario))));

alter policy "pacientes_dhd_mesmo_hospital" on public.pacientes_dhd
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));

alter policy "passagens_plantao_mesmo_hospital" on public.passagens_plantao
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (criado_por IS NULL) OR (criado_por = uid()) OR (EXISTS ( SELECT 1
   FROM hospitais_do_usuario(passagens_plantao.criado_por) h(id)
  WHERE (h.id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))))));

alter policy "pl_select" on public.plantao_leitos
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "pre_admissoes_mesmo_hospital" on public.pre_admissoes
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (COALESCE(hospital_do_setor(setor_destino_id), hospital_da_internacao(internacao_id)) IS NULL) OR (COALESCE(hospital_do_setor(setor_destino_id), hospital_da_internacao(internacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));

alter policy "prescricoes_mesmo_hospital" on public.prescricoes
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "penf_select" on public.prescricoes_enfermagem
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "profissionais_gerenciar" on public.profissionais
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR ((hospital_id IS NOT NULL) AND eh_admin_do_hospital(uid(), hospital_id))));

alter policy "profissionais_select" on public.profissionais
  using (((user_id = uid()) OR ( SELECT eh_super_admin(uid()) AS eh_super_admin) OR ((hospital_id IS NOT NULL) AND eh_admin_do_hospital(uid(), hospital_id))));

alter policy "profissionais_hospitais_gerenciar" on public.profissionais_hospitais
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR eh_admin_do_hospital(uid(), hospital_id)));

alter policy "protocolos_sepse_mesmo_hospital" on public.protocolos_sepse
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "receituarios_mesmo_hospital" on public.receituarios
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));

alter policy "regulacoes_mesmo_hospital" on public.regulacoes
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "respostas_visita_mesmo_hospital" on public.respostas_visita
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (sessao_id IS NULL) OR (EXISTS ( SELECT 1
   FROM sessoes_visita s
  WHERE (s.id = respostas_visita.sessao_id)))));

alter policy "resultados_cultura_mesmo_hospital" on public.resultados_cultura
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "sessoes_recepcao_mesmo_hospital" on public.sessoes_recepcao
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (hospital_id IS NULL) OR (hospital_id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));

alter policy "sessoes_visita_mesmo_hospital" on public.sessoes_visita
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));

alter policy "setores_select" on public.setores
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (EXISTS ( SELECT 1
   FROM alas a
  WHERE ((a.id = setores.ala_id) AND (a.hospital_id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)))))));

alter policy "sinais_vitais_mesmo_hospital" on public.sinais_vitais
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "solicitacoes_exame_mesmo_hospital" on public.solicitacoes_exame
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "super_admin apaga implantacao" on public.solicitacoes_implantacao
  using (( SELECT eh_super_admin(uid()) AS eh_super_admin));

alter policy "super_admin edita implantacao" on public.solicitacoes_implantacao
  using (( SELECT eh_super_admin(uid()) AS eh_super_admin));

alter policy "super_admin le implantacao" on public.solicitacoes_implantacao
  using (( SELECT eh_super_admin(uid()) AS eh_super_admin));

alter policy "solicitacoes_leito_mesmo_hospital" on public.solicitacoes_leito
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "pre_cadastro_avaliar" on public.solicitacoes_pre_cadastro
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR ((hospital_id IS NOT NULL) AND eh_admin_do_hospital(uid(), hospital_id))));

alter policy "pre_cadastro_select" on public.solicitacoes_pre_cadastro
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR ((hospital_id IS NOT NULL) AND eh_admin_do_hospital(uid(), hospital_id))));

alter policy "transferencias_mesmo_hospital" on public.transferencias
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));

alter policy "validacoes_prescricao_mesmo_hospital" on public.validacoes_prescricao
  using ((( SELECT eh_super_admin(uid()) AS eh_super_admin) OR (prescricao_id IS NULL) OR (EXISTS ( SELECT 1
   FROM prescricoes p
  WHERE (p.id = validacoes_prescricao.prescricao_id)))));

-- ===== REVERSAO (USING original) =====
-- alter policy "adm_select" on public.administracoes
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "alas_select" on public.alas
--   using ((eh_super_admin(uid()) OR (hospital_id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy "altas_mesmo_hospital" on public.altas
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "anot_select" on public.anotacoes_enfermagem
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "apz_select" on public.aprazamentos
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "nut_ava_select" on public.avaliacoes_nutricionais
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "avaliacoes_saps3_mesmo_hospital" on public.avaliacoes_saps3
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "bh_fech_select" on public.balanco_hidrico_fechamentos
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "bh_lanc_select" on public.balanco_hidrico_lancamentos
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "fis_pav_select" on public.bundle_pav_registros
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "fug_select" on public.classificacoes_cuidado
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "dispensacoes_mesmo_hospital" on public.dispensacoes
--   using ((eh_super_admin(uid()) OR (prescricao_id IS NULL) OR (EXISTS ( SELECT 1
--      FROM prescricoes p
--     WHERE (p.id = dispensacoes.prescricao_id)))));
-- alter policy "documentos_medicos_mesmo_hospital" on public.documentos_medicos
--   using ((eh_super_admin(uid()) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy "evolucoes_mesmo_hospital" on public.evolucoes
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "fis_evo_select" on public.evolucoes_fisioterapia
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "guias_regulatorias_mesmo_hospital" on public.guias_regulatorias
--   using ((eh_super_admin(uid()) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy "hospitais_delete_super_admin" on public.hospitais
--   using (eh_super_admin(uid()));
-- alter policy "hospitais_select" on public.hospitais
--   using ((eh_super_admin(uid()) OR (id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy "identidade_visual_select" on public.identidade_visual_hospital
--   using ((eh_super_admin(uid()) OR (hospital_id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy "internacoes_mesmo_hospital" on public.internacoes
--   using ((eh_super_admin(uid()) OR (COALESCE(hospital_do_leito(leito_id), hospital_do_setor(setor_classificacao_id)) IS NULL) OR (COALESCE(hospital_do_leito(leito_id), hospital_do_setor(setor_classificacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy "leitos_select" on public.leitos
--   using ((eh_super_admin(uid()) OR (EXISTS ( SELECT 1
--      FROM (setores s
--        JOIN alas a ON ((a.id = s.ala_id)))
--     WHERE ((s.id = leitos.setor_id) AND (a.hospital_id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)))))));
-- alter policy "logs_auditoria_mesmo_hospital" on public.logs_auditoria
--   using ((eh_super_admin(uid()) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy "metas_secao_visita_mesmo_hospital" on public.metas_secao_visita
--   using ((eh_super_admin(uid()) OR (sessao_id IS NULL) OR (EXISTS ( SELECT 1
--      FROM sessoes_visita s
--     WHERE (s.id = metas_secao_visita.sessao_id)))));
-- alter policy "modelos_mesmo_hospital" on public.modelos
--   using ((eh_super_admin(uid()) OR (hospital_id IS NULL) OR (hospital_id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy "nut_mon_select" on public.monitoramentos_nutricionais
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "notas_lembretes_mesmo_hospital" on public.notas_lembretes
--   using ((eh_super_admin(uid()) OR (hospital_do_setor(setor_id) IS NULL) OR (hospital_do_setor(setor_id) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy "pacientes_mesmo_hospital" on public.pacientes
--   using ((eh_super_admin(uid()) OR (id IN ( SELECT pacientes_do_usuario(uid()) AS pacientes_do_usuario))));
-- alter policy "pacientes_dhd_mesmo_hospital" on public.pacientes_dhd
--   using ((eh_super_admin(uid()) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy "passagens_plantao_mesmo_hospital" on public.passagens_plantao
--   using ((eh_super_admin(uid()) OR (criado_por IS NULL) OR (criado_por = uid()) OR (EXISTS ( SELECT 1
--      FROM hospitais_do_usuario(passagens_plantao.criado_por) h(id)
--     WHERE (h.id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))))));
-- alter policy "pl_select" on public.plantao_leitos
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "pre_admissoes_mesmo_hospital" on public.pre_admissoes
--   using ((eh_super_admin(uid()) OR (COALESCE(hospital_do_setor(setor_destino_id), hospital_da_internacao(internacao_id)) IS NULL) OR (COALESCE(hospital_do_setor(setor_destino_id), hospital_da_internacao(internacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy "prescricoes_mesmo_hospital" on public.prescricoes
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "penf_select" on public.prescricoes_enfermagem
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "profissionais_gerenciar" on public.profissionais
--   using ((eh_super_admin(uid()) OR ((hospital_id IS NOT NULL) AND eh_admin_do_hospital(uid(), hospital_id))));
-- alter policy "profissionais_select" on public.profissionais
--   using (((user_id = uid()) OR eh_super_admin(uid()) OR ((hospital_id IS NOT NULL) AND eh_admin_do_hospital(uid(), hospital_id))));
-- alter policy "profissionais_hospitais_gerenciar" on public.profissionais_hospitais
--   using ((eh_super_admin(uid()) OR eh_admin_do_hospital(uid(), hospital_id)));
-- alter policy "protocolos_sepse_mesmo_hospital" on public.protocolos_sepse
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "receituarios_mesmo_hospital" on public.receituarios
--   using ((eh_super_admin(uid()) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy "regulacoes_mesmo_hospital" on public.regulacoes
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "respostas_visita_mesmo_hospital" on public.respostas_visita
--   using ((eh_super_admin(uid()) OR (sessao_id IS NULL) OR (EXISTS ( SELECT 1
--      FROM sessoes_visita s
--     WHERE (s.id = respostas_visita.sessao_id)))));
-- alter policy "resultados_cultura_mesmo_hospital" on public.resultados_cultura
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "sessoes_recepcao_mesmo_hospital" on public.sessoes_recepcao
--   using ((eh_super_admin(uid()) OR (hospital_id IS NULL) OR (hospital_id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy "sessoes_visita_mesmo_hospital" on public.sessoes_visita
--   using ((eh_super_admin(uid()) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL) OR (COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario))));
-- alter policy "setores_select" on public.setores
--   using ((eh_super_admin(uid()) OR (EXISTS ( SELECT 1
--      FROM alas a
--     WHERE ((a.id = setores.ala_id) AND (a.hospital_id IN ( SELECT hospitais_do_usuario(uid()) AS hospitais_do_usuario)))))));
-- alter policy "sinais_vitais_mesmo_hospital" on public.sinais_vitais
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "solicitacoes_exame_mesmo_hospital" on public.solicitacoes_exame
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "super_admin apaga implantacao" on public.solicitacoes_implantacao
--   using (eh_super_admin(uid()));
-- alter policy "super_admin edita implantacao" on public.solicitacoes_implantacao
--   using (eh_super_admin(uid()));
-- alter policy "super_admin le implantacao" on public.solicitacoes_implantacao
--   using (eh_super_admin(uid()));
-- alter policy "solicitacoes_leito_mesmo_hospital" on public.solicitacoes_leito
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "pre_cadastro_avaliar" on public.solicitacoes_pre_cadastro
--   using ((eh_super_admin(uid()) OR ((hospital_id IS NOT NULL) AND eh_admin_do_hospital(uid(), hospital_id))));
-- alter policy "pre_cadastro_select" on public.solicitacoes_pre_cadastro
--   using ((eh_super_admin(uid()) OR ((hospital_id IS NOT NULL) AND eh_admin_do_hospital(uid(), hospital_id))));
-- alter policy "transferencias_mesmo_hospital" on public.transferencias
--   using ((eh_super_admin(uid()) OR (internacao_id IN ( SELECT internacoes_do_usuario(uid()) AS internacoes_do_usuario))));
-- alter policy "validacoes_prescricao_mesmo_hospital" on public.validacoes_prescricao
--   using ((eh_super_admin(uid()) OR (prescricao_id IS NULL) OR (EXISTS ( SELECT 1
--      FROM prescricoes p
--     WHERE (p.id = validacoes_prescricao.prescricao_id)))));
