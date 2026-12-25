import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'bun:test';

import { attachEntityRoute, writeEntityCatalog } from './catalog-http';
import {
  entitySchemaDirectory,
  errorText,
  readSchemas,
} from './read-schemas';

const expectedIds = [
  'account',
  'account-token',
  'operator-session',
  'lab-result-proposal',
  'profile',
  'group',
  'member',
  'invitation',
  'legal-acceptance',
  'customer-session',
  'device-registration',
  'alert-preference',
  'saved-calculation',
  'feedback',
  'product',
  'product-guide',
  'product-category',
  'blend-component',
  'molecule-description',
  'product-image',
  'glossary-term',
  'guide-article',
  'guide-category',
  'comparison-pair',
  'site-refresh',
  'formula-component',
  'news-item',
  'catalog-draft',
  'publication',
  'supplier',
  'inventory-item',
  'reconstitution',
  'order',
  'order-item',
  'protocol',
  'protocol-substance',
  'use',
  'phase',
  'dose-adjustment',
  'scheduled-dose',
  'usage-log-entry',
  'routine-window',
  'injection-group',
  'injection-site',
  'site-sequence',
  'weight-record',
  'progress-photo',
  'lab-result',
  'notification',
  'calendar-token',
  'protocol-link',
  'affiliate',
  'affiliate-click',
  'commission',
  'payout',
  'operator',
  'audit-record',
  'scheduled-run',
  'exchange-rate',
  'idempotency-key',
  'reveal',
  'deletion-request',
  // 008/T-037: nutrition entities of spec 008.
  'food',
  'food-source-id',
  'food-alias',
  'food-nutrient',
  'food-confirmation',
  'nutrient-estimate',
  'diary-entry',
  'nutrition-settings',
  'measurement',
  // 014: the nutrition follow-up.
  'recorded-target',
  'own-food',
  'favorite-food',
  'saved-meal',
  'saved-meal-item',
  'water-entry',
  'nutrition-goals',
  // 007/T-029: training entities of spec 007, written before any training row is persisted.
  'program',
  'program-day',
  'program-exercise',
  'routine',
  'routine-day',
  'routine-exercise',
  'training-session',
  'training-set',
  'training-preferences',
  'follow',
  'session-post',
  'session-comment',
  'session-reaction',
  'product-launch',
  // 003/T-130: contributing product values, written before a provenance row is persisted.
  'product-field-value',
  'catalog-identity-pair',
  'catalog-import-run',
  'group-export',
];

const excludedIds = [
  'plan',
  'subscription',
  'coupon',
  'adherence',
  'simulator-curve',
  'spending',
  'site-suggestion',
  'role',
  'feedback-state',
  'catalog-version',
  // 007/T-029: derived training values are queries, never stored entities (007/plan §4).
  'personal-record',
  'muscle-volume',
  'epley-estimate',
  'plate-breakdown',
];

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules' || entry.name === 'dist') {
      return [];
    }
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

type Field = {
  type?: string;
  readOnly?: boolean;
  properties?: Record<string, Field>;
  'x-field'?: { obligation: string; persistence: string; rule: string };
};

type Sample = {
  $id: string;
  title: string;
  description: string;
  type: string;
  'x-entity': {
    id: string;
    source: string;
    area: string;
    gaps?: unknown;
  };
  'x-relations': {
    name: string;
    target: string;
    cardinality: string;
    rule: string;
  }[];
  properties: Record<string, Field>;
  required?: string[];
};

function nameMarker(value: Sample): { obligation: string; persistence: string; rule: string } {
  const marker = value.properties.name?.['x-field'];
  if (!marker) {
    throw new Error('name field missing');
  }
  return marker;
}

function sample(id = 'sample'): Sample {
  return {
    $id: `https://x-nurse.local/schemas/${id}.schema.json`,
    title: id === 'later' ? 'Later' : 'Sample',
    description: 'Sample entity',
    type: 'object',
    'x-entity': {
      id,
      source: '001',
      area: id === 'later' ? 'catalog' : 'identity',
    },
    'x-relations': [],
    properties: {
      name: {
        type: 'string',
        'x-field': {
          obligation: 'required',
          persistence: 'stored',
          rule: 'Name',
        },
      },
    },
    required: ['name'],
  };
}

describe('entity schemas', () => {
  it('reads exactly the stored entities and keeps spec rules', () => {
    const catalog = readSchemas(entitySchemaDirectory());
    const ids = catalog.entities.map((entity) => entity['x-entity'].id);
    expect(catalog.errors).toEqual([]);
    expect(ids).toHaveLength(expectedIds.length);
    expect(new Set(ids)).toEqual(new Set(expectedIds));
    expect(new Set(ids).size).toBe(ids.length);
    excludedIds.forEach((id) => {
      expect(ids).not.toContain(id);
    });
    const known = new Set(ids);
    catalog.entities.forEach((entity) => {
      entity['x-relations'].forEach((relation) => {
        expect(known.has(relation.target)).toBe(true);
      });
    });
    const account = catalog.entities.find((entity) => entity['x-entity'].id === 'account');
    expect(account?.properties.email?.['x-field']?.obligation).toBe('required');
    expect(account?.properties.email?.['x-field']?.unique).toBe('Across accounts');
    expect(account?.properties.passwordHash).toBeUndefined();
    expect(account?.properties.emailConfirmedAt?.['x-field']?.obligation).toBe('conditional');
    expect(account?.['x-entity'].gaps ?? []).toEqual([]);
    const secrets = /password|secret|(token|renewal)Hash|^hash$/i;
    catalog.entities.forEach((entity) => {
      Object.keys(entity.properties).forEach((name) => expect(name).not.toMatch(secrets));
    });
    const item = catalog.entities.find((entity) => entity['x-entity'].id === 'inventory-item');
    expect(item?.properties.remaining?.['x-field']?.persistence).toBe('derived');
    expect(item?.properties.low?.['x-field']?.persistence).toBe('derived');
    expect(item?.properties.expired?.['x-field']?.persistence).toBe('derived');
    expect(item?.properties.state?.enum).not.toContain('low');
    expect(item?.properties.state?.enum).not.toContain('expired');
    const banned = ['Ar', 'cana'].join('').toLowerCase();
    const roots = [
      entitySchemaDirectory(),
      path.resolve(entitySchemaDirectory(), '../../apps/model'),
    ];
    roots.flatMap((root) => filesUnder(root)).forEach((file) => {
      expect(readFileSync(file, 'utf8').toLowerCase().includes(banned)).toBe(false);
    });
  });

  it('re-reads a changed file and reports a bad file', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'x-nurse-schemas-'));
    let tick = 0;
    const clock = () => {
      tick += 1;
      return `t${tick}`;
    };
    writeFileSync(path.join(directory, 'sample.schema.json'), JSON.stringify(sample()));
    const first = readSchemas(directory, clock);
    expect(first.readAt).toBe('t1');
    expect(first.entities[0]?.properties.nickname).toBeUndefined();
    const changed = sample();
    changed.properties.nickname = {
      type: 'string',
      'x-field': { obligation: 'optional', persistence: 'stored', rule: 'Nickname' },
    };
    writeFileSync(path.join(directory, 'sample.schema.json'), JSON.stringify(changed));
    writeFileSync(path.join(directory, 'bad.schema.json'), '{');
    writeFileSync(path.join(directory, 'later.schema.json'), JSON.stringify(sample('later')));
    const second = readSchemas(directory, clock);
    expect(second.readAt).toBe('t2');
    expect(second.entities.find((entity) => entity['x-entity'].id === 'sample')?.properties.nickname?.['x-field']?.rule).toBe('Nickname');
    expect(second.entities.map((entity) => entity['x-entity'].id)).toEqual(['sample', 'later']);
    expect(second.errors.map((error) => error.file)).toContain('bad.schema.json');
    const missing = readSchemas(path.join(directory, 'missing'), clock);
    expect(missing.entities).toEqual([]);
    expect(missing.errors[0]?.file).toBe(path.join(directory, 'missing'));
    expect(errorText(new Error('disk'))).toBe('disk');
    expect(errorText('disk')).toBe('unreadable schema');
  });

  it('names each schema mistake', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'x-nurse-bad-'));
    const cases: { file: string; body: unknown; text: string }[] = [
      { file: 'null.schema.json', body: null, text: 'schema must be an object' },
      { file: 'other.schema.json', body: sample(), text: 'file name must match entity id' },
    ];
    const area = sample();
    area['x-entity'].area = 'nowhere';
    cases.push({ file: 'sample.schema.json', body: area, text: 'unknown area' });
    const gaps = sample('gaps');
    (gaps['x-entity'] as { gaps: unknown }).gaps = 'x';
    cases.push({ file: 'gaps.schema.json', body: gaps, text: 'gaps must be a list' });
    const relations = sample('relations');
    (relations as { 'x-relations': unknown })['x-relations'] = {};
    cases.push({ file: 'relations.schema.json', body: relations, text: 'relations must be a list' });
    const cardinality = sample('cardinality');
    cardinality['x-relations'] = [{
      name: 'group', target: 'group', cardinality: 'lots', rule: 'Group',
    }] as unknown as typeof cardinality['x-relations'];
    cases.push({ file: 'cardinality.schema.json', body: cardinality, text: 'relation needs a cardinality' });
    const target = sample('target');
    target['x-relations'] = [{
      name: 'group', target: '', cardinality: 'exactly-one', rule: 'Group',
    }];
    cases.push({ file: 'target.schema.json', body: target, text: 'relation needs a target' });
    const relationName = sample('relation-name');
    relationName['x-relations'] = [{
      name: '', target: 'group', cardinality: 'exactly-one', rule: 'Group',
    }];
    cases.push({ file: 'relation-name.schema.json', body: relationName, text: 'relation needs a name' });
    const relationRule = sample('relation-rule');
    relationRule['x-relations'] = [{
      name: 'group', target: 'group', cardinality: 'exactly-one', rule: '',
    }];
    cases.push({ file: 'relation-rule.schema.json', body: relationRule, text: 'relation needs a rule' });
    const title = sample('title');
    title.title = '';
    cases.push({ file: 'title.schema.json', body: title, text: 'missing title' });
    const description = sample('description');
    description.description = ' ';
    cases.push({ file: 'description.schema.json', body: description, text: 'missing description' });
    const id = sample('id');
    id.$id = '';
    cases.push({ file: 'id.schema.json', body: id, text: 'missing $id' });
    const source = sample('source');
    source['x-entity'].source = '';
    cases.push({ file: 'source.schema.json', body: source, text: 'missing source' });
    const entityId = sample('entity-id');
    entityId['x-entity'].id = '';
    cases.push({ file: 'entity-id.schema.json', body: entityId, text: 'missing entity id' });
    const obligation = sample('obligation');
    nameMarker(obligation).obligation = 'maybe';
    cases.push({ file: 'obligation.schema.json', body: obligation, text: 'bad obligation' });
    const persistence = sample('persistence');
    nameMarker(persistence).persistence = 'cached';
    cases.push({ file: 'persistence.schema.json', body: persistence, text: 'bad persistence' });
    const rule = sample('rule');
    nameMarker(rule).rule = '';
    cases.push({ file: 'rule.schema.json', body: rule, text: 'needs a rule' });
    const marker = sample('marker');
    (marker.properties.name as { 'x-field'?: unknown })['x-field'] = undefined;
    cases.push({ file: 'marker.schema.json', body: marker, text: 'needs x-field' });
    const listed = sample('listed');
    listed.required = [];
    cases.push({ file: 'listed.schema.json', body: listed, text: 'required but not listed' });
    const optional = sample('optional');
    nameMarker(optional).obligation = 'optional';
    cases.push({ file: 'optional.schema.json', body: optional, text: 'listed but not required' });
    const derived = sample('derived');
    nameMarker(derived).obligation = 'optional';
    nameMarker(derived).persistence = 'derived';
    derived.required = [];
    cases.push({ file: 'derived.schema.json', body: derived, text: 'must be readOnly' });
    const derivedRequired = sample('derived-required');
    nameMarker(derivedRequired).persistence = 'derived';
    (derivedRequired.properties.name as { readOnly?: boolean }).readOnly = true;
    cases.push({ file: 'derived-required.schema.json', body: derivedRequired, text: 'cannot be required while derived' });
    const missingField = sample('missing-field');
    nameMarker(missingField).obligation = 'optional';
    missingField.required = ['gone'];
    cases.push({ file: 'missing-field.schema.json', body: missingField, text: 'is not a field' });
    const nested = sample('nested');
    nested.properties.note = {
      type: 'object',
      'x-field': { obligation: 'optional', persistence: 'stored', rule: 'Note' },
      properties: {
        text: {
          type: 'string',
          'x-field': { obligation: 'optional', persistence: 'stored', rule: 'Text' },
        },
      },
    };
    delete (nested as { required?: string[] }).required;
    nameMarker(nested).obligation = 'optional';
    cases.push({ file: 'nested.schema.json', body: nested, text: '' });
    cases.forEach((entry) => {
      writeFileSync(path.join(directory, entry.file), JSON.stringify(entry.body));
    });
    const catalog = readSchemas(directory);
    cases.forEach((entry) => {
      if (entry.text === '') {
        expect(catalog.entities.some((entity) => entity['x-entity'].id === 'nested')).toBe(true);
        return;
      }
      const found = catalog.errors.find((error) => error.file === entry.file);
      expect(found?.message).toContain(entry.text);
    });
  });

  it('answers the catalog without a stored copy', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'x-nurse-http-'));
    writeFileSync(path.join(directory, 'sample.schema.json'), JSON.stringify(sample()));
    const headers: Record<string, string> = {};
    let body = '';
    writeEntityCatalog({
      setHeader(name, value) {
        headers[name] = value;
      },
      end(payload) {
        body = payload;
      },
    }, directory);
    expect(headers['cache-control']).toBe('no-store');
    expect(body).toContain('Sample');
    let nexted = false;
    attachEntityRoute((route, handler) => {
      expect(route).toBe('/entities.json');
      handler({ method: 'POST' }, { setHeader() { return undefined; }, end() { return undefined; } }, () => {
        nexted = true;
      });
      handler({ method: 'GET' }, {
        setHeader(name, value) {
          headers[name] = value;
        },
        end(payload) {
          body = payload;
        },
      }, () => undefined);
    }, directory);
    expect(nexted).toBe(true);
    expect(body).toContain('sample');
  });
});
