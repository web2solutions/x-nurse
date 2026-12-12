import { describe, expect, it } from 'bun:test';

import { entitySchemaDirectory, readSchemas } from './read-schemas';
import { areaRole, entityRole, fieldRole } from './role';
import type { EntitySchema } from './types';

const catalog = readSchemas(entitySchemaDirectory()).entities;

function entity(id: string): EntitySchema {
  const found = catalog.find((item) => item['x-entity'].id === id);
  if (!found) {
    throw new Error(`${id} is not in the schemas`);
  }
  return found;
}

const labels = { catalog: 'Catálogo', identity: 'Identidade', platform: 'Plataforma' };

describe('004/AC-024.1 roles worked out from the schema files', () => {
  it('names the role of each kind of entity', () => {
    const roleOf = (id: string): string => entityRole(entity(id), catalog).label;
    expect(roleOf('audit-record')).toBe('Registro imutável');
    expect(roleOf('scheduled-dose')).toBe('Gerada pelo sistema');
    expect(roleOf('member')).toBe('Entidade central');
    expect(roleOf('session-reaction')).toBe('Ligação');
    expect(roleOf('exchange-rate')).toBe('Independente');
    expect(roleOf('food-alias')).toBe('Detalhe de Food');
    expect(roleOf('product-category')).toBe('Referência');
    expect(roleOf('glossary-term')).toBe('Intermediária');
  });

  it('explains an entity with its owners, optional links, referrers, and open decisions', () => {
    const member = entityRole(entity('member'), catalog);
    expect(member.summary).toMatch(/^\d+ entidades dependem dela/u);
    expect(member.facts[0]).toBe('Cada registro pertence a Group.');
    expect(member.facts.some((fact) => fact.startsWith('Pode apontar para '))).toBe(true);
    expect(member.facts.some((fact) => /^Usada por .* e mais \d+\.$/u.test(fact))).toBe(true);
    const group = entity('group');
    const gapped = { ...group, 'x-entity': { ...group['x-entity'], gaps: ['Spec is silent.'] } };
    expect(entityRole(gapped, catalog).facts).toContain('1 decisão pendente na spec.');
    expect(entityRole(entity('exchange-rate'), catalog).facts.filter((fact) => !fact.includes('pendente'))).toEqual([]);
    const link = entityRole(entity('session-reaction'), catalog);
    expect(link.summary).toMatch(/^Une .+ e .+: cada registro aponta para exatamente um de cada\.$/u);
  });

  it('names the role of each kind of field', () => {
    const roleOf = (id: string, name: string): string => fieldRole(entity(id), name)?.label ?? '';
    expect(roleOf('account', 'email')).toBe('Identificador');
    expect(roleOf('account', 'identifier')).toBe('Identificador');
    expect(roleOf('feedback', 'contactEmail')).toBe('Valor calculado');
    expect(roleOf('feedback', 'category')).toBe('Estado ou categoria');
    expect(roleOf('account', 'phoneRequestedAt')).toBe('Marco no tempo');
    expect(roleOf('account', 'groupOwner')).toBe('Chave sim/não');
    expect(roleOf('feedback', 'stars')).toBe('Medida');
    expect(roleOf('product', 'reconstitutionTable')).toBe('Grupo de dados');
    expect(roleOf('food', 'flags')).toBe('Lista');
    expect(fieldRole(entity('account'), 'nowhere')).toBeNull();
  });

  it('adds the obligation and read-only facts of a field', () => {
    const email = fieldRole(entity('account'), 'email');
    expect(email?.facts[0]).toMatch(/^(Obrigatório|Opcional|Condicional|A spec não diz)/u);
    const bare: EntitySchema = {
      ...entity('account'),
      properties: {
        note: { type: 'string', readOnly: true },
        size: {
          type: 'number',
          'x-field': {
            obligation: 'unspecified', persistence: 'stored', rule: '', unit: 'mg',
          },
        },
        odd: { type: 'string', 'x-field': { obligation: 'other' as 'optional', persistence: 'stored', rule: '' } },
        tags: { type: ['array', 'null'] },
        free: {},
      },
    };
    expect(fieldRole(bare, 'note')).toEqual({
      label: 'Atributo descritivo',
      summary: 'Descreve o registro para quem o lê ou o busca.',
      facts: ['Somente leitura: ninguém o edita depois de gravado.'],
    });
    expect(fieldRole(bare, 'size')).toMatchObject({
      summary: 'Guarda uma quantidade em mg.',
      facts: ['A spec não diz se é obrigatório: é uma decisão pendente.'],
    });
    expect(fieldRole(bare, 'odd')?.facts).toEqual(['other']);
    expect(fieldRole(bare, 'tags')?.label).toBe('Lista');
    expect(fieldRole(bare, 'free')?.label).toBe('Atributo descritivo');
  });

  it('explains a domain by its size, central entities, and ties to other domains', () => {
    const role = areaRole('catalog', catalog, labels);
    expect(role.label).toBe('Catálogo');
    expect(role.summary).toMatch(/^\d+ entidades e \d+ relações internas\.$/u);
    expect(role.facts[0]).toMatch(/^Mais referenciadas: Product \(\d+ referências\)/u);
    expect(role.facts.some((fact) => fact.startsWith('Depende de Plataforma'))).toBe(true);
    const alone = areaRole('identity', [entity('exchange-rate')].map((item) => ({
      ...item, 'x-entity': { ...item['x-entity'], area: 'identity' as const },
    })), {});
    expect(alone).toEqual({
      label: 'identity',
      summary: '1 entidade e 0 relações internas.',
      facts: ['Não depende de outro domínio.', 'Nenhum outro domínio depende dele.'],
    });
  });
});
