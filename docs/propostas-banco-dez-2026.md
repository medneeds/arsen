# Propostas de banco — dezembro/2026

Nada aqui foi executado. Cada bloco precisa do "pode rodar" do Artur, primeiro no
banco de TESTE (`api.arsen.com.br`), e só depois em produção, com a mesma pré-checagem.
Fatos levantados por leitura no banco de teste em 15/12/2026.

---

## P1 — Trilha de auditoria imutável (item 7)

**Achado.** `logs_auditoria` tem uma única política `logs_auditoria_mesmo_hospital`
para `ALL` (`*`), e o papel `authenticated` tem `UPDATE` e `DELETE` na tabela.
Qualquer usuário logado do hospital pode **alterar ou apagar** registros de auditoria.
A trilha não serve como prova.

**Risco da mudança:** baixo. Nenhuma tela edita nem apaga auditoria; o app só insere e lê.
**Reversível:** sim (bloco de desfazer abaixo).

Pré-checagem:
```sql
select polname, polcmd from pg_policy where polrelid = 'public.logs_auditoria'::regclass;
select has_table_privilege('authenticated','public.logs_auditoria','UPDATE') upd,
       has_table_privilege('authenticated','public.logs_auditoria','DELETE') del;
```

Comando:
```sql
BEGIN;
REVOKE UPDATE, DELETE ON public.logs_auditoria FROM authenticated, anon;
DROP POLICY logs_auditoria_mesmo_hospital ON public.logs_auditoria;
CREATE POLICY logs_auditoria_ler_mesmo_hospital ON public.logs_auditoria
  FOR SELECT TO authenticated
  USING ((SELECT eh_super_admin(auth.uid())) OR COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL
         OR COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN (SELECT hospitais_do_usuario(auth.uid())));
CREATE POLICY logs_auditoria_inserir_mesmo_hospital ON public.logs_auditoria
  FOR INSERT TO authenticated
  WITH CHECK (eh_super_admin(auth.uid()) OR COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL
         OR COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN (SELECT hospitais_do_usuario(auth.uid())));
COMMIT;
```

Desfazer:
```sql
BEGIN;
DROP POLICY logs_auditoria_ler_mesmo_hospital ON public.logs_auditoria;
DROP POLICY logs_auditoria_inserir_mesmo_hospital ON public.logs_auditoria;
CREATE POLICY logs_auditoria_mesmo_hospital ON public.logs_auditoria FOR ALL TO authenticated
  USING ((SELECT eh_super_admin(auth.uid())) OR COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL
         OR COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN (SELECT hospitais_do_usuario(auth.uid())))
  WITH CHECK (eh_super_admin(auth.uid()) OR COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IS NULL
         OR COALESCE(hospital_id, hospital_da_internacao(internacao_id)) IN (SELECT hospitais_do_usuario(auth.uid())));
GRANT UPDATE, DELETE ON public.logs_auditoria TO authenticated;
COMMIT;
```

---

## P2 — Auditar alteração de prescrição validada/assinada e exclusão de documento (item 7)

**Achado.** Em `prescricoes` e `evolucoes` o único gatilho é `trg_set_updated_at`.
Não fica registro de **quem alterou** uma prescrição depois de validada ou assinada,
nem de quem apagou uma evolução. É a pergunta que o hospital precisa responder numa auditoria.

**Risco:** baixo a médio. O gatilho roda dentro da mesma transação da escrita; se a
função falhar, a escrita falha. Por isso a função só insere em `logs_auditoria` e não
consulta mais nada. **Reversível:** sim.

```sql
BEGIN;
CREATE FUNCTION public.auditar_documento_clinico() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO logs_auditoria (tipo_evento, acao, nome_tabela, registro_id, internacao_id, ator_user_id, dados_antigos)
    VALUES ('exclusao_documento', 'DELETE', TG_TABLE_NAME, OLD.id, OLD.internacao_id, auth.uid(), to_jsonb(OLD));
    RETURN OLD;
  END IF;
  IF TG_TABLE_NAME = 'prescricoes' AND OLD.status IN ('validated','signed') AND to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW) THEN
    INSERT INTO logs_auditoria (tipo_evento, acao, nome_tabela, registro_id, internacao_id, ator_user_id, dados_antigos, dados_novos)
    VALUES ('alteracao_prescricao_validada', 'UPDATE', TG_TABLE_NAME, NEW.id, NEW.internacao_id, auth.uid(),
            jsonb_build_object('status', OLD.status, 'itens', to_jsonb(OLD)->'itens'),
            jsonb_build_object('status', NEW.status, 'itens', to_jsonb(NEW)->'itens'));
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_auditar_prescricao AFTER UPDATE OR DELETE ON public.prescricoes
  FOR EACH ROW EXECUTE FUNCTION public.auditar_documento_clinico();
CREATE TRIGGER trg_auditar_evolucao AFTER DELETE ON public.evolucoes
  FOR EACH ROW EXECUTE FUNCTION public.auditar_documento_clinico();
COMMIT;
```
Antes de rodar: conferir no banco que `prescricoes` e `evolucoes` têm `id`, `internacao_id`
e (prescricoes) `status` e `itens`. Desfazer:
```sql
BEGIN;
DROP TRIGGER trg_auditar_prescricao ON public.prescricoes;
DROP TRIGGER trg_auditar_evolucao ON public.evolucoes;
DROP FUNCTION public.auditar_documento_clinico();
COMMIT;
```

---

## P3 — Gravar destaque, status PSM e responsabilidade médica do mapa (item 9)

**Achado.** No card do mapa de leitos (`PatientCard`), a estrela de destaque das
pendências, diagnósticos, antecedentes e condutas, o **status PSM** e a
**responsabilidade médica** parecem editáveis, mas `usePatients` não grava nada disso
("sem coluna no schema novo"). A mudança some ao recarregar e nunca chega a outro
computador nem à passagem de plantão. É falha silenciosa.

**Risco:** baixo (colunas novas, opcionais, sem efeito em nada que já existe).
**Reversível:** sim. **Atenção à ordem:** o front que lê essas colunas só pode ir
para a `main` **depois** de as colunas existirem em produção. Um `select` pedindo
coluna inexistente derruba o mapa.

```sql
BEGIN;
ALTER TABLE public.internacoes
  ADD COLUMN destaques jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN status_psm text,
  ADD COLUMN responsabilidade_medica text;
COMMIT;
```
Desfazer:
```sql
BEGIN;
ALTER TABLE public.internacoes DROP COLUMN destaques, DROP COLUMN status_psm, DROP COLUMN responsabilidade_medica;
COMMIT;
```

---

## P4 — Perfil assistencial do setor (item 14)

**Achado.** `setores.tipo` existe, mas só distingue `clinico` e `cirurgico`. UTI,
UCI, emergência, enfermaria e RPA ficam todos em `clinico`. Por isso o código
reconhece o setor pelo nome (regex nos pacotes de cuidados, mapas de cor fixos como
`red → UTI 1`). Dois diálogos comparavam `tipo` com código de cor e nunca casavam. O da
UTI foi corrigido no front para usar o nome; o de "novo leito" aponta para setores
("Cuidados Especiais", "Observação Amarela/Azul") que não existem neste hospital.

**Risco:** baixo (coluna nova, opcional). **Reversível:** sim.

```sql
BEGIN;
ALTER TABLE public.setores ADD COLUMN perfil_assistencial text
  CHECK (perfil_assistencial IN ('uti','uci','enfermaria','emergencia','centro_cirurgico','rpa'));
UPDATE public.setores SET perfil_assistencial = CASE
  WHEN nome ILIKE 'UTI%' THEN 'uti'
  WHEN nome ILIKE 'UCI%' THEN 'uci'
  WHEN nome ILIKE 'Sala Vermelha' OR nome ILIKE 'Sala Laranja' THEN 'emergencia'
  WHEN nome ILIKE 'CC RPA' THEN 'rpa'
  WHEN nome ILIKE 'CC %' THEN 'centro_cirurgico'
  ELSE 'enfermaria' END;
COMMIT;
```
Conferir depois: `select nome, perfil_assistencial from setores order by nome;`
Desfazer: `ALTER TABLE public.setores DROP COLUMN perfil_assistencial;`

---

## Backup (item 6) — fora do banco

As edge functions `backup-create`, `backup-restore`, `backup-import`,
`backup-download`, `dev-console-ops` e `export-user-data` dependem de objetos do
schema antigo que **não existem** (`user_roles`, `backup_jobs`, `backup_audit`,
`get_public_tables_with_pk`, tabelas `patients`/`audit_logs`, bucket de storage).
Nenhum backup sai pelo Console Dev. Proposta: backup no servidor (pg_dump agendado do
container do Postgres para um destino externo) e, depois, reconstruir ou remover as
funções. Precisa de acesso ao servidor ou ao Dokploy, com aval.
