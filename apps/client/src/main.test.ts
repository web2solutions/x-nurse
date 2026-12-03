import { describe, expect, it } from 'vitest';

type ClickEvent = {
  target: {
    closest?(selector: string): { getAttribute(name: string): string | null } | null;
  } | null;
};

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
    const clicks: ((event: ClickEvent) => void)[] = [];
    const clickRoot = {
      innerHTML: '',
      addEventListener(
        type: string,
        listener: (event: ClickEvent) => void,
      ) {
        expect(type).toBe('click');
        clicks.push(listener);
      },
    };
    host.document = { getElementById: () => clickRoot };
    const { boot } = await import('./main');
    boot();
    const hear = clicks[0];
    hear?.({ target: null });
    hear?.({ target: { closest: () => ({ getAttribute: () => 'locale' }) } });
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(clickRoot.innerHTML).toContain('Entrar');
    host.document = { getElementById: () => null };
    boot();
  });
});
