import type { Server } from 'node:http';
import { describe, expect, it } from 'bun:test';
import ApiServer from './api-server';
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

  it('outlives the client keep-alive window so an idle socket never closes first', () => {
    const server = new ApiServer(new Router(), []).create();
    expect(server.keepAliveTimeout).toBe(75_000);
    expect(server.headersTimeout).toBeGreaterThan(server.keepAliveTimeout);
  });
});
