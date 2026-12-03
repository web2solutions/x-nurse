export type Guide = { locale: 'en' | 'pt'; body: string };

export type Publication = {
  id: string;
  guides: Guide[];
  state: 'published' | 'archived';
};

type Draft = {
  id: string;
  guides: Guide[];
  sourceId: string | null;
  productType: string;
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
  let sequence = 0;

  function nextId(): string {
    sequence += 1;
    return `pub-${sequence}`;
  }

  return {
    drafts: () => drafts,
    publications: () => publications,
    saveDraft(guides: Guide[], productType = '') {
      const draft = {
        id: nextId(), guides, sourceId: null, productType,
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
      const publication: Publication = {
        id: nextId(),
        guides: draft.guides.map((guide) => ({ ...guide })),
        state: 'published',
      };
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
      const draft = {
        id: nextId(),
        guides: publication.guides.map((guide) => ({ ...guide })),
        sourceId: publication.id,
      };
      drafts = [...drafts, draft];
      return { draft, unchanged: JSON.stringify(publications) === before };
    },
  };
}
