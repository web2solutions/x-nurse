import { bindBoard, type BoardRoot, type KeySource } from './attach';
import { escapeHtml } from './render';
import type { Catalog } from './types';

export const appRootId = 'app';

type Host = {
  document?: {
    getElementById(id: string): BoardRoot | null;
  } & Partial<KeySource>;
};

function isCatalog(value: unknown): value is Catalog {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const record = value as { readAt?: unknown; entities?: unknown; errors?: unknown };
  return typeof record.readAt === 'string'
    && Array.isArray(record.entities)
    && Array.isArray(record.errors);
}

export async function loadCatalog(fetchImpl: typeof fetch = globalThis.fetch): Promise<Catalog> {
  const response = await fetchImpl('/entities.json', { cache: 'no-store' });
  const body: unknown = await response.json();
  if (!isCatalog(body)) {
    throw new Error('catálogo inválido');
  }
  return body;
}

export function boot(load: () => Promise<Catalog> = () => loadCatalog()): void {
  const host = globalThis as Host;
  const root = host.document?.getElementById(appRootId);
  if (!root) {
    return;
  }
  const view = root;
  view.innerHTML = '<p data-status="loading">Lendo schemas…</p>';
  load().then((catalog) => {
    const page = host.document;
    bindBoard(root, catalog, page?.addEventListener ? page as KeySource : undefined);
  }, (error: unknown) => {
    const message = error instanceof Error ? error.message : 'falha ao ler schemas';
    view.innerHTML = `<p data-status="failed">${escapeHtml(message)}</p>`;
  });
}

boot();
