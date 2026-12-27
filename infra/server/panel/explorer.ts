import type {
  Ask, RowsView, StructureView, TableEntry, Told,
} from './views.ts';

export const pageRows = 50;
export const sqlRows = 200;
/** The user of the system and the role of the database share a name, so no password exists. */
export const viewer = 'xnurse-viewer';
const longestText = 8000;
const longestCell = 2000;
const longestAnswer = 3_000_000;
/** psql writes it for a value that does not exist, which is not the same as an empty text. */
const nothing = '\u0002';

const isName = (value: unknown): value is string => (
  typeof value === 'string' && /^[a-z_]\w{0,62}$/iu.test(value));

/** Only a known form passes, so that the agent never receives another one. */
export function askOf(value: unknown): Ask | null {
  const {
    kind, table, page, sort, down, find, text,
  } = Object(value) as Record<string, unknown>;
  if (kind === 'tables') {
    return { kind };
  }
  if (kind === 'structure' && isName(table)) {
    return { kind, table };
  }
  if (kind === 'rows' && isName(table) && Number.isInteger(page) && Number(page) >= 0
    && Number(page) <= 10_000 && (sort === null || isName(sort)) && typeof down === 'boolean'
    && typeof find === 'string' && find.length <= 200) {
    return {
      kind, table, page: Number(page), sort, down, find,
    };
  }
  return kind === 'sql' && typeof text === 'string' && text.trim() !== ''
    && text.length <= longestText ? { kind, text } : null;
}

const quoted = (name: string) => `"${name}"`;
/** Any text, without a character that could end it: PostgreSQL decodes it by itself. */
const literal = (text: string) => (
  `convert_from(decode('${Buffer.from(text, 'utf8').toString('base64')}', 'base64'), 'UTF8')`);

/**
 * The role enters as a visitor of the product: it is a member of `app_public`, so the grants and
 * the row policies of the product decide what it reads. It owns nothing.
 */
export const prepare = `
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${viewer}') THEN
    CREATE ROLE ${quoted(viewer)} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE
      CONNECTION LIMIT 3;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_public')
    AND NOT pg_has_role('${viewer}', 'app_public', 'member') THEN
    GRANT app_public TO ${quoted(viewer)};
  END IF;
END $do$`;

const readable = `has_any_column_privilege('${viewer}', c.oid, 'SELECT')
    AND has_schema_privilege('${viewer}', c.relnamespace, 'USAGE')`;

export const tablesQuery = `
SELECT jsonb_build_object('tables', coalesce(jsonb_agg(line), '[]')) FROM (
  SELECT c.relname AS name, greatest(c.reltuples, 0)::bigint AS rows, ${readable} AS open
  FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm')
  ORDER BY 1) line`;

/** The shape of one table. Names and rules only, so it is shown also for the closed ones. */
export const structureQuery = (table: string) => `
SELECT jsonb_build_object(
  'name', c.relname, 'open', ${readable}, 'rows', greatest(c.reltuples, 0)::bigint,
  'bytes', pg_total_relation_size(c.oid),
  'columns', (SELECT coalesce(jsonb_agg(line), '[]') FROM (
    SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, NOT a.attnotnull AS empty,
      pg_get_expr(d.adbin, d.adrelid) AS "byDefault",
      EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.oid AND i.indisprimary
        AND a.attnum = ANY(i.indkey)) AS key,
      has_column_privilege('${viewer}', c.oid, a.attnum, 'SELECT') AS open
    FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
    WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum) line),
  'indexes', (SELECT coalesce(jsonb_agg(line), '[]') FROM (
    SELECT s.indexrelname AS name, pg_get_indexdef(s.indexrelid) AS rule, s.idx_scan AS uses,
      pg_relation_size(s.indexrelid) AS bytes
    FROM pg_stat_user_indexes s WHERE s.relid = c.oid ORDER BY 1) line),
  'constraints', (SELECT coalesce(jsonb_agg(line), '[]') FROM (
    SELECT conname AS name, pg_get_constraintdef(oid) AS rule
    FROM pg_constraint WHERE conrelid = c.oid ORDER BY contype DESC, 1) line))
FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname = '${table}'
  AND c.relkind IN ('r', 'p', 'v', 'm')`;

/** One page of a table, or null when the sort names no open column. */
export function rowsQuery(
  {
    page, sort, down, find,
  }: Extract<Ask, { kind: 'rows' }>,
  { name, columns }: Pick<StructureView, 'name' | 'columns'>,
): string | null {
  const open = columns.filter((column) => column.open);
  const first = open.filter(({ key }) => key);
  const by = sort === null ? (first.length > 0 ? first : open.slice(0, 1)).map((each) => each.name)
    : [sort];
  if (open.length === 0 || by.some((each) => !open.some((column) => column.name === each))) {
    return null;
  }
  const texts = open.map((column) => `${quoted(column.name)}::text`);
  const matches = find.trim() === '' ? ''
    : ` WHERE strpos(lower(concat_ws(' ', ${texts.join(', ')})), lower(${literal(find.trim())})) > 0`;
  return `SELECT ${open.map(({ name: each }, index) => (
    `left(${texts[index]}, ${longestCell}) AS ${quoted(each)}`)).join(', ')} FROM public.${quoted(name)}${matches}`
    + ` ORDER BY ${by.map((each) => `${quoted(name)}.${quoted(each)}${down ? ' DESC' : ''}`).join(', ')}`
    + ` LIMIT ${pageRows + 1} OFFSET ${page * pageRows}`;
}

/**
 * Runs one statement that only reads. A cursor takes a single query that gives rows, so a second
 * statement, a write, or the end of the read-only transaction are refused by PostgreSQL itself.
 */
export const reading = (sql: string, most: number) => `BEGIN READ ONLY;
DO $do$ DECLARE answer refcursor := 'answer'; BEGIN OPEN answer FOR EXECUTE ${literal(sql)}; END $do$;
FETCH ${most + 1} FROM answer;
ROLLBACK`;

export const viewerCommand = (sql: string): string[] => [
  '/usr/bin/setpriv', `--reuid=${viewer}`, `--regid=${viewer}`, '--init-groups', '/usr/bin/env',
  'PGOPTIONS=-c statement_timeout=5000 -c lock_timeout=1000 -c default_transaction_read_only=on',
  'PGCONNECT_TIMEOUT=3', 'PGAPPNAME=xnurse-panel-viewer',
  '/usr/bin/psql', '--no-psqlrc', '-qX', '--csv', '-v', 'ON_ERROR_STOP=1', '-P', `null=${nothing}`,
  '-d', 'xnurse', '-c', sql,
];

/** The rows that psql wrote. A quoted value can hold commas, quotes, and new lines. */
export function readCsv(text: string): (string | null)[][] {
  const rows: (string | null)[][] = [];
  let row: (string | null)[] = [];
  let value = '';
  let inside = false;
  const end = () => { row.push(value === nothing ? null : value); value = ''; };
  for (let index = 0; index < text.length; index += 1) {
    const letter = text[index]!;
    if (inside && letter === '"' && text[index + 1] === '"') {
      value += '"';
      index += 1;
    } else if (letter === '"') {
      inside = !inside;
    } else if (!inside && letter === ',') {
      end();
    } else if (!inside && letter === '\n') {
      end();
      rows.push(row);
      row = [];
    } else {
      value += letter;
    }
  }
  return rows;
}

function rowsView(text: string, most: number): RowsView {
  const [columns = [], ...rows] = readCsv(text);
  return {
    columns: columns.map((name) => name ?? ''),
    rows: rows.slice(0, most).map((row) => (
      row.map((value) => value?.slice(0, longestCell) ?? null))),
    more: rows.length > most,
  };
}

/** What PostgreSQL refused, for the owner. */
export function wordsOf(text: string): string {
  const refusal = /^(?:psql:.*?)?ERROR:\s+(.*)$/mu.exec(text)?.[1] ?? '';
  return (/permission denied/u.test(refusal)
      && 'Fechado: esta parte do banco tem dados de pessoas ou segredos. A estrutura continua visível.')
    || (/statement timeout/u.test(refusal) && 'Passou de 5 segundos e foi parada. Peça menos linhas.')
    || (/read-only|as cursor|multi-query/u.test(refusal)
      && 'Aqui só dá para ler, uma consulta de cada vez. Nada foi mudado.')
    || (refusal !== '' && `O PostgreSQL recusou: ${refusal.slice(0, 300)}`)
    || 'O banco não respondeu.';
}

type Run = (command: readonly string[], longest: number) => Promise<{ code: number; text: string }>;

/** The database for its owner (035/AC-017.15): names as administrator, rows as a visitor. */
export default class Explorer {
  readonly #run: Run;

  readonly #administer: (sql: string) => string[];

  #last: Promise<unknown> = Promise.resolve();

  constructor(run: Run, administer: (sql: string) => string[]) {
    this.#run = run;
    this.#administer = administer;
  }

  /** One at a time, so that a hurry of clicks never fills the connections of the product. */
  async tell(ask: Ask): Promise<Told> {
    const next = this.#last.then(() => this.#tell(ask));
    this.#last = next.catch(() => undefined);
    return next;
  }

  async #tell(ask: Ask): Promise<Told> {
    if (ask.kind === 'sql') {
      return this.#read(ask.text, sqlRows);
    }
    if (ask.kind === 'tables') {
      await this.#run(this.#administer(prepare), 2000);
      const found = await this.#shape<{ tables: TableEntry[] }>(tablesQuery);
      return found === null ? { ok: false, message: 'O banco não respondeu.' }
        : { ok: true, value: found.tables };
    }
    const shape = await this.#shape<StructureView>(structureQuery(ask.table));
    if (shape === null) {
      return { ok: false, message: 'Esta tabela não existe mais.' };
    }
    if (ask.kind === 'structure') {
      return { ok: true, value: shape };
    }
    const sql = rowsQuery(ask, shape);
    return sql === null ? { ok: false, message: wordsOf('ERROR: permission denied') }
      : this.#read(sql, pageRows);
  }

  async #shape<Shape>(sql: string): Promise<Shape | null> {
    const { code, text } = await this.#run(this.#administer(sql), longestAnswer);
    const line = text.trim();
    return code === 0 && line !== '' ? JSON.parse(line) as Shape : null;
  }

  async #read(sql: string, most: number): Promise<Told> {
    const { code, text } = await this.#run(viewerCommand(reading(sql, most)), longestAnswer);
    if (code !== 0) {
      return { ok: false, message: wordsOf(text) };
    }
    return text.length >= longestAnswer
      ? { ok: false, message: 'A resposta é grande demais. Peça menos colunas ou linhas.' }
      : { ok: true, value: rowsView(text, most) };
  }
}
