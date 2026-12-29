import type { Database } from 'bun:sqlite';

/**
 * Adds one request that arrives after a list was opened (040/AC-009.3). Its number comes from the
 * same clock as the ones of the product. A number of SQLite alone can be one that the clock already
 * gave to the discovery of a country, and an open list would then count the late request.
 */
export default function addLateRequest(file: Database, at: number, network: string): void {
  file.transaction(() => {
    const row = file.query<{ last: number }, []>(
      `UPDATE request_clock SET last = max(last, coalesce((SELECT max(id) FROM request), 0)) + 1
       WHERE singleton = 1 RETURNING last`,
    ).get();
    if (!row) throw new Error('The request sequence is unavailable.');
    file.query(`INSERT INTO request (id, at, network, address, host, method, path, status, bytes,
      ms, serviceMs, agent, source, odd, code, cause, country, kind)
      VALUES (?, ?, ?, ?, 'x-coach.app', 'GET',
      '/pagination-proof/late', 200, 1, 1, NULL, 'lab', '', 0, '', 'fine', 'BR', 'person')`)
      .run(row.last, at, network, network);
  }).immediate();
}
