import { describe, expect, it } from 'bun:test';
import PoolerClient from './pooler-client';

describe('pooler client', () => {
  it('queues a query without a statement name', async () => {
    const client = new PoolerClient({
      host: '127.0.0.1', port: 1, database: 'x', user: 'x', connectionTimeoutMillis: 50,
    });
    const named = client.query({ text: 'select 1', name: 'pinned', values: [1] });
    const plain = client.query('select 1');
    const queued = (client as unknown as { queryQueue: { name?: string }[] }).queryQueue;
    expect(queued[0]?.name).toBeUndefined();
    expect(queued).toHaveLength(2);
    await Promise.race([
      client.end().then(() => Promise.allSettled([named, plain])),
      new Promise((resolve) => { setTimeout(resolve, 200); }),
    ]);
  });
});
