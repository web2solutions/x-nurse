import { describe, expect, it } from 'bun:test';
import {
  appendFileSync, mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
// eslint-disable-next-line import/no-relative-packages
import TotpVerifier from '../../../packages/domain/src/totp.ts';
import Access, { codes } from '../../../infra/server/panel/access.ts';
import LogFollower from '../../../infra/server/panel/log-follower.ts';
import { LogCursor, type LogLine } from '../../../infra/server/panel/logs.ts';
import Panel from '../../../infra/server/panel/panel.ts';
import FileStore from '../../../infra/server/panel/store.ts';

async function until(check: () => boolean): Promise<void> {
  const end = Date.now() + 5000;
  while (!check() && Date.now() < end) {
    // Each observation waits for the real socket/process transition before checking again.
    // eslint-disable-next-line no-await-in-loop
    await Bun.sleep(10);
  }
  expect(check()).toBe(true);
}

describe('040/AC-001.3 and AC-017.2 log suspension (XNU-537 T-018)', () => {
  it('validates a resume cursor in its own log-source namespace', () => {
    expect(LogCursor.read('api', { source: 'api', id: 's=ab;i=12' }))
      .toEqual({ ok: true, after: 's=ab;i=12' });
    expect(LogCursor.read('api', null)).toEqual({ ok: true, after: null });
    expect(LogCursor.read('api', { source: 'nginx', id: 's=ab;i=12' })).toEqual({ ok: false });
    expect(LogCursor.read('api', { source: 'api', id: '../passwd' })).toEqual({ ok: false });
    expect(LogCursor.read('api', { source: 'api', id: 'a'.repeat(301) })).toEqual({ ok: false });
  });

  it('does not start an aborted follower and reports an unexpectedly ended command once', async () => {
    const stop = new AbortController();
    stop.abort();
    let failures = 0;
    const aborted = new LogFollower(['/usr/bin/false'], () => {}, () => { failures += 1; });
    aborted.start(stop.signal);
    expect(aborted.processId).toBeNull();
    expect(failures).toBe(0);
    const running = new LogFollower(['/usr/bin/false'], () => {}, () => { failures += 1; });
    running.start(new AbortController().signal);
    await until(() => running.processId === null);
    expect(failures).toBe(1);
  });

  it('stops the real follower and frames when a live page sends no subscriptions', async () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'xn-panel-tail-'));
    const file = path.join(directory, 'service.log');
    writeFileSync(file, '');
    const store = new FileStore(directory);
    const secret = TotpVerifier.generateSecret();
    const password = 'correct horse battery';
    store.save({
      email: 'owner@example.test', passwordHash: await Bun.password.hash(password), secret,
    });
    const access = new Access({
      store,
      origin: 'https://painel.x-coach.app',
      hash: (text) => Bun.password.hash(text),
      verify: (text, hash) => Bun.password.verify(text, hash),
      now: Date.now,
    });
    const code = await codes.code(secret, new Date());
    const entry = await access.enter('127.0.0.1', 'owner@example.test', password, code);
    if (entry.status !== 'open') throw new Error('The test owner must be authenticated.');
    let origin = '';
    const followers: LogFollower[] = [];
    const resumes: Array<string | null> = [];
    let serial = 0;
    const panel = new Panel({
      get origin() { return origin; },
      access,
      email: () => store.account()?.email ?? '',
      drawing: () => '',
      notice: () => {},
      read: async () => ({ at: Date.now(), changed: {} }),
      ask: async () => ({ ok: false, message: 'Not used by the log acceptance.' }),
      tail: async (_source, stop, onLines, after = null) => {
        resumes.push(after);
        await new Promise<void>((resolve) => {
          const follower = new LogFollower(
            ['/usr/bin/tail', '-n', '0', '-F', file],
            (texts) => {
              const lines: LogLine[] = texts.map((text) => {
                serial += 1;
                return {
                  id: `line-${serial}`, at: Date.now(), level: 'info', from: '', text,
                };
              });
              onLines(lines);
            },
            () => resolve(),
          );
          followers.push(follower);
          stop.addEventListener('abort', () => resolve(), { once: true });
          follower.start(stop);
        });
      },
      data: async () => new Response('', { status: 404 }),
      load: async () => ({ status: 403, message: 'Not used.', load: null }),
      act: async () => ({ ok: false, message: 'Not used.' }),
      part: () => null,
      file: () => '',
      log: () => {},
    });
    const server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: (request, serving) => panel.fetch(request, serving),
      websocket: panel.websocket,
    });
    origin = `http://127.0.0.1:${server.port}`;
    // Bun 1.4.5 exposes authenticated client headers; lib.dom omits that runtime overload.
    const Socket = WebSocket as typeof WebSocket & {
      new (url: string, options: Bun.WebSocketOptions): WebSocket;
    };
    const socket = new Socket(`${origin.replace('http', 'ws')}/vivo`, {
      headers: { origin, cookie: `__Host-xnurse-panel=${entry.token}`, 'x-real-ip': '127.0.0.1' },
    });
    const messages: Array<{ type: string; source?: string; lines?: LogLine[] }> = [];
    socket.addEventListener('message', ({ data }) => { messages.push(JSON.parse(String(data))); });
    try {
      await until(() => socket.readyState === WebSocket.OPEN);
      socket.send(JSON.stringify({ type: 'follow', topics: ['host'] }));
      socket.send(JSON.stringify({ type: 'tail', source: 'nginx' }));
      await until(() => followers[0]?.processId !== null && followers.length === 1);
      // tail establishes its position before the next record is appended.
      await Bun.sleep(100);
      appendFileSync(file, 'visible\n');
      await until(() => messages.some((message) => message.lines?.some(({ text }) => text === 'visible')));
      socket.send(JSON.stringify({ type: 'follow', topics: [] }));
      await until(() => followers[0]?.processId === null);
      const received = messages.filter(({ type }) => type === 'lines').length;
      appendFileSync(file, 'hidden\n');
      socket.send(JSON.stringify({ type: 'tail', source: 'nginx' }));
      await Bun.sleep(150);
      expect(followers).toHaveLength(1);
      expect(messages.filter(({ type }) => type === 'lines')).toHaveLength(received);
      socket.send(JSON.stringify({ type: 'follow', topics: ['host'] }));
      socket.send(JSON.stringify({
        type: 'tail', source: 'nginx', cursor: { source: 'nginx', id: 'line-1' },
      }));
      await until(() => followers.length === 2);
      expect(resumes).toEqual([null, 'line-1']);
    } finally {
      socket.close();
      await server.stop(true);
      await until(() => followers.every((follower) => follower.processId === null));
      rmSync(directory, { recursive: true });
    }
  });
});
