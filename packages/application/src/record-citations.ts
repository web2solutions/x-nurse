import {
  ProductCitation,
  type CitationDraft,
  type StoredCitation,
} from '@x-nurse/domain';

export interface CitationStore {
  save(productId: string, citation: StoredCitation): Promise<void>;
  list(productId: string): Promise<StoredCitation[]>;
}

/** Stores only citations the domain accepts (XNU-115). A missing chemical key inserts nothing. */
export default class RecordCitations {
  readonly #store: CitationStore;

  constructor(store: CitationStore) {
    this.#store = store;
  }

  async record(productId: string, drafts: readonly CitationDraft[]): Promise<{
    stored: StoredCitation[];
    refused: { reason: string }[];
  }> {
    const refused: { reason: string }[] = [];
    const stored: StoredCitation[] = [];
    await drafts.reduce(async (previous, draft) => {
      await previous;
      const accepted = ProductCitation.accept(draft);
      if (accepted.status === 'refused') {
        refused.push({ reason: accepted.reason });
        return;
      }
      await this.#store.save(productId, accepted.value);
      stored.push(accepted.value);
    }, Promise.resolve());
    await this.#store.list(productId);
    return { stored, refused };
  }

  list(productId: string): Promise<StoredCitation[]> {
    return this.#store.list(productId);
  }
}
