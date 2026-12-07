import { readFileSync } from 'node:fs';
import type { CatalogEditor, OperatorContext, ProductDraft } from '@x-nurse/application';

/** One compound the generated change set asked the catalog to insert. */
type Ready = {
  name: string;
  slug: string;
  dose: string;
  notice: string | null;
};

export type SeedRejection = { name: string; reason: string };

export type SeedReport = {
  created: string[];
  unchanged: string[];
  rejected: SeedRejection[];
};

const empty: ProductDraft['facts'] = {
  evidenceGrade: null,
  safetyGrade: null,
  regulatoryStatus: null,
  halfLife: null,
  vialSize: null,
  commonDose: null,
  primaryRoute: null,
  storageTemperature: null,
  needsRefrigeration: false,
  sealedShelfDays: null,
  reconstitutedShelfDays: null,
};

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
);

const text = (record: Record<string, unknown>, key: string): string | null => {
  const value = record[key];
  return typeof value === 'string' && value.trim() !== '' ? value : null;
};

const slugFor = (name: string): string | null => {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '');
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(slug) ? slug : null;
};

const quotedDose = (record: Record<string, unknown>): string | null => {
  if (!Array.isArray(record.working)) {
    return null;
  }
  const rows = record.working.filter(isRecord);
  const dose = rows.find((row) => row.field === 'dose')
    ?? rows.find((row) => row.field === 'concentration');
  return dose ? text(dose, 'value') : null;
};

const estimateNotice = (record: Record<string, unknown>): string | null => {
  if (!Array.isArray(record.cycle) || !isRecord(record.cycle[0])) {
    return null;
  }
  const notice = text(record.cycle[0], 'notice');
  const amount = text(record.cycle[0], 'amount_low_mg');
  const dose = text(record.cycle[0], 'dose_text');
  const labeled = notice !== null && notice.includes('estimate') && notice.includes('not an offer');
  if (!notice || !amount || !dose || !labeled) {
    return null;
  }
  return `${notice} ${dose}, ${amount} mg`;
};

/**
 * Loads a generated change set into the catalog. It does not run the extractor and it does
 * not invent a name or a dose that the file does not contain.
 */
export default class ChangeSetSeed {
  readonly #catalog: CatalogEditor;

  readonly #operator: OperatorContext;

  constructor(catalog: CatalogEditor, operator: OperatorContext) {
    this.#catalog = catalog;
    this.#operator = operator;
  }

  static read(file: string): unknown {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return parsed;
  }

  async load(payload: unknown): Promise<SeedReport> {
    const rows = isRecord(payload) ? payload.compounds : null;
    const compounds = Array.isArray(rows) ? rows : null;
    if (compounds === null) {
      return {
        created: [],
        unchanged: [],
        rejected: [{ name: '', reason: 'the change set is not readable' }],
      };
    }
    const ready: Ready[] = [];
    const rejected: SeedRejection[] = [];
    compounds.forEach((item) => {
      if (!isRecord(item) || item.action !== 'insert') {
        rejected.push({ name: '', reason: 'the record is not an insert' });
        return;
      }
      const name = text(item, 'name');
      const dose = quotedDose(item);
      const slug = name === null ? null : slugFor(name);
      if (name === null || dose === null || slug === null) {
        rejected.push({ name: name ?? '', reason: 'the name or dose is missing' });
        return;
      }
      ready.push({
        name, slug, dose, notice: estimateNotice(item),
      });
    });
    if (ready.length === 0) {
      return { created: [], unchanged: [], rejected };
    }
    const categoryId = await this.#category();
    if (categoryId === null) {
      rejected.push({ name: '', reason: 'the category was not saved' });
      return { created: [], unchanged: [], rejected };
    }
    const listed = await this.#catalog.products(this.#operator, {});
    if (listed.status !== 'ok') {
      rejected.push({ name: '', reason: 'the catalog could not be read' });
      return { created: [], unchanged: [], rejected };
    }
    const created: string[] = [];
    const unchanged: string[] = [];
    await ready.reduce(async (previous, row) => {
      await previous;
      if (listed.value.some((product) => product.slug === row.slug)) {
        unchanged.push(row.name);
        return;
      }
      const draft = ChangeSetSeed.#draft(row, categoryId);
      const saved = await this.#catalog.create(this.#operator, draft);
      if (saved.status === 'ok') {
        created.push(saved.value.name);
        return;
      }
      rejected.push({ name: row.name, reason: 'the product was not saved' });
    }, Promise.resolve());
    return { created, unchanged, rejected };
  }

  async #category(): Promise<string | null> {
    const listed = await this.#catalog.categories(this.#operator);
    if (listed.status !== 'ok') {
      return null;
    }
    const found = listed.value.find((category) => category.slug === 'imported');
    if (found) {
      return found.id;
    }
    const created = await this.#catalog.createCategory(this.#operator, {
      slug: 'imported', nameEn: 'Imported', namePt: 'Importado', color: null,
    });
    return created.status === 'ok' ? created.value.id : null;
  }

  static #draft(row: Ready, categoryId: string): ProductDraft {
    return {
      slug: row.slug,
      name: row.name,
      type: 'peptide',
      categoryId,
      facts: { ...empty, commonDose: row.dose },
      texts: row.notice === null ? {} : { summary: { en: row.notice } },
    };
  }
}
