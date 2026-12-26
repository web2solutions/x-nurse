import {
  editorialSpecs, type EditorialDraft as Draft, type EditorialEntry, type EditorialFields,
  type EditorialKind,
  type EditorialState, type EditorialStore, type PublicEntry, type Publication,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

const tables: Record<EditorialKind, string> = {
  term: 'glossary_terms',
  article: 'guide_articles',
  news: 'news_items',
};

const snake = (name: string) => name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

// How each field is read and written. Every column name comes from the fixed specs above,
// never from input; values always travel as replacements.
function readExpression(kind: EditorialKind, name: string): string {
  const column = `e.${snake(name)}`;
  if (editorialSpecs[kind].lists.includes(name)) {
    return `array_to_string(${column}, ',')`;
  }
  if (name === 'articleDate' || name === 'newsDate') {
    return `to_char(${column}, 'YYYY-MM-DD')`;
  }
  if (name === 'scheduledAt') {
    return `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
  }
  return `${column}::text`;
}

function writeExpression(kind: EditorialKind, name: string): string {
  if (editorialSpecs[kind].lists.includes(name)) {
    return `string_to_array(:${name}, ',')::uuid[]`;
  }
  if (name === 'categoryId') {
    return `:${name}::uuid`;
  }
  if (name === 'articleDate' || name === 'newsDate') {
    return `:${name}::date`;
  }
  return name === 'scheduledAt' ? `:${name}::timestamptz` : `:${name}`;
}

function replacementsOf(
  kind: EditorialKind,
  fields: EditorialFields,
): Record<string, string | null> {
  return Object.fromEntries(editorialSpecs[kind].fields.map((name) => {
    const value = fields[name] ?? null;
    return [name, Array.isArray(value) ? value.join(',') : value];
  }));
}

type EntryRow = Record<string, string | null> & {
  id: string; slug: string; state: EditorialState; origin: 'operator' | 'import';
  updated_at: Date | string; published_at: Date | string | null;
  withdrawn_at?: Date | string | null;
  version: number;
};

/**
 * Glossary terms, guide articles and news on Postgres (003/FR-009, FR-010, FR-025, FR-026).
 * The editor works as app_operator; the public reads as app_public, whose policies show only
 * visible publications of published entries.
 */
export default class PostgresEditorialStore implements EditorialStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  list(kind: EditorialKind): Promise<EditorialEntry[]> {
    return this.#as('app_operator', async (transaction) => {
      await this.#reconcileScheduled(transaction, kind);
      return this.#select(transaction, kind, 'ORDER BY e.updated_at DESC');
    });
  }

  async find(kind: EditorialKind, id: string): Promise<EditorialEntry | null> {
    return (await this.#as('app_operator', async (transaction) => {
      await this.#reconcileScheduled(transaction, kind);
      return this.#select(
        transaction,
        kind,
        'WHERE e.id = :id',
        { id },
      );
    }))[0] ?? null;
  }

  create(
    kind: EditorialKind,
    id: string,
    draft: Draft,
    by: string,
    at: Date,
  ): Promise<'created' | 'slug_taken'> {
    const { fields } = editorialSpecs[kind];
    return this.#as('app_operator', async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `INSERT INTO ${tables[kind]} (id, slug, updated_by, created_at, updated_at,
           ${fields.map(snake).join(', ')})
         VALUES (:id, :slug, :by, :at, :at, ${fields.map((name) => writeExpression(kind, name)).join(', ')})
         ON CONFLICT (slug) DO NOTHING RETURNING id`,
        {
          replacements: {
            id, slug: draft.slug, by, at, ...replacementsOf(kind, draft.fields),
          },
          transaction,
        },
      );
      return (rows as unknown[]).length === 1 ? 'created' : 'slug_taken';
    });
  }

  save(
    kind: EditorialKind,
    id: string,
    draft: Draft,
    by: string,
    at: Date,
  ): Promise<'saved' | 'slug_taken' | 'not_found'> {
    const table = tables[kind];
    const { fields } = editorialSpecs[kind];
    return this.#as('app_operator', async (transaction) => {
      const [taken] = await this.#sequelize.query(
        `SELECT 1 FROM ${table} WHERE slug = :slug AND id <> :id`,
        { replacements: { id, slug: draft.slug }, transaction },
      );
      if ((taken as unknown[]).length > 0) {
        return 'slug_taken';
      }
      const [rows] = await this.#sequelize.query(
        `UPDATE ${table} SET slug = :slug, updated_by = :by, updated_at = :at,
           ${fields.map((name) => `${snake(name)} = ${writeExpression(kind, name)}`).join(', ')}
          WHERE id = :id RETURNING id`,
        {
          replacements: {
            id, slug: draft.slug, by, at, ...replacementsOf(kind, draft.fields),
          },
          transaction,
        },
      );
      return (rows as unknown[]).length === 1 ? 'saved' : 'not_found';
    });
  }

  publish(kind: EditorialKind, id: string, publication: {
    id: string; by: string; at: Date; visibleFrom: Date; state: 'published' | 'scheduled';
  }): Promise<number | 'not_found'> {
    const table = tables[kind];
    return this.#as('app_operator', async (transaction) => {
      // The row lock serializes two publishes of one entry, so versions never collide.
      const [locked] = await this.#sequelize.query(
        `SELECT id FROM ${table} WHERE id = :id FOR UPDATE`,
        { replacements: { id }, transaction },
      );
      if ((locked as unknown[]).length === 0) {
        return 'not_found';
      }
      const entry = (await this.#select(transaction, kind, 'WHERE e.id = :id', { id }))[0]!;
      const version = entry.version + 1;
      await this.#sequelize.query(
        `INSERT INTO publications (id, kind, entry_id, version, snapshot, published_by,
           published_at, visible_from)
         VALUES (:publicationId, :kind, :id, :version, CAST(:snapshot AS jsonb), :by, :at,
           :visibleFrom)`,
        {
          replacements: {
            publicationId: publication.id,
            kind,
            id,
            version,
            snapshot: JSON.stringify({ slug: entry.slug, fields: entry.fields }),
            by: publication.by,
            at: publication.at,
            visibleFrom: publication.visibleFrom,
          },
          transaction,
        },
      );
      // An article stays in its current state until the recommendation set is captured.
      if (kind !== 'article') {
        // Republishing clears the withdrawal moment; only news has the column.
        await this.#sequelize.query(
          `UPDATE ${table} SET state = :state, published_at = :at${kind === 'news' ? ', withdrawn_at = NULL' : ''}
            WHERE id = :id`,
          { replacements: { id, at: publication.at, state: publication.state }, transaction },
        );
      }
      return version;
    });
  }

  async discardPublication(kind: EditorialKind, id: string, version: number): Promise<void> {
    await this.#as('app_operator', async (transaction) => {
      await this.#sequelize.query(
        `DELETE FROM publications
          WHERE kind = :kind AND entry_id = :id AND version = :version`,
        { replacements: { kind, id, version }, transaction },
      );
    });
  }

  setState(
    kind: EditorialKind,
    id: string,
    state: EditorialState,
    by: string,
    at: Date,
  ): Promise<boolean> {
    // News stores the withdrawal moment (decision 0019 item 16); the other kinds have no
    // such column, and their lifecycle states never touch it.
    const moment = kind === 'news'
      ? ", withdrawn_at = CASE WHEN :state = 'withdrawn' THEN CAST(:at AS timestamptz) ELSE NULL END"
      : '';
    const publishedAt = state === 'published' || state === 'scheduled'
      ? ', published_at = :at'
      : '';
    return this.#as('app_operator', async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `UPDATE ${tables[kind]}
            SET state = :state, updated_by = :by, updated_at = :at${moment}${publishedAt}
          WHERE id = :id RETURNING id`,
        {
          replacements: {
            id, state, by, at,
          },
          transaction,
        },
      );
      if (kind === 'news' && state === 'withdrawn') {
        // The update above holds the row lock, so this statement sees every version that a
        // concurrent publish committed (AC-010.2).
        await this.#sequelize.query(
          `UPDATE news_items SET withdrawn_version = (
             SELECT COALESCE(max(version), 0) FROM publications
              WHERE kind = 'news' AND entry_id = :id)
            WHERE id = :id`,
          { replacements: { id }, transaction },
        );
      }
      return (rows as unknown[]).length === 1;
    });
  }

  history(kind: EditorialKind, id: string): Promise<Publication[]> {
    return this.#as('app_operator', async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT p.version, p.snapshot, p.published_at, p.visible_from, o.email
           FROM publications p LEFT JOIN operators o ON o.id = p.published_by
          WHERE p.kind = :kind AND p.entry_id = :id ORDER BY p.version DESC`,
        { replacements: { kind, id }, transaction },
      );
      return (rows as {
        version: number; snapshot: string | { slug: string; fields: EditorialFields };
        published_at: Date | string; visible_from: Date | string; email: string | null;
      }[]).map((row) => {
        const snapshot = typeof row.snapshot === 'string'
          ? JSON.parse(row.snapshot) as { slug: string; fields: EditorialFields }
          : row.snapshot;
        return {
          version: Number(row.version),
          slug: snapshot.slug,
          fields: snapshot.fields,
          publishedAt: new Date(row.published_at),
          publishedByEmail: row.email,
          visibleFrom: new Date(row.visible_from),
        };
      });
    });
  }

  visible(kind: EditorialKind): Promise<PublicEntry[]> {
    // A withdrawn news version stays private after a later one is scheduled (AC-010.2).
    const kept = kind === 'news' ? 'AND p.version > e.withdrawn_version' : '';
    return this.#as('app_public', async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT DISTINCT ON (p.entry_id) p.version, p.snapshot, p.visible_from
           FROM publications p JOIN ${tables[kind]} e ON e.id = p.entry_id
          WHERE p.kind = :kind ${kept}
          ORDER BY p.entry_id, p.version DESC`,
        { replacements: { kind }, transaction },
      );
      return (rows as {
        version: number; snapshot: string | { slug: string; fields: EditorialFields };
        visible_from: Date | string;
      }[]).map((row) => {
        const snapshot = typeof row.snapshot === 'string'
          ? JSON.parse(row.snapshot) as { slug: string; fields: EditorialFields }
          : row.snapshot;
        return {
          slug: snapshot.slug,
          version: Number(row.version),
          visibleFrom: new Date(row.visible_from),
          fields: snapshot.fields,
        };
      }).sort((left, right) => right.visibleFrom.getTime() - left.visibleFrom.getTime());
    });
  }

  async #select(
    transaction: Transaction,
    kind: EditorialKind,
    where: string,
    replacements: Record<string, unknown> = {},
  ): Promise<EditorialEntry[]> {
    const spec = editorialSpecs[kind];
    const origin = kind === 'term' ? 'e.origin' : "'operator'";
    const withdrawnAt = kind === 'news' ? 'e.withdrawn_at' : 'NULL';
    const [rows] = await this.#sequelize.query(
      `SELECT e.id, e.slug, e.state, ${origin} AS origin, e.updated_at, e.published_at,
         ${withdrawnAt} AS withdrawn_at,
         COALESCE((SELECT max(p.version) FROM publications p
                    WHERE p.kind = :kind AND p.entry_id = e.id), 0) AS version,
         ${spec.fields.map((name) => `${readExpression(kind, name)} AS "${name}"`).join(', ')}
         FROM ${tables[kind]} e ${where}`,
      { replacements: { ...replacements, kind }, transaction },
    );
    return (rows as EntryRow[]).map((row) => {
      const updatedAt = new Date(row.updated_at);
      const publishedAt = row.published_at === null ? null : new Date(row.published_at);
      const withdrawn = row.withdrawn_at === undefined || row.withdrawn_at === null
        ? null
        : new Date(row.withdrawn_at);
      return {
        id: row.id,
        kind,
        slug: row.slug,
        state: row.state,
        origin: row.origin,
        updatedAt,
        publishedAt,
        withdrawnAt: withdrawn,
        version: Number(row.version),
        changed: publishedAt !== null && updatedAt > publishedAt,
        fields: Object.fromEntries(spec.fields.map((name) => {
          const value = row[name] ?? null;
          if (spec.lists.includes(name)) {
            return [name, value === null || value === '' ? [] : value.split(',')];
          }
          return [name, value];
        })),
      };
    });
  }

  /**
   * News scheduled whose latest publication is already visible reads as published from then
   * on (decision 0019 item 16). The operator surfaces apply the flip on read, so no job is
   * needed; the public policy shows scheduled entries only through the publication's
   * visible_from, so a not-yet-flipped row is still hidden until its time. Only the latest
   * publication counts: an earlier public version does not release a scheduled revision.
   */
  async #reconcileScheduled(transaction: Transaction, kind: EditorialKind): Promise<void> {
    if (kind !== 'news') {
      return;
    }
    await this.#sequelize.query(
      `UPDATE news_items n SET state = 'published'
        WHERE n.state = 'scheduled'
          AND (SELECT p.visible_from FROM publications p
                WHERE p.kind = 'news' AND p.entry_id = n.id
                ORDER BY p.version DESC LIMIT 1) <= now()`,
      { transaction },
    );
  }

  async #as<T>(role: 'app_operator' | 'app_public', work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query(`SET LOCAL ROLE ${role}`, { transaction });
      return work(transaction);
    });
  }
}
