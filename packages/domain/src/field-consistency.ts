/**
 * The four consistency outcomes of an imported field (003/FR-031, decision 0007).
 * Agreement is one value. Conflict is the same kind with different values.
 * Gap is a missing contributing value. Distinct facts keep plasma half-life
 * and tissue duration apart.
 */

export const consistencyOutcomes = ['agreement', 'conflict', 'gap', 'distinct'] as const;

export type ConsistencyOutcome = (typeof consistencyOutcomes)[number];

export type ContributingValue = {
  value: string;
  factKind?: string;
};

type Fact = {
  kind: string;
  text: string;
};

export default class FieldConsistency {
  static readonly expectedFields = [
    'name', 'halfLife', 'primaryRoute', 'summary.pt', 'summary.en',
    'description.pt', 'description.en',
  ] as const;

  static readonly sourceClasses = [
    'import', 'x-synth', 'pubchem', 'publication', 'catalog', 'community',
  ] as const;

  static readonly maxImportedTextLength = 20_000;

  static importedField(field: string): boolean {
    return FieldConsistency.expectedFields.some((item) => item === field);
  }

  /** One trim for working text and provenance evidence (003/AC-031.1). */
  static workingText(value: string): string {
    return value.trim();
  }

  static importedTextFits(field: string, value: string): boolean {
    const text = FieldConsistency.workingText(value);
    if (text === '') {
      return false;
    }
    if (field.startsWith('summary.') || field.startsWith('description.')) {
      return text.length <= FieldConsistency.maxImportedTextLength;
    }
    return true;
  }

  static sourceClass(value: string): boolean {
    return FieldConsistency.sourceClasses.some((item) => item === value);
  }

  static optionalField(field: string): boolean {
    return field !== 'name' && FieldConsistency.importedField(field);
  }

  static factKind(field: string, value: string): string {
    if (field !== 'halfLife') {
      return field;
    }
    const kinds = new Set(FieldConsistency.#facts(field, value).map((fact) => fact.kind));
    if (kinds.size > 1) {
      return 'combined-half-life';
    }
    const [only] = [...kinds];
    return only ?? 'half-life';
  }

  /** Opaque key: letters, digits, and hyphens. A host name or a URL is refused (003/FR-031). */
  static opaqueSourceKey(value: string): boolean {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value) || value.length > 120) {
      return false;
    }
    return value !== 'localhost';
  }

  /**
   * A PubChem contribution names its CID. A scientific publication names title,
   * journal, year, and public identifier (003/FR-031).
   */
  static citationsComplete(row: {
    class: string;
    citationCid?: string | null;
    citationTitle?: string | null;
    citationJournal?: string | null;
    citationYear?: number | null;
    citationPublicId?: string | null;
  }): boolean {
    if (!FieldConsistency.citationsAllowed(row)) {
      return false;
    }
    if (row.class === 'pubchem') {
      return typeof row.citationCid === 'string' && row.citationCid.trim() !== '';
    }
    if (row.class === 'publication') {
      return typeof row.citationTitle === 'string' && row.citationTitle.trim() !== ''
        && typeof row.citationJournal === 'string' && row.citationJournal.trim() !== ''
        && typeof row.citationYear === 'number' && Number.isInteger(row.citationYear)
        && typeof row.citationPublicId === 'string' && row.citationPublicId.trim() !== '';
    }
    return true;
  }

  /**
   * Citation columns belong to one class. A catalog or community row that carries
   * a title, or a PubChem row that carries a paper, is refused (003/FR-031).
   */
  static citationsAllowed(row: {
    class: string;
    citationCid?: string | null;
    citationTitle?: string | null;
    citationJournal?: string | null;
    citationYear?: number | null;
    citationPublicId?: string | null;
  }): boolean {
    const cid = FieldConsistency.#filled(row.citationCid);
    const title = FieldConsistency.#filled(row.citationTitle);
    const journal = FieldConsistency.#filled(row.citationJournal);
    const year = row.citationYear !== null && row.citationYear !== undefined;
    const publicId = FieldConsistency.#filled(row.citationPublicId);
    if (row.class === 'pubchem') {
      return !title && !journal && !year && !publicId;
    }
    if (row.class === 'publication') {
      return !cid;
    }
    return !cid && !title && !journal && !year && !publicId;
  }

  static #filled(value: string | null | undefined): boolean {
    return typeof value === 'string' && value.trim() !== '';
  }

  static outcome(field: string, values: readonly ContributingValue[]): ConsistencyOutcome {
    if (values.length === 0) {
      return 'gap';
    }
    const facts = values.flatMap((row) => FieldConsistency.#facts(field, row.value, row.factKind));
    const byKind = new Map<string, Set<string>>();
    facts.forEach((fact) => {
      const texts = byKind.get(fact.kind) ?? new Set<string>();
      texts.add(fact.text);
      byKind.set(fact.kind, texts);
    });
    const conflict = [...byKind.values()].some((texts) => texts.size > 1);
    if (conflict) {
      return 'conflict';
    }
    if (byKind.size > 1) {
      return 'distinct';
    }
    return 'agreement';
  }

  /**
   * Remaining distinct half-life evidence keeps every stored value (003/FR-031,
   * decision 0007). One combined row stays as written. Two distinct rows join.
   */
  static distinctWorkingValue(
    field: string,
    values: readonly ContributingValue[],
  ): string | null {
    if (field !== 'halfLife' || FieldConsistency.outcome(field, values) !== 'distinct') {
      return null;
    }
    const unique = [...new Set(
      values.map((row) => FieldConsistency.workingText(row.value)).filter((value) => value !== ''),
    )];
    if (unique.length === 0) {
      return null;
    }
    return unique.join('; ');
  }

  static #facts(field: string, value: string, factKind?: string): Fact[] {
    if (field !== 'halfLife') {
      const kind = !factKind || factKind === 'working' ? field : factKind;
      return [{ kind, text: value }];
    }
    const parts = value.split(';').map((part) => part.trim()).filter((part) => part.length > 0);
    const kinds = new Set(parts.map((part) => FieldConsistency.#halfLifeKind(part, factKind)));
    // Distinct facts are plasma half-life beside tissue duration (decision 0007).
    if (
      parts.length < 2
      || !kinds.has('plasma-half-life')
      || !kinds.has('tissue-duration')
    ) {
      return [{
        kind: FieldConsistency.#halfLifeKind(value, factKind),
        text: value,
      }];
    }
    return parts.map((part) => ({
      kind: FieldConsistency.#halfLifeKind(part, factKind),
      text: part,
    }));
  }

  static #halfLifeKind(value: string, factKind?: string): string {
    if (
      factKind
      && factKind !== 'combined-half-life'
      && factKind !== 'halfLife'
      && factKind !== 'working'
      && factKind !== 'half-life'
    ) {
      return factKind;
    }
    const lower = value.toLowerCase();
    if (lower.includes('plasma')) {
      return 'plasma-half-life';
    }
    if (lower.includes('adipose') || lower.includes('tissue') || lower.includes('tecido')) {
      return 'tissue-duration';
    }
    return 'half-life';
  }
}
