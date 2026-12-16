# CLAUDE.md — Arsen

Instruções permanentes para trabalho neste repositório.

## Contexto crítico

Arsen é o prontuário eletrônico do **Hospital Municipal Djalma Marques (Socorrão I)**, São Luís/MA. Está em **uso clínico real, à beira do leito**. Erro de software vira erro assistencial.

- Product owner e diretor clínico: **Artur Batista**, médico. Ele aprova antes da execução.
- Branch de trabalho: **`staging`** (é a que o Dokploy puxa para **`dev-hmdm.arsen.com.br`**, com **auto-deploy ligado**: todo push na `staging` publica na hora, sem barreira).
- **`main` = PRODUÇÃO** (`hmdm.arsen.com.br`, em uso no hospital), também com **auto-deploy ligado**: push na `main` publica na hora para o hospital. A `main` só avança por **fast-forward até um commit da `staging`**, validado e com aval do Artur para aquele push (ver "Promoção staging → main").
- Outros desenvolvedores commitam na mesma branch. **Sempre `git fetch` antes de escrever.**

## Regras não negociáveis

1. **Banco: leitura livre, escrita só com aval caso a caso.** Vale para os dois bancos: o de teste da staging (`api.arsen.com.br`) e o de **produção** (`supabase.arsen.com.br`). Consultas de leitura você roda direto; qualquer escrita (DDL, DML, função, RLS, trigger, migration) só é executada depois do "pode rodar" do Artur para aquele comando específico. **Migration nunca é aplicada automaticamente.** Ver seção "Banco de dados — o fluxo".
2. **Antes de propor qualquer mudança de banco** (tabela, coluna, RLS, trigger), pare e avise: o que muda, por quê, risco, reversibilidade. Espere aval.
3. **Prefira solução sem banco.** Verifique se o modelo atual já suporta o que se quer antes de propor mudança estrutural.
4. **Nunca commite nem dê push sem autorização explícita, caso a caso.**
5. **Um commit por correção**, escopo restrito ao alvo, mensagem descritiva (o quê, causa raiz, correção, escopo preservado, resultado do build). Sem acentos nem crases na mensagem.
6. **Commite por caminho explícito.** Nunca `git add -A` — há sessões paralelas na mesma árvore.
7. **Dose, via, diluição, identificação de paciente e documento clínico** exigem simulação de casos de borda antes de qualquer push.

## Validação obrigatória antes de cada commit

```bash
npx tsc --noEmit -p tsconfig.app.json   # o -p é OBRIGATORIO
npx vite build
npx tsx src/tests/<arquivo>.test.ts     # os testes relevantes ao que mudou
npx eslint <arquivos alterados>
```

**Armadilha grave:** `npx tsc --noEmit` **sem o `-p`** não checa nada. O `tsconfig.json` da raiz tem `"files": []` + `"references"` (estilo solution) e o comando sai com exit 0 em ~0s sem olhar um arquivo. Isso já deixou passar uma regressão real por cinco commits.

`vite build` **não** é rede de proteção para tipos — o esbuild remove tipos sem checá-los.

**A meta não é zerar os erros de tipo — é não aumentar.** Baseline em 18/09/2026: **14 diagnósticos / 32 linhas de saída**. Compare antes/depois com `git stash` e verifique se algum erro novo aponta para arquivo que você tocou. Mesmo critério para o ESLint.

> **Atenção à métrica.** O número antigo aqui ("41 erros", 16/09) era contagem de **linhas de saída**, não de diagnósticos — vários erros do Supabase ocupam 3 a 5 linhas cada. Conte com `| grep -c "error TS"` e diga qual das duas métricas está usando. A queda para 14 veio da correção do import duplicado em `PatientCockpit` e da blindagem do `DrugInteractionDialog`.

## Gerenciador de pacotes

- O projeto vive de **bun**. Dependência se adiciona com `bun`, **nunca com npm**.
- `npm install` comum mexe nos lockfiles e já quebrou o deploy cinco vezes. Se precisar instalar para rodar o typecheck em ambiente que não tem bun, use `npm install --no-package-lock --no-audit --no-fund` e confira o md5 de `package.json`, `package-lock.json`, `bun.lock` e `bun.lockb` antes e depois.

## Suíte de testes

45 arquivos `.test.ts` em `src/tests/`. São scripts autocontidos, que podem ser rodados um a um via `npx tsx <arquivo>`.

**Agora existe runner** (18/09/2026), porque a ausência dele deixou um teste quebrado passar despercebido por dias:

```bash
npm run test              # roda todos e sai com código 1 se algum falhar
npm run test prescricao   # roda só os que casam com o filtro
npm run typecheck         # atalho para o tsc com o -p correto
```

**Continua não havendo CI** — se você não rodar, ninguém roda.

Convenção: import **relativo com extensão `.ts`** (`"../lib/x.ts"`), nunca o alias `@/` — o tsx roda sem a resolução de alias do Vite.

Rode os testes que cobrem o que você mudou. Se nenhum cobrir e a mudança tocar fluxo clínico, diga isso em vez de omitir.

## Arquitetura de dados — leia antes de qualquer query

O schema `public` usa **nomes em português**. Três níveis (conferido nas FKs do banco em 18/11/2026):

| Tabela | O que é |
|---|---|
| `pacientes` | identidade permanente da pessoa / prontuário |
| `internacoes` | atendimento/internação; tem `paciente_id` → `pacientes` e `leito_id` → `leitos` |
| `leitos` | o leito físico (tem `setor_id` → `setores`) |

- **Todo dado clínico ancora em `internacao_id`** (`prescricoes`, `evolucoes`, `altas`, `transferencias`...), nunca no `leito_id` — senão há vazamento de dado ao reusar ou transferir leito.
- `leito_id` muda a cada transferência (`transferencias` registra `leito_origem_id` / `leito_destino_id`); `paciente_id` acompanha a pessoa. Filtrar por leito onde se quer a pessoa já causou bug de reabertura de atendimento.

> **Nomes antigos em inglês** (`patient_registry`, `patient_encounters`, `patients`) **não existem neste banco.** Ainda são referenciados em `supabase/functions/dev-console-ops`, `backup-restore`, `export-user-data` e em `src/tests/transfer-history-simulation.ts` — esses trechos falham contra o banco atual. Não use esses nomes em código novo.

## Padrões de falha recorrentes neste projeto

- **Falha silenciosa** é o modo de falha dominante: política RLS bloqueando escrita sem erro na UI, guard bloqueando re-hidratação, coluna ausente na query. Considere sempre essa hipótese ao diagnosticar.
- **Uma tela sabe algo que a outra não sabe.** A correção quase nunca é comportamento novo — é fazer as telas lerem a **mesma fonte**. Quando aparece uma tela nova de paciente, a pergunta útil é "o que as outras têm que esta não tem?".
- **Card ou tela que mostra estado derivado do banco precisa nascer com o gatilho de atualização junto** — informação clínica desatualizada é pior que informação nenhuma.
- **git ≠ banco.** Commitar migration não a aplica. Nunca conclua o estado do banco lendo `supabase/migrations`.

## Impressão — duas arquiteturas convivem

- `src/lib/print*.ts` — helpers que montam HTML e abrem janela (evolução, prescrição, admissão)
- `src/components/Printable*.tsx` — React com `@media print` (requisição, cultura, hemocomponente)

O layout da AIH só existe no DOM com o diálogo aberto: extrair o print root para fora quebra a impressão do APAC.

`buildNutritionParts` (`src/lib/nutritionHydration.ts`) é **fonte única** da tela compacta e dos dois impressos — correção ali vale para as três superfícies.

## Arquivos de alta colisão

`src/pages/PrescricaoPage.tsx` concentra quase tudo e colide entre sessões paralelas. Divida frentes por **arquivo**, não por assunto. A frente de banco/migrations **nunca** paraleliza (migration é ordenada por timestamp no nome).

## Comunicação

- Português do Brasil. Direto, sem enrolação, sem autoelogio, sem "missão cumprida".
- **Diagnóstico antes de plano, plano antes de execução.** Leia o código real antes de afirmar qualquer coisa; nunca diagnostique de memória.
- Diga a **causa raiz**, o mecanismo exato no código — não o sintoma.
- **Declare o risco** de cada mudança: baixo/médio/alto e por quê. Se não há risco, diga que não há.
- Aponte acoplamentos: quando uma mudança pode afetar outro fluxo.
- Honestidade acima de agradar. Se o pedido tem uma falha, diga.
- Em caso de dúvida, errar para o lado seguro: menos invasivo, mais reversível, preservando a continuidade do processo clínico.
- Artur comunica por voz transcrita, às vezes truncada — interprete a intenção e confirme antes de executar quando houver ambiguidade.

## O que só o Artur pode validar

Nada visual é verificável por você: interface, layout de impressão, comportamento de diálogo. Entregue com a lista explícita do que ele precisa testar em `dev-hmdm.arsen.com.br`.

## Banco de dados — o fluxo, sem exceção

O Supabase de teste da staging é self-hosted em `api.arsen.com.br` (compose `supabase` no projeto "Arsen Dev" do Dokploy). É o mesmo banco que a aplicação da staging usa — confirmado nas variáveis do Dokploy (`VITE_SUPABASE_URL=https://api.arsen.com.br`).

**Acesso direto (desde 18/11/2026).** Nas sessões do Claude Code no ambiente de nuvem "arsen", o SQL roda direto pelo endpoint `POST https://api.arsen.com.br/pg/query` (pg-meta via Kong), com a `service_role` no header `apikey` (basta ele: a rota `/pg/` do Kong autentica por key-auth). Conecta como `supabase_admin` — acesso total, ignora RLS. **A chave nunca vai para arquivo, commit ou repositório.** Ela fica salva como network secret do host `api.arsen.com.br` no ambiente "arsen" (header `apikey`, sem prefixo; o proxy injeta). Se responder 401, a salva não é a que o Kong aceita: a correta sai do container `supabase-arsen-dev-kong` (`echo $SUPABASE_SERVICE_KEY`). Nunca peça a chave no chat.

O fluxo é este:

1. **Leitura** (SELECT, `pg_get_functiondef`, inspeção de RLS/FK/colunas): roda direto, sem pedir.
2. **Escrita** (DDL, DML, função, RLS, trigger, migration): você mostra o SQL e explica o que faz, o risco e se é reversível. **Só executa depois do "pode rodar" do Artur para aquele comando.** Aval não se estende ao próximo.
3. Depois de executar, **confirme o efeito com uma consulta de leitura** — não conclua pelo retorno do comando.

**Padrão de qualidade para toda escrita (regra do Artur, 16/12/2026):**

1. Pré-checagem de leitura: as linhas exatas (por `id`), as FKs que apontam para a tabela (com `ON DELETE`) e o que depende delas (sinônimos, apresentações etc.). Nunca apagar algo que deixe órfão visível no app (ex.: medicamento sem apresentação vira "Apresentação padrão").
2. Mostrar o SQL em `BEGIN; ... COMMIT;`, com `WHERE` por `id` **e** conferindo o valor antigo (se a linha já mudou, o comando não faz nada).
3. Declarar o risco, o que se perde e o efeito na tela.
4. Escrever o **bloco de desfazer** com os valores lidos na pré-checagem, antes de executar.
5. Pedir o aval com um **botão "Pode rodar"** (pergunta de múltipla escolha), um botão por comando. Só executar depois do clique.
6. Executar e confirmar por leitura; relatar a tabela antes/depois.

O mesmo cuidado vale para mudança de padrão clínico no código (dose, diluição, tempo de infusão): casos de borda em teste, efeito em cada caminho de entrada (catálogo, Guia ATB, protocolo, modelo salvo) e o que o médico precisa conferir.

**Nunca conclua o estado do banco lendo `supabase/migrations`.** Commitar migration não a aplica. Este projeto já teve os dois desvios: migration no git nunca aplicada, e função criada direto no banco sem migration nenhuma. O banco **não tem** a tabela `supabase_migrations.schema_migrations` — não há registro no banco de quais arquivos já foram aplicados.

Regras para as consultas:

- O endpoint retorna só o resultado do último statement: **uma consulta por vez** quando precisar do retorno.
- Retorno vazio é ambíguo: pode ser DDL sem retorno, ou filtro sem linhas. Desempate com uma consulta isolada. Tabela/coluna inexistente vem como erro `42P01`/`42703`.
- Para inspecionar função: `pg_get_functiondef(oid)`, não `prosrc` — o `prosrc` omite assinatura, `SECURITY DEFINER`, `search_path` e grants.

**O `.env` versionado engana.** Ele aponta para `https://newsb.arsen.com.br`; o Dokploy sobrescreve com as variáveis da aplicação. A fonte da verdade sobre qual banco a staging usa são as variáveis no Dokploy.

### Banco de PRODUÇÃO — `supabase.arsen.com.br`

É um banco **separado** do de teste, com paciente real. É o que `hmdm.arsen.com.br` (branch `main`) usa.

**Acesso (desde 14/12/2026).** No ambiente de nuvem "arsen", a `service_role` de produção está salva como network secret do host `supabase.arsen.com.br`, header `apikey`, sem prefixo: o proxy injeta, você não vê nem envia a chave. SQL por `POST https://supabase.arsen.com.br/pg/query` com body `{"query": "..."}`. Mesmo poder do banco de teste: `supabase_admin`, ignora RLS.

Mesmo fluxo do banco de teste, com estes acréscimos:

1. **Leitura livre** — pré-checagens, confirmações, diagnóstico. **Não traga dado de paciente para o chat além do necessário** (prefira contagens, setor, leito; nunca nome, CPF ou prontuário sem necessidade).
2. **Escrita só com o "pode rodar" do Artur para aquele comando**, sempre no padrão:
   - pré-checagem de leitura (o objeto já existe? as dependências existem?);
   - o comando em `BEGIN; ... COMMIT;`, com `CREATE` **sem** `OR REPLACE` (se mexer em função existente, leia antes `pg_get_functiondef` **do banco de produção**);
   - confirmação por leitura depois;
   - bloco de desfazer escrito antes de executar.
3. **Migration do git não vale para produção até ser aplicada e confirmada lá.** Commit que depende de tabela, coluna, função ou valor de enum novo só vai para a `main` depois disso — senão a tela quebra em produção (ex.: `select` pedindo coluna inexistente derruba o mapa de leitos inteiro).
4. Se o endpoint responder 401, a chave salva não é a que o Kong aceita: peça ao Artur para conferir (a correta sai do container `supabase-arsen-kong`, `echo $SUPABASE_SERVICE_KEY`). Nunca peça a chave no chat.

**Chaves vencem em 09/01/2027.** A anon key do app e a `service_role` de produção em uso têm `exp` em 09/01/2027 e o `JWT_SECRET` foi exposto em conversa. A troca (segredo novo + chaves de longa duração + atualizar Dokploy, frontend e o network secret do ambiente) está pendente e tem prazo.

## Dokploy

Painel em `https://painel-hmdm.arsen.com.br`. Nas sessões no ambiente "arsen", o token de API é injetado pelo proxy (header `x-api-key`) — você não o vê nem o envia. Use a API REST (`/api/project.all`, `/api/application.one?applicationId=...`) ou `npx @dokploy/cli` (sem instalar no projeto).

O token enxerga um projeto, **"Arsen Dev"**:

| Serviço | Tipo | Detalhe |
|---|---|---|
| Arsen Dev | aplicação | GitHub `medneeds/arsen`, branch `staging`, railpack, auto-deploy, domínio `dev-hmdm.arsen.com.br` |
| supabase | compose | o Supabase de `api.arsen.com.br` |

- **Leitura livre:** status, deployments, logs de build e runtime, configuração, nomes de variáveis. Não imprima valores de variáveis secretas.
- **Ação só com aval caso a caso:** deploy, redeploy, restart, stop, mudança de variável, exclusão — da aplicação **e** do compose do Supabase.
- **O webhook do GitHub já falhou:** push na `staging` que não gerou deploy no `dev-hmdm` em ~3 min. Confira em `/api/deployment.all?applicationId=iBMdmmmWfnAMtLUlhYOHN` e peça aval para o deploy manual (`POST /api/application.deploy`).

### Dokploy de PRODUÇÃO — `https://dokploy.arsen.com.br`

Token próprio, também injetado pelo proxy no ambiente "arsen" (header `x-api-key`). Projeto **"Arsen"**, ambiente `production`:

| Serviço | Tipo | Detalhe |
|---|---|---|
| Arsen | aplicação | id `MVxeIRlf-jaCKCZahcc6G`, branch `main`, auto-deploy, domínios `hmdm.arsen.com.br`, `arsen.com.br`, `www.arsen.com.br` |
| site | aplicação | site institucional |
| supabase | compose (raw) | id `Ph_kk0OWuPh0he-4uqRWb`, o Supabase de `supabase.arsen.com.br` |

Mesmas regras: leitura livre, qualquer ação só com aval caso a caso.

**Armadilha no compose `supabase` de produção.** O `.env` **salvo** no Dokploy pode não ser o que os containers estão rodando (em 14/12/2026 o salvo tinha as chaves de demonstração do Supabase e os containers, as chaves reais). **Deploy, Rebuild ou Fresh Volumes nesse compose** recriam os containers com o `.env` salvo — o app do hospital cai, e Fresh Volumes pode apagar o banco. Antes de qualquer ação ali, compare (só os 4 últimos caracteres) `ANON_KEY`/`SERVICE_ROLE_KEY` salvos com os do container `supabase-arsen-kong` (`/api/docker.getConfig`).

### Promoção staging → main

- Sempre **fast-forward** da `main` até um commit da `staging` (`git push origin <hash>:main`), nunca cherry-pick, merge ou force.
- Antes: commits em `origin/main..origin/staging`; migration/objeto de banco novo resolvido em produção (ver acima); no commit alvo, typecheck sem erro novo, `npm run test`, `vite build` e ESLint sem aumento; o commit já rodando no `dev-hmdm`.
- Push só com aval do Artur para aquele push. Depois, acompanhe o deploy de produção até `done`.
- **Checagem diária automática:** tarefa agendada "Checagem diaria staging para main", 18:59 (São Luís), que roda esse roteiro e pede aprovação por botão. Migration nunca é aplicada sem o botão do Artur.

**Antes de propor qualquer migration**, verifique se o modelo de dados atual já resolve o problema. Solução na camada de apresentação ou lógica é sempre preferível a mudança estrutural.

**`CREATE OR REPLACE FUNCTION` sobrescreve em silêncio.** Se a versão no banco divergiu do git, aplicar o arquivo do git reverte a correção sem emitir aviso. Antes de propor aplicar qualquer função, peça a definição atual do banco.

## Comandos disponíveis

- `/diagnosticar <problema>` — investigação de causa raiz, somente leitura
- `/validar` — bateria completa antes de commit
- `/sincronizar` — pull do staging e relatório do que mudou

## Regras de commit e push

- Commite **por caminho explícito**. Nunca `git add -A`.
- Um commit por correção.
- Mensagem sem acentos e sem crases, descrevendo: o quê, causa raiz, correção, escopo preservado, resultado do build.
- **Push só com autorização explícita do Artur, caso a caso.** Não peça autorização genérica "para os próximos"; peça a cada vez.
