import { describe, expect, it } from 'bun:test';

type ClickEvent = {
  target: {
    closest?(selector: string): { getAttribute(name: string): string | null } | null;
  } | null;
};

describe('backoffice boot', () => {
  it('mounts the shell and returns when the page has no root', async () => {
    const root = { innerHTML: '' };
    const host = globalThis as {
      document?: { getElementById(id: string): { innerHTML: string } | null };
    };
    host.document = { getElementById: () => root };
    await import('./main');
    expect(root.innerHTML).toContain('data-screen="sign-in"');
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
    hear?.({ target: { closest: () => null } });
    hear?.({ target: { closest: () => ({ getAttribute: () => 'sign-in' }) } });
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(clickRoot.innerHTML).toContain('data-screen="home"');
    delete host.document;
    boot();
    host.document = { getElementById: () => null };
    boot();
  });
});
