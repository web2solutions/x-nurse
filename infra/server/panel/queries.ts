import type { QueriesView, QueryView } from './views.ts';

/** Slow by itself, slow once, or fast but so repeated that it takes the time of the others. */
export const limits = {
  meanMs: 100, onceMs: 1000, sharePercent: 25, totalMs: 60_000,
} as const;

type Counted = Omit<QueryView, 'verb' | 'tables'>;
export type QueriesReading = { since: number; seen: number; slow: Counted[] };

/**
 * The statements that the product asked, from `pg_stat_statements`. The extension keeps one line
 * for each shape, with `$1` in place of every value. The maintenance of the database is left out.
 */
export const statements = `
WITH line AS (
  SELECT s.queryid::text AS id, min(s.query) AS text, sum(s.calls) AS calls,
    sum(s.total_exec_time) AS total, max(s.max_exec_time) AS most, sum(s.rows) AS rows,
    sum(s.shared_blks_hit) AS hits, sum(s.shared_blks_read) AS reads,
    sum(s.temp_blks_written) AS spilled
  FROM pg_stat_statements s
  JOIN pg_database d ON d.oid = s.dbid AND d.datname = 'xnurse'
  JOIN pg_roles r ON r.oid = s.userid
    AND r.rolname NOT IN ('postgres', 'xnurse_owner', 'xnurse_backup')
  WHERE s.queryid IS NOT NULL
  GROUP BY s.queryid
), counted AS (
  SELECT id, left(text, 4000) AS text, calls::float8 AS calls, (total / calls)::float8 AS "meanMs",
    most::float8 AS "maxMs", total::float8 AS "totalMs",
    (100 * total / nullif(sum(total) OVER (), 0))::float8 AS "sharePercent",
    (rows / calls)::float8 AS "rowsEach", ((hits + reads) / calls)::float8 AS "blocksEach",
    (100 * reads / nullif(hits + reads, 0))::float8 AS "diskPercent", spilled > 0 AS spills
  FROM line WHERE calls > 0
)
SELECT jsonb_build_object(
  'since', (SELECT (extract(epoch FROM stats_reset) * 1000)::bigint FROM pg_stat_statements_info),
  'seen', (SELECT count(*) FROM counted),
  'slow', (SELECT coalesce(jsonb_agg(slow), '[]') FROM (
    SELECT * FROM counted
    WHERE "meanMs" >= ${limits.meanMs} OR "maxMs" >= ${limits.onceMs}
      OR ("sharePercent" >= ${limits.sharePercent} AND "totalMs" >= ${limits.totalMs})
    ORDER BY "totalMs" DESC LIMIT 15) slow))`;

/**
 * PostgreSQL may keep a value in a shape that it met for the first time while its list was full, so
 * texts and numbers are taken out here too.
 */
export function shapeOf(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?(\*\/|$)/gu, ' ')
    .replace(/--[^\n]*/gu, ' ')
    .replace(/'(?:[^']|'')*('|$)/gu, '?')
    .replace(/(?<![\w$"])\d+(\.\d+)?\b/gu, '?')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 700);
}

const named = /(\w+)(?: \([^()]*\))? AS (?:NOT )?(?:MATERIALIZED )?\(/giu;
const asked = /(?<!FOR (?:NO KEY )?)\b(?:FROM|JOIN|INTO|UPDATE) (?:ONLY )?(?:public\.)?([a-z_]\w*)(?!\w*\()/giu;
const words = ['select', 'lateral', 'skip', 'nowait', 'of', 'set'];

/** What a statement does, and the tables that it names, without the names it gives by itself. */
export function subjectOf(text: string): Pick<QueryView, 'verb' | 'tables'> {
  // These hold a FROM that names no table.
  const plain = text.replaceAll('"', '')
    .replace(/\b(?:EXTRACT|SUBSTRING|TRIM|OVERLAY) ?\([^()]*\)|\bDISTINCT FROM\b/giu, '');
  const own = new Set([...plain.matchAll(named)]
    .map(([, name]) => name!.toLowerCase()));
  const tables = [...plain.matchAll(asked)]
    .map(([, name]) => name!.toLowerCase())
    .filter((name) => !own.has(name) && !words.includes(name));
  const verb = (/\bINSERT INTO\b/iu.test(plain) && 'Grava em')
    || (/(?<!FOR (?:NO KEY )?|DO )\bUPDATE \w/iu.test(plain) && 'Altera')
    || (/\bDELETE FROM\b/iu.test(plain) && 'Apaga de') || 'Lê';
  return { verb, tables: [...new Set(tables)].slice(0, 3) };
}

export function queriesView({ since, seen, slow }: QueriesReading): QueriesView {
  return {
    since,
    seen,
    slow: slow.map((each) => {
      const text = shapeOf(each.text);
      return { ...each, text, ...subjectOf(text) };
    }),
  };
}
