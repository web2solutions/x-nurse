# Comparação banco a banco: DSIP

**Data:** 2026-12-08  
**Escopo:** integridade do produto DSIP entre o catálogo público atual do X‑Nurse e os dados públicos publicados pelo banco do X‑Synth.  
**Regra:** comparação feita por registro persistido/API de catálogo; a inspeção visual do browser não é fonte de integridade.

## Fontes consultadas

- X‑Nurse: `GET http://127.0.0.1:8788/v1/public/catalog/products?type=peptide`
- X‑Synth: `POST https://x-synth.com/api/shopGuideIndex` com `inputs: {}`
- X‑Synth: `POST https://x-synth.com/api/getPeptideGuides` com `inputs: {}`

## Resultado do conjunto

| Métrica | X‑Nurse | X‑Synth | Resultado |
| --- | ---: | ---: | --- |
| Registros de peptídeo publicados | 171 | 98 | divergente |
| Slugs coincidentes | — | — | **0** |
| Registros locais `E2E` | 171 | — | **vazamento de dados de teste no ambiente servido** |
| DSIP por slug `dsip` | ausente | presente | **não comparável: falta o registro local** |

## DSIP no X‑Synth

| Campo canônico | Valor publicado | Destino atual do X‑Nurse | Estado |
| --- | --- | --- | --- |
| `slug` | `dsip` | `slug` | ausente |
| `name` | `DSIP` | `name` | ausente |
| `type` | peptide | `type` | ausente |
| `vialSize` | `5 mg` | `facts.vialSize` | ausente |
| `commonDose` | `100 mcg` | `facts.commonDose` | ausente |
| `route` | subcutaneous | `facts.primaryRoute` | ausente |
| `halfLife` | `15 minutes` | `facts.halfLife` | ausente |
| `storage` | `2–8 °C` | `facts.storageTemperature` | ausente |
| `safetyGrade` | `B` | `facts.safetyGrade` | ausente |
| `regulatory` | `Not FDA-approved` | `facts.regulatoryStatus` | ausente |
| resumo PT | publicado em `what.pt` | `texts.summary.pt` | ausente |
| fórmula | `C35H48N10O15` | não existe no contrato público atual | **gap de modelo** |
| massa molar | `848.8` | não existe no contrato público atual | **gap de modelo** |
| CAS | `62568-57-4` | não existe no contrato público atual | **gap de modelo** |
| sequência | `Trp-Ala-Gly-Gly-Asp-Ala-Ser-Gly-Glu` | não existe no contrato público atual | **gap de modelo** |
| PubChem CID | `68816` | não existe no contrato público atual | **gap de modelo** |
| mecanismo, protocolo, referências | publicados no guia X‑Synth | não existe no contrato público atual | **gap de modelo** |

## Mitigação

Nenhuma escrita foi feita em banco. O importador aprovado da Spec 006/XNU‑49 deve:

1. importar o catálogo por snapshot/exportador controlado, não por dados inventados no browser;
2. casar por `slug`/identidade estável e produzir `created/updated/unchanged/skipped/rejected`;
3. preservar apenas os campos permitidos pela spec, sanitizar textos e ignorar preço, estoque, variantes e fornecedor;
4. estender o modelo de guia/química antes de publicar estrutura, mecanismo e protocolo;
5. impedir que os 171 registros `E2E` sejam servidos como catálogo público.

Até o importador e o modelo rico existirem, a página pública não deve afirmar que DSIP está importado. A referência visual DSIP continua disponível como protótipo, separada do catálogo real.

