/**
 * A citation stored on the product record (001/FR-051, XNU-115).
 * The extractor stays outside this repository. A row with no chemical key
 * is not inserted. A community report is never labeled as a paper.
 */

export const citationClasses = ['pubchem', 'pubmed', 'publication', 'community'] as const;

export type CitationClass = (typeof citationClasses)[number];

export type CitationDraft = {
  chemicalKey: string | null;
  citationClass: CitationClass;
  title: string;
  year: number | null;
  journal: string | null;
  publicId: string | null;
  fact: string;
  pubchemCid: string | null;
};

export type StoredCitation = {
  chemicalKey: string;
  citationClass: CitationClass;
  title: string;
  year: number | null;
  journal: string | null;
  publicId: string | null;
  fact: string;
  pubchemCid: string | null;
  labeledCommunity: boolean;
};

export default class ProductCitation {
  static accept(draft: CitationDraft):
  | { status: 'ok'; value: StoredCitation }
  | { status: 'refused'; reason: 'missing-chemical-key' | 'incomplete-publication' | 'empty-fact' } {
    const key = draft.chemicalKey?.trim() ?? '';
    if (key.length === 0) {
      return { status: 'refused', reason: 'missing-chemical-key' };
    }
    const fact = draft.fact.trim();
    if (fact.length === 0) {
      return { status: 'refused', reason: 'empty-fact' };
    }
    const title = draft.title.trim();
    const journal = draft.journal?.trim() ?? '';
    const publicId = draft.publicId?.trim() ?? '';
    if (draft.citationClass === 'publication') {
      const incomplete = title.length === 0 || journal.length === 0 || publicId.length === 0;
      if (incomplete || draft.year === null) {
        return { status: 'refused', reason: 'incomplete-publication' };
      }
    }
    const community = draft.citationClass === 'community';
    return {
      status: 'ok',
      value: {
        chemicalKey: key,
        citationClass: draft.citationClass,
        title,
        year: draft.year,
        journal: journal.length === 0 ? null : journal,
        publicId: publicId.length === 0 ? null : publicId,
        fact,
        pubchemCid: draft.citationClass === 'pubchem' ? (draft.pubchemCid?.trim() || key) : null,
        labeledCommunity: community,
      },
    };
  }
}
