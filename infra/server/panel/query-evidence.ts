import { queriesView, statements } from './queries.ts';
import type { QueryView } from './views.ts';
import type { QueriesReading } from './queries.ts';

type Read = (sql: string, id: string) => Promise<{ code: number; text: string }>;

/** A retained statement remains inspectable outside its current slow ranking. */
export default class QueryEvidence {
  readonly #read: Read;

  constructor(read: Read) { this.#read = read; }

  async find(id: string): Promise<QueryView | null> {
    if (!/^-?\d{1,20}$/u.test(id)) return null;
    const start = statements.indexOf('\nSELECT jsonb_build_object(');
    if (start < 0) throw new Error('The statement statistics contract is unavailable.');
    const sql = `${statements.slice(0, start)}
SELECT jsonb_build_object('since',
  (SELECT (extract(epoch FROM stats_reset) * 1000)::bigint FROM pg_stat_statements_info),
  'seen', 1, 'slow', (SELECT coalesce(jsonb_agg(counted), '[]') FROM counted
    WHERE id = :'query_id'))`;
    const answer = await this.#read(sql, id);
    if (answer.code !== 0) throw new Error('O PostgreSQL não respondeu à consulta.');
    const value: QueriesReading = JSON.parse(answer.text);
    return queriesView(value).slow.find((row) => row.id === id) ?? null;
  }
}
