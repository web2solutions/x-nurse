import { mkdtempSync } from 'node:fs';
import { createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import redisInfo from '../../../infra/server/panel/redis-info.ts';

/** A socket that answers in the parts that the test gives. */
async function answering(speak: (socket: Socket) => void): Promise<string> {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'xn-redis-')), 'redis.sock');
  const server = createServer((socket) => {
    socket.on('error', () => {});
    socket.once('data', (asked) => {
      expect(asked.toString()).toBe('INFO\r\n');
      speak(socket);
    });
  });
  await new Promise<void>((resolve) => { server.listen(file, resolve); });
  try {
    return await redisInfo(file, 200);
  } finally {
    server.close();
  }
}

describe('the numbers of Redis (040/FR-001)', () => {
  const text = '# Server\r\nredis_version:7.0.15\r\nname:ação\r\n';
  const whole = Buffer.from(`$${Buffer.byteLength(text)}\r\n${text}\r\n`);

  it('reads the answer, also in parts that cut a line or a letter', async () => {
    expect(await answering((socket) => socket.write(whole))).toBe(text);
    const cut = whole.indexOf('ç') + 1;
    expect(await answering((socket) => {
      socket.write(whole.subarray(0, 2));
      setTimeout(() => socket.write(whole.subarray(2, cut)), 10);
      setTimeout(() => socket.write(whole.subarray(cut)), 20);
    })).toBe(text);
  });

  it('gives nothing for a refusal, a silence, an early end, an endless answer, or no Redis', async () => {
    expect(await answering((socket) => socket.write('-NOAUTH Authentication required.\r\n'))).toBe('');
    expect(await answering(() => {})).toBe('');
    expect(await answering((socket) => socket.end(whole.subarray(0, 20)))).toBe('');
    expect(await answering((socket) => socket.write(`$99999999\r\n${'x'.repeat(70_000)}`))).toBe('');
    expect(await redisInfo('/nonexistent/redis.sock')).toBe('');
  });
});
