import {
  createDecipheriv, createECDH, hkdfSync, randomBytes,
} from 'node:crypto';
import { readFileSync } from 'node:fs';
import https from 'node:https';
import { ports } from './origins';
import ensurePushTls from './push-tls.mjs';

export type PushPost = { url: string; body: Buffer };

/**
 * A real HTTPS push endpoint in this process, with the certificate the API trusts
 * (playwright.config.ts). An address with `/gone` answers 410, as a push service does.
 */
export async function startPushStub(): Promise<{ posts: PushPost[]; stop: () => Promise<void> }> {
  const tls = ensurePushTls(new URL('..', import.meta.url).pathname);
  const posts: PushPost[] = [];
  const stub = https.createServer(
    { key: readFileSync(tls.key), cert: readFileSync(tls.cert) },
    (incoming, response) => {
      const chunks: Buffer[] = [];
      incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
      incoming.on('end', () => {
        const url = incoming.url ?? '';
        posts.push({ url, body: Buffer.concat(chunks) });
        response.writeHead(url.includes('/gone') ? 410 : 201);
        response.end();
      });
    },
  );
  await new Promise<void>((resolve) => {
    stub.listen(ports.pushStub, '127.0.0.1', resolve);
  });
  return {
    posts,
    stop: () => new Promise<void>((resolve) => {
      stub.close(() => resolve());
    }),
  };
}

export const pushOrigin = `https://127.0.0.1:${ports.pushStub}`;

/**
 * A subscription with real P-256 keys, as a browser makes it. `read` opens a message as that
 * browser would (RFC 8188 and RFC 8291), so a test can see what the device shows.
 */
export function pushSubscription() {
  const browser = createECDH('prime256v1');
  const publicKey = browser.generateKeys();
  const auth = randomBytes(16);
  const derive = (key: Buffer, salt: Buffer, info: Buffer, length: number) => (
    Buffer.from(hkdfSync('sha256', key, salt, info, length))
  );
  return {
    keys: { p256dh: publicKey.toString('base64url'), auth: auth.toString('base64url') },
    read(body: Buffer): Record<string, unknown> {
      const salt = body.subarray(0, 16);
      const server = body.subarray(21, 21 + body[20]!);
      const sealed = body.subarray(21 + server.length);
      const info = Buffer.concat([Buffer.from('WebPush: info\0'), publicKey, server]);
      const secret = derive(browser.computeSecret(server), auth, info, 32);
      const key = derive(secret, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
      const nonce = derive(secret, salt, Buffer.from('Content-Encoding: nonce\0'), 12);
      const decipher = createDecipheriv('aes-128-gcm', key, nonce);
      decipher.setAuthTag(sealed.subarray(-16));
      const padded = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
      const text = padded.subarray(0, padded.lastIndexOf(2)).toString();
      return JSON.parse(text) as Record<string, unknown>;
    },
  };
}
