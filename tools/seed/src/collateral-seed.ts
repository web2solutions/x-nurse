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
      ...read.data.paths.flatMap(({ causeSlug, effectSlug }) => [causeSlug, effectSlug]),
    ].find((slug) => !known.has(slug));
    if (lost) throw new Error(`no collateral is named ${lost}`);
    const places = new Set(read.data.places.map(({ slug }) => slug));
    const nowhere = read.data.collaterals.find(({ place }) => place !== null && !places.has(place));
    if (nowhere) throw new Error(`no place of the body is named ${nowhere.place}`);
    return read.data;
  }
}
