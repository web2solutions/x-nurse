import { randomUUID } from 'node:crypto';
import type {
  ProductType, StackCatalogStore, StackDraft, StackMemberDraft, StackMemberView, StackPhaseDraft,
  StackSpan, StackSummary, StackView, StackWriteReport,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

type Report = StackWriteReport;

const textArray = (values: readonly string[]): string => `{${values.map((value) => {
  const escaped = value.replace(/\\/gu, '\\\\').replace(/"/gu, '\\"');
  return `"${escaped}"`;
}).join(',')}}`;

const numberOrNull = (value: unknown): number | null => (
  value === null || value === undefined || value === '' ? null : Number(value)
);

const textList = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.map(String);
  }
  const raw = String(value ?? '').replace(/^\{|\}$/gu, '');
  if (raw === '') {
    return [];
  }
  return raw.split(',').map((item) => item.replace(/^"|"$/gu, ''));
};

const same = (row: StackDraft, stored: StackDraft): boolean => JSON.stringify({
  name: row.name,
  categories: row.categories,
  risk: row.risk,
  summary: row.summary,
  phases: row.phases,
  members: row.members,
}) === JSON.stringify({
  name: stored.name,
  categories: stored.categories,
  risk: stored.risk,
  summary: stored.summary,
  phases: stored.phases,
  members: stored.members,
});

/**
 * Writes and reads stacks as the database roles that own them (006/FR-024).
 * A public read joins a member to a product only when that product is published.
 */
export default class PostgresStackStore implements StackCatalogStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  apply(rows: readonly StackDraft[], at: Date): Promise<StackWriteReport> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      const report: Report = { created: [], updated: [], unchanged: [] };
      await rows.reduce(async (previous, row) => {
        await previous;
        await this.#one(transaction, row, at, report);
      }, Promise.resolve());
      return report;
    });
  }

  published(): Promise<StackSummary[]> {
    return this.#read(async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT s.slug, s.name, s.categories, s.risk, s.summary, s.control_stack,
           MIN(m.week_from) AS week_from, MAX(m.week_to) AS week_to,
           COUNT(m.id) AS compounds,
           array_remove(array_agg(DISTINCT m.compound_slug), NULL) AS member_slugs,
           CASE WHEN COUNT(DISTINCT m.span) = 1 THEN MIN(m.span) ELSE NULL END AS span
         FROM stacks s
         LEFT JOIN stack_members m ON m.stack_id = s.id
         GROUP BY s.id
         ORDER BY s.name`,
        {},
      ) as Record<string, unknown>[];
      return rows.map((row) => ({
        slug: String(row.slug),
        name: String(row.name),
        categories: textList(row.categories),
        risk: (row.risk as string | null) ?? null,
        summary: String(row.summary),
        weekFrom: numberOrNull(row.week_from),
        weekTo: numberOrNull(row.week_to),
        span: row.span === 'week' || row.span === 'day' ? row.span : null,
        compounds: Number(row.compounds ?? 0),
        memberSlugs: textList(row.member_slugs),
        controlStack: row.control_stack === true,
      }));
    });
  }

  markControl(slug: string, marked: boolean): Promise<boolean> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      const rows = await this.#query(
        transaction,
        `UPDATE stacks SET control_stack = :marked, updated_at = now()
         WHERE slug = :slug
         RETURNING slug`,
        { slug, marked },
      );
      return rows.length > 0;
    });
  }

  publishedBySlug(slug: string): Promise<StackView | null> {
    return this.#read(async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT id, slug, name, categories, risk, summary
         FROM stacks WHERE slug = :slug`,
        { slug },
      ) as Record<string, unknown>[];
      const row = rows[0];
      if (!row) {
        return null;
      }
      const id = String(row.id);
      return {
        slug: String(row.slug),
        name: String(row.name),
        categories: textList(row.categories),
        risk: (row.risk as string | null) ?? null,
        summary: String(row.summary),
        phases: await this.#phases(transaction, id),
        members: await this.#members(transaction, id, true),
      };
    });
  }

  async #one(
    transaction: Transaction,
    row: StackDraft,
    at: Date,
    report: Report,
  ): Promise<void> {
    const existing = await this.#query(
      transaction,
      'SELECT id FROM stacks WHERE slug = :slug',
      { slug: row.slug },
    ) as { id: string }[];
    const id = existing[0]?.id;
    if (!id) {
      await this.#insert(transaction, row, at);
      report.created.push(row.name);
      return;
    }
    const stored = await this.#draft(transaction, id, row.slug);
    if (same(row, stored)) {
      report.unchanged.push(row.name);
      return;
    }
    await this.#query(
      transaction,
      `UPDATE stacks SET name = :name, categories = :categories, risk = :risk,
         summary = :summary, updated_at = :at WHERE id = :id`,
      {
        id,
        name: row.name,
        categories: textArray(row.categories),
        risk: row.risk,
        summary: row.summary,
        at,
      },
    );
    await this.#replaceChildren(transaction, id, row);
    report.updated.push(row.name);
  }

  async #insert(transaction: Transaction, row: StackDraft, at: Date): Promise<void> {
    const id = randomUUID();
    await this.#query(
      transaction,
      `INSERT INTO stacks (id, slug, name, categories, risk, summary, published, created_at, updated_at)
       VALUES (:id, :slug, :name, :categories, :risk, :summary, true, :at, :at)`,
      {
        id,
        slug: row.slug,
        name: row.name,
        categories: textArray(row.categories),
        risk: row.risk,
        summary: row.summary,
        at,
      },
    );
    await this.#replaceChildren(transaction, id, row);
  }

  async #replaceChildren(transaction: Transaction, id: string, row: StackDraft): Promise<void> {
    await this.#query(transaction, 'DELETE FROM stack_members WHERE stack_id = :id', { id });
    await this.#query(transaction, 'DELETE FROM stack_phases WHERE stack_id = :id', { id });
    await row.phases.reduce(async (previous, phase, position) => {
      await previous;
      await this.#query(
        transaction,
        `INSERT INTO stack_phases (id, stack_id, position, label, week_from, week_to, span)
         VALUES (:id, :stackId, :position, :label, :weekFrom, :weekTo, :span)`,
        {
          id: randomUUID(),
          stackId: id,
          position,
          label: phase.label,
          weekFrom: phase.weekFrom,
          weekTo: phase.weekTo,
          span: phase.span,
        },
      );
    }, Promise.resolve());
    await row.members.reduce(async (previous, member, position) => {
      await previous;
      await this.#query(
        transaction,
        `INSERT INTO stack_members (
           id, stack_id, position, compound_slug, compound_name, week_from, week_to, span,
           dose_min, dose_max, unit, frequency, note
         ) VALUES (
           :id, :stackId, :position, :slug, :name, :weekFrom, :weekTo, :span,
           :doseMin, :doseMax, :unit, :frequency, :note
         )`,
        {
          id: randomUUID(),
          stackId: id,
          position,
          slug: member.slug,
          name: member.name,
          weekFrom: member.weekFrom,
          weekTo: member.weekTo,
          span: member.span,
          doseMin: member.doseMin,
          doseMax: member.doseMax,
          unit: member.unit,
          frequency: member.frequency,
          note: member.note,
        },
      );
    }, Promise.resolve());
  }

  async #draft(transaction: Transaction, id: string, slug: string): Promise<StackDraft> {
    const rows = await this.#query(
      transaction,
      'SELECT name, categories, risk, summary FROM stacks WHERE id = :id',
      { id },
    ) as Record<string, unknown>[];
    const row = rows[0] ?? {};
    const linked = await this.#members(transaction, id, false);
    const members = linked.map((member) => PostgresStackStore.#unlinked(member));
    return {
      slug,
      name: String(row.name ?? ''),
      categories: textList(row.categories),
      risk: (row.risk as string | null) ?? null,
      summary: String(row.summary ?? ''),
      phases: await this.#phases(transaction, id),
      members,
    };
  }

  async #phases(transaction: Transaction, id: string): Promise<StackPhaseDraft[]> {
    const rows = await this.#query(
      transaction,
      `SELECT label, week_from, week_to, span FROM stack_phases
       WHERE stack_id = :id ORDER BY position`,
      { id },
    ) as Record<string, unknown>[];
    return rows.map((row) => ({
      label: String(row.label),
      weekFrom: Number(row.week_from),
      weekTo: Number(row.week_to),
      span: row.span === 'day' ? 'day' : 'week',
    }));
  }

  async #members(
    transaction: Transaction,
    id: string,
    linkProducts: boolean,
  ): Promise<StackMemberView[]> {
    const rows = await this.#query(
      transaction,
      linkProducts
        ? `SELECT m.compound_slug, m.compound_name, m.week_from, m.week_to, m.span,
             m.dose_min, m.dose_max, m.unit, m.frequency, m.note, p.type AS product_type
           FROM stack_members m
           LEFT JOIN products p ON p.slug = m.compound_slug AND p.lifecycle = 'published'
           WHERE m.stack_id = :id ORDER BY m.position`
        : `SELECT compound_slug, compound_name, week_from, week_to, span,
             dose_min, dose_max, unit, frequency, note
           FROM stack_members WHERE stack_id = :id ORDER BY position`,
      { id },
    ) as Record<string, unknown>[];
    return rows.map((row) => {
      const member: StackMemberView = {
        slug: String(row.compound_slug),
        name: String(row.compound_name),
        weekFrom: numberOrNull(row.week_from),
        weekTo: numberOrNull(row.week_to),
        span: (row.span === 'day' ? 'day' : 'week') as StackSpan,
        doseMin: Number(row.dose_min),
        doseMax: Number(row.dose_max),
        unit: String(row.unit),
        frequency: (row.frequency as string | null) ?? null,
        note: (row.note as string | null) ?? null,
        productType: typeof row.product_type === 'string' ? row.product_type as ProductType : null,
      };
      return member;
    });
  }

  static #unlinked(member: StackMemberView): StackMemberDraft {
    return {
      slug: member.slug,
      name: member.name,
      weekFrom: member.weekFrom,
      weekTo: member.weekTo,
      span: member.span,
      doseMin: member.doseMin,
      doseMax: member.doseMax,
      unit: member.unit,
      frequency: member.frequency,
      note: member.note,
    };
  }

  async #read<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_public', { transaction });
      return work(transaction);
    });
  }

  async #query(
    transaction: Transaction,
    sql: string,
    values: Record<string, unknown>,
  ): Promise<unknown[]> {
    const bound = sql.replace(
      /:([A-Za-z_][A-Za-z0-9_]*)/g,
      (_match, name: string) => `$${name}`,
    );
    const [rows] = await this.#sequelize.query(bound, { bind: values, transaction });
    return rows as unknown[];
  }
}
