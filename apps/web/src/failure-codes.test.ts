import { describe, expect, it } from 'bun:test';
import FailureCodes from './failure-codes';

describe('FailureCodes (038/AC-015.1)', () => {
  it('keeps the code of a failure of the server, and of nothing else', async () => {
    const codes = new FailureCodes();
    let calls = 0;
    const stop = codes.subscribe(() => { calls += 1; });
    const ask = (status: number, code?: string) => codes.watch(async () => (
      new Response('{}', { status, headers: code ? { 'x-request-code': code } : {} })))('/x');
    expect((await ask(200, 'abcdef0123')).status).toBe(200);
    await ask(404, 'abcdef0123');
    await ask(500);
    await ask(500, '<b>no code</b>');
    expect(codes.last()).toBeNull();
    await ask(503, 'abcdef0123');
    expect(codes.last()).toBe('abcdef0123');
    codes.dismiss();
    expect([codes.last(), calls]).toEqual([null, 2]);
    stop();
    await ask(500, 'abcdef0123');
    expect(calls).toBe(2);
    await expect(codes.watch(async () => { throw new Error('offline'); })('/x')).rejects.toThrow('offline');
  });
});
