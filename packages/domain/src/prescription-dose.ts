/** One suggested dose from stored values (025/FR-008). A missing value stays missing. */

export type DoseSuggestion = {
  readonly doseText: string | null;
  readonly rangeText: string | null;
  readonly source: 'protocol' | 'catalog' | 'range' | 'missing';
};

const single = /^(\d+(?:[.,]\d+)?)\s*([A-Za-zµ]+)?$/u;
const range = /(\d+(?:[.,]\d+)?)\s*(?:-|–|to)\s*(\d+(?:[.,]\d+)?)\s*([A-Za-zµ]+)?/u;

/** Dose and diet rules of a suggestion (025/FR-006, FR-008, FR-021). */
export default class PrescriptionDose {
  static suggest(protocolDose: string | null, catalogDose: string | null): DoseSuggestion {
    if (protocolDose !== null && protocolDose.trim() !== '') {
      return { doseText: protocolDose.trim(), rangeText: null, source: 'protocol' };
    }
    if (catalogDose === null || catalogDose.trim() === '') {
      return { doseText: null, rangeText: null, source: 'missing' };
    }
    const text = catalogDose.trim();
    const ranged = range.exec(text);
    if (ranged) {
      const unit = ranged[3] ? ` ${ranged[3]}` : '';
      return {
        doseText: `${ranged[1]}${unit}`,
        rangeText: text,
        source: 'range',
      };
    }
    if (single.test(text)) {
      return { doseText: text, rangeText: null, source: 'catalog' };
    }
    return { doseText: null, rangeText: text, source: 'missing' };
  }

  /** Turns a suggested dose phrase into milligrams. A missing or unread value stays missing. */
  static milligrams(text: string | null): number | null {
    if (text === null) return null;
    const match = /^(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|ug)?/iu.exec(text.trim());
    if (!match) return null;
    const amount = Number.parseFloat(match[1]!.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) return null;
    const unit = (match[2] ?? 'mg').toLowerCase();
    return unit === 'mg' ? amount : amount / 1000;
  }

  /** Whether two names are the same substance: case, accents, and extra spaces do not count. */
  static sameSubstance(left: string, right: string): boolean {
    const plain = (name: string) => name.normalize('NFKD').replace(/\p{M}/gu, '')
      .toLowerCase().replace(/\s+/gu, ' ')
      .trim();
    return plain(left) === plain(right);
  }

  static diet(goal: string | null): string | null {
    if (goal === 'lose-fat') return 'low-carb';
    if (goal === 'maintain') return 'mediterranea';
    if (goal === 'gain-muscle') return 'iifym';
    return null;
  }
}
