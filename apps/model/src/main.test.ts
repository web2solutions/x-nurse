import { describe, expect, it } from 'bun:test';

import type { Catalog } from './types';

const emptyCatalog: Catalog = { readAt: 't', entities: [], errors: [] };

type Host = {
  document?: {
    getElementById(id: string): { innerHTML: string } | null;
    addEventListener?(type: string, listener: (event: { key?: string }) => void): void;
  };
  innerWidth?: number;
  fetch?: typeof fetch;
};

describe('model boot', () => {
  it('reads the catalog on load and shows a failure without schemas', async () => {
    const host = globalThis as Host;
    delete host.document;
    await import('./main');
    const { boot, loadCatalog } = await import('./main');
    const root = {
      innerHTML: '',
      addEventListener() {
        return undefined;
      },
    };
    host.document = { getElementById: () => root };
    let resolveLoad: (catalog: Catalog) => void = () => undefined;
    const pending = new Promise<Catalog>((resolve) => {
      resolveLoad = resolve;
    });
    boot(() => pending);
    expect(root.innerHTML).toContain('data-status="loading"');
    resolveLoad(emptyCatalog);
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(root.innerHTML).toContain('data-screen="model"');
    delete host.innerWidth;
    boot(() => Promise.resolve(emptyCatalog));
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(root.innerHTML).toContain('data-exclusions');
    const keyTypes: string[] = [];
    host.document = {
      getElementById: () => root,
      addEventListener: (type) => { keyTypes.push(type); },
    };
    boot(() => Promise.resolve(emptyCatalog));
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(keyTypes).toEqual(['keydown']);
    host.innerWidth = 900;
    const calls: (RequestInit | undefined)[] = [];
    host.fetch = (async (_input: unknown, init?: RequestInit) => {
      calls.push(init);
      return { json: async () => emptyCatalog };
    }) as typeof fetch;
    boot();
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(calls[0]?.cache).toBe('no-store');
    expect(root.innerHTML).toContain('data-screen="model"');
    boot(() => Promise.reject(new Error('<b>')));
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(root.innerHTML).toContain('&lt;b&gt;');
    // eslint-disable-next-line prefer-promise-reject-errors
    boot(() => Promise.reject('x'));
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(root.innerHTML).toContain('falha ao ler schemas');
    const invalidFetch = (async () => ({ json: async () => null })) as unknown as typeof fetch;
    const emptyFetch = (async () => ({ json: async () => ({}) })) as unknown as typeof fetch;
    await expect(loadCatalog(invalidFetch)).rejects.toThrow('catálogo inválido');
    await expect(loadCatalog(emptyFetch)).rejects.toThrow('catálogo inválido');
    await expect(loadCatalog()).resolves.toEqual(emptyCatalog);
    delete host.document;
    boot();
  });
});
