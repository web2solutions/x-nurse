# Guia de produto — referência visual v2

Status: proposta visual + POC navegável aguardando aprovação. Nenhum código de runtime foi alterado.

## Identidade visual

- Fonte de destaque: Orbitron para marca, títulos, eyebrow e controles de ação.
- Texto corrido: Inter. Medidas, fórmulas, CAS e unidades: JetBrains Mono.
- Paleta oficial: fundo `#0b1220`, surface `#0e1729`, card `#111b30`, elevado `#172340`,
  borda `#22304d`, azul primário `#4265f9` e accent `#38bdf8`.
- Artefatos públicos usam somente linguagem neutra; não exibem vínculo nominal externo.

Esta proposta supersede o guia de `approval-v1`, rejeitado por ser raso. O v2 preserva
as capacidades atuais do x-nurse e cobre, como referência de interação, todos os módulos
encontrados na auditoria privada do guia de produto: mídia e zoom, fatos, navegação por
seções, resumo, comparação de fases, estrutura molecular, propriedades, segurança,
preparo, materiais, técnica, rotação, calculadora, ciclo, pesquisa, armazenamento,
combinações, FAQ, referências e aviso informativo.

O topo usa três cartões visuais de leitura rápida (estrutura, preparo e limites), além da
galeria editorial. O script `guide-poc.mjs` ativa a troca de mídias, zoom em modal,
reconstituição DSIP, calculadora de dose, seleção D3 por sequência do snapshot, cópia e
estados de referência. O explorador carrega Three.js/WebGL, lê o SDF derivado do SMILES do
snapshot e mantém o rótulo de preview geométrico não experimental. É referência funcional
para aprovação; não é camada de produção nem grava dados no catálogo.

Após a auditoria do explorador molecular, a hierarquia foi corrigida: o explorador agora é
o primeiro bloco útil da ficha, com viewport amplo, toolbar persistente, fontes 2D/sequência/3D,
painel contextual, legenda e atalhos. O contrato de produção deve usar Three.js/WebGL para o
viewport 3D; D3 fica reservado a sequência, gráficos e relações. No DSIP, a estrutura 2D
publicada fica disponível como fonte autoritativa, enquanto o modelo 3D calculado abre por
padrão com sua limitação explícita. O modo 3D publicado permanece separado até existirem
coordenadas verificadas.

## Regras de preservação

- `Visão geral`, evidência, segurança, ficha em preparação, calculadora de reconstituição,
  CTA de estoque e cards relacionados continuam existindo.
- O produto não é uma loja: não há preço, checkout, compra, estoque comercial ou galeria
  de frascos. A mídia serve à compreensão editorial e pode ter apenas uma ilustração
  principal quando o catálogo não publicar outras.
- Quando o contrato atual não fornece um dado, o layout mostra **Indisponível** ou **Em
  preparação**; nunca cria valor fictício.
- Metadados sem utilidade para a decisão do leitor (por exemplo, formato técnico da
  estrutura) continuam disponíveis em **Detalhes técnicos**, mas não ocupam a primeira
  leitura do guia.
- Doses e recomendações são orientação geral e não prescritiva. O guia nunca preenche uma
  dose pessoal automaticamente.
- Imagens abstratas são identificadas como ilustração. Um desenho não declara identidade
  científica não verificada.
- Cada gráfico possui medida, unidade e alternativa tabular/textual. Zero é diferente de
  ausência.

## Inventário de aprovação

| Região | Componentes e propósito | Estados obrigatórios |
| --- | --- | --- |
| Hero | mídia editorial enxuta (ilustração molecular, mapa estrutural e diagrama), zoom, breadcrumb, identidade, badges, ação de estoque | carregando, imagem ausente, indisponível |
| Resumo | fatos, índice sticky, explicação leiga, comparação de fases, bullets de contexto | vazio, dado ausente |
| Descrição | abas visão geral/descrição completa, glossário relacionado | vazio, tradução ausente |
| Estrutura | viewer D3 2D + camada 3D opcional, zoom/pan, seleção de átomos e ligações, medir, camadas, sequência, propriedades, legenda, texto explicativo | viewer indisponível, foco/teclado, dado molecular ausente |
| Ficha química | identificadores, formato, concentração, dose máxima, frequência, rotas, validade, base e exemplo de seringa | campo ausente, relatório de dado |
| Segurança | limites, sinais de atenção, nível de evidência, aviso geral | sem dados, falha de fonte |
| Preparo | diluição, seringa U-100, materiais, passo a passo, modo guiado | zero, negativo, inválido, sucesso |
| Técnica | três passos ilustrados, mapa corporal, rotação de locais | sem histórico, local selecionado |
| Dose | diluições, unidades, fases, slider, seringa, resultado textual, espectro, objetivos, rota, horário e titulação | validação, zero, erro, cálculo local |
| Ciclo | timeline, fases, rota, duração, estimativa de quantidade/frascos/custo de referência | sem fases, sem valor |
| Pesquisa | mecanismos, gráfico temporal, benefícios, consenso, limitações e timeline de expectativa | sem evidência, tabela alternativa |
| Contexto clínico geral | interações, horário alimentar, consenso e nota de evidência | sem publicação, limite de interpretação |
| Armazenar | temperatura, prazo selado/pós-preparo, luz, validade, descarte | prazo ausente, alerta |
| Combinações | filtros, mapa de relações, cards relacionados | nenhum resultado, filtro ativo |
| FAQ | filtros, accordion, copiar link por tema | vazio, falha |
| Rodapé | referências, glossário, aviso informativo, links públicos e classes de fonte | referências ausentes |

## Critérios de revisão

- 1440, 1024 e 390 px sem overflow; foco visível e ordem de teclado lógica.
- O índice de seções quebra em linhas; não cria barra horizontal. Thumbnails e tabelas usam
  rolagem por gesto sem barra visível.
- Contraste WCAG 2.1 AA; texto alternativo e fallback textual para cada ilustração/gráfico.
- Ações equivalentes usam o mesmo rótulo e tratamento visual.
- O conteúdo da referência serve apenas como benchmark de interação; o copy final deve
  seguir os contratos e fontes aprovados do x-nurse.

## Viewer molecular Three.js/WebGL + D3

O painel de estrutura usa Three.js/WebGL como viewport molecular e D3 como camada de
interação e composição dos mapas 2D e gráficos. A proposta separa três níveis: (1) mapa de
ligações e resíduos para navegação rápida, (2) detalhe de
átomo/ligação com coordenadas, elemento, carga, distância e descrição publicada, e (3)
ficha textual completa com sequência, fórmula, massa, CAS, versão da estrutura e origem.

Controles previstos: zoom, pan, centralizar, selecionar, medir, mostrar/ocultar hidrogênio,
átomos, ligações, rótulos, FPS e tela cheia. Cada seleção atualiza um painel de detalhes;
medidas exibem unidade; a tabela acessível replica nós e ligações; Tab/Enter/Esc substituem
gestos de arraste. O DSIP usa um SDF gerado a partir do SMILES para o preview calculado, com
profundidade visual identificada como não experimental. D3 governa o SVG 2D, sequência e
overlays; o modo 3D publicado continua bloqueado até que o contrato traga coordenadas verificadas.

Abra `guide-board.html` para revisar a proposta navegável.

## Exemplo DSIP

O board carrega `data/dsip-approval-snapshot.json` para mostrar o DSIP com valores reais
observados na auditoria visual. O arquivo é um snapshot de aprovação, não uma publicação do
catálogo: o endpoint atual ainda retorna produto não encontrado para esse slug. O estado é
mostrado no topo do board; campos não observados continuam como **Sem dado publicado**.

Consulte `coverage-matrix.md` para a matriz de cobertura e deduplicação. Cada widget tem
uma única região dona; os demais blocos apontam para ela ou mostram estado indisponível.

Mídia aprovada para avaliação: `assets/molecule-hero-v2.png`. É uma ilustração editorial
gerada para o protótipo, sem rótulos e sem pretensão de representar a estrutura real de um
produto. A estrutura DSIP usada no explorador é `assets/dsip-pubchem-2d.png`, uma imagem 2D
publicada para o CID 68816. O botão **3D calculado** usa o SDF derivado do SMILES por uma
fonte química identificada, com uma pequena profundidade visual de preview para leitura
espacial. O rótulo informa que não é estrutura experimental; o modo 3D publicado só entra
quando coordenadas verificadas estiverem disponíveis.
