# 0013: Mapa de escopo do x-coach

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-dominio-mvp, 002-backend-plataforma, 006-seed-and-catalog-import, 007-weight-training, 008-nutrition

Esta decisão não reescreve a 0007. A 0007 continua aceite (2026-12-06, Eduardo Almeida). Este ficheiro regista o que dessa decisão o código faz de verdade, o que ainda está aberto, e o que a ordem de 2026-12-08 manteve adiado. O índice de specs pede decisões em inglês. A ordem do dono nesta data pediu este ficheiro em português.

A ordem nomeava o ficheiro `0012-x-coach-scope-map.md`, porque 0008 a 0011 já existiam. Em `origin/main` o número 0012 já é a decisão do perfil selado, aceite no PR 49. Este mapa fica em 0013 para não colidir com essa decisão.

Issue pai: [XNU-113](https://linear.app/jumentix/issue/XNU-113/mapa-de-escopo-do-x-coach-decisao-0012).

## Contexto

A ordem de 2026-12-08 pede um mapa contra o código, não contra as caixas marcadas das specs. A spec 007 está `Done` pelo PR 37. Esse fecho é documental. O código abaixo foi lido em `origin/main`.

Um handler enlatado ou falso não conta como feito. Onde o comportamento vive num store Postgres, numa rota da API e num teste de ponta a ponta, o mapa diz implementado. Onde o tipo existe e a escrita real não, o mapa diz aberto e aponta a sub-issue.

## Base verificada

| Facto | Valor |
| --- | --- |
| Commit | `1df53e8fc6dab1cd90511e941f266d3fbaaddd70` (`origin/main`) |
| PR 49 | Merged. Decisão 0012, perfil do membro com campos de saúde selados. Por isso este mapa é 0013. |
| PR 54 | Merged. Dá uma chave de saúde ao teste das rotas de nutrição. Não fecha nenhum item aberto deste mapa. |
| PR 37 | Merged em 2026-12-07. Título: fecho documental da spec 007. Commit de merge `bc981f66916194beb08b4571e016b37ea7f6c597`. Não substitui a leitura do código. |
| PR 44 | Merged em 2026-12-07. Pesquisa real de contas e painel agregado. |
| PR 45 | Commit `53955d9` é ancestral de `origin/main`. |
| PR 38 | Commit `8cb7a5a` é ancestral de `origin/main`. |
| PR 47 | Merged em 2026-12-08. Nutrição, fase B. |
| PR 48 | Commit `19b1198` é ancestral de `origin/main`. |

PRs 44 e 47 não estão abertos.

## Implementado

### Treino

Rotinas, sessões e séries estão no servidor. A série guarda carga em quilogramas, repetições, tipo (trabalho, aquecimento, drop, falha), RPE opcional de 1 a 10 e grupo de supersérie. O nome do exercício e o músculo principal vão na série.

| Regra | Onde |
| --- | --- |
| Sessão e série | `packages/application/src/training-sessions.ts`, `packages/domain/src/training-set.ts`, `packages/adapters/src/postgres-session-store.ts` |
| Volume por músculo, só séries de trabalho concluídas | `packages/domain/src/muscle-volume.ts` |
| Recordes do próprio membro | `packages/domain/src/personal-record.ts` |
| Epley é estimativa rotulada e não escreve a carga seguinte | `packages/domain/src/epley.ts`, `packages/domain/src/load-suggestion.ts` |
| Série anterior é o histórico desse membro | `packages/domain/src/previous-set.ts` |
| Sugestão só vira alvo da rotina se o membro aceitar, e não escreve sessão | `packages/application/src/suggestion-box.ts` |
| Prova de ponta a ponta | `e2e/training-sessions.spec.ts`, `e2e/training-history.spec.ts` |

O passo de carga por omissão é 2,5 kg em `packages/application/src/training-preferences.ts`. O dono não confirmou esse número de forma explícita. O código usa-o. Esta decisão não abre trabalho para o alterar.

### Programas

Começar um programa copia-o para uma rotina do membro, sem ligação de volta. Editar o catálogo não reescreve essa rotina. O importador aceita uma chave de origem e um id externo, por isso uma origem posterior entra no mesmo importador. A página pública é título e estrutura. Não leva média.

| Regra | Onde |
| --- | --- |
| Cópia desligada | `packages/application/src/start-program.ts` |
| Upsert por chave de origem e id externo; edição do operador não é pisada | `packages/application/src/program-importer.ts` |
| Página: título e estrutura, sem média | `packages/application/src/public-training-pages.ts` |
| Prova | `e2e/training-programs.spec.ts`, `e2e/training-import.spec.ts`, `e2e/training-public.spec.ts` |

A origem de referência do treino permanece sem nome neste repositório. O guarda de nomes está em `tools/name-guard/`. A lista fica fora do repositório.

### Feed

Publicar é opt-in e só aceita sessão concluída. O post leva nome do exercício, contagem de séries e repetições. Não leva carga, descanso, anilhas, RPE, refeição nem medida. Só seguidores aceites vêem o post, o comentário e a reação. O comentário é texto, depois de aparar, de 1 a 280 caracteres, sem anexo. A reação existe. A leitura devolve se o membro reagiu, não uma contagem pública.

| Regra | Onde |
| --- | --- |
| Publicação, comentário, reação, seguidores aceites | `packages/application/src/training-feed.ts` |
| Store Postgres | `packages/adapters/src/postgres-feed-store.ts` |
| Prova | `e2e/training-social.spec.ts` |

### Barra, descanso e anilhas

A barra começa em 10 kg e o membro pode mudá-la. Descanso e anilhas ficam na série, no servidor.

| Regra | Onde |
| --- | --- |
| Omissão 10 kg e alteração | `packages/application/src/training-preferences.ts` |
| Colunas `rest_seconds` e `plates` | `packages/adapters/src/postgres-session-store.ts` |
| Cálculo das anilhas | `packages/domain/src/plates.ts` |

### Rascunho abandonado de treino

O rascunho é uma linha no servidor. O job apaga rascunhos com `updated_at` anterior a 24 horas. O rascunho não entra no histórico nem nos recordes.

| Regra | Onde |
| --- | --- |
| Vida de 24 horas | `packages/application/src/training-sessions.ts` |
| Apagar no Postgres | `packages/adapters/src/postgres-session-store.ts` (`deleteStaleDrafts`) |
| Rota | `POST /v1/jobs/training-drafts` em `packages/contracts/src/training.ts` |
| Histórico só de sessões concluídas | `packages/domain/src/training-records.ts` |

### Nutrição

Catálogo bilingue, diário com snapshot, Mifflin-St Jeor e alvo calculado estão no código. Por 100 g: calorias, proteína, hidrato, gordura, colagénio, vitaminas A, C, E, K, D, B1, B2, B3, B5, B6, B9 e B12, e os minerais ferro, zinco, manganês, magnésio, cálcio, fósforo, potássio, sódio, selénio e cobre. Aminoácidos por 100 g: leucina, isoleucina, valina, treonina, lisina, metionina, fenilalanina, triptofano, histidina, tirosina, glicina, arginina e citrulina. Categorias: Carnes, Laticínios, Grãos, Frutas, Vegetais, Leguminosas, Oleaginosas, Óleos e Gorduras, Bebidas, Doces, Frutos do Mar, Outros, Suplementos. Aminoácidos e colagénio são detalhe e não se somam à proteína. Porção vazia na origem vira unidade `g` e 100 g no valor de trabalho, marcada como omissão. O snapshot da porção fica vazio. Gémeos com o mesmo nome em português normalizado e os mesmos nutrientes colapsam. O segundo nome em inglês vira alias. Os dois ids de origem ficam. O mesmo nome com nutrientes diferentes permanece dois alimentos e é marcado.

A divergência de calorias importa e marca quando as calorias diferem de `4P+4C+9F` em mais de 20% e em mais de 30 kcal. Se as calorias são 0, há divergência quando a energia dos macros passa de 30 kcal. O seed não inventa a correção. A ação em que o operador grava essa correção está aberta: [XNU-117](https://linear.app/jumentix/issue/XNU-117/correcao-de-caloria-aceita-pelo-operador).

| Regra | Onde |
| --- | --- |
| Nomes, nutrientes, aminoácidos, categorias, incluindo Suplementos | `packages/domain/src/food.ts` |
| Snapshot do diário | `packages/domain/src/diary-entry.ts` |
| Mifflin-St Jeor, sem número inventado | `packages/domain/src/mifflin-st-jeor.ts` |
| Porção omissa, gémeos, alias, divergência de calorias | `packages/domain/src/food-importer.ts` |
| Estimativa só para nutriente nulo; zero não é preenchido | `packages/domain/src/nutrient-estimate.ts` |
| Prova | `e2e/nutrition-diary.spec.ts`, `e2e/nutrition-food-import.spec.ts` |

Suplementos é categoria legal do alimento. Não está ligado ao catálogo de produto. Essa ligação permanece adiada, na secção própria.

### Fator de atividade

Sedentário 1,2. Moderado 1,55. Ativo 1,725. Atleta 1,9. O membro pode gravar um fator maior que 0 e até 2,5. Não há quinto nível no perfil. Um fator editado não é reescrito por uma mudança posterior do perfil.

Ficheiro: `packages/domain/src/activity-factor.ts`.

### Metas

Perder gordura: −500 kcal, 2,2 g/kg, 25% de gordura. Manter: 0 kcal, 1,8 g/kg, 30% de gordura. Ganhar: +300 kcal, 2,0 g/kg, 25% de gordura. Hidrato é o resto. Se a energia fica negativa, o hidrato gravado é 0 e o alvo fica inconsistente.

Fixture: homem, 30 anos, 180 cm, 80 kg, Mifflin 1780,0, fator 1,2, perder gordura. Resultado: 1636 kcal, proteína 176,0 g, gordura 45,4 g, hidrato 130,8 g. Não é 130,9.

Ficheiros: `packages/domain/src/daily-target.ts`, teste `AC-007.1` em `packages/domain/src/daily-target.test.ts`. Prova de ecrã: `e2e/nutrition-targets.spec.ts`.

### Gordura corporal

Manual, US Navy, Deurenberg, Jackson-Pollock 3 e Jackson-Pollock 7. Cada fórmula só corre com os próprios inputs. Navy: altura, pescoço e cintura, mais anca no feminino. Deurenberg: IMC, idade e sexo. Jackson-Pollock 3: no masculino peito, abdómen e coxa; no feminino tríceps, suprailíaca e coxa; ambos com idade. Jackson-Pollock 7: peito, axila média, tríceps, subescapular, abdómen, suprailíaca e coxa, com idade e equação do sexo. Sexo `other`: só manual. Massa magra só na fórmula que tem resultado, só quando há peso, rotulada com a fórmula.

Ficheiros: `packages/domain/src/body-fat.ts`, `packages/domain/src/navy-body-fat.ts`, `packages/domain/src/deurenberg-body-fat.ts`, `packages/domain/src/jackson-pollock-body-fat.ts`. Prova: `e2e/nutrition-measurements.spec.ts`.

### Partilha

O adulto liga a partilha com o dono do grupo. A omissão é desligada. Medidas ficam privadas: o dono não as lê. O feed não partilha o diário.

| Regra | Onde |
| --- | --- |
| Diário só com a flag; medidas só do próprio membro; sem conta não há diário | `packages/domain/src/diary-access.ts` |
| Flag de treino, omissão desligada | `packages/application/src/training-privacy.ts` |
| Dia local pelo fuso do grupo | `packages/adapters/src/group-access.ts` (`accountTimeZone`) |
| Prova | `e2e/nutrition-privacy.spec.ts`, `e2e/training-privacy.spec.ts` |

Membro sem conta: não há diário e não há sessão, e ninguém regista por ele. Isso é a regra atual, em `DiaryAccessPolicy` e em `TrainingPrivacy.createForDependent`. A secção adiada mantém essa regra.

### Páginas públicas

Comida, exercício e programa existem sem conta, com `noindex`, fora do sitemap até ao lançamento. Até ao lançamento mostram conflito, omissão e estimativa, cada um rotulado. No lançamento só valores confirmados pelo operador. O portão de login foi recusado e não volta neste mapa.

| Regra | Onde |
| --- | --- |
| Comida | `packages/domain/src/public-food-page.ts` |
| Exercício e programa | `packages/application/src/public-training-pages.ts` |
| Interruptor de lançamento, com senha outra vez e auditoria | `packages/application/src/launch-switch.ts` |
| Prova | `e2e/nutrition-public.spec.ts`, `e2e/training-public.spec.ts` |

### Assume-taken

Em modo assume, uma dose pendente de um dia anterior fica tomada no fim da janela. O dia corrente não fecha. Desfazer devolve a dose e o stock. Prova: `packages/application/src/dose-schedule.ts` (`#close`), `e2e/group-settings.spec.ts`. A decisão 0010 permanece a regra. Não há sub-issue.

### Apagar dados do membro

Apagar os dados de treino do membro está feito: `TrainingPrivacy.deleteMemberData` e a rota DELETE em `apps/api/src/container.ts`. Apagar os dados de nutrição está feito: `NutritionController.deleteData`. A prova de treino é AC-011.5 em `e2e/training-privacy.spec.ts`. Isto não é a exclusão da conta. Essa está aberta em [XNU-118](https://linear.app/jumentix/issue/XNU-118/exclusao-da-conta-pela-api-com-treino-e-nutricao).

### Registos no servidor

Diário e treino são registos no servidor. O teste de sessão confirma que `localStorage` e `sessionStorage` ficam vazios (`e2e/training-sessions.spec.ts`). Guardar o diário ou o treino só no browser permanece adiado e não é um plano.

## Aberto

Cada linha é trabalho aceite, ainda não feito no código, com a sub-issue real.

| Item | Issue | Evidência de que não está feito |
| --- | --- | --- |
| Estimativa de ciclo: USD, decimal, arredondamento para cima no número de frascos, semana de 7 dias, mês de 30. Reconstituição só dentro de 8% da massa nominal. Recusa acima de 800 frascos. A partir de 10 frascos, o segundo preço de referência entra quando existe e é mais baixo, e a linha diz qual preço foi. Sem variante, fornecedor, stock ou organização. UI só para somatropina e HGH 191 a 3 UI/mg e oxitocina a 600 UI/mg. Diário conta 1, duas vezes ao dia 2, três vezes ao dia 3, dia sim dia não 1/2, semanal 1/7, duas vezes por semana 2/7. Dose em percentagem não se calcula. Sem duração, dose, frequência ou frasco, a linha omite-se e o motivo é dito. Aviso: estimativa, não oferta e não dose do membro. O membro pode repetir com frasco e preço seus; o resultado fica nele e não volta ao composto. Fixture: 500 mcg por dia, 28 dias, 10 mg, 50 USD dá 14 mg, 2 frascos, 100 USD. | [XNU-114](https://linear.app/jumentix/issue/XNU-114/estimativa-de-ciclo-no-produto) | Não há calculadora em `packages/`, `apps/` nem `tools/`. `packages/domain/src/vial.ts` só guarda um texto de meia-vida. |
| Citações no registro do produto. PubChem e PubMed entram sempre que há correspondência. Comunidade rotulada como comunidade. Publicação por título, revista, ano e identificador público. Sem chave química não há inserção. O extrator fica fora deste repositório. | [XNU-115](https://linear.app/jumentix/issue/XNU-115/citacoes-do-composto-no-registro-do-produto) | Não há tipo, tabela nem página de citação. O texto de meia-vida não é o agregado. |
| Frequências de protocolo além de diária e semanal: duas vezes ao dia, N vezes por semana (2 a 6), a cada duas semanas, dias alternados, a cada N dias, quando necessário. | [XNU-116](https://linear.app/jumentix/issue/XNU-116/frequencias-de-protocolo-alem-de-diaria-e-semanal) | `Frequency` em `packages/application/src/schedule-ports.ts` é só `'daily' \| 'weekly'`. `DoseSchedule.today` não gera as outras. XNU-81, Done, entregou o núcleo diário e semanal. |
| Operador grava a correção de caloria. A importação já marca e não inventa. | [XNU-117](https://linear.app/jumentix/issue/XNU-117/correcao-de-caloria-aceita-pelo-operador) | `food-importer.ts` marca `calorie-mismatch` e deixa o número original. `NutrientEstimate` recusa nutriente que já tem valor. `ManageFoodCatalog.edit` só muda nomes. |
| Exclusão da conta pela API, incluindo treino e nutrição, com auditoria e transferência do grupo. | [XNU-118](https://linear.app/jumentix/issue/XNU-118/exclusao-da-conta-pela-api-com-treino-e-nutricao) | O schema tem `ON DELETE CASCADE` nas migrações `20261207200000-training.cjs` e `20261207210000-nutrition.cjs`. `deleteAccountAndGroup` só corre em teste. `apps/client/src/delete-screen.ts` não escreve no Postgres. Relaciona-se com XNU-65, que continua Todo e não descreve este corte. |
| Gravar protocolo como rascunho e excluí-lo. Pausar, retomar e concluir já existem. | [XNU-119](https://linear.app/jumentix/issue/XNU-119/rascunho-e-exclusao-de-protocolo) | `DoseSchedule.create` grava `state: 'active'`. `setState` não aceita rascunho. Não há exclusão de protocolo. Relaciona-se com XNU-58. |

O pipeline de extração permanece fora deste repositório. Um só julgador, a citação literal e a recusa sem chave química são regras desse pipeline. [XNU-115](https://linear.app/jumentix/issue/XNU-115/citacoes-do-composto-no-registro-do-produto) é o registro no produto, não a construção do extrator.

A ordem de entrega da 0007, treino antes de nutrição e marcos depois de M6, já se vê nas migrações `20261207200000-training.cjs` e `20261207210000-nutrition.cjs`. Não há sub-issue para reordenar isso.

## Verificação pedida depois do PR 37

| Pedido | Resultado |
| --- | --- |
| Outras frequências | Aberto. [XNU-116](https://linear.app/jumentix/issue/XNU-116/frequencias-de-protocolo-alem-de-diaria-e-semanal). Diária e semanal estão feitas. |
| Rascunho | O rascunho de treino de 24 horas está feito. O rascunho de protocolo não. [XNU-119](https://linear.app/jumentix/issue/XNU-119/rascunho-e-exclusao-de-protocolo). |
| Exclusão | Apagar dados de treino e de nutrição do membro está feito. Apagar a conta pela API não. [XNU-118](https://linear.app/jumentix/issue/XNU-118/exclusao-da-conta-pela-api-com-treino-e-nutricao). |
| Assume-taken | Feito. Sem sub-issue. |

## Adiado: permanece adiado

A correção da ordem, no mesmo dia, mantém estes itens fora de implementação. Não há sub-issue. Não há plano de implementação neste mapa.

| Item | Porque permanece adiado |
| --- | --- |
| Renomear o repositório `web2solutions/x-nurse`, o scope npm, a chave Linear `XNU` e os nomes dos pacotes | O nome do produto já é x-coach e o host já é x-coach.app. A renomeação técnica é um assunto próprio, fora de treino e nutrição, e não é aberta agora. A decisão 0007 não é reescrita. |
| Vídeo de exercício | Só quando o dono entregar média com direitos. Até lá a página não mostra média. |
| Leaderboard | A regra atual permanece: não há leaderboard. |
| Ranking público | A regra atual permanece: não há contagem pública que ordene membros. |
| Contagem de reações | A reação existe para seguidores aceites. A contagem pública não. |
| Aplicar uma sugestão de carga sem o aceite do membro | A regra atual permanece: a sugestão só vira alvo se for aceite, e não escreve sessão. |
| Registar diário ou sessão para um membro sem conta | A regra atual permanece: sem conta não há diário nem sessão, e ninguém regista por ele. A proteção de quem não tem conta, incluindo um menor, fica como está. |
| Ligar a categoria legal Suplementos ao catálogo de produto | Hoje não está ligada. A categoria do alimento continua legal e separada. |
| Looksmaxxing, blogs, afiliados, listas ranqueadas e ofertas de vendedor | Esses blocos não entram no produto. Nenhum host de origem é nomeado. |
| Nomear aplicações de referência ou o benchmark de treino | Continua proibido. O guarda de nomes rejeita essas cadeias. A lista fica fora do repositório. Não há tarefa que as nomeie. |
| Abrir issues Linear das specs 007 e 008 como trabalho de implementação | Foi um portão de processo, já passado. Não se reabre. |
| Importar um diário de treino a partir da fonte de nutrição | Essa fonte não tem série, repetição e carga. Não se inventam. Não há importação. |
| Guardar diário ou treino só em `localStorage` ou IndexedDB | Os registos continuam no servidor. |

## Prática ao escrever e ao rever

A ordem do dono em 2026-12-08 aplica-se ao escrever código e ao rever código. A regra está na secção 10 de `AGENTS.md`. São oito exigências: boa prática de programação, boas práticas de JavaScript, boas práticas de TypeScript com tipos fortes e coerentes (sem tipo frouxo nem tipos contraditórios numa fronteira), boas práticas de CSS, boas práticas de UX, boas práticas de UI, código limpo, e casos de borda procurados e mitigados nos testes. Esta secção não abre nem agenda nenhum item da secção adiada.

## Consequências

- O trabalho aceite que falta está em XNU-114, XNU-115, XNU-116, XNU-117, XNU-118 e XNU-119, todas filhas de XNU-113.
- O que o mapa marca como implementado não ganha issue nova.
- O que a secção adiada lista não ganha issue e não entra num plano de implementação deste mapa.
- O passo de 2,5 kg fica como omissão do código até o dono o confirmar ou o substituir. Não há issue para o mudar.

## Alternativas consideradas

| Opção | Porque não |
| --- | --- |
| Tratar a spec 007 `Done` como prova | O PR 37 fecha o documento. A ordem pediu o código. |
| Abrir sub-issues para os itens adiados | A correção de 2026-12-08 manda o contrário. |
| Construir o extrator dentro deste repositório | A 0007 deixa o pipeline fora. XNU-115 é só o registro no produto. |
| Marcar a estimativa de ciclo como feita porque o catálogo tem um texto de meia-vida | O texto não calcula frascos, preço nem o fixture. |
