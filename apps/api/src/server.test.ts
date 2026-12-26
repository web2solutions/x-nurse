import { connect, type Socket } from 'node:net';
import { describe, expect, it } from 'bun:test';
import { ClaudeMealReader, WorkersAiMealReader } from '@x-nurse/adapters';
import ApiServer from './api-server';
import Router from './router';
import type Server from './server';
import type { Address } from './server';

const local = { host: '127.0.0.1', port: 0 };

/** One raw connection that keeps itself open, as a browser or nginx does. */
function keepAlive(address: Address, path: string): { socket: Socket; answer: Promise<string> } {
  const socket = connect(address.port, address.host);
  const answer = new Promise<string>((resolve, reject) => {
    socket.once('data', (data) => resolve(data.toString()));
    socket.once('error', reject);
    socket.once('close', () => reject(new Error('closed without an answer')));
  });
  socket.write(`GET ${path} HTTP/1.1\r\nHost: api\r\n\r\n`);
  return { socket, answer };
}

/** A route that answers only when the test lets it. */
class HeldRoute {
  readonly entered: Promise<void>;

  readonly #entered: () => void;

  readonly #released: Promise<void>;

  readonly release: () => void;

  constructor() {
    const entered = Promise.withResolvers<void>();
    const released = Promise.withResolvers<void>();
    this.entered = entered.promise;
    this.#entered = entered.resolve;
    this.#released = released.promise;
    this.release = released.resolve;
  }

  routes() {
    return [{
      method: 'GET',
      path: '/held',
      handler: async () => {
        this.#entered();
        await this.#released;
        return { status: 200, body: { held: true } };
      },
    }];
  }
}

describe('Server port over node:http (035/FR-016, T-031)', () => {
  it('serves the routes it receives and tells the port it took', async () => {
    const server: Server = new ApiServer(new Router(), []).register([
      { method: 'GET', path: '/one', handler: async () => ({ status: 200, body: { one: 1 } }) },
      { method: 'POST', path: '/one', handler: async () => ({ status: 201, body: {} }) },
    ]);
    const address = await server.start(local);
    try {
      expect(address.port).toBeGreaterThan(0);
      const base = `http://127.0.0.1:${address.port}`;
      expect(await (await fetch(`${base}/one`)).json()).toEqual({ one: 1 });
      expect((await fetch(`${base}/one`, { method: 'POST' })).status).toBe(201);
    } finally {
      await server.stop();
    }
  });

  it('refuses a second handler for the same method and path', () => {
    const route = {
      method: 'GET', path: '/one', handler: async () => ({ status: 200, body: {} }),
    };
    const server = new ApiServer(new Router(), []).register([route]);
    expect(() => server.register([route])).toThrow('GET /one is already registered');
    expect(() => server.register([{ ...route, method: 'PUT' }])).not.toThrow();
  });

  it('finishes the open request and does not wait for the idle client (AC-016.4)', async () => {
    const held = new HeldRoute();
    const server = new ApiServer(new Router(), []).register(held.routes());
    const address = await server.start(local);
    const { socket, answer } = keepAlive(address, '/held');
    await held.entered;
    const began = performance.now();
    const stopped = server.stop();
    held.release();
    expect(await answer).toContain('200 OK');
    await stopped;
    // The keep-alive window is 75 s; the client never closes its side.
    expect(performance.now() - began).toBeLessThan(3_000);
    socket.destroy();
  });

  it('waits longer than the longest valid request (XNU-435)', () => {
    // A meal photo tries both readers in sequence; 5 s are left for the database and the answer.
    const longest = ClaudeMealReader.timeoutMs + WorkersAiMealReader.timeoutMs;
    expect(ApiServer.stopLimitMs).toBeGreaterThanOrEqual(longest + 5_000);
    // PM2 kills after 50 s (035 plan 2.12).
    expect(ApiServer.stopLimitMs).toBeLessThan(50_000);
  });

  it('cuts a request that passes the limit of the stop', async () => {
    const held = new HeldRoute();
    const server = new ApiServer(new Router(), [], undefined, { stopLimitMs: 100 })
      .register(held.routes());
    const address = await server.start(local);
    const { answer } = keepAlive(address, '/held');
    const cut = answer.catch((error: Error) => error.message);
    await held.entered;
    await server.stop();
    expect(await cut).not.toContain('200 OK');
    held.release();
  });

  it('reports a port already in use, and a stop without a start does nothing', async () => {
    const first = new ApiServer(new Router(), []);
    const { port } = await first.start(local);
    const second = new ApiServer(new Router(), []);
    try {
      await expect(second.start({ ...local, port })).rejects.toThrow();
      await second.stop();
      await new ApiServer(new Router(), []).stop();
    } finally {
      await first.stop();
    }
  });
});
