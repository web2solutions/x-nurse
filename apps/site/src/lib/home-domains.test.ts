import { describe, expect, it } from 'bun:test';
import type { Product } from '@x-nurse/contracts';
import HomeDomains from './home-domains';

type Reads = ConstructorParameters<typeof HomeDomains>[0];

const product = (type: string) => ({ id: `${type}-1`, type, slug: type } as Product);

const reads = (over: Partial<Reads> = {}): Reads => ({
  publicProducts: async () => [],
  publicFoods: async () => [],
  publicStacks: async () => [],
  publicExerciseCatalog: async () => ({ robots: 'noindex' as const, exercises: [] }),
  publicProgramCatalog: async () => ({ robots: 'noindex' as const, programs: [] }),
  publicHarmControl: async () => [],
  publicCollaterals: async () => ({
    collaterals: [], evidence: [], paths: [], effects: [], places: [], classes: [],
  }),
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
});
