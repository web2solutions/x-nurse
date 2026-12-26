import { describe, expect, it } from 'bun:test';
import Router from './router';

describe('Router', () => {
  it('prefers a route that serves the method over a more literal path (033/FR-009)', async () => {
    const router = new Router()
      .add('GET', '/v1/professional/people/:id/:section', async () => ({ status: 200, body: { via: 'get' } }))
      .add('PUT', '/v1/professional/people/:id/diary', async () => ({ status: 201, body: { via: 'put' } }));

    const read = await router.handle({
      method: 'GET',
      path: '/v1/professional/people/g1/diary',
      query: new URLSearchParams(),
      headers: {},
      body: null,
    });
    expect(read.status).toBe(200);
    expect(read.body).toEqual({ via: 'get' });

    const write = await router.handle({
      method: 'PUT',
      path: '/v1/professional/people/g1/diary',
      query: new URLSearchParams(),
      headers: {},
      body: null,
    });
    expect(write.status).toBe(201);
    expect(write.body).toEqual({ via: 'put' });
  });
});