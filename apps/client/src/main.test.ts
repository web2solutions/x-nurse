import { describe, expect, it } from 'vitest';

describe('client boot', () => {
  it('mounts the shell on the app root', async () => {
    const root = { innerHTML: '' };
    const host = globalThis as {
      document?: { getElementById(id: string): { innerHTML: string } | null };
      location?: { pathname: string };
    };
    host.document = { getElementById: () => root };
    host.location = { pathname: '/home' };
    await import('./main');
    expect(root.innerHTML).toContain('data-screen="/home"');
    const { boot } = await import('./main');
    host.document = { getElementById: () => null };
    boot();
  });
});
