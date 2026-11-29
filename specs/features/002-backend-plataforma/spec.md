# Spec 002: Backend da plataforma

- **Status:** Draft
- **Owner:** Eduardo Almeida
- **Created:** 2026-11-29
- **Last updated:** 2026-11-29
- **Related:** [001 — domínio do MVP](../001-dominio-mvp/spec.md), [003 — backoffice](../003-backoffice/spec.md), [0001 — plataforma](../../decisions/0001-plataforma.md), [0002 — backend e backoffice](../../decisions/0002-backend-backoffice.md)

O backend é o único dono das regras e dos dados do x-nurse. Ele atende dois clientes: o app do cliente (spec 001) e o app de gerenciamento (spec 003). Esta spec descreve o que o backend garante a esses clientes e o que ele faz sozinho (rotinas agendadas, integrações e arquivos). O comportamento de negócio já está na spec 001; aqui ficam os contratos, a isolação, a segurança, as rotinas e a operação.

## 1. Problem

Hoje só existe a interface do cliente. Sem um backend, as regras da spec 001 (estoque derivado de lançamentos, ciclo único por substância e membro, agenda no fuso do grupo, dose assumida, avisos) não têm onde ser garantidas, os dados de saúde não têm um guardião, e a equipe não tem como administrar catálogo, notícias, afiliados e suporte.

## 2. Goals

- Expor uma API única e versionada para o app do cliente e para o backoffice, com contrato publicado.
- Garantir no servidor todas as regras da spec 001, de modo que nenhum cliente consiga violá-las.
- Isolar os dados de cada grupo e separar clientes de operadores.
- Executar sozinho o que depende do tempo: geração de agenda, dose assumida, vencimento, estoque baixo, avisos e taxa de câmbio.
- Guardar arquivos (fotos de progresso, exames, rótulos) com acesso controlado.
- Encapsular as integrações de IA (texto livre, rótulo, exame) sem nunca gravar proposta sem confirmação.
- Registrar auditoria de toda ação de operador e de todo acesso a dado de saúde por operador.

## 3. Non-goals

- Cobrança, plano, preço ou checkout (ver spec 001, FR-032 e FR-033).
- Telas. A interface do cliente é a spec 001 e a do backoffice é a spec 003.
- Recomendação de dose, diagnóstico ou conduta.
- Entrada com conta Apple.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Cliente | Conta do app do cliente (dono ou membro vinculado) | Ler e alterar só o que pertence ao próprio grupo, conforme a spec 001 |
| Visitante | Quem abre link público, feed de calendário, notícia ou link de afiliado | Só o recurso público daquele token ou endereço |
| Operador | Pessoa da equipe no backoffice, com um ou mais papéis da spec 003 | Só as ações do papel, sempre auditadas |
| Sistema | Rotinas agendadas e integrações | Executar sem sessão de pessoa, com identidade própria e auditada |

## 5. User scenarios

### Scenario 1: Cliente confirma uma dose

1. O app envia a confirmação com a sessão do cliente.
2. O backend valida a sessão, o grupo, o estado da dose e o restante do item.
3. Grava o lançamento, recalcula o restante e registra o fato no feed, tudo ou nada.
4. Responde com a dose e o restante atualizados.

### Scenario 2: Fim da janela no modo assumir

1. A rotina agendada encontra doses pendentes cuja janela já terminou, em grupos no modo assumir.
2. Para cada uma, cria o lançamento como tomada, abate o estoque e marca a origem como automática.
3. A pessoa ainda pode desfazer pelo app (spec 001, AC-003.2).

### Scenario 3: Operador edita o catálogo

1. Um editor de catálogo altera a meia-vida de um produto no backoffice.
2. O backend aceita porque o papel permite, grava a nova versão e registra a auditoria com antes e depois.
3. O simulador dos clientes passa a usar o novo valor.

### Scenario 4: Suporte precisa ver dado de saúde

1. Um operador de suporte abre a conta de um cliente; os dados de saúde vêm mascarados.
2. Para ver o conteúdo, informa uma justificativa.
3. O backend libera a leitura por tempo limitado e grava quem viu, o quê, quando e por quê.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | O backend expõe uma API HTTP versionada no caminho (`/v1`). Toda rota tem contrato publicado (formato de entrada, de saída e de erro) gerado a partir do código e verificado em teste. | Must |
| FR-002 | Toda regra de negócio da spec 001 é aplicada no backend. Uma requisição que a viole é recusada com erro de validação ou de regra, sem gravar nada, mesmo que o cliente não a tenha bloqueado. | Must |
| FR-003 | Toda escrita que toca mais de uma entidade (confirmar dose, reconstituir, receber pedido, cadastrar item com ciclo avulso, apagar conta) é atômica: grava tudo ou nada. | Must |
| FR-004 | Clientes entram com e-mail e senha ou com Google e recebem sessão JWT de curta duração com renovação. Sair revoga a renovação. Recuperação e troca de senha existem. [NEEDS CLARIFICATION: confirmação obrigatória de e-mail antes do primeiro uso?] | Must |
| FR-005 | Operadores têm contas separadas das contas de cliente, entram só pelo backoffice e recebem sessão de outra audiência, que a API do cliente não aceita, e vice-versa. Segundo fator é obrigatório para operador. | Must |
| FR-006 | Toda leitura e escrita de cliente é limitada ao grupo da sessão. Um identificador de outro grupo devolve "não encontrado", nunca o dado. | Must |
| FR-007 | Cada ação de operador é checada contra os papéis dele (spec 003). Ação fora do papel é recusada e registrada. | Must |
| FR-008 | A agenda é gerada e regenerada no servidor sempre que uma mudança a afeta, no fuso do grupo, de forma idempotente: gerar duas vezes não duplica dose. | Must |
| FR-009 | Uma rotina agendada fecha as janelas vencidas dos grupos no modo assumir, criando a tomada automática (spec 001, FR-003). | Must |
| FR-010 | Uma rotina agendada detecta vencimento próximo e estoque baixo, cria a notificação no feed do grupo e dispara o aviso no aparelho conforme a preferência (spec 001, FR-025 e FR-047). O mesmo fato não gera aviso repetido. | Must |
| FR-011 | Avisos no aparelho chegam ao app instalado no navegador e aos apps das lojas. O backend guarda os registros de aparelho por conta e descarta os inválidos. | Must |
| FR-012 | Uma rotina agendada atualiza a taxa dólar-real e guarda o histórico com data; a tela usa a taxa vigente (spec 001, FR-042). [NEEDS CLARIFICATION: fonte e frequência da taxa.] | Must |
| FR-013 | Arquivos (fotos de progresso, exames, rótulos) são enviados por endereço assinado e de curta validade, ficam em armazenamento privado por grupo e só são lidos por endereço assinado gerado para quem pode ver. | Must |
| FR-014 | A interpretação de texto livre, de rótulo e de exame passa por um serviço do backend que devolve proposta com campos, ambiguidades e confiança. A proposta não é gravada como dado do cliente até a confirmação (spec 001, NFR-004). | Must |
| FR-015 | Endpoints públicos sem login: link de protocolo, feed de calendário por token (formato iCalendar), feed de notícias e registro de clique de afiliado. Cada um entrega só os campos que a spec 001 permitir e deixa de responder quando revogado. | Must |
| FR-016 | O backend grava auditoria imutável: ações de operador (quem, papel, ação, alvo, antes, depois, quando, de onde), leituras de dado de saúde por operador com a justificativa, mudanças de papel e entradas de operador. | Must |
| FR-017 | Apagar conta ou membro segue a spec 001 (NFR-002) e também remove os arquivos no armazenamento. O pedido pode vir do próprio cliente ou de um operador de suporte; a auditoria guarda quem pediu. | Must |
| FR-018 | O backend serve ao backoffice: busca e leitura de contas e grupos, catálogo e guias com rascunho e publicação, notícias, feedback, afiliados (comissões e saques), operadores e papéis, auditoria, estado das rotinas e taxa de câmbio (spec 003). | Must |
| FR-019 | O catálogo publicado é a fonte que o app do cliente lê. Produto manipulado criado por um grupo pertence só àquele grupo e não aparece no catálogo global. | Must |
| FR-020 | Comissão de afiliado nasce de um evento definido e passa por estados; saque é pedido pelo afiliado e decidido no backoffice. [NEEDS CLARIFICATION: evento que gera comissão, já que o produto é grátis, e os estados de comissão e saque.] | Should |
| FR-021 | Limites de taxa por conta, por endereço e por token público protegem entrada, endpoints públicos e IA. Excesso devolve erro próprio, sem gravar. | Must |
| FR-022 | Toda rotina agendada registra início, fim, itens processados e falhas, e pode ser reexecutada sem duplicar efeito. O backoffice lê esse estado. | Must |
| FR-023 | Erros seguem um formato único: código estável, mensagem traduzível (inglês e português) e, em validação, a lista de campos com problema. | Must |

### Acceptance criteria

- **AC-001.1** — Given o contrato publicado, when a suíte de contrato roda contra a API, then toda rota responde no formato descrito, inclusive nos erros.
- **AC-002.1** — Given um segundo ciclo da mesma substância e membro, when um cliente o envia direto à API, then a API recusa com erro de regra e nada é gravado.
- **AC-003.1** — Given uma falha no meio da confirmação de dose, when a transação aborta, then nem o lançamento nem a mudança de estado da dose existem.
- **AC-004.1** — Given uma sessão de cliente expirada, when o app renova com a credencial de renovação válida, then recebe nova sessão; when a pessoa saiu antes, then a renovação é recusada.
- **AC-005.1** — Given uma sessão de operador, when ela chama uma rota do app do cliente, then a API recusa; and given uma sessão de cliente, when ela chama uma rota do backoffice, then a API recusa.
- **AC-005.2** — Given um operador sem segundo fator configurado, when ele tenta entrar, then só pode configurar o segundo fator antes de usar o backoffice.
- **AC-006.1** — Given um item do grupo A, when um cliente do grupo B pede esse item pelo identificador, then recebe "não encontrado".
- **AC-007.1** — Given um operador só com o papel de suporte, when ele tenta publicar um produto, then a API recusa e a tentativa fica na auditoria.
- **AC-008.1** — Given um uso ativo, when a geração de agenda roda duas vezes para o mesmo período, then existe uma única dose prevista por dia e horário.
- **AC-009.1** — Given um grupo no modo assumir e uma dose pendente cuja janela terminou, when a rotina roda, then a dose fica tomada com origem automática e o estoque baixa; when roda de novo, then nada muda.
- **AC-010.1** — Given um item que vence em 3 dias e preferência de aviso ligada, when a rotina roda duas vezes no mesmo dia, then existe uma notificação e um único aviso no aparelho.
- **AC-012.1** — Given uma nova taxa obtida, when a rotina termina, then a taxa vigente muda e a anterior fica no histórico com sua data.
- **AC-013.1** — Given uma foto do grupo A, when alguém sem permissão pede o arquivo direto ao armazenamento, then o acesso é negado; when o dono do grupo pede, then recebe endereço assinado que expira.
- **AC-014.1** — Given um texto livre, when o serviço de interpretação responde, then nenhum dado do cliente foi gravado até a confirmação.
- **AC-015.1** — Given um token de calendário revogado, when um visitante pede o feed, then a resposta é "não encontrado".
- **AC-016.1** — Given um operador de suporte que pede para ver notas de saúde com justificativa, when a leitura acontece, then a auditoria guarda operador, conta, campos lidos, justificativa e horário.
- **AC-017.1** — Given um pedido de apagamento feito por suporte, when ele termina, then a conta, os dados e os arquivos não podem mais ser lidos, e a auditoria guarda quem pediu.
- **AC-019.1** — Given um manipulado do grupo A, when o grupo B lê o catálogo, then esse manipulado não aparece.
- **AC-021.1** — Given o limite de entrada excedido por um endereço, when chega mais uma tentativa, then a API responde erro de limite e não verifica a senha.
- **AC-022.1** — Given uma rotina que falhou no meio, when ela é reexecutada, then os itens já processados não são processados de novo.
- **AC-023.1** — Given um erro de validação e o idioma português, when a API responde, then o corpo traz o código estável, a mensagem em português e os campos com problema.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Trânsito só por TLS. Em repouso, além da cifra do banco e do armazenamento, os campos de saúde da spec 001 (NFR-001) são cifrados pela aplicação com chave fora do banco. | Revisão do plano e teste de que o valor gravado não é legível sem a chave |
| NFR-002 | Senhas guardadas com hash lento e sal; segredos e chaves fora do repositório. | Revisão e varredura de segredos no CI |
| NFR-003 | Dados hospedados em região compatível com a LGPD. [NEEDS CLARIFICATION: região do banco e do armazenamento; proposta: São Paulo.] | Configuração verificada no plano |
| NFR-004 | Leitura comum da API responde em até 300 ms no percentil 95 com a base de testes de carga; confirmar dose em até 500 ms. | Teste de carga |
| NFR-005 | Backup diário do banco com retenção de 30 dias e restauração testada. [NEEDS CLARIFICATION: retenção desejada.] | Restauração de ensaio registrada |
| NFR-006 | Registros de operação (logs) não contêm dado de saúde, senha nem token; identificam a requisição por um código de correlação. | Teste que busca campos sensíveis nos logs |
| NFR-007 | Cobertura de 99% das linhas de produção por testes de unidade e de ponta a ponta (spec 001, NFR-006), incluindo testes de contrato e de isolamento entre grupos. | Relatório da suíte |
| NFR-008 | Migrações do banco são versionadas, reversíveis quando possível e aplicadas pelo pipeline, nunca à mão em produção. | Pipeline e revisão |
| NFR-009 | A API tolera reenvio: escrita com chave de idempotência enviada pelo cliente não é aplicada duas vezes. | Teste reenviando a mesma confirmação |

## 8. Domain terms and data

Entidades de negócio: ver spec 001, seção 8. Esta spec acrescenta:

| Term | Meaning |
| --- | --- |
| Sessão de cliente | Credencial de curta duração com conta e grupo; renovável enquanto não houver saída |
| Operador | Pessoa da equipe com conta própria do backoffice, segundo fator e papéis |
| Papel | Super admin, editor de catálogo, suporte ou financeiro de afiliados (spec 003) |
| Registro de auditoria | Fato imutável: quem, papel, ação, alvo, antes, depois, justificativa, quando, de onde |
| Execução de rotina | Uma rodada de rotina agendada: nome, início, fim, itens, falhas, estado |
| Taxa de câmbio | Valor dólar-real com data de vigência e fonte |
| Registro de aparelho | Endereço de aviso de um aparelho de uma conta, com plataforma e validade |
| Chave de idempotência | Identificador enviado pelo cliente para que a mesma escrita não se repita |
| Versão de catálogo | Estado rascunho ou publicado de um produto ou guia, com quem publicou |

## 9. Health data and privacy

- **Data involved:** todo o conjunto da spec 001 (perfil de saúde, doses, protocolos, fotos, exames, notas) e os arquivos.
- **Who can see it:** o próprio grupo, conforme a spec 001. Operadores veem dados de saúde só mascarados; o conteúdo exige justificativa, é temporário e fica auditado (papel suporte ou super admin). Editor de catálogo e financeiro de afiliados não veem dado de saúde.
- **At rest and in transit:** NFR-001.
- **Retention and deletion:** conforme spec 001 (NFR-002) e FR-017. A auditoria é mantida após o apagamento, sem o conteúdo de saúde. [NEEDS CLARIFICATION: prazo de retenção da auditoria.]

## 10. Edge cases and errors

- Duas confirmações simultâneas da mesma dose: uma vence, a outra recebe "já confirmada" e o estoque baixa uma vez.
- Rotina e pessoa mexendo na mesma dose ao mesmo tempo: a ação da pessoa prevalece se chegar antes do fechamento da janela.
- Serviço de IA fora do ar ou lento: resposta "indisponível" e o formulário segue manual (spec 001, seção 10).
- Envio de arquivo que não termina: o registro não aponta para arquivo inexistente.
- Taxa de câmbio indisponível: mantém a última taxa e marca a data.
- Registro de aparelho inválido: o aviso falha só para ele, o aparelho é removido e o resto continua.
- Operador removido com sessão aberta: a próxima requisição é recusada.

## 11. Open questions

- [NEEDS CLARIFICATION: confirmação de e-mail obrigatória para clientes?]
- [NEEDS CLARIFICATION: fonte e frequência da taxa dólar-real.]
- [NEEDS CLARIFICATION: região de hospedagem (proposta São Paulo).]
- [NEEDS CLARIFICATION: retenção de backup e de auditoria.]
- [NEEDS CLARIFICATION: provedor de IA para texto, rótulo e exame, e se dados de saúde podem sair para ele.]
- [NEEDS CLARIFICATION: evento que gera comissão de afiliado num produto grátis; estados de comissão e saque.]
- [NEEDS CLARIFICATION: serviço de envio de e-mail (recuperação de senha, convite).]

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-11-29 | Created: backend único para o app do cliente e o backoffice; Supabase Postgres; operadores separados de clientes. | Eduardo Almeida |
