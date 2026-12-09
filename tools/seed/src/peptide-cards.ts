import { CatalogProfile, type CatalogSnapshotDraft } from '@x-nurse/application';

const noticePt = 'Não é prescrição, não é oferta de dose e não substitui avaliação profissional.';
const noticeEn = 'This is not a prescription, not a dose offer, and not a substitute for professional care.';

const cards = [
  { slug: 'bpc-157', name: 'BPC-157' },
  { slug: 'tb-500', name: 'TB-500' },
  { slug: 'ipamorelin', name: 'Ipamorelin' },
] as const;

/**
 * Three reference peptides the demo accounts can stock (006/FR-023). The compound
 * snapshot does not carry peptides; these cards are original reference text.
 */
export default class PeptideCards {
  static drafts(): CatalogSnapshotDraft[] {
    return cards.map((card) => ({
      slug: card.slug,
      name: card.name,
      type: 'peptide',
      categorySlug: 'peptideos',
      categoryNameEn: 'Peptides',
      categoryNamePt: 'Peptídeos',
      halfLife: null,
      primaryRoute: 'SubQ',
      texts: {
        summary: {
          pt: `${card.name} é uma ficha de referência (peptídeo). Via descrita: subcutânea. ${noticePt}`,
          en: `${card.name} is a reference card (peptide). Described route: subcutaneous. ${noticeEn}`,
        },
        description: {
          pt: `${card.name} é uma ficha de referência (peptídeo). ${noticePt}`,
          en: `${card.name} is a reference card (peptide). ${noticeEn}`,
        },
      },
      profile: CatalogProfile.blank(),
    }));
  }
}
