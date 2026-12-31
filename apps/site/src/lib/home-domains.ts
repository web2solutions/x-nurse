import type {
  ApiClient, Product, PublicExerciseCatalog, PublicFoodSummary, PublicProgramCatalog,
} from '@x-nurse/contracts';
import { sectionOf } from './catalog';
import { harmItems } from './harm-items';

/** The public catalogs the home page can present (005/FR-027). */
export type DomainKind =
  | 'peptide' | 'steroid' | 'SARM' | 'supplement' | 'supply'
  | 'food' | 'stack' | 'exercise' | 'program';

/** One catalog with published content, and how many items it has right now. */
export type HomeDomain = {
  kind: DomainKind; href: string; label: string; count: number; unit: string;
};

export type HomeStack = { slug: string; name: string };

export type HomeContent = {
  products: Product[];
  stacks: HomeStack[];
  foods: PublicFoodSummary[];
  exercises: PublicExerciseCatalog['exercises'];
  programs: PublicProgramCatalog['programs'];
  domains: HomeDomain[];
};

type PublicRead = 'publicProducts' | 'publicFoods' | 'publicStacks'
| 'publicExerciseCatalog' | 'publicProgramCatalog' | 'publicHarmControl' | 'publicCollaterals';

type HomeReads = Pick<ApiClient, PublicRead>;

const productKinds = ['peptide', 'steroid', 'SARM', 'supplement', 'supply'] as const;

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/**
 * Turns the public reads into what the home page may show (005/FR-027, AC-027.2). A catalog
 * that is empty, or whose read fails, is left out: the page never announces content it cannot
 * open.
 */
export default class HomeDomains {
  readonly #reads: HomeReads;

  constructor(reads: HomeReads) {
    this.#reads = reads;
  }

  async load(): Promise<HomeContent> {
    const [
      all, foods, stacks, exercises, programs, contexts, evidence,
    ] = await Promise.all([
      this.#reads.publicProducts().catch(() => [] as Product[]),
      this.#reads.publicFoods().catch(() => [] as PublicFoodSummary[]),
      this.#reads.publicStacks().catch(() => [] as HomeStack[]),
      this.#reads.publicExerciseCatalog().then((list) => list.exercises, () => []),
      this.#reads.publicProgramCatalog().then((list) => list.programs, () => []),
      this.#reads.publicHarmControl().catch(() => null),
      this.#reads.publicCollaterals().then((known) => known.evidence, () => null),
    ]);
    // Only products a public catalog page lists are shown or counted (005/FR-002).
    const products = all.filter((product) => sectionOf(product.type));
    // Harm control counts what its own list shows: supplies, and the peptides and supplements
    // that a record ties to a collateral (023/FR-007). Without those records the count would be
    // too low, so the catalog is left out like any other one whose read failed.
    const harm = contexts && evidence ? harmItems(products, contexts, evidence) : [];
    const domains: HomeDomain[] = [
      ...productKinds.map((kind) => {
        const listed = kind === 'supply'
          ? harm
          : products.filter((product) => product.type === kind);
        const count = listed.length;
        const { href, label } = sectionOf(kind)!;
        return {
          kind, href, label, count, unit: plural(count, 'ficha', 'fichas'),
        };
      }),
      {
        kind: 'food', href: '/alimentos', label: 'Alimentos', count: foods.length, unit: plural(foods.length, 'alimento', 'alimentos'),
      },
      {
        kind: 'exercise', href: '/exercicios', label: 'Exercícios', count: exercises.length, unit: plural(exercises.length, 'exercício', 'exercícios'),
      },
      {
        kind: 'program', href: '/programas', label: 'Programas', count: programs.length, unit: plural(programs.length, 'programa', 'programas'),
      },
      {
        kind: 'stack', href: '/stacks', label: 'Stacks', count: stacks.length, unit: plural(stacks.length, 'combinação', 'combinações'),
      },
    ];
    return {
      products,
      stacks: stacks.map(({ slug, name }) => ({ slug, name })),
      foods,
      exercises,
      programs,
      domains: domains.filter((domain) => domain.count > 0),
    };
  }
}
