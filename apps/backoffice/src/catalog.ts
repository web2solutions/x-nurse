export type Guide = { locale: 'en' | 'pt'; body: string };

export type Publication = {
  id: string;
  guides: Guide[];
  state: 'published' | 'archived';
  productId: string;
  productType: string;
  halfLife: string;
};

type Draft = {
  id: string;
  guides: Guide[];
  sourceId: string | null;
  productType: string;
  productId: string;
  halfLife: string;
};

export type CatalogAudit = {
  productId: string;
  before: string | null;
  after: string;
};

export type PublishResult = {
  published: Publication | null;
  code: string | null;
  field: string | null;
};

function ready(guides: Guide[]): boolean {
  const english = guides.some((guide) => guide.locale === 'en' && guide.body.length > 0);
  const portuguese = guides.some((guide) => guide.locale === 'pt' && guide.body.length > 0);
  return english && portuguese;
}

export const catalogDesk = 'catalog';

export function createCatalog() {
  let drafts: Draft[] = [];
  let publications: Publication[] = [];
  let audits: CatalogAudit[] = [];
  let sequence = 0;

  function nextId(): string {
    sequence += 1;
    return `pub-${sequence}`;
  }

  return {
    drafts: () => drafts,
    publications: () => publications,
    audits: () => audits,
    saveDraft(
      guides: Guide[],
      productType = '',
      details: { productId?: string; halfLife?: string } = {},
    ) {
      const draft: Draft = {
        id: nextId(),
        guides,
        sourceId: null,
        productType,
        productId: details.productId ?? '',
        halfLife: details.halfLife ?? '',
      };
      drafts = [...drafts, draft];
      return draft;
    },
    publish(draftId: string): PublishResult {
      const draft = drafts.find((row) => row.id === draftId);
      if (!draft || draft.productType.length === 0) {
        return { published: null, code: 'validation_failed', field: 'type' };
      }
      if (!ready(draft.guides)) {
        return { published: null, code: 'bilingual_required', field: 'en' };
      }
      const prior = publications.find((row) => row.id === draft.sourceId);
      const publication: Publication = {
        id: nextId(),
        guides: draft.guides.map((guide) => ({ ...guide })),
        state: 'published',
        productId: draft.productId,
        productType: draft.productType,
        halfLife: draft.halfLife,
      };
      audits = [...audits, {
        productId: draft.productId,
        before: prior?.halfLife ?? null,
        after: draft.halfLife,
      }];
      publications = [...publications, publication];
      drafts = drafts.filter((row) => row.id !== draftId);
      return { published: publication, code: null, field: null };
    },
    archive(id: string) {
      publications = publications.map((row) => (
        row.id === id ? { ...row, state: 'archived' } : row
      ));
    },
    restore(id: string) {
      const publication = publications.find((row) => row.id === id);
      if (!publication) {
        return null;
      }
      const before = JSON.stringify(publications);
      const draft: Draft = {
        id: nextId(),
        guides: publication.guides.map((guide) => ({ ...guide })),
        sourceId: publication.id,
        productType: publication.productType,
        productId: publication.productId,
        halfLife: publication.halfLife,
      };
      drafts = [...drafts, draft];
      return { draft, unchanged: JSON.stringify(publications) === before };
    },
    revise(id: string, halfLife: string) {
      const publication = publications.find((row) => row.id === id);
      if (!publication) {
        return null;
      }
      const draft: Draft = {
        id: nextId(),
        guides: publication.guides.map((guide) => ({ ...guide })),
        sourceId: publication.id,
        productType: publication.productType,
        productId: publication.productId,
        halfLife,
      };
      drafts = [...drafts, draft];
      return draft;
    },
    shownHalfLife(productId: string): string | null {
      const live = publications.filter((row) => (
        row.productId === productId && row.state === 'published'
      ));
      return live[live.length - 1]?.halfLife ?? null;
    },
    readOwned(productId: string): Publication | null {
      return [...publications].reverse().find((row) => row.productId === productId) ?? null;
    },
    offer(productId: string): Publication | null {
      return [...publications].reverse().find((row) => (
        row.productId === productId && row.state === 'published'
      )) ?? null;
    },
  };
}
