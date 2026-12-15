import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import type { ActiveDevice } from '@x-nurse/application';
import WebPushSender from './web-push-sender';

// VAPID test pair — only signs test sends, never reaches a real push service here. The same
// local-only pair the e2e config injects; web-push validates the key lengths at construction.
const vapid = {
  subject: 'mailto:e2e@x-nurse.test',
  publicKey: 'BA8HKEBvf_AcK9i_hm3mYc4JJEYinK9aNAfFeDFERd_eZ2LwVkXEMu4xn8XqfFxZ9OveAw3rEX__bD_VMFudgRw',
  privateKey: 'mcbduELAMAH0ksFlfPpqQr8ZBMzNO5byo2DGx0Z3TRc',
};

const device: ActiveDevice = {
  id: '00000000-0000-4000-8000-0000000000d1',
  accountId: '00000000-0000-4000-8000-0000000000a1',
  endpoint: 'https://push.test/sub/1',
  keys: { p256dh: 'p', auth: 'a' },
  platform: 'web',
};

const payload = { title: 'Lembrete', body: 'Há uma dose na janela.' };

describe('WebPushSender (002/FR-011)', () => {
  it('delivers a 2xx answer', async () => {
    const sender = new WebPushSender(vapid, () => Promise.resolve({ statusCode: 201 }));
    await expect(sender.send(device, payload)).resolves.toBe('delivered');
  });

  it('reads a 404 and a 410 as a refused address (decision 0019)', async () => {
    const refused = (statusCode: number) => {
      const sender = new WebPushSender(vapid, () => {
        const error = new Error('gone') as Error & { statusCode: number };
        error.statusCode = statusCode;
        return Promise.reject(error);
      });
      return expect(sender.send(device, payload)).resolves.toBe('invalid');
    };
    await refused(404);
    await refused(410);
  });

  it('throws any other failure so the tick retries the dose instead of burning the device', async () => {
    const sender = new WebPushSender(vapid, () => {
      const error = new Error('push down') as Error & { statusCode: number };
      error.statusCode = 503;
      return Promise.reject(error);
    });
    await expect(sender.send(device, payload)).rejects.toThrow('push down');
    const network = new WebPushSender(vapid, () => Promise.reject(new Error('socket hang up')));
    await expect(network.send(device, payload)).rejects.toThrow('socket hang up');
  });

  it('serializes the generic payload as JSON', async () => {
    let seen = '';
    const sender = new WebPushSender(vapid, (_device, body) => {
      seen = body;
      return Promise.resolve({ statusCode: 201 });
    });
    await sender.send(device, payload);
    expect(JSON.parse(seen)).toEqual(payload);
  });

  it('throws a refused connection of the default send, so the tick retries the dose', async () => {
    // Real P-256 keys: the payload is really encrypted, then the closed port refuses it.
    const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const jwk = pair.publicKey.export({ format: 'jwk' });
    const p256dh = Buffer.concat([
      Buffer.from([4]),
      Buffer.from(jwk.x ?? '', 'base64url'),
      Buffer.from(jwk.y ?? '', 'base64url'),
    ]).toString('base64url');
    const offline: ActiveDevice = {
      ...device,
      endpoint: 'https://127.0.0.1:1/push',
      keys: { p256dh, auth: randomBytes(16).toString('base64url') },
    };
    const sender = new WebPushSender(vapid);
    await expect(sender.send(offline, payload)).rejects.toThrow();
  });
});
