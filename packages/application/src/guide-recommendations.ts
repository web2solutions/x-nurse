import {
  GuideRecommendation,
  type AcceptedRecommendation,
  type RecommendationCitation,
  type RecommendationDraft,
} from '@x-nurse/domain';

export type { AcceptedRecommendation } from '@x-nurse/domain';

export type RecommendationOwner =
  | { kind: 'product'; id: string }
  | { kind: 'article'; id: string };

export type StoredRecommendation = AcceptedRecommendation & {
  id: string;
  citation: RecommendationCitation | null;
  published: boolean;
};

export type LinkableCitation = RecommendationCitation & {
  productId: string;
};

export interface RecommendationStore {
  ownerExists(owner: RecommendationOwner): Promise<boolean>;
  save(owner: RecommendationOwner, id: string, draft: AcceptedRecommendation): Promise<void>;
  list(owner: RecommendationOwner): Promise<StoredRecommendation[]>;
  citations(owner: RecommendationOwner): Promise<LinkableCitation[]>;
  citation(id: string): Promise<LinkableCitation | null>;
  remove(owner: RecommendationOwner, recommendationId: string): Promise<boolean>;
  publicForProduct(productId: string): Promise<StoredRecommendation[]>;
  publicForArticle(slug: string): Promise<StoredRecommendation[]>;
  missingLinks(owner: RecommendationOwner): Promise<string[]>;
  markPublished(owner: RecommendationOwner, version: number): Promise<string[]>;
  restore(owner: RecommendationOwner, version: number): Promise<void>;
}

/** Saves and reads clinical recommendations (005/FR-026). */
export default class GuideRecommendations {
  readonly #store: RecommendationStore;

  readonly #ids: { next(): string };

  constructor(store: RecommendationStore, ids: { next(): string }) {
    this.#store = store;
    this.#ids = ids;
  }

  async save(
    owner: RecommendationOwner,
    draft: RecommendationDraft,
  ): Promise<
    | { status: 'ok'; value: StoredRecommendation }
    | { status: 'refused'; reason: string }
    | { status: 'not_found' }
    > {
    if (!await this.#store.ownerExists(owner)) {
      return { status: 'not_found' };
    }
    const accepted = GuideRecommendation.accept(draft);
    if (accepted.status === 'refused') {
      return accepted;
    }
    if (accepted.value.citationId) {
      const citation = await this.#store.citation(accepted.value.citationId);
      const allowed = await this.#store.citations(owner);
      if (!citation || !allowed.some((row) => row.id === citation.id)) {
        return { status: 'refused', reason: 'missing-link' };
      }
      if (!GuideRecommendation.publicationLinked(citation)) {
        return { status: 'refused', reason: 'missing-link' };
      }
    }
    const id = this.#ids.next();
    await this.#store.save(owner, id, accepted.value);
    const citation = accepted.value.citationId
      ? await this.#store.citation(accepted.value.citationId)
      : null;
    return {
      status: 'ok',
      value: {
        id, ...accepted.value, citation, published: false,
      },
    };
  }

  list(owner: RecommendationOwner): Promise<StoredRecommendation[]> {
    return this.#store.list(owner);
  }

  citations(owner: RecommendationOwner): Promise<LinkableCitation[]> {
    return this.#store.citations(owner);
  }

  missingLinks(owner: RecommendationOwner): Promise<string[]> {
    return this.#store.missingLinks(owner);
  }

  publicForProduct(productId: string): Promise<StoredRecommendation[]> {
    return this.#store.publicForProduct(productId);
  }

  publicForArticle(slug: string): Promise<StoredRecommendation[]> {
    return this.#store.publicForArticle(slug);
  }

  /** Captures the owner's current recommendations as that publication's set (005/FR-026). */
  markPublished(owner: RecommendationOwner, version: number): Promise<string[]> {
    return this.#store.markPublished(owner, version);
  }

  /** Copies a published recommendation set back into the working copy (XNU-263). */
  restore(owner: RecommendationOwner, version: number): Promise<void> {
    return this.#store.restore(owner, version);
  }

  /** Removes one recommendation so a missing publication no longer blocks publish. */
  async remove(
    owner: RecommendationOwner,
    recommendationId: string,
  ): Promise<{ status: 'ok' } | { status: 'not_found' }> {
    if (!await this.#store.ownerExists(owner)) {
      return { status: 'not_found' };
    }
    const removed = await this.#store.remove(owner, recommendationId);
    return removed ? { status: 'ok' } : { status: 'not_found' };
  }
}
