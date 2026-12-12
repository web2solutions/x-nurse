import { fileURLToPath } from 'node:url';
import { CatalogEditor, type OperatorContext } from '@x-nurse/application';
import {
  migrateUp, migrationsDirectory, PostgresCatalogStore, UuidSource,
} from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import ChangeSetSeed from './change-set-seed.ts';

const operator: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000a1',
  roles: ['catalog editor'],
  origin: 'seed',
};

const seedFile = fileURLToPath(new URL('../data/change-set.json', import.meta.url));

const doseOf = (payload: unknown, name: string): string => {
  if (typeof payload !== 'object' || payload === null || !('compounds' in payload)) {
    throw new Error('the change set is not readable');
  }
  const { compounds } = payload;
  if (!Array.isArray(compounds)) {
    throw new Error('the change set is not readable');
  }
  const compound = compounds.find((item) => (
    typeof item === 'object' && item !== null && 'name' in item && item.name === name
  ));
  if (typeof compound !== 'object' || compound === null || !('working' in compound)) {
    throw new Error(`${name} is missing`);
  }
  const { working } = compound;
  if (!Array.isArray(working)) {
    throw new Error(`${name} has no dose`);
  }
  const dose = working.find((item) => (
    typeof item === 'object' && item !== null && 'field' in item
    && (item.field === 'dose' || item.field === 'concentration')
  ));
  if (
    typeof dose !== 'object'
    || dose === null
    || !('value' in dose)
    || typeof dose.value !== 'string'
  ) {
    throw new Error(`${name} has no dose`);
  }
  return dose.value;
};

describe('generated catalog seed', () => {
  let database: Awaited<ReturnType<typeof dryRunDatabase>>;
  let catalog: CatalogEditor;
  let seed: ChangeSetSeed;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    catalog = new CatalogEditor(
      new PostgresCatalogStore(database),
      { now: () => new Date('2026-12-06T12:00:00Z') },
      new UuidSource(),
    );
    seed = new ChangeSetSeed(catalog, operator);
  }, 180_000);

  afterEach(async () => {
    await database.close();
  });

  it('reads the generated file back through the catalog', async () => {
    const payload = ChangeSetSeed.read(seedFile);
    const report = await seed.load(payload);
    expect(report.rejected).toEqual([]);
    expect(report.created).toEqual(['Oxytocin', 'Example Compound']);

    const listed = await catalog.products(operator, {});
    expect(listed.status).toBe('ok');
    if (listed.status !== 'ok') {
      return;
    }
    const oxytocin = listed.value.find((product) => product.name === 'Oxytocin');
    const example = listed.value.find((product) => product.name === 'Example Compound');
    expect(oxytocin?.facts.commonDose).toBe(doseOf(payload, 'Oxytocin'));
    expect(example?.name).toBe('Example Compound');
    expect(example?.facts.commonDose).toBe(doseOf(payload, 'Example Compound'));
    expect(example?.facts.commonDose).toBe('500 mcg');
    expect(example?.texts.summary?.en).toContain('estimate');
    expect(example?.texts.summary?.en).toContain('not an offer');

    const again = await seed.load(payload);
    expect(again.created).toEqual([]);
    expect(again.unchanged).toEqual(['Oxytocin', 'Example Compound']);
  }, 120_000);

  it('writes nothing when the dose is missing', async () => {
    const report = await seed.load({
      compounds: [{ action: 'insert', name: 'No Dose', working: [] }],
    });
    expect(report.created).toEqual([]);
    expect(report.rejected).toEqual([{ name: 'No Dose', reason: 'the name or dose is missing' }]);
    const listed = await catalog.products(operator, {});
    expect(listed.status === 'ok' ? listed.value : []).toEqual([]);

    const skipped = await seed.load({
      compounds: [
        { action: 'skip', name: 'Skipped' },
        { action: 'insert', name: '!!!', working: [{ field: 'dose', value: '1 mg' }] },
        { action: 'insert', name: 'Blank', working: 'nope' },
      ],
    });
    expect(skipped.created).toEqual([]);
    expect(skipped.rejected).toEqual([
      { name: '', reason: 'the record is not an insert' },
      { name: '!!!', reason: 'the name or dose is missing' },
      { name: 'Blank', reason: 'the name or dose is missing' },
    ]);
  });

  it('writes nothing when the file is not a change set', async () => {
    const report = await seed.load({ compounds: 'nope' });
    expect(report.created).toEqual([]);
    expect(report.rejected[0]?.reason).toBe('the change set is not readable');
  });

  it('rejects a catalog the operator cannot change', async () => {
    const compound = {
      action: 'insert',
      name: 'Hidden',
      working: [{ field: 'dose', value: '1 mg' }],
    };
    const outsider = new ChangeSetSeed(catalog, { ...operator, roles: ['affiliate finance'] });
    const blocked = await outsider.load({ compounds: [compound] });
    expect(blocked.created).toEqual([]);
    expect(blocked.rejected).toEqual([{ name: '', reason: 'the category was not saved' }]);

    await seed.load({ compounds: [{ ...compound, name: 'Kept' }] });
    const reader = new ChangeSetSeed(catalog, { ...operator, roles: ['support'] });
    const unsaved = await reader.load({
      compounds: [{
        ...compound,
        name: 'Locked',
        cycle: [{ notice: 'a note', amount_low_mg: '1', dose_text: '1 mg' }],
      }],
    });
    expect(unsaved.created).toEqual([]);
    expect(unsaved.rejected).toEqual([{ name: 'Locked', reason: 'the product was not saved' }]);

    const imported = {
      id: '00000000-0000-4000-8000-0000000000c1',
      slug: 'imported',
      nameEn: 'Imported',
      namePt: 'Importado',
      color: null,
    };
    const unread = new ChangeSetSeed({
      categories: async () => ({ status: 'ok', value: [] }),
      createCategory: async () => ({ status: 'ok', value: imported }),
      products: async () => ({ status: 'denied' }),
      create: async () => ({ status: 'denied' }),
    } as unknown as CatalogEditor, operator);
    const unreadable = await unread.load({ compounds: [{ ...compound, name: 'Unread' }] });
    expect(unreadable.created).toEqual([]);
    expect(unreadable.rejected).toEqual([{ name: '', reason: 'the catalog could not be read' }]);
  }, 60_000);
});
