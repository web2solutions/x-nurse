import type { Product } from '@x-nurse/contracts';
import {
  cycleLabel, monograph, present, sequenceOf,
} from './catalog-domains';

/** One catalog product, judged by the member use of its type (009/FR-020). */
export class ProductReadiness {
  readonly #product: Product;

  constructor(product: Product) {
    this.#product = product;
  }

  peptideGap(gap: string): boolean {
    const product = this.#product;
    if (product.type !== 'peptide') return false;
    if (gap === 'meia-vida') return !present(product.facts.halfLife);
    if (gap === 'frasco') return !present(product.facts.vialSize);
    if (gap === 'via') return !present(product.facts.primaryRoute);
    if (gap === 'reconstituicao') return (product.guide?.reconstitution ?? []).length === 0;
    if (gap === 'sequencia') return !present(sequenceOf(product));
    if (gap === 'rascunho') return product.lifecycle === 'draft';
    return false;
  }

  cycleGap(gap: string): boolean {
    const product = this.#product;
    if (product.type !== 'steroid' && product.type !== 'SARM') return false;
    if (gap === 'meia-vida') return !present(product.facts.halfLife);
    if (gap === 'via') return !present(product.facts.primaryRoute);
    if (gap === 'ciclo') {
      return cycleLabel(product.profile.cycleMinWeeks, product.profile.cycleMaxWeeks) === null;
    }
    if (gap === 'frequencia') return !present(product.profile.doseFrequency);
    return false;
  }

  monograph(): boolean {
    return this.#product.type === 'supplement' && monograph(this.#product);
  }

  halfLifeGap(): boolean {
    return this.#product.type === 'supplement'
      && !present(this.#product.facts.halfLife)
      && !monograph(this.#product);
  }

  published(): boolean {
    return this.#product.lifecycle === 'published';
  }
}
