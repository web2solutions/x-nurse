import { OperatorGate, type AuditRow, type OperatorRole } from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';
import type SiteRefresh from './site-refresh';
import type { SiteRefreshState } from './site-refresh';

export const editorialKinds = ['term', 'article', 'news'] as const;
export type EditorialKind = (typeof editorialKinds)[number];

/** A working-copy value: text, a date or timestamp as ISO text, a list of ids, or nothing. */
export type FieldValue = string | string[] | null;
export type EditorialFields = Record<string, FieldValue>;

/**
 * The editable fields of each kind and the ones publishing requires (003/FR-010, FR-025,
 * FR-026). Every text exists in Portuguese and English; publishing names what is missing.
 */
export const editorialSpecs: Record<EditorialKind, {
  fields: readonly string[];
  lists: readonly string[];
  required: readonly string[];
}> = {
  term: {
    fields: ['categoryId', 'termPt', 'termEn', 'definitionPt', 'definitionEn'],
    lists: [],
    required: ['termPt', 'termEn', 'definitionPt', 'definitionEn'],
  },
  article: {
    fields: [
      'categoryId', 'titlePt', 'titleEn', 'summaryPt', 'summaryEn', 'bodyPt', 'bodyEn',
      'articleDate', 'relatedProducts', 'relatedTerms',
    ],
    lists: ['relatedProducts', 'relatedTerms'],
    required: ['categoryId', 'titlePt', 'titleEn', 'summaryPt', 'summaryEn', 'bodyPt', 'bodyEn'],
  },
  news: {
    fields: [
      'titlePt', 'titleEn', 'summaryPt', 'summaryEn', 'source', 'destination', 'newsDate',
      'scheduledAt',
    ],
    lists: [],
    required: ['titlePt', 'titleEn', 'summaryPt', 'summaryEn', 'source', 'destination', 'newsDate'],
  },
};

export type EditorialState = 'draft' | 'published' | 'archived' | 'scheduled' | 'withdrawn';

/** The states news stores (decision 0019 item 16): scheduled replaces the archived stand-in. */
export type NewsState = Extract<EditorialState, 'draft' | 'scheduled' | 'published' | 'withdrawn'>;

export type EditorialEntry = {
  id: string;
  kind: EditorialKind;
  slug: string;
  state: EditorialState;
  fields: EditorialFields;
  /** Glossary terms only: where the draft came from (006/FR-019). */
  origin: 'operator' | 'import';
  updatedAt: Date;
  publishedAt: Date | null;
  /** News only: the withdrawal moment, set when the item is withdrawn (decision 0019 item 16). */
  withdrawnAt: Date | null;
  /** The latest publication's number; 0 before the first publish. */
  version: number;
  /** The working copy changed after the latest publication. */
  changed: boolean;
};

export type Publication = {
  version: number;
  slug: string;
  fields: EditorialFields;
  publishedAt: Date;
  publishedByEmail: string | null;
  visibleFrom: Date;
};

export type PublicEntry = {
  slug: string; version: number; visibleFrom: Date; fields: EditorialFields;
};

export type Draft = { slug: string; fields: EditorialFields };

export interface EditorialStore {
  list(kind: EditorialKind): Promise<EditorialEntry[]>;
  find(kind: EditorialKind, id: string): Promise<EditorialEntry | null>;
  create(kind: EditorialKind, id: string, draft: Draft, by: string, at: Date): Promise<'created' | 'slug_taken'>;
  save(kind: EditorialKind, id: string, draft: Draft, by: string, at: Date): Promise<'saved' | 'slug_taken' | 'not_found'>;
  /** Copies the working copy into the next publication and marks the entry published. */
  publish(kind: EditorialKind, id: string, publication: {
    id: string; by: string; at: Date; visibleFrom: Date; state: 'published' | 'scheduled';
  }): Promise<number | 'not_found'>;
  /** Drops a publication that never captured its recommendation set (005/FR-026). */
  discardPublication(kind: EditorialKind, id: string, version: number): Promise<void>;
  setState(
    kind: EditorialKind, id: string, state: EditorialState, by: string, at: Date,
  ): Promise<boolean>;
  history(kind: EditorialKind, id: string): Promise<Publication[]>;
  /** The latest visible publication of every published entry, as the public sees it. */
  visible(kind: EditorialKind): Promise<PublicEntry[]>;
}

export type EditorialResult<T> =
  | ({ status: 'ok' } & T)
  | { status: 'denied' }
  | { status: 'not_found' }
  | { status: 'incomplete'; missing: string[] }
  | { status: 'conflict'; code: 'slug_taken' };

/** A public-content write also reports the site refresh (002/FR-024). */
export type EditorialWriteResult = EditorialResult<{
  entry: EditorialEntry;
  siteRefresh: SiteRefreshState;
}>;

const blank = (value: FieldValue | undefined) => value === undefined || value === null
  || (typeof value === 'string' && value.trim() === '') || (Array.isArray(value) && value.length === 0);

/**
 * Glossary terms, guide articles, and news (003/FR-009, FR-010, FR-025, FR-026). Editors keep
 * a working copy; publishing refuses missing texts by name and records a version; restoring a
 * version copies it into the working copy and leaves the public and the history untouched.
 * Every call passes the role gate (catalog read or write) and is audited by kind and id.
 */
export default class EditorialDesk {
  readonly #store: EditorialStore;

  readonly #ids: { next(): string };

  readonly #clock: { now(): Date };

  readonly #gate: OperatorGate;

  readonly #site: SiteRefresh | null;

  readonly #reserved: readonly string[];

  readonly #recommendations: {
    missingLinks(owner: { kind: 'article'; id: string }): Promise<string[]>;
    markPublished(owner: { kind: 'article'; id: string }, version: number): Promise<string[]>;
    restore(owner: { kind: 'article'; id: string }, version: number): Promise<void>;
  } | null;

  constructor(ports: {
    store: EditorialStore;
    ids: { next(): string };
    clock: { now(): Date };
    saveAudit: (row: AuditRow) => Promise<void>;
    site?: SiteRefresh | null;
    /** Article addresses the site keeps for its own pages (005/AC-028.5). */
    reservedArticleSlugs?: readonly string[];
    recommendations?: {
      missingLinks(owner: { kind: 'article'; id: string }): Promise<string[]>;
      markPublished(owner: { kind: 'article'; id: string }, version: number): Promise<string[]>;
      restore(owner: { kind: 'article'; id: string }, version: number): Promise<void>;
    };
  }) {
    this.#store = ports.store;
    this.#ids = ports.ids;
    this.#clock = ports.clock;
    this.#site = ports.site ?? null;
    this.#reserved = ports.reservedArticleSlugs ?? [];
    this.#recommendations = ports.recommendations ?? null;
    this.#gate = new OperatorGate(ports.saveAudit);
  }

  /** Only the kind's own fields, with texts trimmed and blanks as null. */
  static clean(kind: EditorialKind, fields: EditorialFields): EditorialFields {
    const spec = editorialSpecs[kind];
    return Object.fromEntries(spec.fields.map((name) => {
      const value = fields[name];
      if (spec.lists.includes(name)) {
        return [name, Array.isArray(value) ? [...new Set(value)] : []];
      }
      return [name, typeof value === 'string' && value.trim() !== '' ? value.trim() : null];
    }));
  }

  /** The required fields still blank, in the kind's order (AC-025.1, AC-026.1). */
  static missing(kind: EditorialKind, fields: EditorialFields): string[] {
    return editorialSpecs[kind].required.filter((name) => blank(fields[name]));
  }

  async list(
    operator: OperatorContext,
    kind: EditorialKind,
  ): Promise<EditorialResult<{ entries: EditorialEntry[] }>> {
    if (!await this.#allowed(operator, 'catalog:read', `${kind}s`)) {
      return { status: 'denied' };
    }
    return { status: 'ok', entries: await this.#store.list(kind) };
  }

  async create(
    operator: OperatorContext,
    kind: EditorialKind,
    draft: Draft,
  ): Promise<EditorialResult<{ entry: EditorialEntry }>> {
    if (!await this.#allowed(operator, 'catalog:write', `${kind}:${draft.slug}:create`)) {
      return { status: 'denied' };
    }
    if (this.#taken(kind, draft.slug)) {
      return { status: 'conflict', code: 'slug_taken' };
    }
    const id = this.#ids.next();
    const clean = { slug: draft.slug, fields: EditorialDesk.clean(kind, draft.fields) };
    const at = this.#clock.now();
    const outcome = await this.#store.create(kind, id, clean, operator.operatorId, at);
    return outcome === 'created' ? this.#found(kind, id) : { status: 'conflict', code: 'slug_taken' };
  }

  async save(
    operator: OperatorContext,
    kind: EditorialKind,
    id: string,
    draft: Draft,
  ): Promise<EditorialResult<{ entry: EditorialEntry }>> {
    if (!await this.#allowed(operator, 'catalog:write', `${kind}:${id}:save`)) {
      return { status: 'denied' };
    }
    if (this.#taken(kind, draft.slug)) {
      return { status: 'conflict', code: 'slug_taken' };
    }
    const clean = { slug: draft.slug, fields: EditorialDesk.clean(kind, draft.fields) };
    const outcome = await this.#store.save(kind, id, clean, operator.operatorId, this.#clock.now());
    if (outcome === 'slug_taken') {
      return { status: 'conflict', code: 'slug_taken' };
    }
    return outcome === 'saved' ? this.#found(kind, id) : { status: 'not_found' };
  }

  async publish(
    operator: OperatorContext,
    kind: EditorialKind,
    id: string,
  ): Promise<EditorialWriteResult> {
    if (!await this.#allowed(operator, 'catalog:write', `${kind}:${id}:publish`)) {
      return { status: 'denied' };
    }
    const entry = await this.#store.find(kind, id);
    if (!entry) {
      return { status: 'not_found' };
    }
    if (this.#taken(kind, entry.slug)) {
      return { status: 'conflict', code: 'slug_taken' };
    }
    const missing = EditorialDesk.missing(kind, entry.fields);
    if (missing.length > 0) {
      return { status: 'incomplete', missing };
    }
    if (kind === 'article' && this.#recommendations) {
      const unlinked = await this.#recommendations.missingLinks({ kind: 'article', id });
      if (unlinked.length > 0) {
        return { status: 'incomplete', missing: unlinked };
      }
    }
    const at = this.#clock.now();
    const scheduled = typeof entry.fields.scheduledAt === 'string' ? new Date(entry.fields.scheduledAt) : null;
    const visibleFrom = scheduled && scheduled > at ? scheduled : at;
    // News stores `scheduled` until its time arrives; terms and articles publish at once
    // (decision 0019 item 16). Republishing clears the withdrawal moment.
    const state = kind === 'news' && visibleFrom > at ? 'scheduled' as const : 'published' as const;
    const version = await this.#store.publish(kind, id, {
      id: this.#ids.next(), by: operator.operatorId, at, visibleFrom, state,
    });
    if (version === 'not_found') {
      return { status: 'not_found' };
    }
    if (kind === 'article' && this.#recommendations) {
      const refused = await this.#recommendations.markPublished(
        { kind: 'article', id },
        version,
      );
      if (refused.length > 0) {
        await this.#store.discardPublication(kind, id, version);
        return { status: 'incomplete', missing: refused };
      }
    }
    if (kind === 'article') {
      await this.#store.setState(kind, id, state, operator.operatorId, at);
    }
    return this.#withRefresh(kind, id, `editorial:${kind}`);
  }

  /** Withdraws news (stored `withdrawn` with its moment) or archives terms and articles. */
  async withdraw(
    operator: OperatorContext,
    kind: EditorialKind,
    id: string,
  ): Promise<EditorialWriteResult> {
    if (!await this.#allowed(operator, 'catalog:write', `${kind}:${id}:withdraw`)) {
      return { status: 'denied' };
    }
    const state: EditorialState = kind === 'news' ? 'withdrawn' : 'archived';
    const saved = await this.#store.setState(
      kind,
      id,
      state,
      operator.operatorId,
      this.#clock.now(),
    );
    if (!saved) {
      return { status: 'not_found' };
    }
    return this.#withRefresh(kind, id, `editorial:${kind}`);
  }

  async history(
    operator: OperatorContext,
    kind: EditorialKind,
    id: string,
  ): Promise<EditorialResult<{ publications: Publication[] }>> {
    if (!await this.#allowed(operator, 'catalog:read', `${kind}:${id}:history`)) {
      return { status: 'denied' };
    }
    if (!await this.#store.find(kind, id)) {
      return { status: 'not_found' };
    }
    return { status: 'ok', publications: await this.#store.history(kind, id) };
  }

  /** Copies a publication into the working copy (AC-009.1); publications do not change. */
  async restore(
    operator: OperatorContext,
    kind: EditorialKind,
    id: string,
    version: number,
  ): Promise<EditorialResult<{ entry: EditorialEntry }>> {
    if (!await this.#allowed(operator, 'catalog:write', `${kind}:${id}:restore:${version}`)) {
      return { status: 'denied' };
    }
    const chosen = (await this.#store.history(kind, id)).find((entry) => entry.version === version);
    if (!chosen) {
      return { status: 'not_found' };
    }
    const outcome = await this.#store.save(
      kind,
      id,
      { slug: chosen.slug, fields: EditorialDesk.clean(kind, chosen.fields) },
      operator.operatorId,
      this.#clock.now(),
    );
    if (outcome === 'slug_taken') {
      return { status: 'conflict', code: 'slug_taken' };
    }
    if (kind === 'article' && this.#recommendations) {
      await this.#recommendations.restore({ kind: 'article', id }, version);
    }
    return this.#found(kind, id);
  }

  /** What the public site and the app read; no session, no audit. */
  visible(kind: EditorialKind): Promise<PublicEntry[]> {
    return this.#store.visible(kind);
  }

  /** An article on a reserved address would stay hidden behind the page that owns it. */
  #taken(kind: EditorialKind, slug: string): boolean {
    return kind === 'article' && this.#reserved.includes(slug);
  }

  async #found(
    kind: EditorialKind,
    id: string,
  ): Promise<EditorialResult<{ entry: EditorialEntry }>> {
    const entry = await this.#store.find(kind, id);
    return entry ? { status: 'ok', entry } : { status: 'not_found' };
  }

  /**
   * The signed site refresh of a public-content write (002/FR-024). Without a refresher (pure
   * desk tests) the write reads as confirmed.
   */
  async #withRefresh(
    kind: EditorialKind,
    id: string,
    scope: string,
  ): Promise<EditorialWriteResult> {
    const siteRefresh = this.#site ? await this.#site.confirm(scope) : 'confirmed';
    const found = await this.#found(kind, id);
    return found.status === 'ok' ? { ...found, siteRefresh } : found;
  }

  async #allowed(
    operator: OperatorContext,
    action: 'catalog:read' | 'catalog:write',
    target: string,
  ): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action,
      target,
      from: operator.origin,
      at: this.#clock.now(),
      locale: 'pt',
    });
    return result.status === 'accepted';
  }
}
