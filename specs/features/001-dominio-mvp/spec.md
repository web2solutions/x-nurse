# Spec 001: Domínio do MVP

- **Status:** Approved
- **Owner:** Eduardo Almeida
- **Created:** 2026-11-28
- **Last updated:** 2026-11-29
- **Related:** [0001 — plataforma](../../decisions/0001-plataforma.md)

O MVP entrega o domínio já mapeado: uma pessoa organiza, para si e para o grupo, o estoque, a reconstituição, os protocolos, a agenda de doses e o registro de uso de substâncias de autoadministração (peptídeos, esteroides, SARMs, suplementos e insumos). O produto registra e calcula. Não prescreve e não dá conselho médico.

O mapa de domínio usado como fonte fica fora deste repositório. Esta spec descreve o x-nurse por conta própria. Comportamentos incoerentes observados no levantamento não são requisitos; as regras abaixo são o comportamento coerente.

## 1. Problem

Quem se autoadministra essas substâncias, ou cuida de alguém do grupo, precisa saber o que tem em estoque, como diluir, qual dose cabe a cada pessoa, o que vence hoje e o que já foi usado. Sem isso o controle fica em anotações soltas, o estoque diverge do uso e o histórico se perde.

## 2. Goals

- Cadastrar o catálogo, o estoque, a reconstituição e o custo do que a casa possui.
- Definir protocolos e ciclos por membro, com frequência, padrão de ciclo, fases e ajuste de dose registrado.
- Gerar a agenda, confirmar, pular, desfazer e lançar uso avulso ou retroativo, abatendo o estoque.
- Mostrar adesão, alertas de vencimento e estoque baixo, progresso corporal e uma curva de concentração relativa.
- Preencher rascunhos a partir de texto livre ou foto de rótulo, sempre com confirmação da pessoa antes de gravar.
- Cobrir o domínio inteiro: pedidos, gastos, notícias, afiliados, pilha de rotina, injeção combinada, dose assumida, exame por foto ou PDF, mapa de aplicação e calendário público. O produto é grátis: sem preço, sem teto e sem checkout.
- Funcionar no navegador, em desktop e celular, como aplicativo instalável, e como cliente distribuído nas lojas da Apple e do Google. Interface em inglês e em português.

## 3. Non-goals

- Prescrever dose, diagnosticar ou recomendar substância. Exame guardado ou lido de arquivo não vira laudo nem conduta.
- Copiar texto, catálogo ou marca de outro produto.
- Entrar com conta Apple. Entram e-mail com senha e Google.
- Cobrar, mostrar preço, aplicar teto de plano ou abrir checkout. Isso fica para uma spec posterior.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Dono | Pessoa com conta que cria o grupo | Estoque, protocolos, agenda, progresso e membros do grupo |
| Membro com conta | Pessoa convidada e vinculada a um membro da família | Vê e altera só as próprias doses e o próprio progresso |
| Membro sem conta | Dependente, parceiro ou criança registrado só como sujeito das doses | Não entra sozinho; o dono registra por ele |
| Visitante do link | Quem abre um protocolo compartilhado ou um convite | Ver só o que o link permite, sem o restante da casa |

## 5. User scenarios

### Scenario 1: Do frasco lacrado à dose de hoje

1. A pessoa escolhe um produto do catálogo e cadastra um item lacrado, com massa e volume previstos.
2. Reconstitui informando o volume de diluente. O item passa a em uso, com concentração e validade calculadas.
3. O ciclo daquele membro gera a dose do dia.
4. No painel, a pessoa confirma a dose. O estoque restante diminui na quantidade usada.

### Scenario 2: Protocolo com mais de uma substância

1. A pessoa cria um protocolo em rascunho: nome, membro principal, início e substâncias, cada uma com dose, unidade, frequência e padrão de ciclo.
2. Pode vincular um item de estoque em uso, ou deixar para depois.
3. Ativa o protocolo. Substância sem estoque vinculado permanece visível como incompleta e não gera dose.
4. Ao cadastrar um item já apontando para esse protocolo, o vínculo acontece e nenhuma segunda ciclo é criado para a mesma substância e o mesmo membro.

### Scenario 3: Uso fora da pendência

1. Pela calculadora de dose, a pessoa registra um uso avulso. O estoque baixa e o lançamento não exige pendência do dia.
2. Também pode lançar doses retroativas em lote. A soma abate o estoque. Se o lote cobre a dose de hoje, ela fica confirmada.

### Scenario 4: Grupo

1. O dono adiciona um membro (dependente, parceiro ou criança).
2. Gera um convite. Outra pessoa com conta aceita e passa a ser aquele membro.
3. Doses, ciclos, agenda e simulador são do membro, não da conta.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Uma pessoa cria conta e entra com e-mail e senha, ou com Google. A sessão identifica a conta e o grupo dela. Ela sai quando quiser. | Must |
| FR-002 | O perfil guarda nome de exibição, e-mail de contato, celular, peso, altura, sexo biológico, data de nascimento, nível de atividade, tipo de treino, objetivos (até 500 caracteres) e notas de saúde (até 1000). | Must |
| FR-003 | Cada conta dona tem um grupo, com nome, fuso e modo de confirmação: manual ou assumir como tomada. O fuso inicial é o do aparelho no momento em que a conta nasce; a pessoa pode mudar. No modo manual nada entra como tomada sem um ato. No modo assumir, a dose prevista vira tomada ao fim da janela se ninguém rejeitar, e a pessoa pode desfazer. | Must |
| FR-004 | O grupo tem membros com nome, papel (dono, dependente, parceiro ou criança), notas e ativo/inativo. O dono é um membro vinculado à conta. Um dependente pode receber um convite de uso único. Um membro com conta vê e altera só as próprias doses e o próprio progresso. | Must |
| FR-005 | O catálogo tem produtos com tipo (peptídeo, esteroide, SARM, suplemento, insumo), categoria, forma, via padrão, quantidade e unidade padrão, meia-vida humana quando existir, se precisa de refrigeração, validade lacrado e validade depois de reconstituído, dose e frequência sugeridas, e texto descritivo escrito para este produto. O catálogo inicial vem de outro aplicativo da mesma autoria e é publicado como texto deste produto. | Must |
| FR-006 | A pessoa cria um produto manipulado: nome da fórmula e componentes (nome, quantidade, unidade). Ele entra no catálogo da casa. | Must |
| FR-007 | Um item de estoque instancia um produto no grupo: datas de compra, chegada e validade, quantidade total e restante, unidade, modo massa+volume ou concentração+volume, apelido, fornecedor, lote, custo, refrigeração, notas e quem vai usar. | Must |
| FR-008 | Item lacrado reconstituído recebe data, volume de diluente, concentração (quantidade total / volume), validade = data da reconstituição + validade do produto reconstituído, e estado em uso. O histórico ganha um lançamento de quantidade zero anotando a reconstituição. Item que já chegou pronto usa a validade de reconstituído desde o cadastro, e só passa a em uso quando a pessoa abre. | Must |
| FR-009 | A pessoa edita o item, duplica para um rascunho pré-preenchido que só grava ao confirmar, marca como acabou ou descarta. Acabou tira o item do estoque ativo, arquiva, conserva o histórico e para de gerar dose. Descartar é irreversível na visão de estoque e conserva o histórico de uso. | Must |
| FR-010 | Um protocolo tem nome, descrição, membro principal, início, término previsto, notas e estado rascunho, ativo, pausado ou concluído. A pessoa salva rascunho, ativa, pausa, retoma, conclui e apaga. Concluir grava a data real de fim. Reutilizar cria uma cópia em rascunho. Editar estoque não reativa protocolo concluído. | Must |
| FR-011 | Cada substância do protocolo tem dose, unidade (mcg, mg, g, ml, UI, cápsula ou comprimido), frequência, um ou dois horários, dias da semana quando a frequência exige, padrão de ciclo (contínuo, duração fixa, liga/desliga ou personalizado), dias ligado/desligado, repetições, deslocamento de início e instruções. Frequências: diária, duas vezes ao dia, N vezes por semana (2 a 6), semanal, quinzenal, dias alternados, a cada N dias, e quando necessário. Semanal, quinzenal e N vezes por semana exigem os dias da semana antes de entrar na agenda. Dias alternados não pede dia nem intervalo. | Must |
| FR-012 | Estoque vinculável é só item em uso, não vencido, com restante efetivo. A pessoa vincula ou troca o item da substância. Sem vínculo, a substância fica incompleta e não gera dose. | Must |
| FR-013 | Existe no máximo um ciclo não concluído (rascunho, ativo ou pausado) por substância e por membro. Vale para protocolo explícito, ciclo avulso e duplicação. A tentativa extra é recusada, com a mesma regra em todos os caminhos. | Must |
| FR-014 | Cadastrar um item sem vínculo a um protocolo existente cria um ciclo avulso (protocolo + substância + uso daquele membro) com a dose sugerida do catálogo. Esse ciclo aparece na lista de protocolos e obedece FR-013. Se o item nasce vinculado a um protocolo, nenhum ciclo extra é criado. | Must |
| FR-015 | Cada substância pode ser usada por vários membros, cada um com dose, frequência, dias, horários, via e instruções próprios. Dá para copiar a configuração de outro membro. | Must |
| FR-016 | O uso de um membro pode ter fases de titulação em ordem. Cada fase tem dose, unidade, frequência, horários e termina por número de doses ou por data. | Must |
| FR-017 | Ajustar a dose grava valor anterior, valor novo, frequência anterior e nova quando mudar, data de efeito, motivo (titulação para cima, titulação para baixo, efeito colateral, tolerância, otimização ou manual) e nota opcional. | Must |
| FR-018 | Depois de mudança que afeta a agenda, as doses pendentes são regeneradas. A dose do dia só existe com uso ativo de membro ligado a item em uso. Item vazio, descartado, vencido ou só lacrado não gera dose futura. Dia e hora são os do fuso do grupo: a data que a pessoa escolhe é a data que permanece. | Must |
| FR-019 | Na dose pendente a pessoa confirma, edita quantidade, unidade e nota, rejeita, desfaz a rejeição e devolve uma confirmação para pendente. Confirmar abate o restante. Devolver a pendência restitui o restante. Rejeitar não abate. | Must |
| FR-020 | Uso avulso abate o estoque sem pendência. Uso retroativo em lote abate a soma. Unidade prática e volume a puxar (referência de seringa de 100 unidades) aparecem quando o item tem concentração. | Must |
| FR-021 | A adesão de um uso mostra, no período, doses previstas, tomadas, puladas e o percentual. Mostra também até quando o estoque cobre. | Must |
| FR-022 | Quando a via é injetável, a dose sugere um local de aplicação em rodízio. A pessoa pode seguir ou ignorar a sugestão. | Must |
| FR-023 | A pessoa registra peso do dia, com nota, e anexa fotos de frente, de lado e de costas sem alterar o peso já gravado. Compara de duas a quatro fotos. Apaga um registro e as fotos dele. | Must |
| FR-024 | O simulador, por membro, desenha a curva de concentração relativa ao platô só das substâncias com ciclo ativo e meia-vida humana no catálogo. As demais aparecem como indisponíveis, com o motivo. Mostra hoje, pico, vale, acúmulo e tempo até o platô. A pessoa pode informar um valor próprio de testosterona total e a data da coleta para posicionar esse ponto; sem dose anterior à coleta, o cálculo usa a média do ciclo. O gráfico não recomenda dose. | Must |
| FR-025 | O grupo vê um feed: protocolo iniciado, dose confirmada, item reconstituído, vencimento e estoque baixo. A pessoa ajusta preferências de aviso. | Must |
| FR-026 | A pessoa descreve um protocolo em texto livre. O sistema propõe dose, unidade, frequência, padrão de ciclo, dias e horário, e lista ambiguidades. Nada é gravado até a pessoa confirmar. O ajuste assistido de uma substância já existente aplica os campos confirmados e o motivo confirmado, sem descartar dias nem horário. | Must |
| FR-027 | A pessoa envia foto de rótulo. O sistema avisa se a imagem parece ruim e ainda assim deixa enviar. A resposta propõe nome, tipo, quantidade, unidade, forma e se já veio reconstituído, com indicação de confiança baixa. O formulário só grava depois da confirmação. | Must |
| FR-028 | A calculadora de dose mostra a dose vigente do ciclo (não a sugestão antiga do catálogo) e a unidade real do item. A calculadora de concentração recebe a massa total, o volume de diluente e a dose alvo em micrograma ou miligrama, e mostra unidades por dose, doses totais, concentração, a marca na seringa e cenários de dose. A calculadora de combinação aceita de dois a seis componentes. No modo proporcional, um é a âncora, a pessoa pode trocar a âncora, e a dose dos outros segue a proporção das massas. No modo livre, cada componente tem a própria dose. O resultado mostra as unidades da combinação por dose, o total de doses e a divisão de cada componente. A pessoa pode nomear e apagar um cálculo salvo. O cálculo salvo fica na conta. | Must |
| FR-029 | A pessoa compara dois produtos do catálogo (categoria, mecanismo, benefícios, riscos, dose habitual, frequência, via e validade após reconstituição) e vê se algum já está no estoque. | Must |
| FR-030 | A pessoa gera e revoga um link de leitura de um protocolo. O link não exige a conta do dono. O visitante vê nome, substâncias, doses e horários. Não vê estoque, nota de saúde nem progresso. | Must |
| FR-031 | Texto de catálogo, simulador e calculadora deixam claro que são organização e conta, não recomendação de uso. | Must |
| FR-032 | A conta usa o produto inteiro. Nenhuma ação é recusada por plano, preço ou quantidade máxima de recurso. | Must |
| FR-033 | Criar a conta e usar o produto não pede cartão e não abre checkout. | Must |
| FR-034 | Um pedido tem data, valor, itens e estado: aberto, a caminho, recebido ou cancelado. Receber um item cria ou atualiza estoque no estado chegando e pode vincular a um protocolo. | Must |
| FR-035 | Gastos do período somam pedidos e custos de estoque, por mês e por ano. | Must |
| FR-036 | Notícias têm título, data, fonte, resumo e destino, e só esses campos. O feed público existe e o mesmo feed abre dentro da conta. | Must |
| FR-037 | Um afiliado tem código, link, cliques, comissões e pedidos de saque. Sem cupom de preço. A comissão nasce quando alguém cria conta pelo link. Comissão: pendente, aprovada, recusada ou paga. Saque: pedido, aprovado, recusado ou pago. | Must |
| FR-038 | Doses do dia agrupam em janelas de rotina. A pessoa confirma ou rejeita a janela inteira. | Must |
| FR-039 | Vários usos do mesmo membro, no mesmo horário, podem formar uma injeção combinada: um disparo, vários produtos, um abate por produto, um local e uma nota. | Must |
| FR-040 | A pessoa envia foto ou PDF de exame, ou digita o resultado. O arquivo e os valores ficam no membro. Não há lista fechada de analitos: a pessoa confirma qualquer analito, com valor e unidade. Testosterona total aceita ng/dL, ng/mL e nmol/L. A leitura automática só grava o que a pessoa confirmar. Não há texto de conduta. | Must |
| FR-041 | Toda interface fixa existe em inglês e em português. A pessoa troca o idioma. Texto que ela mesma escreveu permanece como foi escrito. | Must |
| FR-042 | Custo de item e de pedido é gravado em dólar. A tela mostra esse valor e a conversão em real. A conversão usa a PTAX do Banco Central, atualizada de hora em hora. | Must |
| FR-043 | O mesmo produto abre no navegador de desktop e de celular, instala como aplicativo e também é o cliente distribuído nas duas lojas. | Must |
| FR-044 | Local de aplicação tem sugestão em rodízio, mapa corporal e sequência por substância. Mapa e sequência estão disponíveis para toda conta. A lista inicial é abdômen, coxa, deltoide e glúteo, cada um esquerdo e direito. A pessoa pode acrescentar locais. | Must |
| FR-045 | Um token público entrega a agenda do grupo sem login: horário, substância, dose e membro. Sem nota de saúde e sem estoque. Revogar o token mata o feed. | Must |
| FR-046 | O restante do item é a soma dos lançamentos de uso, não um número editado à parte. Estado baixo e vencido derivam dessa conta e da validade. | Must |
| FR-047 | Aviso no aparelho respeita a preferência: ligado ou não, janela de horário e antecedência. | Must |

### Acceptance criteria

- **AC-001.1** — Given uma conta nova, when a pessoa entra com e-mail e senha, then a sessão expõe a conta e o grupo dela.
- **AC-001.2** — Given uma pessoa sem conta, when ela entra com Google, then nasce ou reabre a conta daquele provedor e a sessão identifica a conta.
- **AC-002.1** — Given um perfil, when a pessoa salva peso, altura e notas de saúde, then a leitura seguinte devolve esses valores e recusa objetivos acima de 500 caracteres ou notas acima de 1000.
- **AC-003.1** — Given o modo manual, when uma dose pendente não é tocada, then ela continua pendente e o estoque não muda.
- **AC-003.2** — Given o modo assumir como tomada e uma janela já encerrada, when ninguém rejeitou a dose, then ela fica tomada, o estoque baixa, e desfazer devolve a pendência e o estoque.
- **AC-004.1** — Given um dependente, when o dono gera convite e outra conta aceita, then esse membro fica vinculado à conta que aceitou e as doses seguintes são desse membro.
- **AC-005.1** — Given um produto com validade lacrado e validade reconstituído distintas, when ele é lido no catálogo, then os dois prazos e a meia-vida (se houver) voltam no cadastro.
- **AC-006.1** — Given uma fórmula com dois componentes, when a pessoa salva o manipulado, then ele aparece no catálogo da casa com a composição.
- **AC-007.1** — Given um injetável já líquido, when a pessoa cadastra em modo concentração + volume, then o total é concentração × volume e o item não pede reconstituição.
- **AC-008.1** — Given 10 mg lacrados e validade reconstituído de 60 dias, when a pessoa reconstitui com 2 ml, then o estado fica em uso, a concentração é 5 mg/ml, a validade é a data local da reconstituição mais 60 dias, e o histórico tem um lançamento de quantidade zero.
- **AC-008.2** — Given um item cadastrado já pronto, when ele é salvo, then a validade usa o prazo de reconstituído, não o prazo lacrado, e o estado só vira em uso quando a pessoa abre.
- **AC-009.1** — Given um item em uso, when a pessoa marca acabou, then ele sai do estoque ativo, aparece nos arquivados, o histórico permanece e a agenda futura desse item some.
- **AC-009.2** — Given um item, when a pessoa duplica e confirma sem violar FR-013, then o novo item existe; when a confirmação violaria FR-013, then nada é criado e a pessoa vê a recusa.
- **AC-010.1** — Given um protocolo ativo, when a pessoa conclui, then o estado é concluído e a data de fim é o dia local; when depois ela edita o item vinculado, then o protocolo continua concluído.
- **AC-010.2** — Given um protocolo pausado, when a pessoa retoma, then volta a ativo; when conclui a partir da pausa, then fica concluído.
- **AC-011.1** — Given frequência semanal ou quinzenal sem dia da semana, when a pessoa tenta ativar ou gerar agenda, then a agenda não é criada e a pessoa é obrigada a escolher o dia.
- **AC-011.2** — Given dois horários, when a pessoa apaga o segundo e salva, then fica um horário só.
- **AC-012.1** — Given um item lacrado e um item em uso, when a pessoa busca estoque vinculável, then só o item em uso e não vencido aparece.
- **AC-013.1** — Given um ciclo não concluído da substância S para o membro M, when qualquer caminho tenta criar outro (protocolo, ciclo avulso ou duplicar), then a operação é recusada e o ciclo original permanece o único.
- **AC-014.1** — Given um item novo sem protocolo escolhido, when ele é salvo para o membro M, then existe um protocolo visível na lista com essa substância e esse membro.
- **AC-014.2** — Given um protocolo ativo da mesma substância, when o item é salvo já vinculado a ele, then o vínculo é feito e não surge um segundo ciclo.
- **AC-015.1** — Given uma substância com um membro, when a pessoa adiciona outro copiando a configuração e altera a dose, then cada membro conserva a própria dose.
- **AC-016.1** — Given um uso, when a pessoa define fase 1 de N doses e fase 2 até uma data, then a agenda usa a dose da fase vigente.
- **AC-017.1** — Given uma dose vigente, when a pessoa ajusta com motivo de titulação para baixo, then o histórico mostra o par anterior/novo, o motivo e a data de efeito.
- **AC-018.1** — Given um uso ativo com item em uso e dose prevista para hoje no fuso do grupo, when a agenda é gerada, then a pendência cai no dia local de hoje.
- **AC-018.2** — Given um item vazio, descartado, vencido ou ainda lacrado, when a agenda é gerada, then esse item não recebe dose futura.
- **AC-019.1** — Given restante de 10 mg e dose de 0,5 mg, when a pessoa confirma, then o restante é 9,5 mg; when devolve para pendente, then o restante volta a 10 mg e a dose fica pendente.
- **AC-019.2** — Given uma pendência, when a pessoa rejeita, then o estoque não muda e a dose não conta como tomada; when desfaz a rejeição, then ela volta a pendente.
- **AC-020.1** — Given um item em uso, when a pessoa lança uso avulso, then o restante cai na quantidade lançada e não é preciso haver pendência.
- **AC-020.2** — Given duas doses retroativas que somam a dose de hoje, when a pessoa lança o lote, then o estoque cai a soma e a pendência de hoje fica confirmada.
- **AC-021.1** — Given três doses previstas, uma tomada e uma pulada, when a pessoa abre a adesão, then vê 3 previstas, 1 tomada, 1 pulada e o percentual correspondente.
- **AC-022.1** — Given uma via injetável e um local sugerido, when a dose do dia é exibida, then a sugestão aparece e a pessoa confirma mesmo se ignorar o local.
- **AC-023.1** — Given um peso de 80 kg no dia, when a pessoa anexa uma foto sem editar o peso, then o peso do dia continua 80 kg.
- **AC-023.2** — Given dois registros, when a pessoa apaga um, then some o registro e as fotos dele, e o outro permanece.
- **AC-024.1** — Given um membro com um ciclo ativo de substância com meia-vida e outro sem, when abre o simulador, then só a primeira entra na curva e a segunda aparece com o motivo da exclusão.
- **AC-024.2** — Given um valor de testosterona total e a data da coleta, when a pessoa calibra, then o ponto aparece na curva sem texto de recomendação de dose.
- **AC-025.1** — Given reconstituição, confirmação de dose e protocolo ativado, when a pessoa abre o feed do grupo, then os três fatos aparecem no dia local.
- **AC-026.1** — Given um texto livre ambíguo, when o sistema devolve uma proposta, then nada é gravado até a pessoa confirmar, e a confirmação grava dose, unidade, frequência, dias, horário e motivo escolhidos.
- **AC-027.1** — Given uma foto de rótulo, when a extração volta com confiança baixa, then o formulário mostra a proposta e o aviso, e só grava depois da confirmação.
- **AC-028.1** — Given um ciclo ajustado de 5 g e sugestão de catálogo de 9 g, when a pessoa abre a calculadora dessa substância, then a dose exibida é 5 g.
- **AC-028.2** — Given três componentes com um âncora, when a pessoa calcula, then vê quantidade por dose, total e a divisão de cada componente.
- **AC-029.1** — Given dois produtos, um deles no estoque, when a pessoa compara, then vê os atributos lado a lado e a marca de que um está no estoque.
- **AC-030.1** — Given um protocolo compartilhado, when um visitante sem conta abre o link, then vê o protocolo em leitura; when o dono revoga, then o link deixa de abrir.
- **AC-031.1** — Given catálogo, simulador ou calculadora, when a tela é exibida, then há aviso visível de que o conteúdo não é recomendação de uso.
- **AC-032.1** — Given uma conta com qualquer quantidade de itens, protocolos, membros, fotos ou registros, when a pessoa cria mais um, then a criação não é recusada por plano.
- **AC-033.1** — Given uma pessoa sem conta, when ela cria a conta ou entra, then nenhum cartão é pedido e nenhuma tela de pagamento abre.
- **AC-034.1** — Given um pedido com um item, when a pessoa marca recebido, then existe item de estoque em estado chegando ligado àquele item de pedido.
- **AC-035.1** — Given pedidos e custos no mês, when a pessoa abre gastos, then o total do mês e o do ano aparecem.
- **AC-036.1** — Given uma notícia publicada, when um visitante abre o feed público, then vê título, data, fonte e resumo.
- **AC-037.1** — Given um afiliado, when outra pessoa abre o link dele, then o clique fica registrado nesse afiliado.
- **AC-038.1** — Given três doses na mesma janela, when a pessoa confirma a janela, then as três ficam tomadas.
- **AC-039.1** — Given dois usos agrupados numa injeção, when a pessoa confirma o disparo, then cada produto abate a própria quantidade e os dois lançamentos apontam para o mesmo grupo.
- **AC-040.1** — Given uma foto de exame, when a leitura devolve valores, then nada é gravado até a pessoa confirmar, e o registro não contém recomendação de conduta.
- **AC-041.1** — Given o idioma inglês, when a pessoa troca para português, then os textos fixos da tela mudam e o nome que ela digitou no item não muda.
- **AC-042.1** — Given um item com custo de 10 dólares e uma taxa vigente, when a pessoa abre o item, then vê 10 dólares e o valor em reais pela taxa.
- **AC-043.1** — Given o produto instalado no celular e aberto no navegador de desktop, when a pessoa entra na mesma conta, then vê o mesmo grupo e o mesmo estoque.
- **AC-044.1** — Given uma via injetável e uma sequência de locais, when a dose do dia aparece, then a sugestão é o próximo local da sequência.
- **AC-045.1** — Given um token de calendário ativo, when um visitante abre o feed, then recebe a agenda liberada; when o dono revoga, then o feed deixa de abrir.
- **AC-046.1** — Given dois lançamentos que somam 1 mg, when a pessoa lê o item, then o restante é o total menos 1 mg, mesmo que alguém tente gravar outro restante à mão.
- **AC-047.1** — Given aviso desligado, when uma dose entra na janela, then o aparelho não recebe aviso.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Dados de saúde e de uso só são lidos por quem a spec autoriza. Em trânsito vão cifrados. Em repouso, os campos de perfil de saúde, doses, fotos de progresso, notas e valores de exame ficam cifrados. | Revisão do desenho no plano e teste de que outro grupo não lê o recurso |
| NFR-002 | Apagar a conta remove a conta. Se nenhum outro membro tem conta, saem também o grupo, os membros, o estoque, os protocolos, a agenda, as fotos e o feed. Se outro membro tem conta, o grupo passa ao membro cuja conta é a mais antiga. Apagar um membro remove as doses e o progresso daquele membro. | Teste do apagamento e leitura posterior vazia |
| NFR-003 | Dia civil e relógio seguem o fuso do grupo em agenda, peso, notificações e validade mostrada. | AC-018.1 e um caso que cruza meia-noite UTC |
| NFR-004 | Proposta automática (texto ou foto) nunca grava sozinha. | AC-026.1 e AC-027.1 |
| NFR-005 | Peso acima de 700 kg, volume de diluente nulo ou negativo, e dose negativa são recusados com erro de validação, sem gravar. Número com vírgula decimal (1,5) grava 1,5 e não 1. | Teste de cada entrada inválida e de um decimal com vírgula |
| NFR-006 | Testes de unidade e de ponta a ponta cobrem 99% das linhas do código de produção. | Relatório da suíte |
| NFR-007 | Não existe tela de produção só num idioma. Inglês e português cobrem os mesmos fluxos. | Percorrer um fluxo em cada idioma |

## 8. Domain terms and data

Cada entidade abaixo é o contrato de dados do MVP. Atributo marcado **em aberto** não foi observado; não completar por chute. O produto desta versão não grava plano, preço, teto, assinatura nem cupom. Atributo **derivado** não se grava à parte.

### Conta

| Atributo | Regra |
| --- | --- |
| Identificador | Está |
| Nome, e-mail | E-mail único |
| Telefone, momento em que o telefone foi pedido | Opcional |
| Grupo | Uma conta dona tem um |
| Dono do grupo, admin, afiliado | Sim ou não |

### Perfil

| Atributo | Regra |
| --- | --- |
| Nome de exibição, e-mail de contato, celular | Nome obrigatório |
| Peso (kg), altura (cm) | Peso no máximo 700 |
| Sexo biológico | Masculino, feminino ou outro |
| Data de nascimento | Dia local |
| Nível de atividade | Sedentário, moderado, ativo, atleta |
| Tipo de treino | Musculação, cardio, misto, nenhum |
| Objetivos | Até 500 caracteres |
| Notas de saúde | Até 1000 caracteres |

### Grupo

| Atributo | Regra |
| --- | --- |
| Identificador, nome, dono | Nome obrigatório |
| Fuso | Default em aberto; a pessoa escolhe |
| Modo de confirmação | Manual ou assumir como tomada |
| Quando a agenda foi gerada | Derivado da última geração |
| Código de convite do grupo | Opcional |

### Membro

| Atributo | Regra |
| --- | --- |
| Identificador, nome, grupo | Nome obrigatório |
| Papel | Dono, dependente, parceiro, criança |
| Ativo, notas, apagado em | Apagado em só quando removido |
| Conta vinculada | Vazia se não tem conta |
| Código de convite | Vazio até o dono gerar |

Sujeito das doses. Não é a conta.

### Convite

| Atributo | Regra |
| --- | --- |
| Código, membro alvo, link | Uso único |
| Estado | Aberto, aceito, revogado |

### Plano, assinatura e cupom

Não são entidades desta versão. Não há preço, teto, renovação nem desconto. O afiliado continua, sem cupom de preço.

### Produto

| Atributo | Regra |
| --- | --- |
| Identificador, nome, slug | Nome obrigatório |
| Tipo | Peptídeo, esteroide, SARM, suplemento, insumo |
| Categoria, forma, via padrão | |
| Quantidade padrão, unidade padrão | |
| Volume padrão de reconstituição | Vazio se não reconstitui |
| Validade lacrado (dias), validade reconstituído (dias) | |
| Precisa refrigerar | Sim ou não |
| Dose sugerida, unidade, frequência sugerida | Não é prescrição |
| Concentração por ml | Quando já é líquido |
| Meia-vida humana | Vazia quando o simulador não pode usar |
| Descrição, mecanismo, notas | Texto deste produto, não copiado |

### Guia público do produto

Ficha educacional ligada ao produto. Não prescreve.

| Atributo | Regra |
| --- | --- |
| Resumo | |
| Frasco típico, dose comum, frequência, via, concentração, validade reconstituído, armazenamento | Valores de referência |
| Passos de reconstituição, materiais | Lista |
| Como funciona, como é usado, timing, ciclo, combinação citada | |
| Dosagem por objetivo, protocolo em níveis, ciclo liga/desliga | Texto informativo |
| Benefícios, riscos, contraindicações | Listas |
| Linha do tempo, técnica de aplicação, notas | |
| Combinações, suplementos complementares, produtos relacionados | Ligações a outros produtos |
| Perguntas e respostas | |
| Referências | Citação, veículo, ano, identificador público |
| Aviso | Sempre visível: não é recomendação |

### Componente de fórmula

| Atributo | Regra |
| --- | --- |
| Produto manipulado, nome, quantidade, unidade | Os três obrigatórios |

### Fornecedor

| Atributo | Regra |
| --- | --- |
| Nome | Único no grupo. Criado ao cadastrar o item se não existir |

### Item de estoque

| Atributo | Regra |
| --- | --- |
| Identificador, produto, grupo | |
| Estado | Chegando, lacrado, pré-reconstituído fechado, em uso, baixo, vencido, vazio, descartado. Baixo e vencido são derivados |
| Datas | Compra, chegada, chegada prevista, reconstituição, reconstituição prevista, início, validade |
| Quantidade total, unidade | |
| Restante | Derivado dos lançamentos |
| Modo de quantidade | Massa + volume, ou concentração + volume |
| Concentração por ml, volume total | |
| Dose por aplicação, cápsulas por unidade, dose por cápsula, dose padrão | Conforme a forma |
| Precisa reconstituição, volume de diluente, já reconstituído, chegou pronto | |
| Apelido, fornecedor, lote, custo em dólar, nota de guarda, notas | |
| Prioridade de fila | Opcional |
| Item de pedido | Vazio se não veio de pedido |
| Membros que usam | Pelo menos a intenção de quem usa |

### Reconstituição

Fato sobre o item, mais um lançamento de uso com quantidade zero.

| Atributo | Regra |
| --- | --- |
| Item, data escolhida, volume de diluente, tipo de diluente | Data não é forçada para hoje |
| Concentração | Derivada: total / volume |
| Validade | Data + validade reconstituído do produto |

### Pedido

Tela paga não aberta. Só os atributos abaixo estão definidos.

| Atributo | Regra |
| --- | --- |
| Identificador, grupo, data, valor em dólar | |
| Itens | Ver item de pedido |
| Protocolo ligado | Opcional |
| Estado | Aberto, a caminho, recebido ou cancelado |

### Item de pedido

| Atributo | Regra |
| --- | --- |
| Pedido, produto, quantidade, custo em dólar | |
| Item de estoque | Preenchido ao receber |

### Protocolo

| Atributo | Regra |
| --- | --- |
| Identificador, grupo, nome, descrição, notas | Nome obrigatório |
| Membro principal | Obrigatório |
| Estado | Rascunho, ativo, pausado, concluído |
| Tipo | Protocolo explícito ou ciclo avulso |
| Início, término previsto, término real | Término real só ao concluir |
| Janela de rotina, horário da janela | Opcionais |
| Link público | Ver compartilhamento |

### Substância do protocolo

| Atributo | Regra |
| --- | --- |
| Protocolo, produto, ordem | |
| Dose, unidade | mcg, mg, g, ml, UI, cápsula, comprimido |
| Frequência | Diária, duas vezes ao dia, 2 a 6 vezes por semana, semanal, quinzenal, dias alternados, a cada N dias, quando necessário |
| Intervalo em dias | Quando a frequência é a cada N dias |
| Dias da semana | Obrigatório em semanal, quinzenal e N vezes por semana |
| Um ou dois horários | O segundo pode ficar vazio |
| Padrão de ciclo | Contínuo, duração fixa, liga/desliga, personalizado |
| Dias ligado, dias desligado, repetições, definição personalizada | Conforme o padrão |
| Deslocamento de início | Dias após o início do protocolo |
| Item de estoque | Opcional. Sem ele a substância fica incompleta |
| Instruções, notas, ativa | |

### Uso

A substância para um membro.

| Atributo | Regra |
| --- | --- |
| Protocolo, substância, membro | |
| Item de estoque | Pode existir aqui mesmo quando a substância ainda não mostra o vínculo |
| Dose, unidade, frequência, intervalo, dias, horários, instruções | Podem diferir dos da substância |
| Data âncora do ciclo | Para adiar ou reancorar |
| Via | |
| Sequência de locais | Ver sequência |
| Grupo de injeção | Vazio se o disparo é simples |
| Ativo | |
| Precisa regenerar agenda | Derivado após mudança |

### Fase

| Atributo | Regra |
| --- | --- |
| Uso, ordem | |
| Dose, unidade, frequência, intervalo, horários | |
| Fim | Número de doses ou data |
| Início, notas | |
| Dias da semana | Do uso, aplicados à fase |

### Ajuste de dose

Imutável.

| Atributo | Regra |
| --- | --- |
| Substância, dose anterior, dose nova, unidade | |
| Frequência anterior, frequência nova | Vazias se não mudou |
| Horário | Opcional |
| Motivo | Titulação para cima, titulação para baixo, efeito colateral, tolerância, otimização, manual |
| Nota, data de efeito | |

### Dose prevista

Gerada. Não é cadastro livre.

| Atributo | Regra |
| --- | --- |
| Uso, dia local, horário | |
| Quantidade prevista, unidade, quantidade prática, unidade prática | Prática deriva da concentração |
| Item, concentração | |
| Via, local sugerido | |
| Estado | Pendente, tomada, rejeitada |
| Lançamento | Preenchido quando tomada |
| Janela de rotina | |

### Lançamento de uso

| Atributo | Regra |
| --- | --- |
| Identificador, item, membro, quantidade, unidade, data | |
| Uso | Vazio no avulso |
| Nota | Reconstituição usa quantidade zero e nota do diluente |
| Retroativo | Sim ou não |
| Confirmou a dose prevista | Sim ou não |
| Grupo de injeção | Opcional |

A pessoa edita ou apaga um lançamento. Apagar restitui o efeito no restante.

### Janela de rotina

| Atributo | Regra |
| --- | --- |
| Código | Manhã, tarde, noite |
| Horário | No protocolo ou na dose |
| Ação em massa | Confirmar ou rejeitar as doses da janela |

### Grupo de injeção

| Atributo | Regra |
| --- | --- |
| Identificador, membro, horário | |
| Usos incluídos | Dois ou mais |
| Local | Um só, da injeção |
| Nota | Opcional |

### Local de aplicação

| Atributo | Regra |
| --- | --- |
| Código, rótulo | Lista inicial: abdômen, coxa, deltoide e glúteo, cada um esquerdo e direito. A pessoa pode acrescentar |
| Ponto no mapa | Posição no mapa corporal |

### Sequência de locais

| Atributo | Regra |
| --- | --- |
| Uso, ordem de códigos de local | A sugestão anda nessa ordem |

### Registro de peso

| Atributo | Regra |
| --- | --- |
| Membro, dia local, peso em kg, nota | Um registro por membro e dia |
| Fotos | Contagem derivada |

Foto não altera o peso.

### Foto de progresso

| Atributo | Regra |
| --- | --- |
| Registro de peso, arquivo, ângulo, nota | Ângulo: frente, lado, costas. Os três estão disponíveis |
| Cartão de evolução | Derivado para compartilhar, sem dado de outro grupo |

### Exame

| Atributo | Regra |
| --- | --- |
| Membro, data da coleta, origem | Foto, PDF ou digitado |
| Arquivo | Obrigatório se a origem não for digitada |
| Resultados confirmados | Qualquer analito, valor e unidade. Testosterona total aceita ng/dL, ng/mL e nmol/L |
| Proposta automática | Só vira resultado depois da confirmação |

### Notícia

| Atributo | Regra |
| --- | --- |
| Título, data, fonte, resumo, destino | Só esses campos. Feed público e o mesmo feed dentro da conta |

### Notificação

| Atributo | Regra |
| --- | --- |
| Grupo, tipo, momento, título, subtítulo | |
| Tipo conhecido | Protocolo iniciado, dose confirmada, item reconstituído, vencimento, estoque baixo |
| Referência | Protocolo, item ou dose, quando houver |

### Preferência de aviso

| Atributo | Regra |
| --- | --- |
| Conta, aparelho ligado | Sim ou não |
| Janela de horário, antecedência | |

### Token de calendário

| Atributo | Regra |
| --- | --- |
| Grupo, token, ativo | Feed sem login |
| Campos liberados | Horário, substância, dose e membro. Sem nota de saúde e sem estoque |

### Link de protocolo

| Atributo | Regra |
| --- | --- |
| Protocolo, identificador público, ativo | Revogar desliga |
| O que o visitante vê | Nome, substâncias, doses e horários. Sem estoque, sem nota de saúde, sem progresso |

### Afiliado

| Atributo | Regra |
| --- | --- |
| Conta, código, link | Sem cupom |
| Clique | Momento e afiliado. Sem dado de saúde |
| Comissão | Nasce quando alguém cria conta pelo link. Valor, origem, momento. Estados: pendente, aprovada, recusada, paga |
| Saque | Valor pedido. Estados: pedido, aprovado, recusado, pago |

### Feedback

| Atributo | Regra |
| --- | --- |
| Estrelas | Opcional, de 1 a 5 |
| Categoria | Bug, sugestão, uso geral ou outro. Padrão: outro |
| Mensagem | Obrigatória |
| Contato | Opcional. Padrão: a pessoa permite contato. O e-mail mostrado é o da conta e não se edita neste formulário |
| Momento | Quando foi enviado |

### Cálculo salvo

| Atributo | Regra |
| --- | --- |
| Nome | Opcional |
| Tipo | Simples ou combinação |
| Momento | Quando foi salvo |
| Resultado | Unidades por dose e, na combinação, a divisão |
| Apagar | A pessoa remove o cálculo |
| Onde fica | Na conta |

### Aceite legal

| Atributo | Regra |
| --- | --- |
| Conta, termos aceitos em, privacidade aceita em | Obrigatório antes de usar a conta |

### O que não é entidade gravada

Adesão, curva do simulador, gasto do período e sugestão de local são contas em cima das entidades acima.

## 9. Health data and privacy

- **Data involved:** perfil corporal e notas de saúde, identidade dos membros, protocolos, doses, locais de aplicação, fotos de progresso, exames e arquivos, custo e fornecedor do estoque. Clique de afiliado não carrega dado de saúde.
- **Who can see it:** o dono vê o grupo inteiro. Um membro vinculado vê e altera só as próprias doses e o próprio progresso. O visitante de um protocolo compartilhado vê nome, substâncias, doses e horários, sem estoque, sem nota de saúde e sem progresso. Quem está fora do grupo não vê nada.
- **At rest and in transit:** trânsito cifrado. Perfil de saúde, doses, fotos, notas, exames e arquivos cifrados em repouso. O desenho escolhe o mecanismo. O dado de saúde segue as leis dos Estados Unidos aplicáveis a dados de saúde de pacientes. Banco e arquivos ficam no leste dos Estados Unidos.
- **Retention and deletion:** os dados duram enquanto a conta ou o membro existirem. Apagar conta ou membro segue NFR-002. Descartar item tira o frasco de circulação e conserva o histórico de uso até apagar o membro ou a conta.
- **Advice:** catálogo, calculadora e simulador não dizem o que a pessoa deve tomar.

## 10. Edge cases and errors

- Segunda ciclo da mesma substância e membro: recusa, nenhum dado parcial.
- Horário semanal ou quinzenal sem dia: não entra na agenda.
- Item vazio, vencido, descartado ou não aberto: sem dose futura.
- Estoque insuficiente para a dose: a confirmação é recusada e a pendência continua; o restante não fica negativo.
- Desfazer confirmação sem o lançamento original: recusa.
- Foto no mesmo dia não muda o peso.
- Protocolo concluído não volta a ativo por edição de estoque.
- Extração ou leitura de texto sem resposta utilizável: o formulário abre vazio e a pessoa preenche à mão.
- Convite já usado ou revogado: não vincula de novo.
- Link de protocolo revogado: não abre.

## 11. Open questions

Resolvido pelo dono em 2026-11-28: o MVP inclui cliente de loja e web instalável, pedido, notícia, afiliado, pilha de rotina, injeção combinada, dose assumida, exame por foto ou PDF, inglês e português, custo em dólar mostrado também em real, entrada por e-mail e por Google.

Resolvido pelo dono em 2026-11-29: o x-nurse é grátis por enquanto. Sem preço, sem teto, sem checkout. Cobrança fica fora desta spec.

Resolvido pelo dono em 2026-11-29, no wizard do domínio: membro vinculado só nas próprias doses e no próprio progresso; link público com nome, substâncias, doses e horários; calendário com horário, substância, dose e membro; descarte conserva o histórico; cálculo salvo na conta; fuso inicial do aparelho; PTAX de hora em hora; catálogo inicial de outro aplicativo da mesma autoria; pedido aberto, a caminho, recebido ou cancelado; locais iniciais nos quatro pares, com acréscimo; injeção combinada com local e nota; exame com qualquer analito confirmado; notícia só com os cinco campos; comissão no cadastro pelo link.

Nada em aberto nesta spec.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-11-28 | Created. MVP = domínio mapeado; defeitos do levantamento não viram regra; o que não foi exercitado fica fora ou em aberto. | Eduardo Almeida |
| 2026-11-28 | Dono inclui loja, cobrança, teto, pedido, notícia, afiliado, pilha, injeção combinada, dose assumida, exame e dois idiomas. Catálogo das entidades de dados. Atributos de tela paga ficam em aberto. | Eduardo Almeida |
| 2026-11-29 | Dono: o produto é grátis por enquanto. Saem preço, teto, checkout, plano, assinatura e cupom. Notícia, mapa, sequência e os três ângulos de foto ficam liberados. | Eduardo Almeida |
| 2026-11-29 | Calculadora de concentração e de combinação, via na comparação, e campos do feedback. Onde o cálculo salvo fica guardado continua em aberto. | Eduardo Almeida |
| 2026-11-29 | Dono fecha as perguntas do domínio no wizard. Nada em aberto nesta spec. | Eduardo Almeida |
| 2026-11-29 | Dono: dado de saúde segue a lei dos EUA para dado de paciente; banco no leste dos EUA; grupo passa à conta de membro mais antiga. | Eduardo Almeida |
| 2026-11-29 | Dono marca a spec Approved. | Eduardo Almeida |
