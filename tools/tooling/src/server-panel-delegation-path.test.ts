import { Database } from 'bun:sqlite';
import { expect, it } from 'bun:test';
import { randomBytes } from 'node:crypto';
import {
  mkdtempSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';
import { closedHours } from '../../../infra/server/panel/guard.ts';
import { readAsked, type Asked } from '../../../infra/server/panel/origins.ts';
import Requests, { type RequestAsk } from '../../../infra/server/panel/requests.ts';
import RequestArchive from '../../../infra/server/panel/request-archive.ts';
import { DelegationPath, publicText, safeText } from '../../../infra/server/panel/safe-text.ts';
import Tickets from '../../../infra/server/panel/tickets.ts';
import LogExport from '../../../infra/server/panel/log-export.ts';

const all: RequestAsk = {
  host: null, cause: null, origin: null, network: null, text: '', from: 0, before: null,
};
const ports = {
  hosts: ['example.test'],
  country: async () => null,
  names: async () => [],
  close: async () => true,
  closedHours,
  own: [],
};
const asked = (path: string, id: string): Asked => ({
  at: Date.now(),
  address: '203.0.113.7',
  host: 'example.test',
  method: 'GET',
  path,
  status: 404,
  bytes: 1,
  ms: 1,
  serviceMs: null,
  agent: 'Mozilla/5.0',
  from: '',
  odd: false,
  code: '',
  requestId: id,
});

it('040/AC-015.1 NFR-004 hides only recognized Data delegation segments before truncation or export', () => {
  const ticket = randomBytes(24).toString('hex');
  const path = `/dados/${ticket}/_nuxt/app.js`;
  expect(safeText(path).includes(ticket)).toBe(false);
  expect(safeText(path, 30).includes(ticket.slice(0, 16))).toBe(false);
  expect(publicText(`GET https://example.test${path}`).includes(ticket)).toBe(false);
  expect(safeText(path).endsWith('/[hidden]/_nuxt/app.js')).toBe(true);
  expect(safeText(`/_next/static/${ticket}.js`)).toBe(`/_next/static/${ticket}.js`);
  expect(safeText('/dados/catalogo/itens')).toBe('/dados/catalogo/itens');
  const identity = DelegationPath.identity(path);
  expect(identity.includes(ticket)).toBe(false);
  expect(identity.startsWith('/dados/_')).toBe(true);
  expect(identity.length).toBe(path.length);
  expect(DelegationPath.identity(identity)).toBe(identity);
  expect(DelegationPath.redact(identity).endsWith('/[hidden]/_nuxt/app.js')).toBe(true);
  const line = JSON.stringify({
    at: String(Date.now() / 1000), address: '203.0.113.7', path, status: 200,
  });
  expect(readAsked(line)?.path.includes(ticket)).toBe(false);
});

it('040/AC-015.1 retains unique SQLite evidence and cause while removing live delegation paths', async () => {
  const file = new Database(':memory:', { strict: true });
  try {
    const requests = new Requests(file, ports);
    const tokens = [randomBytes(24).toString('hex'), randomBytes(24).toString('hex')];
    const rows = tokens.map((token, i) => asked(`/dados/${token}/.env`, String(i).repeat(32)));
    await requests.take(rows, { name: 'test', inode: 1, offset: 1 });
    const found = requests.find(all);
    expect(found.total).toBe(2);
    expect(new Set(found.rows.map(({ id }) => id)).size).toBe(2);
    expect(found.rows.every(({ cause }) => cause === 'probe')).toBe(true);
    const stored = JSON.stringify(file.query('SELECT * FROM request').all());
    expect(tokens.some((token) => stored.includes(token))).toBe(false);
    expect(requests.find({ ...all, path: rows[0]!.path }).total).toBe(1);
    expect(requests.find({ ...all, text: rows[0]!.path }).total).toBe(1);
    const view = JSON.stringify(requests.view(Date.now(), [], true));
    expect(tokens.some((token) => view.includes(token))).toBe(false);
  } finally { file.close(); }
});

it('040/AC-015.1 redacts retained source-file capabilities in the real streaming exporter', async () => {
  const directory = mkdtempSync(nodePath.join(tmpdir(), 'panel-private-export-'));
  try {
    const source = nodePath.join(directory, 'nginx.log');
    const token = randomBytes(24).toString('hex');
    const from = Date.parse('2026-12-28T00:00:00Z');
    writeFileSync(source, `2026/12/28 00:01:00 GET /dados/${token}/api/tables\n`);
    const stream = await new LogExport({ nginx: source }).stream({
      source: 'nginx', find: '', level: 'all', from, to: from + 86_400_000,
    }, new AbortController().signal);
    const text = await new Response(stream).text();
    expect(text.includes(token)).toBe(false);
    expect(text).toContain('/dados/[hidden]/api/tables');
    expect(text).toContain('Exportação concluída: 1 linhas');
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

it('040/AC-015.1 repairs more than one batch, survives restart and creates no raw credential backup', async () => {
  const directory = mkdtempSync(nodePath.join(tmpdir(), 'panel-privacy-'));
  const filename = nodePath.join(directory, 'panel.sqlite');
  let file = new Database(filename, { strict: true });
  try {
    const requests = new Requests(file, ports);
    const raw = randomBytes(24).toString('hex');
    await requests.take(
      Array.from({ length: 601 }, (_, n) => (
        asked(`/legacy/${n}`, n.toString(16).padStart(32, '0')))),
      { name: 'test', inode: 1, offset: 1 },
    );
    file.query('UPDATE request SET path=?').run(`/dados/${raw}/api/tables`);
    file.query("DELETE FROM panel_schema WHERE component='request-private-paths'").run();
    const before = readdirSync(directory).sort();
    file.close();
    file = new Database(filename, { strict: true });
    const current = new Requests(file, ports);
    expect(current.find(all).total).toBe(601);
    const rawCount = file.query<{ count: number }, [string]>(
      'SELECT count(*) AS count FROM request WHERE path LIKE ?',
    ).get(`%${raw}%`)!.count;
    expect(rawCount).toBe(0);
    // Read the normalized route through the same API that retained links use.
    expect(current.find({ ...all, path: `/dados/${raw}/api/tables` }).total).toBe(601);
    expect(current.find(all).rows.every(({ path: route }) => route.startsWith('/dados/_'))).toBe(true);
    expect(readdirSync(directory).sort()).toEqual(before);
    file.close();
    file = new Database(filename, { strict: true });
    expect(new Requests(file, ports).find(all).total).toBe(601);
  } finally { file.close(); rmSync(directory, { recursive: true, force: true }); }
});

it('040/AC-015.1 backfills legacy SQLite paths without changing IDs, snapshot counts or classification', async () => {
  const file = new Database(':memory:', { strict: true });
  try {
    const previous = new Requests(file, ports);
    await previous.take([asked('/legacy', 'a'.repeat(32))], { name: 'test', inode: 1, offset: 1 });
    const snapshot = previous.find(all);
    const row = snapshot.rows[0]!;
    const token = randomBytes(24).toString('hex');
    const path = `/dados/${token}/api/tables`;
    file.query('UPDATE request SET path=? WHERE id=?').run(path, row.id);
    const oldPathSnapshot = new RequestArchive(file).find({ ...all, path });
    file.query("DELETE FROM panel_schema WHERE component='request-private-paths'").run();
    const current = new Requests(file, ports);
    expect(current.find({ ...all, snapshot: snapshot.snapshot }).total).toBe(snapshot.total);
    expect(current.request(row.id)?.id).toBe(row.id);
    expect(current.request(row.id)?.cause).toBe(row.cause);
    expect(current.request(row.id)?.kind).toBe(row.kind);
    expect(current.find({ ...all, path, snapshot: oldPathSnapshot.snapshot }).total).toBe(1);
    expect(() => current.find({ ...all, path: '/different', snapshot: oldPathSnapshot.snapshot }))
      .toThrow('filtros mudaram');
    const invalid = Buffer.from(JSON.stringify({ v: 1, max: 999, filter: null })).toString('base64url');
    expect(() => new RequestArchive(file).find({ ...all, snapshot: invalid })).toThrow('filtros mudaram');
    expect(JSON.stringify(file.query('SELECT * FROM request').all()).includes(token)).toBe(false);
    expect(current.legacyExists({ ...asked(path, 'a'.repeat(32)), at: row.at })).toBe(true);
    // Defense in depth for an old writer still running during a rolling restart.
    file.query('UPDATE request SET path=? WHERE id=?').run(path, row.id);
    expect(current.request(row.id)?.path.includes(token)).toBe(false);
    expect(current.find(all).rows.some((item) => item.path.includes(token))).toBe(false);
  } finally { file.close(); }
});

it('040/AC-015.1 rolls request, ticket, observation and version writes back together on repair failure', async () => {
  const file = new Database(':memory:', { strict: true });
  try {
    const requests = new Requests(file, ports);
    await requests.take([asked('/legacy', 'a'.repeat(32))], { name: 'test', inode: 1, offset: 1 });
    const tickets = new Tickets(file, {
      open: async () => { throw new Error('Privacy repair never contacts a tracker.'); },
      states: async () => [],
      comment: async () => {},
      reopen: async () => {},
    }, async () => {});
    const raw = randomBytes(24).toString('hex');
    const route = `/dados/${raw}/api/query`;
    const key = `link:example.test${route}`;
    tickets.observe({
      at: Date.now(),
      observed: ['requests'],
      problems: [{
        key,
        family: 'requests',
        text: `Failure ${route}`,
        fix: 'Inspect',
        screen: 'acessos',
        target: {
          screen: 'acessos',
          kind: 'requests',
          host: 'example.test',
          path: route,
          cause: 'broken-link',
          from: 0,
          to: Date.now() + 1,
        },
        issue: {
          title: route, evidence: [route], where: 'server', check: 'Inspect',
        },
      }],
    });
    file.query('UPDATE request SET path=?').run(route);
    file.query("DELETE FROM panel_schema WHERE component='request-private-paths'").run();
    const dump = () => JSON.stringify([
      file.query('SELECT * FROM request').all(), file.query('SELECT * FROM ticket').all(),
      file.query('SELECT * FROM ticket_observation').all(), file.query('SELECT * FROM panel_schema').all(),
    ]);
    const before = dump();
    file.exec(`CREATE TRIGGER abort_privacy BEFORE UPDATE OF key ON ticket
      BEGIN SELECT RAISE(ABORT, 'injected privacy write failure'); END`);
    expect(() => new Requests(file, ports)).toThrow('injected privacy write failure');
    expect(dump() === before).toBe(true);
    file.exec('DROP TRIGGER abort_privacy');
    const repaired = new Requests(file, ports);
    expect(dump().includes(raw)).toBe(false);
    expect(repaired.find({ ...all, path: route }).total).toBe(1);
    expect(tickets.history(0, Date.now() + 1, null).rows[0]?.target?.kind).toBe('requests');
  } finally { file.close(); }
});
