import { describe, expect, it } from 'bun:test';
import GuideRecommendations, {
  type LinkableCitation,
  type RecommendationOwner,
  type RecommendationStore,
  type StoredRecommendation,
} from './guide-recommendations';

const draft = {
  textPt: 'O estudo relata menor tempo até o sono.',
  textEn: 'The study reports a shorter time to sleep.',
  populationPt: 'Adultos em um ensaio.',
  populationEn: 'Adults in one trial.',
  evidenceKindPt: 'Ensaio clínico.',
  evidenceKindEn: 'Clinical trial.',
  citationId: null as string | null,
};

const publication: LinkableCitation = {
  id: '11111111-1111-4111-8111-111111111111',
  productId: '22222222-2222-4222-8222-222222222222',
  citationClass: 'publication',
  title: 'Sleep trial',
  journal: 'Journal of Sleep',
  year: 2024,
  publicId: '10.0000/sleep',
};

class MemoryRecommendations implements RecommendationStore {
  readonly rows: StoredRecommendation[] = [];

  owner = true;

  citationsForOwner: LinkableCitation[] = [publication];

  ownerExists(): Promise<boolean> {
    return Promise.resolve(this.owner);
  }

  save(_owner: RecommendationOwner, id: string, value: typeof draft): Promise<void> {
    const citation = this.citationsForOwner.find((row) => row.id === value.citationId) ?? null;
    this.rows.push({
      id, ...value, citation, published: false,
    });
    return Promise.resolve();
  }

  list(): Promise<StoredRecommendation[]> {
    return Promise.resolve(this.rows);
  }

  citations(): Promise<LinkableCitation[]> {
    return Promise.resolve(this.citationsForOwner);
  }

  citation(id: string): Promise<LinkableCitation | null> {
    return Promise.resolve(this.citationsForOwner.find((row) => row.id === id) ?? null);
  }

  publicForProduct(): Promise<StoredRecommendation[]> {
    return this.list();
  }

  publicForArticle(): Promise<StoredRecommendation[]> {
    return this.list();
  }

  markPublished(): Promise<string[]> {
    return this.missingLinks();
  }

  restore(): Promise<void> {
    return this.list().then(() => undefined);
  }

  missingLinks(): Promise<string[]> {
    return Promise.resolve(this.rows
      .filter((row) => row.citation === null)
      .map(() => 'recommendation.publication'));
  }

  remove(_owner: RecommendationOwner, recommendationId: string): Promise<boolean> {
    const index = this.rows.findIndex((row) => row.id === recommendationId);
    if (index < 0) {
      return Promise.resolve(false);
    }
    this.rows.splice(index, 1);
    return Promise.resolve(true);
  }
}

describe('guide recommendations (005/FR-026)', () => {
  it('saves a linked publication and refuses a citation the owner cannot use', async () => {
    const store = new MemoryRecommendations();
    const desk = new GuideRecommendations(store, { next: () => '33333333-3333-4333-8333-333333333333' });
    const owner = { kind: 'product' as const, id: publication.productId };
    const saved = await desk.save(owner, { ...draft, citationId: publication.id });
    expect(saved.status).toBe('ok');
    store.citationsForOwner = [{ ...publication, citationClass: 'community' }];
    expect(await desk.save(owner, { ...draft, citationId: publication.id }))
      .toEqual({ status: 'refused', reason: 'missing-link' });
    store.owner = false;
    expect(await desk.save(owner, draft)).toEqual({ status: 'not_found' });
  });

  it('refuses an incomplete draft and a citation the store does not hold', async () => {
    const store = new MemoryRecommendations();
    const desk = new GuideRecommendations(store, { next: () => '33333333-3333-4333-8333-333333333333' });
    const owner = { kind: 'product' as const, id: publication.productId };
    expect(await desk.save(owner, { ...draft, textPt: '' }))
      .toEqual({ status: 'refused', reason: 'incomplete' });
    expect(await desk.save(owner, {
      ...draft, citationId: '44444444-4444-4444-8444-444444444444',
    })).toEqual({ status: 'refused', reason: 'missing-link' });
    expect(await desk.list(owner)).toEqual([]);
    expect(await desk.citations(owner)).toEqual([publication]);
    expect(await desk.missingLinks(owner)).toEqual([]);
    expect(await desk.publicForProduct(owner.id)).toEqual([]);
    expect(await desk.publicForArticle('sono')).toEqual([]);
  });

  it('removes an unlinked recommendation and reports a missing one', async () => {
    const store = new MemoryRecommendations();
    const desk = new GuideRecommendations(store, { next: () => '33333333-3333-4333-8333-333333333333' });
    const owner = { kind: 'product' as const, id: publication.productId };
    expect(await desk.save(owner, draft)).toMatchObject({ status: 'ok' });
    expect(await desk.missingLinks(owner)).toEqual(['recommendation.publication']);
    expect(await desk.remove(owner, '33333333-3333-4333-8333-333333333333')).toEqual({ status: 'ok' });
    expect(await desk.missingLinks(owner)).toEqual([]);
    expect(await desk.remove(owner, '33333333-3333-4333-8333-333333333333'))
      .toEqual({ status: 'not_found' });
    store.owner = false;
    expect(await desk.remove(owner, '33333333-3333-4333-8333-333333333333'))
      .toEqual({ status: 'not_found' });
  });
});
