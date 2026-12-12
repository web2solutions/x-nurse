import { describe, expect, it } from 'bun:test';

type ClickEvent = {
  target: {
    closest?(selector: string): { getAttribute(name: string): string | null } | null;
  } | null;
};

describe('client boot', () => {
  it('mounts the shell on the app root', async () => {
    const root = { innerHTML: '' };
    const host = globalThis as unknown as {
      document?: { getElementById(id: string): { innerHTML: string } | null };
      location?: { pathname: string; href?: string };
      fetch?: () => Promise<never>;
    };
    host.document = { getElementById: () => root };
    host.location = { pathname: '/home' };
    await import('./main');
    expect(root.innerHTML).toContain('data-screen="/sign-in"');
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
    hear?.({
      target: {
        closest: (selector: string) => {
          if (selector === 'form') {
            return {
              getAttribute: () => null,
              querySelectorAll: () => ({
                forEach(fn: (node: {
                  getAttribute(name: string): string | null;
                  value?: string;
                }) => void) {
                  fn({ getAttribute: () => 'email', value: 'a@b.co' });
                  fn({ getAttribute: () => null, value: '' });
                },
              }),
            };
          }
          return { getAttribute: () => 'locale' };
        },
      },
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(clickRoot.innerHTML).toContain('Entrar');
    host.document = { getElementById: () => null };
    boot();
    const remoteRoot = {
      innerHTML: '',
      addEventListener(
        type: string,
        listener: (event: ClickEvent) => void,
      ) {
        expect(type).toBe('click');
        clicks.push(listener);
      },
    };
    host.document = { getElementById: () => remoteRoot };
    host.location = { pathname: '/home', href: 'http://127.0.0.1:5173/' };
    host.fetch = () => Promise.reject(new Error('down'));
    boot();
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(remoteRoot.innerHTML).toContain('data-screen="/sign-in"');
    delete host.fetch;
    host.location = { pathname: '/home' };
  });

  it('paints the server view and posts each click', async () => {
    const clicks: ((event: ClickEvent) => void)[] = [];
    const root = {
      innerHTML: '',
      addEventListener(
        type: string,
        listener: (event: ClickEvent) => void,
      ) {
        expect(type).toBe('click');
        clicks.push(listener);
      },
    };
    const seen: string[] = [];
    const { attachRemote } = await import('./main');
    await attachRemote(root, (path, init) => {
      seen.push(path);
      if (init) {
        return Promise.resolve({
          json: () => Promise.resolve({ html: '<p>posted</p>' }),
        });
      }
      return Promise.resolve({
        json: () => Promise.resolve({ html: '<p>from-server</p>' }),
      });
    });
    expect(root.innerHTML).toContain('from-server');
    const hear = clicks[0];
    hear?.({ target: null });
    hear?.({ target: { closest: () => ({ getAttribute: () => 'sign-in' }) } });
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(seen).toContain('/v1/app/act');
    expect(root.innerHTML).toContain('posted');
    await expect(attachRemote(root, () => Promise.resolve({
      json: () => Promise.resolve({}),
    }))).rejects.toThrow('empty view');
  });
});
