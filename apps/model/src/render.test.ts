import { describe, expect, it } from 'vitest';

import { initialState, reduce } from './board';
import { entitySchemaDirectory, readSchemas } from './read-schemas';
import { escapeHtml, renderBoard } from './render';
import type { Catalog, EntitySchema } from './types';

function article(html: string, id: string): string {
  const start = html.indexOf(`data-entity="${id}"`);
  const end = html.indexOf('</article>', start);
  return html.slice(start, end);
}

describe('data model canvas', () => {
  const catalog = readSchemas(entitySchemaDirectory());
  const state = initialState(catalog);

  it('draws every entity, field rule, nested reference, and relationship', () => {
    const html = renderBoard(state);
    catalog.entities.forEach((entity) => {
      expect(html).toContain(`<h2>${entity.title}</h2>`);
      expect(html).toContain(`data-entity="${entity['x-entity'].id}"`);
    });
    const account = article(html, 'account');
    expect(account).toContain('data-field="email"');
    expect(account).not.toContain('E-mail unique');
    expect(account).not.toContain('data-type');
    const surface = html.slice(html.indexOf('data-surface'), html.indexOf('data-detail'));
    expect(surface).not.toContain('E-mail unique');
    expect(html).toContain('data-detail-empty');
    expect(html).toContain('data-lane="identity"');
    expect(html).toContain('data-lane="platform"');
    expect(html).toContain('data-area-title="identity"');
    expect(html).toContain('data-toolbar');
    expect(html).toContain('data-zoom');
    expect(html).toContain('data-jump="platform"');
    expect(html).not.toContain('data-edge-label');
    expect(account).toContain('phoneRequestedAt');
    expect(html).toContain('data-quiet="true"');
    const guide = article(html, 'product-guide');
    expect(guide).toContain('data-field="references.citation"');
    expect(guide).toContain('data-field="references.outlet"');
    expect(guide).toContain('data-field="references.year"');
    expect(guide).toContain('data-field="references.publicIdentifier"');
    expect(html).toContain('data-from="account"');
    expect(html).toContain('data-to="group"');
    expect(html).toContain('data-cardinality="exactly-one"');
    expect(html).toContain('data-excluded="adherence"');
    expect(html).toContain('data-excluded="simulator-curve"');
    expect(html).toContain('data-excluded="spending"');
    expect(html).toContain('data-excluded="site-suggestion"');
    expect(html).toContain('data-excluded="plan"');
    expect(html).toContain('data-excluded="subscription"');
    expect(html).toContain('data-excluded="coupon"');
    expect(html).toContain('data-excluded="comparison"');
    expect(html).toContain('data-excluded="informational-notice"');
    expect(html).toContain('data-excluded="import-run"');
    expect(html).toContain('data-excluded="deny-list"');
    expect(html).toContain('data-excluded="catalog-checklist"');
    expect(html).toContain('data-immutable');
    expect(html).toContain('data-generated');
    expect(article(html, 'supplier')).not.toContain('data-gaps');
    const named = renderBoard(reduce(state, { type: 'select', id: 'idempotency-key' }));
    expect(named).toContain('nenhuma relação nomeada');
    expect(article(named, 'idempotency-key')).not.toContain('nenhuma relação nomeada');
    expect(html).toContain('Lido em');
    expect(html).toContain('scale(1)');
  });

  it('reads the selected entity in the detail panel, outside the scaled map', () => {
    const html = renderBoard(reduce(state, { type: 'select', id: 'account' }));
    const detailAt = html.indexOf('data-detail');
    const surface = html.slice(html.indexOf('data-surface'), detailAt);
    const detail = html.slice(detailAt);
    expect(surface).not.toContain('E-mail unique');
    expect(detail).toContain('data-detail-entity="account"');
    expect(detail).toContain('data-field="email"');
    expect(detail).toContain('data-type>string');
    expect(detail).toContain('obrigatório');
    expect(detail).toContain('único: Across accounts');
    expect(detail).toContain('E-mail unique');
    expect(detail).toContain('data-field-row');
    expect(detail).toContain('data-gaps');
    expect(html).toContain('data-edge-label="1"');
    expect(html).toContain(
      'data-from="account" data-to="group" data-cardinality="exactly-one" data-active="true" data-quiet="false"',
    );
  });

  it('filters to the entities that mention the text and escapes gaps', () => {
    const accountOnly = renderBoard(reduce(state, { type: 'filter', query: 'E-mail unique' }));
    expect(accountOnly).toContain('data-entity="account"');
    expect(accountOnly).not.toContain('data-entity="group"');
    const filtered = renderBoard(reduce(state, { type: 'filter', query: 'halfLifeHours' }));
    expect(filtered).toContain('data-entity="product"');
    expect(filtered).not.toContain('data-entity="account"');
    expect(filtered).not.toContain('data-to="group"');
    const none = renderBoard(reduce(state, { type: 'filter', query: 'campo-inexistente' }));
    expect(none).toContain('data-empty');
    const odd: EntitySchema = {
      $id: 'https://x-nurse.local/schemas/odd.schema.json',
      title: 'A & B',
      description: 'Says "hi"',
      type: 'object',
      properties: {
        name: {
          type: 'string',
          'x-field': { obligation: 'required', persistence: 'stored', rule: 'Name <raw>' },
        },
      },
      required: ['name'],
      'x-entity': {
        id: 'odd',
        source: '001',
        area: 'identity',
        gaps: ['<tag>'],
      },
      'x-relations': [],
    };
    const payload: Catalog = {
      readAt: 't',
      entities: [odd],
      errors: [{ file: 'bad.schema.json', message: 'broken <file>' }],
    };
    const html = renderBoard(reduce(initialState(payload), { type: 'select', id: 'odd' }));
    expect(html).toContain('A &amp; B');
    expect(html).toContain('&lt;tag&gt;');
    expect(html).toContain('Name &lt;raw&gt;');
    expect(html).toContain('data-error="bad.schema.json"');
    expect(html).toContain('broken &lt;file&gt;');
    expect(escapeHtml('"&<>')).toBe('&quot;&amp;&lt;&gt;');
  });

  it('names the filter, exposes cards as buttons, and announces the empty state', () => {
    const html = renderBoard(state);
    expect(html).toContain('<input data-filter type="search" aria-label="Filtrar por entidade ou campo"');
    const accountEntity = catalog.entities.find((item) => item['x-entity'].id === 'account');
    const account = article(html, 'account');
    expect(account).toContain('role="button"');
    expect(account).toContain('tabindex="0"');
    expect(account).toContain('aria-pressed="false"');
    expect(account).toContain(`aria-label="Abrir detalhes de ${accountEntity?.title}"`);
    expect(html).toContain('Clique ou pressione Enter em um cartão');
    const selected = renderBoard(reduce(state, { type: 'select', id: 'account' }));
    expect(article(selected, 'account')).toContain('aria-pressed="true"');
    const none = renderBoard(reduce(state, { type: 'filter', query: 'campo-inexistente-xyz' }));
    expect(none).toContain('data-empty role="status"');
  });
});
