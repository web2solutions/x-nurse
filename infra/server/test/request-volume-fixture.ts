import { Database } from 'bun:sqlite';
import { appendFileSync } from 'node:fs';

// Deliberately large test records, restricted to the disposable panel laboratory.
const [, , filename, permission, mode] = process.argv;
if (filename !== '/var/lib/xnurse-panel-agent/panel.db' || permission !== '--isolated-panel-lab') {
  throw new Error('The isolated panel laboratory database and explicit permission are required.');
}
const file = new Database(filename, { strict: true });
const now = Date.now();
const day = 86_400_000;
try {
  if (mode === 'fail-tail') {
    file.exec(`CREATE TRIGGER fail_tail_proof BEFORE INSERT ON place
      WHEN NEW.name = 'requests' BEGIN SELECT RAISE(ABORT, 'isolated storage failure'); END`);
    appendFileSync('/var/log/xnurse/requests.log', `${JSON.stringify({
      v: 2,
      requestId: crypto.randomUUID().replaceAll('-', ''),
      at: String(now / 1000),
      address: '203.0.113.8',
      host: 'x-coach.app',
      method: 'GET',
      path: '/tail-retry-proof',
      status: 200,
      bytes: 1,
      seconds: '0.01',
      agent: 'lab',
    })}\n`);
    process.stdout.write(JSON.stringify({ failed: true }));
  } else if (mode === 'resume-tail') {
    file.exec('DROP TRIGGER IF EXISTS fail_tail_proof');
    process.stdout.write(JSON.stringify({ resumed: true }));
  } else if (mode === 'late') {
    const latest = file.query<{ at: number }, []>(
      "SELECT at FROM request WHERE path = '/pagination-proof/1' ORDER BY id DESC LIMIT 1",
    ).get();
    if (!latest?.at) throw new Error('Create the pagination fixture before adding a late arrival.');
    file.query(`INSERT INTO request (at, network, address, host, method, path, status, bytes,
      ms, serviceMs, agent, source, odd, code, cause, country, kind)
      VALUES (?, '203.0.113.8', '203.0.113.8', 'x-coach.app', 'GET',
      '/pagination-proof/late', 200, 1, 1, NULL, 'lab', '', 0, '', 'fine', 'BR', 'person')`)
      .run(latest.at);
    process.stdout.write(JSON.stringify({ late: true }));
  } else {
    const at = now - 60_000;
    const from = at - 1;
    const to = at + 1;
    const started = performance.now();
    file.transaction(() => {
      file.query(`WITH RECURSIVE n(value) AS (VALUES(1) UNION ALL SELECT value+1 FROM n WHERE value<1000001)
        INSERT INTO request (at, network, address, host, method, path, status, bytes,
          ms, serviceMs, agent, source, odd, code, cause)
        SELECT ?, '203.0.113.8', '203.0.113.8', 'x-coach.app', 'GET',
          '/volume-proof/' || value, 200, 1, 1, NULL, 'lab', '', 0, '', 'fine' FROM n`)
        .run(now - 100 * day);
      file.query(`WITH RECURSIVE n(value) AS (VALUES(1) UNION ALL SELECT value+1 FROM n WHERE value<250)
        INSERT INTO request (at, network, address, host, method, path, status, bytes,
          ms, serviceMs, agent, source, odd, code, cause, country, kind)
        SELECT ?, '203.0.113.8', '203.0.113.8', 'x-coach.app', 'GET',
          '/pagination-proof/' || value, 200, 1, 1, NULL, 'lab', '', 0, '', 'fine', 'BR', 'person' FROM n`)
        .run(at);
      file.query(`INSERT INTO request (at, network, address, host, method, path, status, bytes,
        ms, serviceMs, agent, source, odd, code, cause)
        VALUES (?, '203.0.113.8', '203.0.113.8', 'x-coach.app', 'GET',
        '/pagination-proof/excluded-end', 200, 1, 1, NULL, 'lab', '', 0, '', 'fine')`).run(to);
    })();
    process.stdout.write(JSON.stringify({
      from, to, volume: 1_000_001, tookMs: performance.now() - started,
    }));
  }
} finally {
  file.close();
}
