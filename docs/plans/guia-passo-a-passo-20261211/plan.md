# Assistente de aplicação do guia

Status: em construção na ficha. Os quatro passos substituem a técnica e a calculadora soltas.

## Para que o produto existe

O x-coach organiza o que um registro publica e faz a conta no navegador. Não recomenda uso, não vende e não completa um dado que o registro não trouxe. A frase que já vale na ficha continua valendo dentro do assistente: o conteúdo informa; não é prescrição e não substitui avaliação profissional.

O assistente existe para três coisas, nesta ordem:

1. Mostrar a técnica de aplicação que o registro descreve.
2. Deixar a higiene, o descarte e os limites visíveis durante o processo.
3. Calcular a dose com os números publicados, sem transformar essa conta em uma ordem.

## O que já está decidido

São quatro passos, sempre. O conteúdo de cada um sai do registro da ficha. Se um campo não existe, o passo diz que o registro não trouxe aquilo. Não se inventa frasco, diluente, local, ângulo nem miligrama.

| Passo | O que a pessoa faz | De onde vem |
| --- | --- | --- |
| 1. Antes de começar | Lê o aviso do produto e as informações do registro | Aviso fixo da ficha e o texto `importantNotes` ("Atenção antes de começar") |
| 2. Preparo | Vê os materiais e as etapas publicadas | Materiais descritos e as etapas de reconstituição já usadas na ficha |
| 3. Aplicação | Vê o corpo, os locais e o ângulo | A técnica descrita e as mesmas regras de via já usadas no mapa |
| 4. Dosagem | Confere frasco, diluente e volume | A calculadora de reconstituição, o preparo publicado e o exemplo de seringa |

O componente `StepWizard` que já existe só guarda a posição entre quatro passos. Ele não é a interface final e não está na página.

## Para quem

Uma só peça, dois níveis de leitura, já existentes no guia:

- Essencial mostra a ilustração, uma frase e o número que importa.
- Profissional abre, no mesmo passo, o texto publicado, a tabela e o exemplo do registro.

A via muda o desenho, não a quantidade de passos:

- Subcutânea, intramuscular e intravenosa podem mostrar seringa, corpo e conta de volume.
- Oral, tópica e qualquer via que não seja injeção não ganham seringa nem locais de injeção. O passo 3 mostra a via que o registro nomeou. O passo 4 mostra a quantidade citada, sem marcar unidade de seringa.
- Peptídeo sem protocolo subcutâneo não recebe um ciclo inventado.
- O mapa subcutâneo continua com cinco áreas: abdômen, coxa e flanco na frente; braço e glúteo nas costas. O citado fica preenchido. O tracejado é a mesma via, dos dois lados. Não entra um sexto local.

Esteroides, SARMs, suplementos e insumos usam os mesmos quatro passos. O que o registro não descreve fica em branco explícito, não vira um preparo de peptídeo.

## Interface

O assistente é uma seção da ficha, depois da evidência e antes do restante do preparo. Técnica, materiais e calculadora deixam de aparecer uma segunda vez mais abaixo: o assistente é o lugar deles. As âncoras do índice apontam para o passo, não para uma cópia.

Cada passo tem uma ilustração principal e um texto curto ao lado. No celular a ilustração fica em cima e o texto embaixo. Nada compete com os dois.

Ilustrações, todas as que o guia já desenha, sem foto de pessoa:

- Passo 1: o aviso em cartões, uma ideia por cartão, quebrado nas frases que o registro já publicou. Não se reescreve o aviso clínico.
- Passo 2: a fileira de materiais com ícone e, ao lado, o frasco, a gota e a seringa acompanhando a etapa publicada que está selecionada.
- Passo 3: o corpo em tom de pele e o corte com epiderme, derme, gordura e músculo. A agulha tem haste e bisel.
- Passo 4: o diagrama massa, diluente e concentração, e a seringa U-100 marcada no volume calculado.

Desktop, a partir de 1024 px: os quatro passos numa coluna à esquerda; ilustração e texto à direita. Os dois corpos, frente e costas, aparecem juntos.

Celular, 390 px:

- Uma tela, um passo. Os quatro títulos não ficam espremidos numa grade.
- O indicador é "Passo 2 de 4" mais quatro alvos de pelo menos 44 px, com o nome do passo atual por extenso.
- Frente e costas alternam por um controle. Cada vista ocupa a largura, para os locais não virarem um desenho ilegível.
- Voltar e Próximo ficam fixos no fim da tela, com área segura. Próximo é a ação principal. No passo 4, Próximo não existe: não há um botão de concluir que pareça uma prescrição.
- A pessoa pode abrir qualquer passo pelo indicador. Uma linha do aviso do passo 1 permanece visível nos outros, para o aviso não sumir se ela pular.
- Sem rolagem horizontal. Tabelas do passo 4 viram lista. O campo de dose continua aceitando a faixa publicada e um valor digitado.

Teclado e leitor de tela: o passo atual é anunciado, o foco vai para o título do passo ao trocar, e cada ilustração tem texto alternativo. Essencial e Profissional são o mesmo controle que o resto do guia já usa.

## O que não entra

Preço, loja, link de compra, nome de fonte externa, dose inventada, sexto local de aplicação, seringa para via oral, e um botão que diga que a pessoa terminou um protocolo.

## Como saber que ficou certo

- AHK-Cu percorre os quatro passos com o aviso publicado, os seis materiais, as cinco etapas, os cinco locais e a conta a partir de 2 mg.
- Um registro oral não desenha seringa nem locais subcutâneos.
- Um registro sem materiais mostra a ausência, não uma lista genérica.
- Em 390, 768 e 1440 px não há corte de texto nem rolagem da página para o lado.
- O nível Essencial cabe numa leitura curta. O Profissional ainda mostra o parágrafo e a tabela publicados.
