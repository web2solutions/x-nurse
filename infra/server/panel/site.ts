import type { CacheView, PagesView } from './views.ts';

const numberOf = (text: string, name: string): number => (
  Number(new RegExp(`^${name}:(\\d+)`, 'mu').exec(text)?.[1] ?? 0));

/** The cache of the public reads (039/FR-006), from the `INFO` of Redis. */
export function cacheView(info: string): CacheView | null {
  if (!info.includes('redis_version:')) {
    return null;
  }
  const hits = numberOf(info, 'keyspace_hits');
  const misses = numberOf(info, 'keyspace_misses');
  return {
    usedBytes: numberOf(info, 'used_memory'),
    mostBytes: numberOf(info, 'maxmemory'),
    entries: Number(/^db0:keys=(\d+)/mu.exec(info)?.[1] ?? 0),
    hitPercent: hits + misses === 0 ? null : (hits / (hits + misses)) * 100,
    dropped: numberOf(info, 'evicted_keys'),
    lookups: hits + misses,
    lookupsPerSecond: null,
  };
}

/** The generated pages (039/FR-001), from the file that the site writes. */
export function pagesView(text: string): PagesView | null {
  try {
    const state = JSON.parse(text) as {
      complete?: unknown; pages?: unknown; running?: { done?: unknown; total?: unknown } | null;
      last?: { finishedAt?: unknown } | null; failures?: { path?: unknown; reason?: unknown }[];
    };
    const ended = Date.parse(String(state.last?.finishedAt ?? ''));
    return {
      complete: state.complete === true,
      count: Number(state.pages) || 0,
      running: state.running
        ? { done: Number(state.running.done) || 0, total: Number(state.running.total) || 0 } : null,
      endedAt: Number.isNaN(ended) ? null : ended,
      failures: (state.failures ?? []).map(({ path, reason }) => ({
        path: String(path), reason: String(reason),
      })),
    };
  } catch {
    // A version from before the pages has no such file.
    return null;
  }
}
