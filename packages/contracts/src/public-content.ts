import { catalogPaths, productTypes } from './catalog';
import { coachPaths } from './coach';
import { contentPaths, editorialKindSchema, pairPaths } from './content';
import { legalPaths } from './legal';
import { nutritionPaths } from './nutrition';
import { harmControlPaths, stackPaths } from './stacks';
import { trainingPaths } from './training';

/**
 * A part of the public content that changes together (spec 039). An editorial kind and a legal
 * document are groups of their own: `editorial:news`, `legal:terms`.
 */
export const contentGroups = [
  'catalog', 'stacks', 'harm', 'pairs', 'nutrition', 'training', 'recommendations',
  'editorial:term', 'editorial:article', 'editorial:news', 'legal:terms', 'legal:privacy',
] as const;

export type ContentGroup = (typeof contentGroups)[number];

export type ContentRead = {
  readonly path: string;
  readonly groups: readonly ContentGroup[];
  /** The values of each query parameter that has its own kept answer; any other is not kept. */
  readonly query?: Readonly<Record<string, readonly string[]>>;
};

const editorialReads: ContentRead[] = editorialKindSchema.options.map((kind) => ({
  path: contentPaths.publicEntries.replace(':kind', kind),
  groups: [`editorial:${kind}`],
}));

/**
 * The public reads that answer the same to everybody, and the content each one shows. The API
 * keeps their answers and the site marks its own reads with the same groups. A read with a
 * session, a token, or a person never enters this list (039/NFR-002).
 */
export const contentReads: readonly ContentRead[] = [
  {
    path: catalogPaths.publicProducts,
    groups: ['catalog'],
    query: { type: productTypes },
  },
  { path: catalogPaths.publicProduct, groups: ['catalog'] },
  { path: catalogPaths.publicCategories, groups: ['catalog'] },
  { path: pairPaths.publicPairs, groups: ['pairs', 'catalog'] },
  { path: stackPaths.publicStacks, groups: ['stacks', 'catalog'] },
  { path: stackPaths.publicStack, groups: ['stacks', 'catalog'] },
  { path: harmControlPaths.publicContexts, groups: ['harm', 'catalog'] },
  { path: harmControlPaths.publicCollaterals, groups: ['harm', 'catalog'] },
  { path: harmControlPaths.productFacts, groups: ['harm', 'catalog'] },
  { path: coachPaths.publicCitations, groups: ['recommendations', 'catalog'] },
  { path: coachPaths.publicProductRecommendations, groups: ['recommendations', 'catalog'] },
  {
    path: coachPaths.publicArticleRecommendations,
    groups: ['recommendations', 'editorial:article'],
  },
  { path: coachPaths.publicExerciseVideo, groups: ['training'] },
  // A search by text has endless answers: only the whole list is kept.
  { path: nutritionPaths.publicFoods, groups: ['nutrition', 'catalog'], query: { q: [] } },
  { path: nutritionPaths.publicFood, groups: ['nutrition', 'catalog'] },
  { path: nutritionPaths.publicDiets, groups: ['nutrition'] },
  { path: nutritionPaths.publicNutritionSitemap, groups: ['nutrition'] },
  { path: trainingPaths.publicPrograms, groups: ['training'] },
  { path: trainingPaths.publicProgram, groups: ['training'] },
  { path: trainingPaths.publicExercises, groups: ['training'] },
  { path: trainingPaths.publicExercise, groups: ['training'] },
  { path: trainingPaths.publicSitemap, groups: ['training'] },
  { path: legalPaths.publicDocuments, groups: ['legal:terms', 'legal:privacy'] },
  ...editorialReads,
];

/** The read behind a pathname, or null when its answer is not public content. */
export function contentReadOf(pathname: string): ContentRead | null {
  const parts = pathname.split('/');
  const fits = contentReads.filter(({ path }) => {
    const segments = path.split('/');
    return segments.length === parts.length && segments.every((segment, index) => (
      segment.startsWith(':') ? parts[index] !== '' : segment === parts[index]
    ));
  });
  return fits.find(({ path }) => !path.includes(':')) ?? fits[0] ?? null;
}
