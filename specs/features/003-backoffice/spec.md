# Spec 003: Backoffice (gerenciamento do produto)

- **Status:** Draft
- **Owner:** Eduardo Almeida
- **Created:** 2026-11-29
- **Last updated:** 2026-11-29
- **Related:** [001 — domínio do MVP](../001-dominio-mvp/spec.md), [002 — backend](../002-backend-plataforma/spec.md), [0002 — backend e backoffice](../../decisions/0002-backend-backoffice.md)

O backoffice é a aplicação web interna com que a equipe administra o x-nurse: catálogo e guias, notícias, contas e grupos para suporte, feedback, afiliados, operadores, auditoria e saúde das rotinas. É separado do app do cliente, não vai para as lojas e só aceita operadores.

## 1. Problem

O app do cliente depende de conteúdo e de operação que ninguém consegue manter hoje: o catálogo e os guias públicos precisam ser escritos e corrigidos, as notícias publicadas, os pedidos de suporte e de apagamento atendidos, as comissões e os saques de afiliados decididos. Sem uma ferramenta própria, isso viraria acesso direto ao banco, sem controle de papel nem rastro.

## 2. Goals

- Dar a cada operador só as telas e ações do seu papel.
- Manter catálogo, guias e notícias com rascunho, revisão e publicação.
- Atender clientes sem expor dado de saúde sem justificativa auditada.
- Decidir comissões e saques de afiliados.
- Ver a auditoria, o estado das rotinas e a taxa de câmbio.

## 3. Non-goals

- Cobrança, preço, plano ou reembolso (o produto é grátis).
- Editar doses, estoque ou protocolos de um cliente em nome dele.
- Distribuição nas lojas ou uso no celular como app instalável.
- Recomendar dose ou conduta a cliente.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Super admin | Responsável pela plataforma | Tudo das outras funções, mais operadores, papéis, auditoria completa e configurações |
| Editor de catálogo | Escreve e revisa conteúdo | Produtos, guias públicos, referências, meia-vida, notícias |
| Suporte | Atende clientes | Busca de contas e grupos, feedback, apagamento a pedido, leitura de dado de saúde só com justificativa |
| Financeiro de afiliados | Cuida do programa de afiliados | Afiliados, cliques, comissões, saques |

Um operador pode ter mais de um papel.

## 5. User scenarios

### Scenario 1: Publicar um produto novo

1. O editor cria o produto em rascunho, com os atributos da spec 001 (seção 8, Produto) e a ficha do guia público.
2. Pré-visualiza como o cliente vai ver.
3. Publica. O produto passa a aparecer no catálogo do app e o guia na página pública.

### Scenario 2: Corrigir uma meia-vida

1. O editor abre um produto publicado e altera a meia-vida.
2. A alteração fica como rascunho até ser publicada.
3. Ao publicar, a auditoria guarda o valor anterior e o novo; o simulador passa a usar o novo.

### Scenario 3: Pedido de apagamento de conta

1. O suporte encontra a conta pelo e-mail.
2. Registra o pedido com o motivo e confirma digitando o e-mail da conta.
3. O backend apaga conforme a spec 002 (FR-017). A conta some das buscas e a auditoria guarda o pedido.

### Scenario 4: Aprovar um saque

1. O financeiro abre os saques pendentes de um afiliado.
2. Confere comissões e valor, aprova ou recusa com motivo.
3. Marca como pago depois da transferência feita fora do sistema.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | O backoffice é uma aplicação web separada do app do cliente, com endereço próprio. Só operadores entram; conta de cliente não entra. | Must |
| FR-002 | O operador entra com e-mail, senha e segundo fator. Sem segundo fator configurado, a única tela liberada é a de configurá-lo. A sessão expira por inatividade. [NEEDS CLARIFICATION: tempo de inatividade; proposta: 30 minutos.] | Must |
| FR-003 | Cada tela e cada ação aparece só para os papéis que a permitem (matriz na seção 6.1). O backend recusa mesmo que a tela seja burlada. | Must |
| FR-004 | Super admin convida operador por e-mail, atribui e retira papéis, desativa e reativa operador. Não é possível retirar o último super admin. | Must |
| FR-005 | Editor de catálogo lista, busca e filtra produtos por tipo, categoria e estado (rascunho, publicado, arquivado). | Must |
| FR-006 | Editor cria e edita produto com todos os atributos da spec 001 (Produto), em rascunho. Publicar valida campos obrigatórios e coerência (por exemplo, validade reconstituído só se o produto reconstitui). | Must |
| FR-007 | Editor edita o guia público do produto (spec 001, Guia público do produto), com pré-visualização em inglês e em português antes de publicar. Guia sem os dois idiomas não publica. | Must |
| FR-008 | Arquivar um produto o tira do catálogo para novos cadastros, sem afetar itens de estoque já existentes. | Must |
| FR-009 | Cada publicação guarda versão, quem publicou e quando; o editor vê o histórico e restaura uma versão anterior como novo rascunho. | Should |
| FR-010 | Editor cria, edita, agenda, publica e retira notícias (título, data, fonte, resumo, destino) nos dois idiomas. | Must |
| FR-011 | Suporte busca contas por e-mail, nome ou identificador e vê conta, grupo, membros, contagem de itens, protocolos e último acesso. Dado de saúde aparece mascarado. | Must |
| FR-012 | Suporte ou super admin revela um dado de saúde mascarado informando justificativa; a revelação vale por tempo limitado e gera auditoria (spec 002, FR-016). | Must |
| FR-013 | Suporte registra pedido de apagamento de conta ou de membro, com motivo e confirmação pelo e-mail da conta, e acompanha até concluir (spec 002, FR-017). | Must |
| FR-014 | Suporte reenvia e-mail de recuperação de senha e de confirmação; nunca vê nem define a senha do cliente. | Should |
| FR-015 | Suporte lê o feedback dos clientes, marca como lido, resolvido ou arquivado e anota. | Must |
| FR-016 | Financeiro lista afiliados com código, link, cliques, comissões e saldo. | Must |
| FR-017 | Financeiro aprova ou recusa comissões e saques com motivo, e marca saque como pago com data e referência externa. [NEEDS CLARIFICATION: estados de comissão e saque, alinhados com a spec 002, FR-020.] | Should |
| FR-018 | Super admin consulta a auditoria filtrando por operador, ação, alvo e período, e exporta o resultado. | Must |
| FR-019 | Super admin vê o estado das rotinas agendadas (última execução, duração, itens, falhas) e dispara reexecução. | Must |
| FR-020 | Super admin vê a taxa de câmbio vigente e o histórico, e registra uma taxa manual com motivo quando a fonte falhar. | Should |
| FR-021 | Um painel inicial mostra números agregados sem dado pessoal: contas, grupos, ativos nos últimos 30 dias, itens, protocolos ativos, doses confirmadas por dia, falhas de rotina. | Should |
| FR-022 | Toda ação que altera dado mostra confirmação antes de gravar; ações destrutivas exigem digitar o nome ou e-mail do alvo. | Must |
| FR-023 | A interface existe em inglês e em português. | Must |
| FR-024 | Super admin publica nova versão dos termos de uso e da política de privacidade; clientes passam a ter de aceitar a versão nova (spec 001, Aceite legal). | Should |

### 6.1 Matriz de papéis

| Área | Super admin | Editor de catálogo | Suporte | Financeiro de afiliados |
| --- | --- | --- | --- | --- |
| Operadores e papéis | Escreve | — | — | — |
| Catálogo e guias | Escreve | Escreve | Lê | — |
| Notícias | Escreve | Escreve | Lê | — |
| Contas e grupos | Lê | — | Lê | — |
| Revelar dado de saúde | Com justificativa | — | Com justificativa | — |
| Apagamento a pedido | Escreve | — | Escreve | — |
| Feedback | Escreve | — | Escreve | — |
| Afiliados, comissões, saques | Escreve | — | — | Escreve |
| Auditoria | Lê tudo | Lê as próprias ações | Lê as próprias ações | Lê as próprias ações |
| Rotinas e câmbio | Escreve | — | — | — |
| Termos e privacidade | Escreve | — | — | — |
| Painel agregado | Lê | Lê | Lê | Lê |

### Acceptance criteria

- **AC-001.1** — Given uma conta de cliente, when ela tenta entrar no backoffice, then o acesso é recusado.
- **AC-002.1** — Given um operador sem segundo fator, when ele entra com e-mail e senha, then só vê a configuração do segundo fator.
- **AC-002.2** — Given uma sessão parada além do tempo de inatividade, when o operador age, then precisa entrar de novo.
- **AC-003.1** — Given um operador só com o papel de financeiro, when ele abre o endereço da tela de catálogo, then vê acesso negado e a API também recusa.
- **AC-004.1** — Given um único super admin, when ele tenta retirar o próprio papel, then a ação é recusada.
- **AC-006.1** — Given um produto em rascunho sem tipo, when o editor publica, then a publicação é recusada indicando o campo.
- **AC-006.2** — Given um produto publicado, when o editor muda a meia-vida e publica, then o catálogo do cliente mostra o valor novo e a auditoria guarda antes e depois.
- **AC-007.1** — Given um guia só em português, when o editor publica, then a publicação é recusada pedindo o inglês.
- **AC-008.1** — Given um produto arquivado com itens de estoque de clientes, when o cliente abre um desses itens, then o item continua legível; when cadastra um item novo, then o produto não é oferecido.
- **AC-009.1** — Given três publicações de um produto, when o editor restaura a primeira, then nasce um rascunho com aqueles valores e as publicações não mudam.
- **AC-010.1** — Given uma notícia agendada para amanhã, when chega a hora, then ela aparece no feed público e no app.
- **AC-011.1** — Given uma conta com notas de saúde, when o suporte abre a conta, then as notas aparecem mascaradas.
- **AC-012.1** — Given o suporte revela as notas com justificativa, when o tempo da revelação acaba, then voltam mascaradas e a auditoria guarda a leitura.
- **AC-013.1** — Given um pedido de apagamento confirmado, when o processo termina, then a conta não aparece mais na busca e a auditoria guarda quem pediu e por quê.
- **AC-015.1** — Given um feedback novo, when o suporte marca como resolvido com nota, then o estado e a nota ficam gravados.
- **AC-017.1** — Given um saque pendente, when o financeiro recusa sem motivo, then a ação é bloqueada; with motivo, then o saque fica recusado.
- **AC-018.1** — Given ações de dois operadores, when o super admin filtra a auditoria por um deles, then só as ações dele aparecem.
- **AC-019.1** — Given uma rotina com falha, when o super admin manda reexecutar, then a nova execução aparece com seu resultado.
- **AC-021.1** — Given o painel inicial, when qualquer operador o abre, then nenhum nome, e-mail ou dado de saúde aparece.
- **AC-022.1** — Given um apagamento, when o operador não digita o e-mail exato da conta, then o botão de confirmar não age.
- **AC-023.1** — Given o idioma português, when o operador troca para inglês, then os textos fixos mudam.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | O backoffice não é indexado por buscadores e não compartilha sessão, cookie ou domínio com o app do cliente. | Verificação de cabeçalhos e domínio |
| NFR-002 | Toda ação de escrita gera auditoria antes de devolver sucesso. | Teste que compara ações e auditoria |
| NFR-003 | Funciona nos dois últimos lançamentos de Chrome, Firefox, Safari e Edge, em desktop. | Teste de ponta a ponta em cada navegador |
| NFR-004 | Cobertura de 99% das linhas de produção (spec 001, NFR-006). | Relatório da suíte |
| NFR-005 | Acessibilidade WCAG 2.1 AA nas telas do backoffice. | Verificação automática e revisão manual |
| NFR-006 | [NEEDS CLARIFICATION: restringir acesso por rede (lista de IPs ou VPN)?] | — |

## 8. Domain terms and data

Entidades de negócio: spec 001. Entidades de plataforma: spec 002. Esta spec acrescenta:

| Term | Meaning |
| --- | --- |
| Rascunho de catálogo | Alteração ainda não publicada de produto, guia ou notícia |
| Publicação | Versão publicada, com autor e data |
| Revelação | Liberação temporária de um dado de saúde para um operador, com justificativa |
| Pedido de apagamento | Solicitação de apagar conta ou membro, com motivo, quem pediu, estado e conclusão |
| Estado do feedback | Novo, lido, resolvido, arquivado |

## 9. Health data and privacy

- **Data involved:** dados de conta e grupo para suporte; dado de saúde só via revelação.
- **Who can see it:** ver matriz 6.1. Editor e financeiro nunca veem dado de saúde.
- **At rest and in transit:** como na spec 002 (NFR-001).
- **Retention and deletion:** revelações e pedidos de apagamento ficam na auditoria, sem o conteúdo de saúde revelado.

## 10. Edge cases and errors

- Dois editores alteram o mesmo rascunho: o segundo a salvar é avisado de que o rascunho mudou e decide.
- Operador desativado com a tela aberta: a próxima ação é recusada.
- Apagamento de conta que é dona de um grupo com outros membros com conta: [NEEDS CLARIFICATION: o grupo passa a outro dono ou é apagado?]
- Publicação que deixaria um produto em uso sem dado obrigatório: recusada.
- Exportação de auditoria muito grande: gerada em segundo plano e avisada quando pronta.

## 11. Open questions

- [NEEDS CLARIFICATION: tempo de inatividade da sessão de operador (proposta 30 min).]
- [NEEDS CLARIFICATION: restrição de rede para o backoffice.]
- [NEEDS CLARIFICATION: estados de comissão e saque.]
- [NEEDS CLARIFICATION: destino do grupo quando o dono é apagado e há outros membros com conta.]
- [NEEDS CLARIFICATION: quem pode publicar sozinho e quem precisa de revisão no catálogo (um editor revisa o outro?).]

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-11-29 | Created: backoffice web separado, quatro papéis (super admin, editor de catálogo, suporte, financeiro de afiliados). | Eduardo Almeida |
