# 0001: Plataforma, arquitetura e qualidade

- **Status:** Proposed
- **Date:** 2026-11-28
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-dominio-mvp

## Context

O dono definiu, junto com o escopo do MVP, como o produto é construído e onde roda. A spec 001 guarda o comportamento. Este registro guarda a plataforma. Continua Proposed até a spec passar a Approved.

## Decision

- Um único cliente em TypeScript, com Vite e Ionic. Ele é a aplicação web de desktop e de celular, instalável, e o pacote distribuído nas lojas da Apple e do Google.
- O cliente organiza o código por feature.
- O servidor são funções na Vercel. A arquitetura do servidor é hexagonal. A linguagem é TypeScript.
- O banco é relacional (SQL).
- A sessão é JWT. A conta entra com e-mail e senha ou com Google.
- Código orientado a objetos, com responsabilidade única, aberto/fechado, substituição, segregação de interface e inversão de dependência.
- ESLint no padrão Airbnb. Commits no estilo Angular, impostos pelo Husky.
- Testes de unidade e de ponta a ponta. A meta de cobertura é 99% das linhas de produção, como na spec (NFR-006).

## Consequences

- Um código de interface serve navegador e lojas. O que for específico de loja fica na borda do cliente, não na regra de negócio.
- Funções sem servidor empurram a regra de negócio para o núcleo hexagonal, longe do adaptador HTTP.
- 99% de cobertura alonga cada tarefa. A spec não se implementa antes de Approved.
- Airbnb e commits Angular passam a falhar o fluxo local quando o código ou a mensagem fogem do padrão.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Só web, sem loja | O dono exigiu cliente distribuído nas duas lojas |
| Servidor de longa duração | O dono exigiu funções na Vercel |
| Banco não relacional | O dono exigiu SQL |
| Sessão opaca no servidor | O dono exigiu JWT |
