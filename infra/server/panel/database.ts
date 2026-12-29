import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { BackupView, DatabaseView } from './views.ts';

/** The answer of the query below. */
type Measured = 'commitsPerSecond' | 'rollbacksPerSecond' | 'cachePercent' | 'queries';
export type Reading = Omit<DatabaseView, Measured> & {
  at: number; commits: number; rollbacks: number; hits: number; reads: number;
};

const milliseconds = (value: string) => `(extract(epoch FROM ${value}) * 1000)::bigint`;

/** One statement that only reads the statistics of the server. */
export const query = `
WITH client AS (
  SELECT * FROM pg_stat_activity
  WHERE backend_type = 'client backend' AND pid <> pg_backend_pid()
), own AS (SELECT * FROM pg_stat_database WHERE datname = current_database())
SELECT jsonb_build_object(
  'at', ${milliseconds('clock_timestamp()')},
  'version', split_part(current_setting('server_version'), ' ', 1),
  'startedAt', ${milliseconds('pg_postmaster_start_time()')},
  'connections', jsonb_build_object(
    'active', (SELECT count(*) FROM client WHERE state = 'active'),
    'idle', (SELECT count(*) FROM client WHERE state = 'idle'),
    'held', (SELECT count(*) FROM client WHERE state LIKE 'idle in transaction%'),
    'most', current_setting('max_connections')::int),
  'longestSeconds', (SELECT coalesce(max(extract(epoch FROM clock_timestamp() - query_start)), 0)::int
    FROM client WHERE state = 'active'),
  'blocked', (SELECT count(*) FROM client WHERE wait_event_type = 'Lock'),
  'commits', (SELECT xact_commit FROM own),
  'rollbacks', (SELECT xact_rollback FROM own),
  'hits', (SELECT blks_hit FROM own),
  'reads', (SELECT blks_read FROM own),
  'deadlocks', (SELECT deadlocks FROM own),
  'sizeBytes', pg_database_size(current_database()),
  'walBytes', (SELECT coalesce(sum(size), 0) FROM pg_ls_waldir()),
  'tables', (SELECT coalesce(jsonb_agg(line), '[]') FROM (
    SELECT relname AS name, pg_total_relation_size(relid) AS bytes, n_live_tup AS rows,
      n_dead_tup AS dead, ${milliseconds('greatest(last_vacuum, last_autovacuum)')} AS "cleanedAt"
    FROM pg_stat_user_tables ORDER BY 2 DESC, 1 LIMIT 200) line))`;

/** The counters of the server only grow, so a rate needs the reading before this one. */
export function databaseView(
  now: Reading,
  before: Reading | null,
): Omit<DatabaseView, 'queries'> {
  const {
    at, commits, rollbacks, hits, reads, ...rest
  } = now;
  const seconds = before === null ? 0 : (at - before.at) / 1000;
  // A restart of the server, or a reset of its statistics, starts the counters again.
  const rate = (value: number, former: number | undefined) => (
    seconds > 0 && former !== undefined && value >= former ? (value - former) / seconds : null
  );
  return {
    ...rest,
    commitsPerSecond: rate(commits, before?.commits),
    rollbacksPerSecond: rate(rollbacks, before?.rollbacks),
    cachePercent: hits + reads === 0 ? null : (hits / (hits + reads)) * 100,
  };
}

/** The copies of the database on this server, the newest first. */
export async function readBackups(directory: string): Promise<BackupView[]> {
  const names = (await readdir(directory).catch(() => []))
    .filter((each) => /^xnurse-.*\.dump\.age$/u.test(each)).sort().reverse();
  const found = await Promise.all(names.map((name) => stat(path.join(directory, name)).then(
    ({ mtimeMs, size }) => [{ at: mtimeMs, bytes: size }],
    () => [],
  )));
  return found.flat();
}

/** The user of the system and the role of the database share a name, so no password exists. */
export const viewer = 'xnurse-viewer';

/**
 * 040/FR-008: the role of pg-view. It enters as a visitor of the product: it is a member of
 * `app_public`, so the grants and the row policies of the product decide what it reads.
 */
export const prepareReader = `
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${viewer}') THEN
    CREATE ROLE "${viewer}" LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
  ALTER ROLE "${viewer}" CONNECTION LIMIT 12;
  ALTER ROLE "${viewer}" SET default_transaction_read_only = on;
  ALTER ROLE "${viewer}" SET statement_timeout = '10s';
  ALTER ROLE "${viewer}" SET lock_timeout = '1s';
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_public')
    AND NOT pg_has_role('${viewer}', 'app_public', 'member') THEN
    GRANT app_public TO "${viewer}";
  END IF;
END $do$`;
