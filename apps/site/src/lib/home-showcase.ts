import type { Product, ProductType } from '@x-nurse/contracts';
import { residueCount } from './catalog-query';

/** A chain this long still reads as one drawing on a phone. */
const SEQUENCE_MAX = 40;

const residues = (product: Product): number => residueCount(product.index?.sequence) ?? 0;

/**
 * Chooses which published entries the home page shows (005/FR-027). The entry with the most
 * complete public record comes first, so the page never depends on a hardcoded name.
 */
export default class HomeShowcase {
  readonly #ranked: Product[];

  constructor(products: Product[]) {
    this.#ranked = [...products].sort((a, b) => (
      HomeShowcase.#completeness(b) - HomeShowcase.#completeness(a)
      || a.name.localeCompare(b.name, 'pt-BR')
    ));
  }

  /** The most complete entries, of one catalog or of all of them. */
  top(count: number, type?: ProductType): Product[] {
    return this.#ranked.filter((product) => !type || product.type === type).slice(0, count);
  }

  /** The entry whose sheet the page opens up: the richest one with a drawable sequence. */
  sheet(): Product | undefined {
    const drawable = this.#ranked.filter((product) => {
      const length = residues(product);
      return length >= 3 && length <= SEQUENCE_MAX;
    });
    const best = drawable[0] && HomeShowcase.#completeness(drawable[0]);
    return drawable
      .filter((product) => HomeShowcase.#completeness(product) === best)
      .sort((a, b) => residues(b) - residues(a))[0];
  }

  static #completeness({ facts, profile, index }: Product): number {
    return [
      facts.evidenceGrade, facts.halfLife, facts.primaryRoute, profile.productClass,
      index?.peptideClass, index?.molarMass, index?.sequence, index?.mechanism,
      index?.casNumber, index?.hasStructure,
    ].filter(Boolean).length;
  }
}
