/** A stored citation a recommendation may link (005/FR-026). */
export type RecommendationCitation = {
  id: string;
  citationClass: string;
  title: string;
  journal: string | null;
  year: number | null;
  publicId: string | null;
};

export type RecommendationDraft = {
  textPt: string;
  textEn: string;
  populationPt: string;
  populationEn: string;
  evidenceKindPt: string;
  evidenceKindEn: string;
  citationId: string | null;
};

export type AcceptedRecommendation = RecommendationDraft & {
  citationId: string | null;
};

const personalInstruction = /\b(?:você deve|voce deve|you should|tome |take )\b/iu;

/**
 * A general clinical recommendation (005/FR-026). The text reports a study. A missing
 * publication is allowed on the draft and refused at publish.
 */
export default class GuideRecommendation {
  static accept(draft: RecommendationDraft):
  | { status: 'ok'; value: AcceptedRecommendation }
  | { status: 'refused'; reason: 'incomplete' | 'personal-instruction' } {
    const value = {
      textPt: draft.textPt.trim(),
      textEn: draft.textEn.trim(),
      populationPt: draft.populationPt.trim(),
      populationEn: draft.populationEn.trim(),
      evidenceKindPt: draft.evidenceKindPt.trim(),
      evidenceKindEn: draft.evidenceKindEn.trim(),
      citationId: draft.citationId,
    };
    const texts = [
      value.textPt, value.textEn, value.populationPt, value.populationEn,
      value.evidenceKindPt, value.evidenceKindEn,
    ];
    if (texts.some((text) => text === '')) {
      return { status: 'refused', reason: 'incomplete' };
    }
    if (texts.some((text) => personalInstruction.test(text))) {
      return { status: 'refused', reason: 'personal-instruction' };
    }
    return { status: 'ok', value };
  }

  /** True when the citation is a scientific publication with the four required fields. */
  static publicationLinked(citation: RecommendationCitation | null): boolean {
    if (!citation) {
      return false;
    }
    if (citation.citationClass !== 'publication' && citation.citationClass !== 'pubmed') {
      return false;
    }
    return citation.title.trim() !== ''
      && (citation.journal ?? '').trim() !== ''
      && citation.year !== null
      && (citation.publicId ?? '').trim() !== '';
  }
}
