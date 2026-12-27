import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import EngineeringProcess from '../../tools/tooling/engineering-process.mjs';
import IsolatedServices from '../../tools/e2e/src/isolated-services';
import { origins, ports } from '../origins';

// 035/T-035 (FR-004, FR-016): the release imports the guides, so an API that starts writes
// nothing, also when two start at the same time on the same Postgres.

const databaseUrl = process.env.MIGRATION_DATABASE_URL;

/** One line per table, with the version of every row: any insert, update, or delete changes it. */
async function rowVersions(client: pg.Client): Promise<Record<string, string>> {
  const { rows: tables } = await client.query<{ name: string }>(
    `SELECT quote_ident(schemaname) || '.' || quote_ident(tablename) AS name FROM pg_tables
     WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1`,
  );
  const { rows } = await client.query<{ name: string; versions: string }>(
    tables.map(({ name }) => `SELECT '${name}' AS name, count(*) || ' ' || coalesce(
      md5(string_agg(ctid::text || xmin::text, ',' ORDER BY ctid)), '') AS versions FROM ${name}`)
      .join(' UNION ALL '),
  );
  return Object.fromEntries(rows.map(({ name, versions }) => [name, versions]));
}

class StartedApi {
  readonly origin: string;

  readonly #child: ChildProcess;

  #output = '';

  constructor(port: number) {
    this.origin = `http://127.0.0.1:${port}`;
    const { command, cwd, env } = new EngineeringProcess().api({
      ...process.env,
      ...IsolatedServices.of(origins.site),
      API_PORT: String(port),
      APP_ORIGIN: origins.web,
      BACKOFFICE_ORIGIN: origins.backoffice,
      SITE_URL: origins.site,
      SITE_REFRESH_SECRET: process.env.SITE_REFRESH_SECRET
        ?? 'e2e-local-only-site-refresh-secret-0123456789abcdef',
    });
    // `exec` replaces the shell, so a signal reaches the API itself.
    this.#child = spawn(`exec ${command}`, {
      cwd, env, shell: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    [this.#child.stdout, this.#child.stderr].forEach((stream) => {
      stream?.on('data', (chunk: Buffer) => { this.#output += chunk.toString(); });
    });
  }

  async ready(): Promise<void> {
    await expect.poll(() => {
      if (this.#child.exitCode !== null) throw new Error(`The API ended: ${this.#output}`);
      return this.#output;
    }, { timeout: 45_000 }).toContain('listening on');
  }

  async stop(): Promise<number | null> {
    if (this.#child.exitCode === null && this.#child.signalCode === null) {
      const ended = once(this.#child, 'exit');
      this.#child.kill('SIGTERM');
      const force = setTimeout(() => this.#child.kill('SIGKILL'), 10_000);
      await ended;
      clearTimeout(force);
    }
    return this.#child.exitCode;
  }
}

test('two instances start together, serve the guides, and write nothing', async ({ request }) => {
  test.setTimeout(120_000);
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  const started: StartedApi[] = [];
  try {
    const before = await rowVersions(client);
    expect(before['public.glossary_terms']).not.toMatch(/^0 /u);
    started.push(new StartedApi(ports.firstStart), new StartedApi(ports.secondStart));
    await Promise.all(started.map((each) => each.ready()));
    const answers = await Promise.all(started.map((each) => (
      request.get(`${each.origin}/v1/public/catalog/products/dsip`)
    )));
    expect(answers.map((answer) => answer.status())).toEqual([200, 200]);
    expect(await Promise.all(started.map((each) => each.stop()))).toEqual([0, 0]);
    expect(await rowVersions(client)).toEqual(before);
  } finally {
    await Promise.all(started.map((each) => each.stop()));
    await client.end();
  }
});
