import { collateralKnowledgeSchema, type CollateralKnowledge } from '@x-nurse/contracts';

/**
 * Reads the committed collaterals, what public sources say about them (023/FR-017), the places of
 * the drawn body, and the published classes (023/FR-019). A row
 * without a source, or about a collateral that is not in the file, stops the run.
 */
export default class CollateralSeed {
  static load(payload: unknown): CollateralKnowledge {
    const read = collateralKnowledgeSchema.safeParse(payload);
    if (!read.success) {
      const [issue] = read.error.issues;
      throw new Error(`the collateral file is not valid at ${issue!.path.join('.')}`);
    }
    const known = new Set(read.data.collaterals.map(({ slug }) => slug));
    const lost = [
      ...read.data.evidence.map(({ collateralSlug }) => collateralSlug),
      ...read.data.effects.map(({ collateralSlug }) => collateralSlug),
      ...read.data.paths.flatMap(({ causeSlug, effectSlug }) => [causeSlug, effectSlug]),
    ].find((slug) => !known.has(slug));
    if (lost) throw new Error(`no collateral is named ${lost}`);
    const places = new Map(read.data.places.map((place) => [place.slug, place]));
    const nowhere = [
      ...read.data.collaterals.flatMap(({ place }) => place ?? []),
      ...read.data.effects.map(({ placeSlug }) => placeSlug),
    ].find((slug) => !places.has(slug));
    if (nowhere) throw new Error(`no place of the body is named ${nowhere}`);
    // An effect needs a point on the body of each sex it speaks about (023/FR-022).
    const wrong = read.data.effects.find(({ sex, placeSlug }) => {
      const { men, women } = places.get(placeSlug)!;
      return (sex !== 'women' && !men) || (sex !== 'men' && !women);
    });
    if (wrong) throw new Error(`${wrong.placeSlug} has no point for ${wrong.sex} in ${wrong.collateralSlug}`);
    return read.data;
  }
}
