import { request as rawRequest } from 'node:http';
import {
  afterEach, describe, expect, it,
} from 'bun:test';
import { groupPaths, sharingPaths } from '@x-nurse/contracts';
import ClientAddress from './client-address';
import ElysiaServer from './elysia-server';
import RequestPipeline, { type RequestPipelineOptions } from './request-pipeline';
import Router, { type Handler } from './router';

const running: ElysiaServer[] = [];

/** The pipeline behind the real server, on a free loopback port. */
async function listen(
  router: Router,
  options: Partial<RequestPipelineOptions> = {},
): Promise<{ base: string; port: number }> {
  const server = new ElysiaServer(new RequestPipeline({ router, allowedOrigins: [], ...options }));
  running.push(server);
  const { port } = await server.start({ host: '127.0.0.1', port: 0 });
  return { base: `http://127.0.0.1:${port}`, port };
}

/** Sends a target as it is written: `fetch` would normalize it. */
function rawStatus(port: number, path: string): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    const call = rawRequest({
      host: '127.0.0.1', port, path, timeout: 5000,
    }, (response) => {
      response.resume();
      resolve(response.statusCode);
    });
    call.on('timeout', () => call.destroy(new Error('no answer')));
    call.on('error', reject);
    call.end();
  });
}

afterEach(async () => {
  await Promise.all(running.splice(0).map((server) => server.stop()));
});

describe('RequestPipeline (002/AC-032.2, 035/FR-016, T-033)', () => {
  it('answers 500 when a handler throws and when its body cannot be written', async () => {
    const lines: string[] = [];
    const { base } = await listen(new Router()
      .add('GET', '/boom', () => Promise.reject(new Error('handler failed')))
      .add('GET', '/late', async () => ({ status: 200, body: { value: 1n } })), {
      report: (line) => lines.push(line),
    });
    const answers = await Promise.all(['/boom', '/late'].map((path) => fetch(`${base}${path}`)));
    expect(answers.map(({ status }) => status)).toEqual([500, 500]);
    expect(await Promise.all(answers.map((answer) => answer.json())))
      .toEqual(Array.from({ length: 2 }, () => ({ code: 'internal', fields: [] })));
    expect(lines).toHaveLength(2);
  });

  it('reports an unexpected error with its request, and passes on the declared address', async () => {
    const lines: string[] = [];
    const { base } = await listen(new Router()
      .add('GET', '/boom', () => Promise.reject(new Error('0.5 mg Creatina')))
      .add('GET', '/who', (request) => Promise.resolve({
        status: 200, body: { address: request.remoteAddress },
      })), { address: new ClientAddress('x-client'), report: (line) => lines.push(line) });
    await fetch(`${base}/boom?dose=5`, { headers: { 'x-correlation-id': 'caller-chain-02' } });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toStartWith('request failed caller-chain-02 GET /boom Error code=none at ');
    expect(lines[0]).not.toContain('Creatina');
    expect(lines[0]).not.toContain('dose=5');
    const who = await fetch(`${base}/who`, { headers: { 'x-client': '203.0.113.9' } });
    expect(await who.json()).toEqual({ address: '203.0.113.9' });
    // Without a valid declared address, the socket counts.
    expect(await (await fetch(`${base}/who`)).json()).toEqual({ address: '127.0.0.1' });
  });

  it('002/AC-032.2 keeps a path token out of the failure line and the access line', async () => {
    const paths = [
      groupPaths.exportDownload, sharingPaths.publicProtocol, sharingPaths.publicCalendar,
    ];
    const reported: string[] = [];
    const logged: string[] = [];
    const { base } = await listen(paths.reduce((built, path) => built
      .add('GET', path, () => Promise.reject(new Error('database unavailable')))
      .add('DELETE', path, async () => ({ status: 200, body: {} })), new Router()), {
      log: (line) => logged.push(line), report: (line) => reported.push(line),
    });
    await Promise.all(paths.flatMap((path) => {
      const url = `${base}${path.replace(':token', 'live-token')}`;
      // The last one matches no route and still carries the token.
      return [fetch(url), fetch(url, { method: 'DELETE' }), fetch(`${url}/more`)];
    }));
    expect(reported).toHaveLength(3);
    expect(logged).toHaveLength(6);
    expect([...reported, ...logged].join('\n')).not.toContain('live-token');
    paths.forEach((path) => {
      const shown = path.replace(':token', '[redacted]');
      expect(reported.filter((line) => line.includes(shown))).toHaveLength(1);
      expect(logged.filter((line) => line.includes(shown))).toHaveLength(2);
    });
  });

  it('002/AC-032.2 keeps a path token out of scheme-relative and encoded targets', async () => {
    const token = 'live-token';
    const origin = sharingPaths.publicCalendar.replace(':token', token);
    const targets = [
      `/${origin}`,
      origin.replace('/v1/', '/%76%31/'),
      origin.replace('/v1/', '/%2576%2531/'),
    ];
    const reported: string[] = [];
    const access: string[] = [];
    const csrf: string[] = [];
    // Routing still uses the URL parser, so these targets miss the registered `/v1` route.
    // The real `:token` route must still be present so the log knows the prefix. Alias
    // routes make the handler throw or answer on the pathname the router actually sees.
    const routes = [
      sharingPaths.publicCalendar,
      '/public/calendar/:token',
      '/%76%31/public/calendar/:token',
      '/%2576%2531/public/calendar/:token',
    ];
    const table = (handler: Handler) => routes.reduce(
      (built, path) => built.add('GET', path, handler),
      new Router(),
    );
    const log = (line: string) => access.push(line);
    const servers = await Promise.all([
      listen(table(() => Promise.reject(new Error('down'))), {
        log, report: (line) => reported.push(line),
      }),
      listen(table(async () => ({ status: 200, body: {} })), { log }),
      listen(table(async () => ({ status: 200, body: {} })), {
        log: (line) => csrf.push(line), csrf: () => false,
      }),
    ]);
    await Promise.all(servers.flatMap(({ port }) => targets.map((path) => rawStatus(port, path))));
    expect(reported).toHaveLength(3);
    expect(access).toHaveLength(3);
    expect(csrf).toHaveLength(3);
    const shown = sharingPaths.publicCalendar.replace(':token', '[redacted]');
    [...reported, ...access, ...csrf].forEach((line) => {
      expect(line).not.toContain(token);
      expect(line).toContain(shown);
    });
  });

  it('002/T-146 AC-032.2 redacts contract tokens even on an unregistered route', () => {
    const router = new Router();
    const contracts = [
      groupPaths.exportDownload, sharingPaths.publicProtocol, sharingPaths.publicCalendar,
    ];
    contracts.forEach((pattern) => {
      expect(router.loggable(pattern.replace(':token', 'private-value'))).toBe(pattern);
      expect(router.loggable(pattern.replace(':token', 'private-value/extra'))).toBe(pattern);
    });
  });

  it('002/AC-032.2 keeps a decoded newline out of the access line', async () => {
    const logged: string[] = [];
    const { port } = await listen(new Router(), { log: (line) => logged.push(line) });
    expect(await rawStatus(port, '/ok%0Aforged-line')).toBe(404);
    expect(logged).toHaveLength(1);
    expect(logged[0]).not.toContain('\n');
    expect(logged[0]).toContain('/ok');
  });

  it('002/AC-032.2 answers and logs a request target that is not a valid URL', async () => {
    const lines: string[] = [];
    const { port } = await listen(new Router(), { report: (line) => { lines.push(line); } });
    expect(await rawStatus(port, '//')).toBe(500);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(' GET (invalid target) TypeError code=ERR_INVALID_URL');
  });

  it('pins HTTPS, echoes a valid correlation id, and logs it (XNU-42)', async () => {
    const lines: string[] = [];
    const { base } = await listen(
      new Router().add('GET', '/ok', () => Promise.resolve({ status: 200, body: { ok: true } })),
      { log: (line) => lines.push(line) },
    );
    const fresh = await fetch(`${base}/ok`);
    expect(fresh.headers.get('strict-transport-security')).toBe('max-age=63072000; includeSubDomains');
    const generated = fresh.headers.get('x-correlation-id')!;
    expect(generated).toMatch(/^[\w-]{36}$/u);

    const echoed = await fetch(`${base}/ok`, { headers: { 'x-correlation-id': 'caller-chain-01' } });
    expect(echoed.headers.get('x-correlation-id')).toBe('caller-chain-01');

    // A forged or malformed inbound id never reaches the log; a fresh one takes its place.
    const hostile = await fetch(`${base}/ok`, { headers: { 'x-correlation-id': 'forged id with spaces' } });
    expect(hostile.headers.get('x-correlation-id')).toMatch(/^[\w-]{36}$/u);

    const preflight = await fetch(`${base}/ok`, { method: 'OPTIONS' });
    expect(preflight.headers.get('x-correlation-id')).toMatch(/^[\w-]{36}$/u);

    expect(lines[0]).toBe(`${generated} GET /ok 200`);
    expect(lines[1]).toBe('caller-chain-01 GET /ok 200');

    const exported = await fetch(`${base}/v1/app/group/export/secret-download-token`);
    expect(exported.status).toBe(404);
    expect(lines.some((line) => line.includes('secret-download-token'))).toBe(false);
    expect(lines.some((line) => line.includes('/v1/app/group/export/:token'))).toBe(true);
  });

  it('refuses a cookie route that carries the renewal credential without the CSRF marker (XNU-42)', async () => {
    const { base } = await listen(new Router()
      .add('POST', '/v1/app/auth/renew', () => Promise.resolve({ status: 200, body: { ok: true } })));
    const post = (headers: Record<string, string>) => fetch(`${base}/v1/app/auth/renew`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: '{}',
    });
    const bare = await post({ cookie: '__Host-xn_renew=refresh-1' });
    expect(bare.status).toBe(403);
    expect(await bare.json()).toEqual({ code: 'csrf_mismatch', fields: [] });
    expect(bare.headers.get('x-correlation-id')).toMatch(/^[\w-]{36}$/u);

    const matched = await post({
      cookie: '__Host-xn_renew=refresh-1; __Host-xn_csrf=marker-1',
      'x-csrf-token': 'marker-1',
    });
    expect(matched.status).toBe(200);
  });

  it('allows only a listed origin, also in the preflight', async () => {
    const { base } = await listen(
      new Router().add('GET', '/ok', async () => ({ status: 200, body: {} })),
      { allowedOrigins: ['https://app.test'] },
    );
    const origins = async (method: string, origin: string) => {
      const answer = await fetch(`${base}/ok`, { method, headers: { origin } });
      expect(answer.headers.get('vary')).toBe('origin');
      return [answer.status, answer.headers.get('access-control-allow-origin')];
    };
    expect(await origins('GET', 'https://app.test')).toEqual([200, 'https://app.test']);
    expect(await origins('OPTIONS', 'https://app.test')).toEqual([204, 'https://app.test']);
    expect(await origins('GET', 'https://other.test')).toEqual([200, null]);
    expect(await origins('OPTIONS', 'https://other.test')).toEqual([204, null]);
  });

  it('keeps each cookie apart, sends a file as it is, and no body with 204 or HEAD', async () => {
    const file = Buffer.from([0, 255, 10, 13]);
    const { base } = await listen(new Router()
      .add('GET', '/cookies', async () => ({
        status: 200, body: {}, headers: { 'set-cookie': ['a=1; Path=/', 'b=2; Expires=Wed, 21 Oct 2026 07:28:00 GMT'] },
      }))
      .add('GET', '/file', async () => ({
        status: 200, body: file, headers: { 'content-type': 'application/pdf' },
      }))
      .add('GET', '/none', async () => ({ status: 204, body: { ignored: true } })));
    expect((await fetch(`${base}/cookies`)).headers.getSetCookie())
      .toEqual(['a=1; Path=/', 'b=2; Expires=Wed, 21 Oct 2026 07:28:00 GMT']);
    const download = await fetch(`${base}/file`);
    expect(download.headers.get('content-type')).toBe('application/pdf');
    expect(Buffer.from(await download.arrayBuffer())).toEqual(file);
    const none = await fetch(`${base}/none`);
    expect([none.status, await none.text()]).toEqual([204, '']);
    const head = await fetch(`${base}/file`, { method: 'HEAD' });
    expect([head.status, await head.text()]).toEqual([405, '']);
  });

  it('refuses a body that is not JSON or passes its limit, in one piece or in parts', async () => {
    const seen: unknown[] = [];
    const take: Handler = async ({ body }) => {
      seen.push(body);
      return { status: 200, body: {} };
    };
    const { base } = await listen(new Router()
      .add('POST', '/small', take)
      .add('POST', '/v1/app/exams', take));
    const post = async (path: string, body: BodyInit) => {
      const answer = await fetch(`${base}${path}`, { method: 'POST', body });
      const { code } = await answer.json() as { code?: string };
      return [answer.status, code];
    };
    const mebibyte = 1024 * 1024;
    const text = (size: number) => `"${'x'.repeat(size - 2)}"`;
    const parts = (count: number) => new ReadableStream<Uint8Array>({
      start(controller) {
        Array.from({ length: count }).forEach(() => controller.enqueue(new Uint8Array(65_536)));
        controller.close();
      },
    });
    expect(await post('/small', '{a:1}')).toEqual([400, 'validation_failed']);
    expect(await post('/small', '  \n')).toEqual([200, undefined]);
    expect(await post('/small', text(mebibyte))).toEqual([200, undefined]);
    expect(await post('/small', text(mebibyte + 1))).toEqual([413, 'payload_too_large']);
    expect(await post('/small', parts(17))).toEqual([413, 'payload_too_large']);
    expect(await post('/v1/app/exams', text(8 * mebibyte))).toEqual([200, undefined]);
    expect(await post('/v1/app/exams', text(8 * mebibyte + 1))).toEqual([413, 'payload_too_large']);
    expect(seen).toHaveLength(3);
    expect(seen[0]).toBeUndefined();
  });
});
