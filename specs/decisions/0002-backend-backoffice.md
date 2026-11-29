# 0002: Backend e backoffice

- **Status:** Proposed
- **Date:** 2026-11-29
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-dominio-mvp, 002-backend-plataforma, 003-backoffice

## Context

A decisão 0001 fixou o cliente (TypeScript, Vite, Ionic), o servidor em funções na Vercel com arquitetura hexagonal, banco SQL, sessão JWT e as regras de qualidade. Faltava dizer como o backend se organiza, onde ficam banco e arquivos, como o backoffice convive com o app do cliente e como as rotinas agendadas rodam. O dono escolheu backoffice web separado, quatro papéis de operador e Supabase Postgres.

## Decision

### Repositório

Um monorepo em TypeScript com workspaces:

```
apps/
  client/       # app do cliente (Ionic + Vite): web, instalável e lojas
  backoffice/   # backoffice (Vite, só web desktop)
  api/          # funções Vercel: só adaptadores HTTP e de rotina
packages/
  domain/       # núcleo hexagonal: entidades, regras, casos de uso, portas
  adapters/     # implementações das portas: Postgres, storage, IA, e-mail, push, câmbio
  contracts/    # esquemas de entrada/saída/erro, fonte do contrato OpenAPI e dos tipos dos clientes
  i18n/         # textos e mensagens de erro em inglês e português
  ui/           # componentes compartilhados entre client e backoffice, quando fizer sentido
```

O domínio não importa nada de Vercel, Supabase, Ionic ou HTTP. Os clientes só conhecem `contracts`.

### Backend

- **Módulos do domínio** (um contexto por pasta em `packages/domain`): identidade e sessão, grupo e membros, catálogo, estoque, protocolos e usos, agenda e lançamentos, progresso, simulador, exames, notificações, compartilhamento público, pedidos e gastos, notícias, afiliados, feedback, auditoria, operadores.
- **Casos de uso** recebem portas (repositórios, relógio, gerador de id, cifra, storage, IA, e-mail, push, câmbio, auditoria) por injeção. Cada caso de uso de escrita roda numa unidade de trabalho transacional.
- **API**: funções Vercel finas em `apps/api`, uma por grupo de rotas, com prefixo `/v1`. Duas superfícies com audiências JWT distintas: `/v1/app/*` (cliente) e `/v1/admin/*` (operador); mais `/v1/public/*` sem login.
- **Contrato**: esquemas em `packages/contracts` validam entrada e saída e geram o OpenAPI publicado; a suíte de contrato roda no CI.
- **Rotinas**: Vercel Cron chama funções de rotina (`/v1/jobs/*`, protegidas por segredo) para agenda, dose assumida, alertas, avisos e câmbio. Cada rotina é idempotente, processa em lotes e registra a execução.
- **Sessão**: JWT de acesso curto e renovação rotativa guardada com hash no banco (permite revogar). Operador tem audiência própria e segundo fator TOTP.

### Dados e arquivos

- **Banco**: Supabase Postgres, acessado pelo backend com papel de serviço via pooler de conexões. O app do cliente e o backoffice nunca falam direto com o Supabase.
- **Isolamento**: todo repositório filtra pelo grupo da sessão; além disso, Row Level Security fica ligada nas tabelas de grupo como segunda barreira, com o grupo informado por variável de sessão em cada transação.
- **Cifra de campo**: campos de saúde cifrados pela aplicação (envelope com chave mestra em segredo da Vercel), conforme spec 002 NFR-001.
- **Arquivos**: Supabase Storage com buckets privados por tipo; upload e leitura só por URL assinada gerada pelo backend.
- **Migrações**: versionadas no repositório e aplicadas pelo pipeline.
- **Auth do Supabase não é usada**: a sessão é nossa (decisão 0001).

### Backoffice

- App Vite separado em domínio próprio, sem PWA e sem build de loja, consumindo só `/v1/admin/*`.
- Autorização por papel no backend (fonte da verdade) e espelhada na interface para esconder o que não cabe.

### Pendências que esta decisão não fecha

- [NEEDS CLARIFICATION: biblioteca de acesso a dados e migrações; candidatas: Drizzle ou Prisma.]
- [NEEDS CLARIFICATION: biblioteca de validação/contrato; candidata: Zod com geração de OpenAPI.]
- [NEEDS CLARIFICATION: framework de UI do backoffice (Ionic também, ou React/Vue puro com outra biblioteca de componentes).]
- [NEEDS CLARIFICATION: provedores de e-mail, push (FCM/APNs/Web Push) e IA.]
- [NEEDS CLARIFICATION: região do Supabase e da Vercel (proposta São Paulo / gru1).]
- [NEEDS CLARIFICATION: ambientes (local, preview, produção) e projeto Supabase por ambiente.]

## Consequences

- Um único núcleo de regras atende cliente, backoffice e rotinas; nenhuma regra fica só na interface.
- Funções sem servidor obrigam conexões por pooler e rotinas curtas em lotes; processamento longo precisa ser fatiado.
- RLS como segunda barreira custa definir políticas e passar o grupo em cada transação, mas reduz o estrago de um bug de filtro.
- Backoffice separado aumenta o número de apps a manter, em troca de não levar código de operador nas lojas e de isolar sessão e domínio.
- Não usar o Auth do Supabase mantém a sessão sob nosso controle (JWT, audiências, segundo fator), ao custo de implementar recuperação de senha e Google nós mesmos.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Backoffice como área `/admin` no app do cliente | Código de operador iria nas lojas e a sessão seria compartilhada; o dono escolheu app separado |
| Neon Postgres | O dono escolheu Supabase |
| Supabase Auth em vez de JWT próprio | Decisão 0001 fixa JWT próprio; audiência separada para operador e segundo fator ficam sob nosso controle |
| Clientes falando direto com o Supabase (PostgREST) | Regras da spec 001 ficariam espalhadas e o domínio hexagonal perderia o papel de guardião |
| Servidor de longa duração para rotinas | Decisão 0001 fixa funções na Vercel; Vercel Cron cobre as rotinas |
