import { productFactSchema, type ProductFact } from '@x-nurse/contracts';

export type SeededFact = ProductFact & { productSlug: string };

/**
 * Reads the committed facts of the products (023/FR-018). A fact without a source, or a second
 * value for the same field of a product, stops the run.
 */
export default class ProductFactSeed {
  static load(payload: unknown): SeededFact[] {
    if (!Array.isArray(payload)) throw new Error('the product fact file is not a list');
    const seen = new Set<string>();
    return payload.map((row: { productSlug?: unknown } | null, index) => {
      const read = productFactSchema.safeParse(row);
      const productSlug = row?.productSlug;
      if (!read.success || typeof productSlug !== 'string' || !productSlug) {
        throw new Error(`product fact ${index} is not valid`);
      }
      const key = `${productSlug} ${read.data.field}`;
      if (seen.has(key)) throw new Error(`product fact ${key} is there twice`);
      seen.add(key);
      return { ...read.data, productSlug };
    });
  }
}
