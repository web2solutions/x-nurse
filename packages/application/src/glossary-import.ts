import type { NameGuard } from './program-importer';

/** One term of the glossary seed file (`seed/glossary-import.json`). */
export type GlossarySeedTerm = {
  slug: string;
  termPt: string;
  definitionPt: string;
};

export type GlossarySeed = { terms: GlossarySeedTerm[] };

export interface GlossaryImportStore {
  /** Slugs already present, so a second run creates no duplicate (006/FR-019). */
  existing(slugs: string[]): Promise<string[]>;
  /** Inserts a draft with origin 'import'; publishing still requires the English texts. */
  insertDraft(id: string, term: GlossarySeedTerm, at: Date): Promise<void>;
}

export type GlossaryImportResult =
  | { status: 'ok'; applied: number; kept: number }
  | { status: 'denied'; field: string };

const slugPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/u;

/**
 * Imports the in-house glossary as drafts (XNU-154, 006/FR-019). Every term arrives as a
 * draft with origin 'import' and no English text, so the backoffice refuses to publish it
 * until an editor adds the translation (003/FR-023). Terms are matched by slug: a second run
 * creates no duplicate and never touches an operator's edit. The deny-list of constitution IX
 * stops the run before any write.
 */
export default class GlossaryImporter {
  readonly #store: GlossaryImportStore;

  readonly #guard: NameGuard;

  readonly #ids: { next(): string };

  readonly #clock: { now(): Date };

  constructor(ports: {
    store: GlossaryImportStore;
    guard: NameGuard;
    ids: { next(): string };
    clock: { now(): Date };
  }) {
    this.#store = ports.store;
    this.#guard = ports.guard;
    this.#ids = ports.ids;
    this.#clock = ports.clock;
  }

  async execute(seed: GlossarySeed): Promise<GlossaryImportResult> {
    const invalid = seed.terms.find((term) => (
      !slugPattern.test(term.slug) || term.slug.length > 120
    ));
    if (invalid) {
      return { status: 'denied', field: 'slug' };
    }
    const blocked = seed.terms.find((term) => (
      this.#guard.denied(term.termPt) || this.#guard.denied(term.definitionPt)
    ));
    if (blocked) {
      return { status: 'denied', field: blocked.slug };
    }
    const known = new Set(await this.#store.existing(seed.terms.map((term) => term.slug)));
    // Sequential writes keep the report truthful: each insert settles before the next starts.
    const applied = await seed.terms.reduce(async (count, term) => {
      const done = await count;
      if (known.has(term.slug)) return done;
      await this.#store.insertDraft(this.#ids.next(), term, this.#clock.now());
      return done + 1;
    }, Promise.resolve(0));
    return { status: 'ok', applied, kept: known.size };
  }
}
