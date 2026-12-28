import type {
  BulkResult, CatalogOverview, CatalogPage, CatalogRelease, CatalogRun, CatalogSeed, Finding,
  FindingGroup, FindingsTabs, ConfrontRow, GapRow, JobRow, ListPageResult, RowsTabs, Snapshot,
  SourceRow, StoredRow,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asFamilies(value: unknown): CatalogOverview['families'] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    if (!isRecord(item) || typeof item.name !== 'string' || typeof item.count !== 'number') {
      return [];
    }
    return [{ name: item.name, count: item.count }];
  });
}

function asReleases(value: unknown): CatalogRelease[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    if (!isRecord(item) || typeof item.id !== 'string') {
      return [];
    }
    const seeds = Array.isArray(item.seeds)
      ? item.seeds.filter((seed): seed is string => typeof seed === 'string')
      : [];
    return [{
      id: item.id,
      seeds,
      written: typeof item.written === 'string' ? item.written : '',
    }];
  });
}

function asRows(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(isRecord);
}

export class LakeApi {
  private readonly base: string;

  constructor(base = '') {
    this.base = base;
  }

  async session(): Promise<string> {
    const response = await fetch(`${this.base}/api/session`);
    if (!response.ok) {
      throw new Error('session required');
    }
    const payload = await response.json() as { csrf: string };
    return payload.csrf;
  }

  async finding(id: string): Promise<Finding> {
    const response = await fetch(`${this.base}/api/findings/${encodeURIComponent(id)}`);
    if (!response.ok) {
      throw new Error(await response.text());
    }
    return await response.json() as Finding;
  }

  async findings(query: Record<string, string>): Promise<ListPageResult<Finding>> {
    return this.listPage<Finding>('/api/findings', query);
  }

  async findingGroups(query: Record<string, string>): Promise<ListPageResult<FindingGroup>> {
    return this.listPage<FindingGroup>('/api/findings', { ...query, groups: '1' });
  }

  async findingsTabs(): Promise<FindingsTabs> {
    const response = await fetch(`${this.base}/api/findings/tabs`);
    if (!response.ok) {
      throw new Error(await response.text());
    }
    const payload = await response.json() as FindingsTabs;
    return {
      foods: Array.isArray(payload.foods) ? payload.foods : [],
      language: Array.isArray(payload.language) ? payload.language : [],
    };
  }

  async rowsTabs(): Promise<RowsTabs> {
    const response = await fetch(`${this.base}/api/rows/tabs`);
    if (!response.ok) {
      throw new Error(await response.text());
    }
    const payload = await response.json() as RowsTabs;
    return {
      gi: Array.isArray(payload.gi) ? payload.gi : [],
      cho: Array.isArray(payload.cho) ? payload.cho : [],
      confront: Array.isArray(payload.confront) ? payload.confront : [],
    };
  }

  async bulk(
    csrf: string,
    action: 'approve' | 'reject',
    ids: string[],
    reason: string,
  ): Promise<BulkResult> {
    const body = new URLSearchParams({
      csrf, confirm: 'yes', action, reason,
    });
    ids.forEach((id) => {
      body.append('ids', id);
    });
    const response = await fetch(`${this.base}/api/findings/bulk`, { method: 'POST', body });
    if (!response.ok) {
      throw new Error(await response.text());
    }
    const payload = await response.json() as BulkResult;
    return {
      done: Array.isArray(payload.done) ? payload.done : [],
      refused: Array.isArray(payload.refused) ? payload.refused : [],
      missing: Array.isArray(payload.missing) ? payload.missing : [],
    };
  }

  async gaps(query: Record<string, string>): Promise<ListPageResult<GapRow>> {
    return this.listPage<GapRow>('/api/gaps', query);
  }

  async gapsOf<T>(kind: 'gi' | 'language' | 'catalog', query: Record<string, string>): Promise<ListPageResult<T>> {
    return this.listPage<T>('/api/gaps', { ...query, kind });
  }

  async sources(query: Record<string, string>): Promise<ListPageResult<SourceRow>> {
    return this.listPage<SourceRow>('/api/sources', query);
  }

  async rows(query: Record<string, string>): Promise<ListPageResult<StoredRow>> {
    return this.listPage<StoredRow>('/api/rows', query);
  }

  async confront(query: Record<string, string>): Promise<ListPageResult<ConfrontRow>> {
    return this.listPage<ConfrontRow>('/api/confront', query);
  }

  async encyclopediaCount(kind: 'reject' | 'purge'): Promise<number> {
    const path = kind === 'reject' ? '/api/encyclopedia/reject' : '/api/encyclopedia/purge';
    const response = await fetch(`${this.base}${path}`);
    if (!response.ok) {
      throw new Error(await response.text());
    }
    const payload = await response.json() as { count: number };
    return payload.count;
  }

  async encyclopediaWrite(kind: 'reject' | 'purge', csrf: string): Promise<Snapshot> {
    const path = kind === 'reject' ? '/api/encyclopedia/reject' : '/api/encyclopedia/purge';
    const body = new URLSearchParams({ csrf, confirm: 'yes' });
    const response = await fetch(`${this.base}${path}`, { method: 'POST', body });
    if (!response.ok) {
      throw new Error(await response.text());
    }
    return await response.json() as Snapshot;
  }

  private async listPage<T>(
    path: string,
    query: Record<string, string>,
  ): Promise<ListPageResult<T>> {
    const params = new URLSearchParams(query);
    const response = await fetch(
      `${this.base}${path}?${params.toString()}`,
    );
    if (!response.ok) {
      throw new Error(await response.text());
    }
    const payload = await response.json() as ListPageResult<T>;
    return {
      rows: Array.isArray(payload.rows) ? payload.rows : [],
      total: payload.total ?? 0,
      offset: payload.offset ?? 0,
      limit: payload.limit ?? 50,
    };
  }

  async snapshot(): Promise<Snapshot | null> {
    const response = await fetch(`${this.base}/api/snapshot`);
    if (response.status === 401) {
      return null;
    }
    if (!response.ok) {
      throw new Error('snapshot refused');
    }
    return await response.json() as Snapshot;
  }

  async decide(id: string, action: 'approve' | 'reject', csrf: string, reason: string): Promise<Snapshot> {
    const body = new URLSearchParams({ csrf, confirm: 'yes', reason });
    const response = await fetch(`${this.base}/api/findings/${id}/${action}`, { method: 'POST', body });
    if (!response.ok) {
      throw new Error(await response.text());
    }
    return await response.json() as Snapshot;
  }

  async startJob(csrf: string, fields: Record<string, string>): Promise<JobRow> {
    const body = new URLSearchParams({ csrf, confirm: 'yes', ...fields });
    const response = await fetch(`${this.base}/api/jobs`, { method: 'POST', body });
    if (!response.ok) {
      throw new Error(await response.text());
    }
    return await response.json() as JobRow;
  }

  async stopCrawl(csrf: string): Promise<Snapshot> {
    const body = new URLSearchParams({ csrf, confirm: 'yes' });
    const response = await fetch(`${this.base}/api/jobs/stop`, { method: 'POST', body });
    if (!response.ok) {
      throw new Error(await response.text());
    }
    return await response.json() as Snapshot;
  }

  async catalog(): Promise<CatalogOverview> {
    const response = await fetch(`${this.base}/api/catalog`);
    if (!response.ok) {
      throw new Error(await response.text());
    }
    const payload: unknown = await response.json();
    if (!isRecord(payload)) {
      throw new Error('catalog refused');
    }
    return {
      export: typeof payload.export === 'string' ? payload.export : '',
      families: asFamilies(payload.families),
      runs: Array.isArray(payload.runs)
        ? payload.runs.filter((item): item is string => typeof item === 'string')
        : [],
      releases: asReleases(payload.releases),
    };
  }

  async catalogRun(id: string): Promise<CatalogRun> {
    const response = await fetch(`${this.base}/api/catalog/run/${encodeURIComponent(id)}`);
    if (!response.ok) {
      throw new Error(await response.text());
    }
    const payload: unknown = await response.json();
    if (!isRecord(payload) || typeof payload.id !== 'string') {
      throw new Error('catalog refused');
    }
    return { id: payload.id, families: asFamilies(payload.families) };
  }

  async catalogRelease(id: string): Promise<CatalogRelease> {
    const response = await fetch(`${this.base}/api/catalog/release/${encodeURIComponent(id)}`);
    if (!response.ok) {
      throw new Error(await response.text());
    }
    const payload: unknown = await response.json();
    if (!isRecord(payload) || typeof payload.id !== 'string') {
      throw new Error('catalog refused');
    }
    const seeds = Array.isArray(payload.seeds)
      ? payload.seeds.filter((seed): seed is string => typeof seed === 'string')
      : [];
    return {
      id: payload.id,
      seeds,
      written: typeof payload.written === 'string' ? payload.written : '',
    };
  }

  async catalogPage(path: string): Promise<CatalogPage> {
    const response = await fetch(`${this.base}${path}`);
    if (!response.ok) {
      throw new Error(await response.text());
    }
    const payload: unknown = await response.json();
    if (!isRecord(payload)) {
      throw new Error('catalog refused');
    }
    return {
      zone: typeof payload.zone === 'string' ? payload.zone : '',
      source: typeof payload.source === 'string' ? payload.source : '',
      family: typeof payload.family === 'string' ? payload.family : '',
      offset: typeof payload.offset === 'number' ? payload.offset : 0,
      total: typeof payload.total === 'number' ? payload.total : 0,
      rows: asRows(payload.rows),
    };
  }

  async catalogRow(path: string): Promise<Record<string, unknown>> {
    const response = await fetch(`${this.base}${path}`);
    if (!response.ok) {
      throw new Error(await response.text());
    }
    const payload: unknown = await response.json();
    if (!isRecord(payload)) {
      throw new Error('catalog refused');
    }
    return payload;
  }

  async catalogSeed(id: string, name: string): Promise<CatalogSeed> {
    const response = await fetch(`${this.base}/api/catalog/release/${encodeURIComponent(id)}/seed?name=${encodeURIComponent(name)}`);
    if (!response.ok) {
      throw new Error(await response.text());
    }
    const payload: unknown = await response.json();
    if (!isRecord(payload) || typeof payload.body !== 'string') {
      throw new Error('catalog refused');
    }
    return {
      zone: typeof payload.zone === 'string' ? payload.zone : 'seed',
      source: typeof payload.source === 'string' ? payload.source : id,
      family: typeof payload.family === 'string' ? payload.family : name,
      body: payload.body,
    };
  }
}
