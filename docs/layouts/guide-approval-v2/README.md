# Guia de produto — referência visual v2

Status: proposta visual aguardando aprovação. Nenhum código de runtime foi alterado.

Esta proposta supersede o guia de `approval-v1`, rejeitado por ser raso. O v2 preserva
as capacidades atuais do x-nurse e cobre, como referência de interação, todos os módulos
encontrados na auditoria privada do guia de produto: mídia e zoom, fatos, navegação por
seções, resumo, comparação de fases, estrutura molecular, propriedades, segurança,
preparo, materiais, técnica, rotação, calculadora, ciclo, pesquisa, armazenamento,
combinações, FAQ, referências e aviso informativo.

## Regras de preservação

- `Visão geral`, evidência, segurança, ficha em preparação, calculadora de reconstituição,
  CTA de estoque e cards relacionados continuam existindo.
- Quando o contrato atual não fornece um dado, o layout mostra **Indisponível** ou **Em
  preparação**; nunca cria valor fictício.
- Doses e recomendações são orientação geral e não prescritiva. O guia nunca preenche uma
  dose pessoal automaticamente.
- Imagens abstratas são identificadas como ilustração. Um desenho não declara identidade
  científica não verificada.
- Cada gráfico possui medida, unidade e alternativa tabular/textual. Zero é diferente de
  ausência.

## Inventário de aprovação

| Região | Componentes e propósito | Estados obrigatórios |
| --- | --- | --- |
| Hero | galeria de 10 mídias, zoom, breadcrumb, identidade, badges, ação de estoque | carregando, imagem ausente, indisponível |
| Resumo | fatos, índice sticky, explicação leiga, comparação de fases | vazio, dado ausente |
| Estrutura | viewer 3D/2D, sequência, propriedades, legenda, texto explicativo | viewer indisponível, foco/teclado |
| Segurança | limites, sinais de atenção, nível de evidência, aviso geral | sem dados, falha de fonte |
| Preparo | diluição, seringa U-100, materiais, passo a passo, modo guiado | zero, negativo, inválido, sucesso |
| Técnica | três passos ilustrados, mapa corporal, rotação de locais | sem histórico, local selecionado |
| Dose | diluições, unidades, fases, slider, seringa, resultado textual | validação, zero, erro, cálculo local |
| Ciclo | timeline, fases, rota, duração, custo apenas se publicado | sem fases, sem valor |
| Pesquisa | mecanismos, gráfico temporal, benefícios e limitações | sem evidência, tabela alternativa |
| Armazenar | temperatura, prazo, luz, descarte | prazo ausente, alerta |
| Combinações | filtros, mapa de relações, cards relacionados | nenhum resultado, filtro ativo |
| FAQ | filtros, accordion, copiar link | vazio, falha |
| Rodapé | referências, glossário, aviso informativo, links públicos | referências ausentes |

## Critérios de revisão

- 1440, 1024 e 390 px sem overflow; foco visível e ordem de teclado lógica.
- Contraste WCAG 2.1 AA; texto alternativo e fallback textual para cada ilustração/gráfico.
- Ações equivalentes usam o mesmo rótulo e tratamento visual.
- O conteúdo da referência serve apenas como benchmark de interação; o copy final deve
  seguir os contratos e fontes aprovados do x-nurse.

Abra `guide-board.html` para revisar a proposta navegável.
