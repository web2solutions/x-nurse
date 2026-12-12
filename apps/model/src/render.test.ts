import { describe, expect, it } from 'bun:test';

import { initialState, reduce } from './board';
import { fieldViews } from './layout';
import { entitySchemaDirectory, readSchemas } from './read-schemas';
import { escapeHtml, readAtLabel, renderBoard } from './render';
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
    expect(html).toContain('data-decisions');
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
    const named = renderBoard(reduce(state, { type: 'select', id: 'exchange-rate' }));
    expect(named).toContain('nenhuma relação nomeada');
    expect(article(named, 'exchange-rate')).not.toContain('nenhuma relação nomeada');
    expect(html).toContain('Lido em');
    expect(html).toContain('scale(1)');
  });

  it('reads the selected entity in the detail panel, outside the scaled map', () => {
    const html = renderBoard(reduce(state, { type: 'select', id: 'account', field: 'email' }));
    const detailAt = html.indexOf('data-detail');
    const surface = html.slice(html.indexOf('data-surface'), detailAt);
    const detail = html.slice(detailAt);
    expect(surface).not.toContain('E-mail unique');
    expect(detail).toContain('data-detail-entity="account"');
    expect(detail).toContain('data-field="email"');
    expect(detail).toContain('data-type>string');
    expect(detail).toContain('obrigatório');
    expect(detail).toContain('<dt>Único</dt><dd>Across accounts</dd>');
    expect(detail).toContain('data-field-focus="email"');
    expect(detail).toContain('E-mail unique');
    expect(detail).toContain('data-field-row');
    expect(detail).not.toContain('data-gaps');
    expect(html).toContain('data-edge-label="1"');
    expect(html).toContain(
      'data-from="account" data-to="group" data-index="0" data-cardinality="exactly-one" data-active="true" data-quiet="false"',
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
    const html = renderBoard(reduce(initialState(payload), { type: 'select', id: 'odd', field: 'name' }));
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
    expect(account).toContain(`aria-label="Abrir detalhes de ${accountEntity?.title}; setas movem o card"`);
    expect(html).toContain('Decisões pendentes');
    const selected = renderBoard(reduce(state, { type: 'select', id: 'account' }));
    expect(article(selected, 'account')).toContain('aria-pressed="true"');
    const none = renderBoard(reduce(state, { type: 'filter', query: 'campo-inexistente-xyz' }));
    expect(none).toContain('data-empty role="status"');
  });

  it('004/AC-014.1 draws each card as a table of fields, types, marks, and relationships', () => {
    const account = article(renderBoard(state), 'account');
    expect(account).toContain('<table data-field-names>');
    expect(account).toContain('<tr data-field="email"');
    expect(account).toContain('data-cell-type>email<');
    expect(account).toContain('data-mark="required"');
    expect(account).toContain('data-mark="unique"');
    expect(account).toContain('data-card-relation="group"');
    expect(account).not.toContain('E-mail unique');
    expect(account).not.toContain('data-source');
    const inventory = article(renderBoard(state), 'inventory-item');
    expect(inventory).toContain('data-mark="derived"');
    const guide = article(renderBoard(state), 'product-guide');
    expect(guide).toMatch(/data-field="references\.citation"[^>]*><td data-cell-name style="padding-left:18px">citation</u);
  });

  it('004/AC-018.1 collapses long cards behind a bar that counts the hidden rows', () => {
    const html = renderBoard(state);
    const inventory = article(html, 'inventory-item');
    expect(html).toContain('data-collapsible="true" data-entity="inventory-item"');
    expect(inventory).toMatch(/<p data-hidden-bar>\+\d+ campos \(\d+ derivados?\) · \+\d+ relaç(ão|ões) <span data-hidden-hint>/u);
    expect(inventory.match(/<tr data-field/gu)?.length).toBe(6);
    expect(inventory).toContain('<tr data-extra data-field=');
    expect(inventory).toContain('<tr data-extra data-card-relation=');
    const alert = article(html, 'alert-preference');
    expect(html).toContain('data-collapsible="false" data-entity="alert-preference"');
    expect(alert).not.toContain('data-hidden-bar');
    expect(alert).not.toContain('data-extra');
  });

  it('004/AC-019.1 shows every fact of a picked field in the panel', () => {
    const pick = (id: string, field: string): string => {
      const html = renderBoard(reduce(state, { type: 'select', id, field }));
      return html.slice(html.indexOf('data-detail'));
    };
    const account = renderBoard(reduce(state, { type: 'select', id: 'account', field: 'email' }));
    expect(article(account, 'account')).toContain('data-pick-field="email" data-pick-entity="account" data-field-selected="true"');
    expect(pick('account', 'email')).toContain('<li data-field-row data-field="email" data-persistence="stored" data-field-selected="true"');
    expect(article(account, 'account')).toContain('data-card-relation="group" data-open="group"');
    expect(pick('account', 'missing-field')).not.toContain('data-field-focus');
    catalog.entities.forEach((entity) => {
      fieldViews(entity.properties).forEach((field) => {
        const html = pick(entity['x-entity'].id, field.name);
        expect(html).toContain(`data-field-focus="${escapeHtml(field.name)}"`);
      });
    });
    const nested = catalog.entities
      .find((entity) => fieldViews(entity.properties).some((field) => field.depth > 0));
    const child = fieldViews(nested?.properties ?? {}).find((field) => field.depth > 0);
    const parent = child?.name.slice(0, child.name.lastIndexOf('.')) ?? '';
    expect(pick(nested?.['x-entity'].id ?? '', parent)).toContain('<dt>Subcampos</dt>');
    expect(reduce(reduce(state, { type: 'select', id: 'account', field: 'email' }), { type: 'select', id: null }).field).toBeNull();
    expect(reduce(state, { type: 'select', id: 'account' }).field).toBeNull();
  });

  it('004/AC-024.1 explains the role of the selected domain, entity, and field in the panel', () => {
    const area = renderBoard(reduce(state, { type: 'jump', area: 'identity' }));
    expect(area).toContain('<section data-role="area"><h3>Papel</h3><p data-role-label>Identidade</p>');
    const link = renderBoard(reduce(state, { type: 'reveal', id: 'session-reaction' }));
    expect(link).toContain('<section data-role="entity"><h3>Papel</h3><p data-role-label>Ligação</p>');
    const field = renderBoard(reduce(state, { type: 'reveal', id: 'account', field: 'email' }));
    expect(field).toContain('<section data-role="field"><h3>Papel</h3><p data-role-label>Identificador</p>');
    expect(renderBoard(state)).not.toContain('data-role=');
  });

  it('004/AC-021.1 puts the focused entity first, its domain second, and the rest third', () => {
    const entityFocus = renderBoard(reduce(state, { type: 'reveal', id: 'account' }));
    expect(entityFocus).toContain('data-focus-kind="entity"');
    expect(entityFocus).toContain('<article data-plane="1" data-collapsible');
    expect(entityFocus).toMatch(/<article data-plane="1"[^>]*data-entity="account"/u);
    expect(entityFocus).toMatch(/<article data-plane="2"[^>]*data-area="identity"/u);
    expect(entityFocus).toMatch(/<article data-plane="3"[^>]*data-area="catalog"/u);
    expect(entityFocus).toContain('<section data-lane="identity" data-plane="2"');
    expect(entityFocus).toContain('<section data-lane="catalog" data-plane="3"');
    expect(entityFocus).toMatch(/data-from="account" data-to="group"[^>]*data-plane="1"/u);
    expect(entityFocus).toContain('<section data-focus-card="account"');
    expect(entityFocus).toContain('<strong aria-current="true">Account</strong>');
    const areaFocus = renderBoard(reduce(state, { type: 'jump', area: 'identity' }));
    expect(areaFocus).toContain('<section data-lane="identity" data-plane="1"');
    expect(areaFocus).toMatch(/<article data-plane="1"[^>]*data-area="identity"/u);
    expect(areaFocus).not.toContain('data-focus-card');
    expect(areaFocus).toContain('data-jump="identity" aria-current="true"');
    expect(areaFocus).toMatch(/data-from="account" data-to="group"[^>]*data-plane="1"/u);
    expect(areaFocus.slice(areaFocus.indexOf('data-decisions'))).not.toContain('data-area="catalog"');
    const none = renderBoard(state);
    expect(none).toContain('data-focus-hint');
    expect(none).not.toContain('data-plane=');
  });

  it('004/AC-015.1 lists every gap as a pending decision, most gaps first', () => {
    expect(catalog.entities.flatMap((item) => item['x-entity'].gaps ?? [])).toEqual([]);
    const opened = new Map([['account', ['First.', 'Second.']], ['group', ['Only.']]]);
    const gapped = {
      ...catalog,
      entities: catalog.entities.map((item) => ({
        ...item,
        'x-entity': { ...item['x-entity'], gaps: opened.get(item['x-entity'].id) ?? [] },
      })),
    };
    const gappedState = initialState(gapped);
    const html = renderBoard(gappedState);
    const panel = html.slice(html.indexOf('data-decisions'));
    const gapTotal = gapped.entities.reduce((sum, item) => sum + (item['x-entity'].gaps?.length ?? 0), 0);
    expect(panel).toContain(`${gapTotal} lacunas`);
    const withGaps = gapped.entities.filter((item) => (item['x-entity'].gaps?.length ?? 0) > 0);
    withGaps.forEach((item) => expect(panel).toContain(`data-decision="${item['x-entity'].id}"`));
    const counts = [...panel.matchAll(/data-decision-count>(\d+)</gu)].map((match) => Number(match[1]));
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(panel).toContain('data-open="account"');
    const filtered = reduce(gappedState, { type: 'gaps-only', active: true });
    const board = renderBoard(filtered);
    expect(board).toContain('data-act="gaps-only" aria-pressed="true"');
    const supplier = gapped.entities.find((item) => item['x-entity'].id === 'supplier');
    expect(supplier?.['x-entity'].gaps ?? []).toHaveLength(0);
    expect(board).not.toContain('data-entity="supplier"');
    const none = renderBoard(reduce(filtered, { type: 'filter', query: 'campo-inexistente-xyz' }));
    expect(none).toContain('data-decisions-empty');
  });

  it('004/AC-016.1 lists incoming and outgoing relations that open the other entity', () => {
    const html = renderBoard(reduce(state, { type: 'select', id: 'group' }));
    const incoming = html.slice(html.indexOf('data-relations-in'), html.indexOf('data-fields'));
    expect(incoming).toContain('data-direction="in"');
    expect(incoming).toContain('data-open="account"');
    const accountTitle = catalog.entities.find((item) => item['x-entity'].id === 'account')?.title ?? '';
    expect(incoming).toContain(`>${accountTitle}</button>`);
    expect(html).toContain('data-back');
    const lonely: Catalog = {
      readAt: 't',
      errors: [],
      entities: [{
        ...catalog.entities[0]!,
        'x-entity': { ...catalog.entities[0]!['x-entity'], id: 'solo', gaps: [] },
        'x-relations': [{
          name: 'ghost', target: 'missing', cardinality: 'many', rule: 'Points at nothing',
        }],
      }],
    };
    const solo = renderBoard(reduce(initialState(lonely), { type: 'select', id: 'solo' }));
    expect(solo).toContain('data-missing-target>missing<');
    expect(solo).toContain('nenhuma entidade aponta para esta');
  });

  it('004/AC-017.1 keeps secondary text in a closed disclosure and counts each area jump', () => {
    const html = renderBoard(state);
    const about = html.slice(html.indexOf('<details data-about>'), html.indexOf('</details>'));
    expect(about).toContain('data-excluded="adherence"');
    expect(about).not.toContain('open');
    const identity = catalog.entities.filter((item) => item['x-entity'].area === 'identity').length;
    expect(html).toContain(`data-jump="identity" aria-pressed="false">Identidade <span data-jump-count>${identity}</span>`);
    expect(html).toContain('<time datetime=');
    expect(readAtLabel('not a date')).toBe('not a date');
    expect(readAtLabel('2026-12-10T23:41:39.822Z')).toMatch(/2026|26/u);
  });
});
