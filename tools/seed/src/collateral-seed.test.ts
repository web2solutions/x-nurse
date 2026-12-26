import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  migrateUp, migrationsDirectory, PostgresCollateralStore,
} from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { describe, expect, it } from 'bun:test';
import CollateralSeed from './collateral-seed.ts';

const read = (file: string) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const file = {
  ...read('../../../seed/collaterals.json'),
  places: read('../../../seed/body-places.json'),
  classes: read('../../../seed/product-classes.json'),
};
const knowledge = CollateralSeed.load(file);

describe('collateral evidence (023/FR-017)', () => {
  it('ties causes to steroids and SARMs, and controls to the other types', () => {
    const types = new Map<string, string>([
      ...(read('../../../seed/peptide-guide.json').guides as { slug: string }[])
        .map(({ slug }): [string, string] => [slug, 'peptide']),
      ...([...read('../data/compounds.json'), ...read('../../../seed/sarms-supplies.json')] as {
        slug: string; type: string;
      }[]).map(({ slug, type }): [string, string] => [slug, type]),
      ...(read('../data/pharmacopoeia-items.json') as { slug: string }[])
        .map(({ slug }): [string, string] => [slug, 'supplement']),
    ]);
    const typesOf = (role: string) => [...new Set(knowledge.evidence
      .filter((row) => row.role === role)
      .map(({ productSlug }) => types.get(productSlug)))].sort();
    expect(typesOf('cause')).toEqual(['SARM', 'steroid']);
    expect(typesOf('control')).toEqual(['peptide', 'supplement', 'supply']);
    // Cardarine is listed with the SARMs and is not one, so no class source speaks for it.
    expect(knowledge.evidence.some(({ productSlug }) => productSlug === 'cardarine')).toBe(false);
  });

  it('names every collateral of the stored contexts', () => {
    const names = new Set(knowledge.collaterals.map(({ name }) => name));
    const contexts = read('../../../seed/harm-control.json') as { collateral: string }[];
    expect(contexts.filter(({ collateral }) => !names.has(collateral))).toEqual([]);
  });

  it('leads from DHT to virilization, and says where a 5-alpha-reductase inhibitor stops', () => {
    const led = knowledge.paths.filter(({ causeSlug }) => causeSlug === 'dht');
    expect(led.map(({ effectSlug }) => effectSlug).sort())
      .toEqual(['acne', 'prostata', 'queda-de-cabelo', 'virilizacao']);
    const dht = knowledge.evidence.filter(({ collateralSlug }) => collateralSlug === 'dht');
    expect(dht.some((row) => row.productSlug === 'serenoa' && row.role === 'control')).toBe(true);
    expect(dht.some((row) => row.role === 'limit')).toBe(true);
    // Whoever has no item in the catalog still learns what to do.
    const answered = new Set([
      ...knowledge.evidence.filter(({ role }) => role === 'control')
        .map(({ collateralSlug }) => collateralSlug),
      ...(read('../../../seed/harm-control.json') as { collateral: string }[])
        .flatMap(({ collateral }) => knowledge.collaterals
          .filter(({ name }) => name === collateral).map(({ slug }) => slug)),
      ...knowledge.paths.map(({ effectSlug }) => effectSlug),
    ]);
    expect(knowledge.collaterals.filter(({ slug, care }) => !care && !answered.has(slug)))
      .toEqual([]);
  });

  it('refuses a row without a source and a row about an unknown collateral', () => {
    const [row] = knowledge.evidence;
    expect(() => CollateralSeed.load([])).toThrow('not valid');
    expect(() => CollateralSeed.load({ ...file, evidence: [{ ...row, sourceUrl: '' }] }))
      .toThrow('evidence.0.sourceUrl');
    expect(() => CollateralSeed.load({ ...file, evidence: [{ ...row, collateralSlug: 'x' }] }))
      .toThrow('no collateral is named x');
    const [path] = knowledge.paths;
    expect(() => CollateralSeed.load({ ...file, paths: [{ ...path, effectSlug: 'x' }] }))
      .toThrow('no collateral is named x');
  });

  it('gives every collateral its own measured place on the body (023/AC-019.1)', () => {
    const places = knowledge.collaterals.map(({ place }) => place);
    expect(places).not.toContain(null);
    expect(new Set([...places, ...knowledge.effects.map(({ placeSlug }) => placeSlug)]))
      .toEqual(new Set(knowledge.places.map(({ slug }) => slug)));
    expect(new Set(places).size).toBe(places.length);
    expect(() => CollateralSeed.load({ ...file, places: file.places.slice(1) }))
      .toThrow('no place of the body is named couro-cabeludo-frontal');
    const [skin] = file.places as { system: string | null }[];
    expect(skin!.system).toBeNull();
    expect(() => CollateralSeed.load({ ...file, places: [{ ...skin, system: 'skin' }] }))
      .toThrow('not valid at places.0');
    expect(() => CollateralSeed.load({ ...file, places: [{ ...skin, men: null, women: null }] }))
      .toThrow('not valid at places.0');
  });

  it('says how an effect on the hair or on the skin looks (023/FR-023)', () => {
    const looks = knowledge.effects.filter(({ look }) => look)
      .map(({ look, placeSlug }) => `${look} ${placeSlug}`);
    expect([...new Set(looks)].sort()).toEqual([
      'crown topo-da-cabeca', 'hair abdome', 'hair rosto', 'hairline couro-cabeludo-frontal',
      'spots costas', 'spots peito', 'spots rosto',
    ]);
    // Such an effect is on the surface, so its place is not inside a system.
    const inside = new Set(knowledge.places.flatMap(({ slug, system }) => (system ? [slug] : [])));
    expect(knowledge.effects.filter(({ look, placeSlug }) => look && inside.has(placeSlug)))
      .toEqual([]);
  });

  it('says where every collateral acts, in men or women, with a source (023/AC-022.1)', () => {
    const { collaterals, effects } = knowledge;
    const acting = new Set(effects.map(({ collateralSlug }) => collateralSlug));
    expect(collaterals.filter(({ slug }) => !acting.has(slug))).toEqual([]);
    const of = (sex: string) => effects.filter((own) => (
      own.collateralSlug === 'dht' && [sex, 'both'].includes(own.sex))).map(({ placeSlug }) => placeSlug);
    expect(of('men')).toEqual(['couro-cabeludo-frontal', 'rosto', 'prostata', 'peito']);
    expect(of('women')).toEqual(['topo-da-cabeca', 'rosto', 'abdome', 'peito']);
    const keys = effects
      .map(({ collateralSlug, placeSlug, sex }) => `${collateralSlug} ${placeSlug} ${sex}`);
    expect(new Set(keys).size).toBe(keys.length);
    const [effect] = effects;
    const change = (own: object) => () => CollateralSeed.load({
      ...file, effects: [{ ...effect, ...own }],
    });
    expect(change({ sourceUrl: '' })).toThrow('effects.0.sourceUrl');
    expect(change({ collateralSlug: 'x' })).toThrow('no collateral is named x');
    expect(change({ placeSlug: 'x' })).toThrow('no place of the body is named x');
    // An organ of one sex is never shown on the body of the other one (023/AC-022.4).
    expect(change({ placeSlug: 'prostata', sex: 'both' })).toThrow('prostata has no point for both');
    expect(change({ placeSlug: 'prostata', sex: 'women' })).toThrow('prostata has no point for women');
    expect(change({ placeSlug: 'utero', sex: 'men' })).toThrow('utero has no point for men');
  });

  it('names every class of the committed catalog in Portuguese (023/AC-019.2)', () => {
    const named = new Set(knowledge.classes.map(({ name }) => name));
    const classes = [...read('../data/compounds.json'), ...read('../../../seed/sarms-supplies.json')]
      .flatMap(({ productClass }: { productClass?: string | null }) => productClass ?? []);
    expect(classes.length).toBeGreaterThan(0);
    expect(classes.filter((name: string) => !named.has(name))).toEqual([]);
  });

  it('stores exactly the committed rows, also on a second run', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCollateralStore(database);
      expect(await store.published()).toEqual({
        collaterals: [], evidence: [], paths: [], effects: [], places: [], classes: [],
      });
      await store.apply(knowledge);
      await store.apply({ ...knowledge, evidence: knowledge.evidence.slice(1) });
      // A source about a product that is not published stays out (023/AC-017.4).
      expect((await store.published()).evidence).toEqual([]);
      const slugs = [...new Set(knowledge.evidence.slice(1).map(({ productSlug }) => productSlug))];
      await database.query(
        `INSERT INTO products (id, slug, name, type, lifecycle, visibility)
         SELECT v.id, v.slug, v.slug, 'supply', 'published', 'public'
           FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS v(id uuid, slug text)`,
        {
          replacements: {
            rows: JSON.stringify(slugs.map((slug) => ({ id: randomUUID(), slug }))),
          },
        },
      );
      const stored = await store.published();
      expect(stored.collaterals).toEqual(knowledge.collaterals);
      expect(stored.evidence).toHaveLength(knowledge.evidence.length - 1);
      expect(stored.paths).toEqual(knowledge.paths);
      expect(stored.effects).toEqual(knowledge.effects);
      const order = (rows: { slug?: string; name: string }[]) => (
        [...rows].sort((a, b) => (a.name < b.name ? -1 : 1)));
      expect(order(stored.places)).toEqual(order(knowledge.places));
      expect(order(stored.classes)).toEqual(order(knowledge.classes));
    } finally {
      await database.close();
    }
  });
});
