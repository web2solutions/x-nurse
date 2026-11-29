# Tasks 001: Domínio do MVP

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-11-29

O cliente só começa quando o contrato de 002/T-003 existe. O teste de cada fluxo nasce antes da tela. Marque a caixa só quando a verificação passar.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Casca Ionic + Vite, PWA e os dois alvos de loja, sem checkout | FR-043, FR-033, NFR-006 | 002/T-003 | Build web, PWA e loja; nenhuma rota de pagamento |
| T-002 | `packages/i18n` com os mesmos fluxos em inglês e português | FR-041, NFR-007 | T-001 | e2e do mesmo fluxo nos dois idiomas |
| T-003 | Entrar com e-mail, confirmar antes de usar, Google e sair | FR-001 | 002/T-007 | e2e; conta não confirmada não passa da tela de confirmação |
| T-004 | Perfil com os campos e os limites de 500 e 1000 | FR-002 | T-003 | e2e; texto acima do limite é recusado |
| T-005 | Grupo, fuso inicial do aparelho, modo manual e assumir | FR-003, NFR-003 | T-003 | e2e dos dois modos e de uma data que cruza meia-noite UTC |
| T-006 | Membros, convite de uso único, membro vinculado só nas próprias doses e no próprio progresso | FR-004 | T-005 | e2e; membro vinculado não lê o estoque do dono |
| T-007 | Catálogo publicado e manipulado da casa | FR-005, FR-006 | 002/T-025 | e2e; manipulado de outro grupo não aparece |
| T-008 | Estoque, reconstituição, item já pronto, editar, duplicar, acabou, descartar | FR-007, FR-008, FR-009, FR-046 | T-006 | e2e; descarte some da grade e o histórico fica; restante não é campo editável |
| T-009 | Validação de peso, volume, dose e vírgula decimal | NFR-005 | T-008 | unitário: 1,5 grava 1,5; peso acima de 700 kg não grava |
| T-010 | Protocolo, frequências, dias obrigatórios, vínculo de estoque, um ciclo por substância e membro | FR-010, FR-011, FR-012, FR-013, FR-014 | T-008 | e2e; semanal sem dia não entra na agenda; segundo ciclo é recusado |
| T-011 | Vários membros, copiar configuração, fases, ajuste de dose | FR-015, FR-016, FR-017 | T-010 | e2e do ajuste com motivo |
| T-012 | Agenda no fuso do grupo, confirmar, editar, rejeitar, desfazer, avulso e lote | FR-018, FR-019, FR-020 | T-011 | e2e de estoque: confirmar abate, desfazer restitui, rejeitar não abate |
| T-013 | Adesão, sugestão de local, lista inicial e acréscimo, mapa e sequência | FR-021, FR-022, FR-044 | T-012 | e2e; a pessoa consegue ignorar o local sugerido |
| T-014 | Janelas de rotina e injeção combinada com local e nota | FR-038, FR-039 | T-012 | e2e de confirmar a janela e de um disparo com dois produtos |
| T-015 | Peso do dia e fotos frente, lado e costas | FR-023 | T-006 | e2e; anexar foto não muda o peso |
| T-016 | Simulador sem recomendação de dose | FR-024, FR-031 | 002/T-021 | e2e; aviso de organização visível |
| T-017 | Feed e preferência de aviso | FR-025, FR-047 | 002/T-019 | e2e; aviso fora da janela não dispara |
| T-018 | Proposta por texto e por foto de rótulo, só grava ao confirmar | FR-026, FR-027, NFR-004 | 002/T-021 | e2e; fechar a proposta não cria protocolo nem item |
| T-019 | Calculadoras e cálculo salvo na conta | FR-028, FR-031 | T-003 | unitário da seringa; e2e do cálculo que reaparece em outro aparelho da mesma conta |
| T-020 | Comparar dois produtos | FR-029 | T-007 | e2e; item do estoque vem marcado |
| T-021 | Link de protocolo e token de calendário, com revogação | FR-030, FR-045 | 002/T-022 | e2e sem sessão; revogado não abre |
| T-022 | Pedido nos quatro estados e gastos do período | FR-034, FR-035, FR-042 | 002/T-020 | e2e; receber cria estoque chegando; a tela mostra dólar e real |
| T-023 | Notícia com os cinco campos, pública e dentro da conta | FR-036 | 002/T-022 | e2e dos dois feeds |
| T-024 | Afiliado: código, link, comissão no cadastro, saque | FR-037 | 002/T-026 | e2e; cadastro pelo link cria comissão pendente |
| T-025 | Exame por foto, PDF ou digitado; qualquer analito confirmado | FR-040, NFR-001 | 002/T-015 | e2e; leitura não grava sozinha e não traz conduta |
| T-026 | Nenhuma recusa por plano e nenhum checkout | FR-032, FR-033 | T-008 | e2e cria além de qualquer quantidade antiga de teto |
| T-027 | Apagar conta, sucessão e apagar membro | NFR-002 | 002/T-023 | e2e; com dois membros a conta mais antiga fica dona |
| T-028 | Cobertura de 99% do cliente de produção | NFR-006 | T-002 | relatório da suíte |

## Progress

- [ ] T-001
- [ ] T-002
- [ ] T-003
- [ ] T-004
- [ ] T-005
- [ ] T-006
- [ ] T-007
- [ ] T-008
- [ ] T-009
- [ ] T-010
- [ ] T-011
- [ ] T-012
- [ ] T-013
- [ ] T-014
- [ ] T-015
- [ ] T-016
- [ ] T-017
- [ ] T-018
- [ ] T-019
- [ ] T-020
- [ ] T-021
- [ ] T-022
- [ ] T-023
- [ ] T-024
- [ ] T-025
- [ ] T-026
- [ ] T-027
- [ ] T-028

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
