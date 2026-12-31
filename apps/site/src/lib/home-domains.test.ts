import { describe, expect, it } from 'bun:test';
import type { CollateralKnowledge, Product } from '@x-nurse/contracts';
import HomeDomains from './home-domains';

type Reads = ConstructorParameters<typeof HomeDomains>[0];

const product = (type: string) => ({ id: `${type}-1`, type, slug: type } as Product);
const knowledge: CollateralKnowledge = {
  collaterals: [], evidence: [], paths: [], effects: [], places: [], classes: [],
};

const reads = (over: Partial<Reads> = {}): Reads => ({
  publicProducts: async () => [],
  publicFoods: async () => [],
  publicStacks: async () => [],
  publicExerciseCatalog: async () => ({ robots: 'noindex' as const, exercises: [] }),
  publicProgramCatalog: async () => ({ robots: 'noindex' as const, programs: [] }),
  publicHarmControl: async () => [],
  publicCollaterals: async () => knowledge,
  ...over,
});

const list = <T>(length: number) => Array.from({ length }, () => ({}) as T);

describe('HomeDomains (005/FR-027)', () => {
  it('lists every catalog with published items and its real count (AC-027.2)', async () => {
    const { products, domains } = await new HomeDomains(reads({
      publicProducts: async () => [product('peptide'), product('peptide'), product('SARM')],
      publicFoods: async () => list(3),
      publicStacks: async () => list(1),
      publicExerciseCatalog: async () => ({ robots: 'index', exercises: list(2) }),
      publicProgramCatalog: async () => ({ robots: 'index', programs: list(1) }),
    })).load();
    expect(products).toHaveLength(3);
    expect(domains.map(({ href, count, unit }) => [href, count, unit])).toEqual([
      ['/peptideos', 2, 'fichas'],
      ['/sarms', 1, 'ficha'],
      ['/alimentos', 3, 'alimentos'],
      ['/exercicios', 2, 'exercícios'],
      ['/programas', 1, 'programa'],
      ['/stacks', 1, 'combinação'],
    ]);
  });

  it('shows no catalog when nothing is published', async () => {
    expect(await new HomeDomains(reads()).load()).toEqual({
      products: [], stacks: [], foods: [], exercises: [], programs: [], domains: [],
    });
  });

  it('leaves out a product type that no public page lists', async () => {
    const { products, domains } = await new HomeDomains(reads({
      publicProducts: async () => [product('unlisted')],
    })).load();
    expect(products).toEqual([]);
    expect(domains).toEqual([]);
  });

  it('omits the supply count when its collateral read fails (023/AC-017.5)', async () => {
    const { products, domains } = await new HomeDomains(reads({
      publicProducts: async () => [product('peptide'), product('supply')],
      publicCollaterals: async () => { throw new TypeError('fetch failed'); },
    })).load();
    expect(products).toHaveLength(2);
    expect(domains.map(({ kind, count }) => [kind, count])).toEqual([['peptide', 1]]);
  });

  it('counts the stored harm items when every required read succeeds (023/AC-017.5)', async () => {
    const { domains } = await new HomeDomains(reads({
      publicProducts: async () => [product('supply'), product('supplement'), product('peptide')],
    })).load();
    expect(domains.find(({ kind }) => kind === 'supply')).toMatchObject({ count: 1, unit: 'ficha' });
  });

  it('leaves out only the catalogs whose read fails', async () => {
    const down = async () => { throw new TypeError('fetch failed'); };
    const { domains } = await new HomeDomains(reads({
      publicProducts: down,
      publicFoods: async () => list(1),
      publicStacks: down,
      publicExerciseCatalog: down,
      publicProgramCatalog: down,
      publicHarmControl: down,
      publicCollaterals: down,
    })).load();
    expect(domains.map((domain) => domain.kind)).toEqual(['food']);
  });

  it('counts the tied records of harm control, and never a part of them (023/FR-007)', async () => {
    const publicProducts = async () => [product('supply'), product('peptide')];
    const publicHarmControl = (async () => [{ productSlug: 'peptide' }]) as unknown as Reads['publicHarmControl'];
    const count = async (over: Partial<Reads>) => (await new HomeDomains(reads({
      publicProducts, publicHarmControl, ...over,
    })).load()).domains.find(({ kind }) => kind === 'supply')?.count;
    const down = async () => { throw new TypeError('fetch failed'); };
    expect(await count({})).toBe(2);
    expect(await count({ publicHarmControl: down })).toBeUndefined();
    expect(await count({ publicCollaterals: down })).toBeUndefined();
  });
});
