# Plan 001: Domínio do MVP

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Approved
- **Author:** Eduardo Almeida
- **Last updated:** 2026-11-29

O cliente é a aplicação Ionic + Vite em TypeScript descrita na decisão 0001. Cada fatia em `apps/client` só desenha e chama o contrato. A regra da spec 001 é imposta pelo backend da spec 002. Este plano não cria comportamento que a spec não peça.

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | A spec 001 está Approved. Este plano não implementa código. |
| II. Spec is source of truth | Pass | Telas e cópia seguem a spec. O servidor recusa o que o cliente deixar passar. |
| III. Testable requirements | Pass | Cada FR aponta para teste de unidade da fatia ou e2e do fluxo. |
| IV. Traceability | Pass | A tabela abaixo cita FR e NFR. |
| V. Explicit uncertainty | Pass | A spec não tem pergunta aberta. |
| VI. Health data is sensitive | Pass | O cliente não guarda dado de saúde fora da sessão. Arquivo sobe por link curto emitido pelo backend. |
| VII. Simplicity | Pass | Uma base de cliente para web, PWA e lojas. |
| VIII. Decisions are recorded | Pass | Decisões 0001 e 0002. |
| IX. Public artifacts stay neutral | Pass | Nenhum produto de referência é nomeado. |

## 2. Approach

O cliente organiza o código por fatia: identidade, perfil, grupo, catálogo, estoque, protocolo, agenda, progresso, simulador, calculadora, comparação, pedido, notícia, afiliado, feedback e compartilhamento. Textos fixos vivem em `packages/i18n`, em inglês e português. O idioma escolhido não reescreve o texto que a pessoa digitou.

Cada escrita manda um `Idempotency-Key`. A sessão é JWT de acesso curto, renovada até a pessoa sair. Conta de e-mail para na tela de confirmação até o endereço ser confirmado. Google entra sem essa tela.

O fuso inicial do grupo é o do aparelho no cadastro. Datas de agenda, peso, aviso e validade mostrada usam o fuso do grupo.

Mapa, sequência de locais, notícia e os três ângulos de foto não têm trava. Não há preço, teto nem checkout.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Fatia identidade: e-mail e senha, Google, sair | e2e de entrada e saída |
| FR-002 | Fatia perfil, limites 500 e 1000 | unitário do formulário e e2e do salvamento |
| FR-003 | Fatia grupo: fuso do aparelho, modo manual ou assumir | e2e dos dois modos |
| FR-004 | Fatia grupo: membros, convite de uso único, membro vinculado limitado às próprias doses e ao próprio progresso | e2e de convite e de membro vinculado |
| FR-005 | Fatia catálogo lendo só o publicado | e2e de busca e ficha |
| FR-006 | Formulário de manipulado na casa | e2e |
| FR-007 | Fatia estoque, custo em dólar | e2e de cadastro |
| FR-008 | Reconstituição e item que já chegou pronto | e2e |
| FR-009 | Editar, duplicar, acabou, descartar | e2e; descarte conserva o histórico |
| FR-010 | Fatia protocolo: rascunho, ativo, pausado, concluído, reutilizar | e2e |
| FR-011 | Formulário de substância com as frequências e os dias obrigatórios | unitário do formulário e e2e |
| FR-012 | Seletor de estoque vinculável | e2e |
| FR-013 | Cliente mostra a recusa de segundo ciclo | e2e direto na API e pela tela |
| FR-014 | Cadastro de item cria ou não o ciclo avulso conforme o vínculo | e2e |
| FR-015 | Usos por membro e copiar configuração | e2e |
| FR-016 | Fases de titulação | e2e |
| FR-017 | Ajuste de dose com motivo | e2e |
| FR-018 | Agenda regenerada no fuso do grupo | e2e que cruza meia-noite UTC |
| FR-019 | Confirmar, editar, rejeitar, desfazer | e2e de estoque |
| FR-020 | Uso avulso, lote retroativo, seringa de 100 UI | e2e |
| FR-021 | Adesão e cobertura do estoque | unitário da apresentação e e2e |
| FR-022 | Sugestão de local, que a pessoa pode ignorar | e2e |
| FR-023 | Peso do dia e fotos frente, lado e costas | e2e; foto não muda o peso |
| FR-024 | Simulador por membro, sem recomendação de dose | e2e |
| FR-025 | Feed do grupo e preferências de aviso | e2e |
| FR-026 | Texto livre vira proposta; nada grava sem confirmar | e2e |
| FR-027 | Foto de rótulo, aviso de qualidade, confirmação | e2e |
| FR-028 | Três calculadoras; cálculo salvo na conta | unitário da conta local de seringa e e2e do salvamento |
| FR-029 | Comparação de dois produtos e marca de estoque | e2e |
| FR-030 | Link público com os campos permitidos | e2e sem sessão |
| FR-031 | Aviso fixo em catálogo, simulador e calculadora | unitário de presença do aviso |
| FR-032 | Nenhuma tela de teto ou recusa por plano | e2e de criação além de qualquer quantidade |
| FR-033 | Nenhum checkout | revisão de rotas e e2e de cadastro |
| FR-034 | Pedido: aberto, a caminho, recebido, cancelado | e2e de receber item |
| FR-035 | Gastos por mês e por ano | e2e |
| FR-036 | Notícia com os cinco campos, fora e dentro da conta | e2e |
| FR-037 | Afiliado: código, link, comissão no cadastro, saque | e2e |
| FR-038 | Janelas manhã, tarde e noite | e2e de confirmar e rejeitar a janela |
| FR-039 | Injeção combinada com local e nota | e2e |
| FR-040 | Exame por foto, PDF ou digitado; qualquer analito confirmado | e2e |
| FR-041 | `packages/i18n` e troca de idioma | e2e do mesmo fluxo nos dois idiomas |
| FR-042 | Custo em dólar e conversão pela taxa corrente | e2e com taxa fixa de teste |
| FR-043 | Mesmo cliente: web, PWA e builds de loja | build dos três alvos |
| FR-044 | Lista inicial de oito locais, acréscimo, mapa e sequência | e2e |
| FR-045 | Tela do token de calendário e revogação | e2e do feed sem login |
| FR-046 | Restante e estados baixo e vencido só como leitura | unitário; o cliente não envia restante editado |
| FR-047 | Preferência de aviso: ligado, janela e antecedência | e2e |
| NFR-001 | Sessão e links curtos; outro grupo recebe não encontrado | e2e de isolamento |
| NFR-002 | Apagar conta ou membro, e sucessão para a conta mais antiga | e2e |
| NFR-003 | Relógio do grupo | e2e de meia-noite UTC |
| NFR-004 | Proposta não grava sozinha | e2e de FR-026 e FR-027 |
| NFR-005 | Validação de peso, volume, dose e vírgula decimal | unitário do formulário e contrato |
| NFR-006 | Meta de 99% no cliente de produção | relatório da suíte |
| NFR-007 | Paridade inglês e português | e2e |

## 4. Data model

O cliente não tem banco. O modelo gravado é o da spec 001, seção 8, implementado no plano 002. No aparelho ficam só idioma, sessão e rascunho de formulário ainda não enviado. Cálculo salvo, preferência de aviso e o resto ficam na conta.

## 5. Interfaces and contracts

As telas falam com `/v1/app/*` e, sem sessão, com `/v1/public/*`, nos formatos de `packages/contracts`. Erro traz código estável, mensagem traduzida e, na validação, os campos. O feed de calendário é iCalendar. Compartilhar protocolo ou comparação usa a folha do sistema com o texto que o backend devolve, sem dado de saúde.

## 6. Security and privacy

O membro vinculado só pede as próprias doses e o próprio progresso. O dono pede o grupo. Visitante de link e de calendário recebe só os campos da spec. Foto e exame sobem por URL assinada e curta. O cliente não envia dado de saúde a um modelo de fora. Catálogo, simulador e calculadora mostram que são organização, não recomendação.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A tela aceita o que a regra recusa | O backend recusa e o cliente mostra o erro sem gravar localmente |
| Loja e web divergem | Um código; o que é de loja fica na borda de build |
| Fuso do aparelho diferente do grupo | Toda data de domínio usa o fuso do grupo |

## 8. Decisions

[0001](../../decisions/0001-plataforma.md) e [0002](../../decisions/0002-backend-backoffice.md).

## 9. Rollout

Nenhum flag. O catálogo inicial entra pelo caminho da decisão 0002 antes da primeira conta de produção. Rollback é o deploy anterior do cliente; o contrato versionado não quebra clientes já instalados na mesma versão maior.
