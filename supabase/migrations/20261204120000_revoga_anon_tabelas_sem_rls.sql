-- Seguranca (achado de 04/12/2026): 48 tabelas do schema public estao com RLS
-- desligado e com SELECT/INSERT/UPDATE/DELETE concedidos ao papel anon (quem
-- nao fez login). Como a chave anon vai no JavaScript do site, qualquer pessoa
-- com essa chave le e altera pacientes, internacoes, evolucoes, prescricoes,
-- regulacoes etc. sem login.
--
-- Passo 1 (este arquivo): tira o acesso do anon nessas tabelas e na view
-- vw_gestao_leitos. O papel authenticated (usuario logado) e o service_role
-- (edge functions) NAO mudam. modo_manutencao fica de fora: o banner de
-- manutencao le essa tabela antes do login.
--
-- Passo 2 (separado, com aval por tabela): ligar RLS com politicas por
-- hospital, como ja existe em prescricoes_enfermagem e aprazamentos.
--
-- Aplicado no banco de teste em 04/12/2026 com aval, conferido por leitura
-- (has_table_privilege('anon', ...) = false nas 49; authenticated inalterado).
-- Reversao: grant select, insert, update, delete on <mesma lista> to anon;
--           grant insert, update, delete on public.modo_manutencao to anon;

revoke all on table
  public._backup_data_entrada_seed, public.altas, public.apresentacoes_medicamento, public.auditoria_backup, public.avaliacoes_saps3, public.catalogo_medicamentos, public.cid10_codes, public.codigos_referencia, public.config_ip_modulo, public.config_ip_permitido, public.consentimentos_usuario, public.contadores, public.dispensacoes, public.documentos_medicos, public.evolucoes, public.guias_regulatorias, public.internacoes, public.jobs_backup, public.jobs_restauracao, public.log_acesso_ip, public.log_limpeza_setor_bloqueado, public.logs_auditoria, public.medicamentos_favoritos, public.metas_secao_visita, public.modelos, public.notas_lembretes, public.pacientes, public.pacientes_dhd, public.passagens_plantao, public.politicas_retencao_dados, public.pre_admissoes, public.prescricoes, public.profissionais_setores, public.protocolos_sepse, public.receituarios, public.regulacoes, public.respostas_visita, public.resultados_cultura, public.sessoes_recepcao, public.sessoes_visita, public.sinais_vitais, public.sinonimos_medicamento, public.solicitacoes_dados_lgpd, public.solicitacoes_exame, public.solicitacoes_leito, public.solicitacoes_redefinicao_senha, public.transferencias, public.validacoes_prescricao, public.vw_gestao_leitos
from anon;

-- modo_manutencao: o banner le antes do login; escrita so para usuario logado.
revoke insert, update, delete on public.modo_manutencao from anon;
