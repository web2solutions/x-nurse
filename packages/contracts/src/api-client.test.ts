import { describe, expect, it } from 'vitest';
import ApiClient, { type FetchLike } from './api-client';

function answering(status: number, body: unknown, seen: string[] = []): FetchLike {
  return async (input) => {
    seen.push(input);
    return new Response(JSON.stringify(body), { status });
  };
}

describe('api client', () => {
  it('reads the health answer from the API base url', async () => {
    const seen: string[] = [];
    const body = { status: 'ok', database: 'ok', migration: '20261206100000-x.cjs' };
    const client = new ApiClient('http://api.test/', answering(200, body, seen));
    await expect(client.health()).resolves.toEqual(body);
    expect(seen).toEqual(['http://api.test/v1/health']);
  });

  it('returns the degraded answer when the database is unavailable', async () => {
    const body = { status: 'degraded', database: 'unavailable', migration: null };
    await expect(new ApiClient('', answering(503, body)).health()).resolves.toEqual(body);
  });

  it('fails on any other error status or a body outside the contract', async () => {
    await expect(new ApiClient('', answering(500, {})).health())
      .rejects.toThrow('HTTP 500');
    await expect(new ApiClient('', answering(200, { status: 'fine' })).health())
      .rejects.toThrow();
  });
});
