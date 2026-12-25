import { request as rawRequest, type Server } from 'node:http';
import { describe, expect, it } from 'bun:test';
import { groupPaths, sharingPaths } from '@x-nurse/contracts';
import ApiServer from './api-server';
import ClientAddress from './client-address';
import Router from './router';

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

describe('api server failures', () => {
  it('answers 500 when a handler throws, and drops the socket when headers were already sent', async () => {
    const router = new Router()
      .add('GET', '/boom', () => Promise.reject(new Error('handler failed')))
      .add('GET', '/late', async () => ({ status: 200, body: { value: 1n } }));
    const server = new ApiServer(router, []).create();
    const base = await listen(server);
    try {
      const boom = await fetch(`${base}/boom`);
      expect(boom.status).toBe(500);
      expect(await boom.json()).toEqual({ code: 'internal', fields: [] });
      await expect(fetch(`${base}/late`).then((answer) => answer.text())).rejects.toThrow();
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
    }
  });

  it('reports an unexpected error with its request, and passes on the declared address', async () => {
    const lines: string[] = [];
    const router = new Router()
      .add('GET', '/boom', () => Promise.reject(new Error('0.5 mg Creatina')))
      .add('GET', '/who', (request) => Promise.resolve({
        status: 200, body: { address: request.remoteAddress },
      }));
    const server = new ApiServer(router, [], undefined, {
      address: new ClientAddress('x-client'), report: (line) => lines.push(line),
    }).create();
    const base = await listen(server);
    try {
      await fetch(`${base}/boom?dose=5`, { headers: { 'x-correlation-id': 'caller-chain-02' } });
      expect(lines).toHaveLength(1);
      expect(lines[0]).toStartWith('request failed caller-chain-02 GET /boom Error code=none at ');
      expect(lines[0]).not.toContain('Creatina');
      expect(lines[0]).not.toContain('dose=5');
      const who = await fetch(`${base}/who`, { headers: { 'x-client': '203.0.113.9' } });
      expect(await who.json()).toEqual({ address: '203.0.113.9' });
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
    }
  });

  it('002/AC-032.2 keeps a path token out of the failure line and the access line', async () => {
    const paths = [
      groupPaths.exportDownload, sharingPaths.publicProtocol, sharingPaths.publicCalendar,
    ];
    const reported: string[] = [];
    const logged: string[] = [];
    const router = paths.reduce((built, path) => built
      .add('GET', path, () => Promise.reject(new Error('database unavailable')))
      .add('DELETE', path, async () => ({ status: 200, body: {} })), new Router());
    const server = new ApiServer(router, [], (line) => logged.push(line), {
      report: (line) => reported.push(line),
    }).create();
    const base = await listen(server);
    try {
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
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
    }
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
    const failing = new ApiServer(
      routes.reduce(
        (built, path) => built.add('GET', path, () => Promise.reject(new Error('down'))),
        new Router(),
      ),
      [],
      (line) => access.push(line),
      { report: (line) => reported.push(line) },
    ).create();
    const succeeding = new ApiServer(
      routes.reduce(
        (built, path) => built.add('GET', path, async () => ({ status: 200, body: {} })),
        new Router(),
      ),
      [],
      (line) => access.push(line),
    ).create();
    const refused = new ApiServer(
      new Router().add('GET', sharingPaths.publicCalendar, async () => ({ status: 200, body: {} })),
      [],
      (line) => csrf.push(line),
      { csrf: () => false },
    ).create();
    const call = (server: Server, path: string) => new Promise<void>((resolve, reject) => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      const request = rawRequest({
        host: '127.0.0.1', port, path, timeout: 5000,
      }, (response) => {
        response.resume();
        resolve();
      });
      request.on('timeout', () => request.destroy(new Error('no answer')));
      request.on('error', reject);
      request.end();
    });
    await listen(failing);
    await listen(succeeding);
    await listen(refused);
    try {
      await Promise.all(targets.map((path) => call(failing, path)));
      await Promise.all(targets.map((path) => call(succeeding, path)));
      await Promise.all(targets.map((path) => call(refused, path)));
      expect(reported).toHaveLength(3);
      expect(access).toHaveLength(3);
      expect(csrf).toHaveLength(3);
      expect([...reported, ...access, ...csrf].join('\n')).not.toContain(token);
      const shown = sharingPaths.publicCalendar.replace(':token', '[redacted]');
      [...reported, ...access, ...csrf].forEach((line) => {
        expect(line).toContain(shown);
      });
    } finally {
      failing.closeAllConnections();
      succeeding.closeAllConnections();
      refused.closeAllConnections();
      await Promise.all([failing, succeeding, refused].map((server) => (
        new Promise((resolve) => { server.close(resolve); })
      )));
    }
  });

  it('002/T-146 AC-032.2 redacts contract tokens even on an unregistered route', async () => {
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
    const server = new ApiServer(
      new Router().add('GET', '/ok', async () => ({ status: 200, body: {} })),
      [],
      (line) => logged.push(line),
    ).create();
    await listen(server);
    try {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      await new Promise<void>((resolve, reject) => {
        const request = rawRequest({
          host: '127.0.0.1', port, path: '/ok%0Aforged-line', timeout: 5000,
        }, (response) => {
          response.resume();
          resolve();
        });
        request.on('timeout', () => request.destroy(new Error('no answer')));
        request.on('error', reject);
        request.end();
      });
      expect(logged).toHaveLength(1);
      expect(logged[0]).not.toContain('\n');
      expect(logged[0]).not.toContain('forged-line\n');
      expect(logged[0]).toContain('/ok');
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
    }
  });

  it('002/AC-032.2 answers and logs a request target that is not a valid URL', async () => {
    const lines: string[] = [];
    const server = new ApiServer(new Router(), [], undefined, {
      report: (line) => { lines.push(line); },
    }).create();
    const { port } = new URL(await listen(server));
    try {
      const status = await new Promise((resolve, reject) => {
        const call = rawRequest({
          host: '127.0.0.1', port, path: '//', timeout: 5000,
        }, (response) => {
          response.resume();
          resolve(response.statusCode);
        });
        call.on('timeout', () => call.destroy(new Error('no answer')));
        call.on('error', reject);
        call.end();
      });
      expect(status).toBe(500);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain(' GET (invalid target) TypeError code=ERR_INVALID_URL');
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => { server.close(resolve); });
    }
  });

  it('outlives the client keep-alive window so an idle socket never closes first', () => {
    const server = new ApiServer(new Router(), []).create();
    expect(server.keepAliveTimeout).toBe(75_000);
    expect(server.headersTimeout).toBeGreaterThan(server.keepAliveTimeout);
  });

  it('pins HTTPS, echoes a valid correlation id, and logs it (XNU-42)', async () => {
    const lines: string[] = [];
    const router = new Router().add('GET', '/ok', () => Promise.resolve({ status: 200, body: { ok: true } }));
    const server = new ApiServer(router, [], (line) => lines.push(line)).create();
    const base = await listen(server);
    try {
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
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
    }
  });

  it('refuses a cookie route that carries the renewal credential without the CSRF marker (XNU-42)', async () => {
    const router = new Router()
      .add('POST', '/v1/app/auth/renew', () => Promise.resolve({ status: 200, body: { ok: true } }));
    const server = new ApiServer(router, []).create();
    const base = await listen(server);
    const post = (headers: Record<string, string>) => fetch(`${base}/v1/app/auth/renew`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: '{}',
    });
    try {
      const bare = await post({ cookie: '__Host-xn_renew=refresh-1' });
      expect(bare.status).toBe(403);
      expect(await bare.json()).toEqual({ code: 'csrf_mismatch', fields: [] });
      expect(bare.headers.get('x-correlation-id')).toMatch(/^[\w-]{36}$/u);

      const matched = await post({
        cookie: '__Host-xn_renew=refresh-1; __Host-xn_csrf=marker-1',
        'x-csrf-token': 'marker-1',
      });
      expect(matched.status).toBe(200);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
    }
  });
});
