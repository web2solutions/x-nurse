import { describe, expect, it } from 'vitest';

describe('backoffice boot', () => {
  it('mounts the shell and returns when the page has no root', async () => {
    const root = { innerHTML: '' };
    const host = globalThis as {
      document?: { getElementById(id: string): { innerHTML: string } | null };
    };
    host.document = { getElementById: () => root };
    await import('./main');
    expect(root.innerHTML).toContain('data-screen="sign-in"');
    const { boot } = await import('./main');
    delete host.document;
    boot();
    host.document = { getElementById: () => null };
    boot();
  });
});
