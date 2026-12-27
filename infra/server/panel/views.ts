import type { NginxSettings, SiteKey } from './nginx-settings.ts';

export type TableView = {
  name: string; bytes: number; rows: number; dead: number; cleanedAt: number | null;
};

/** One statement of the product that is slow (035/AC-017.11): its shape, without any value. */
export type QueryView = {
  id: string; text: string; verb: string; tables: string[]; calls: number;
  meanMs: number; maxMs: number; totalMs: number; sharePercent: number | null;
  rowsEach: number; blocksEach: number; diskPercent: number | null; spills: boolean;
};
export type QueriesView = { since: number; seen: number; slow: QueryView[] };

/** What the panel shows of PostgreSQL (035/AC-017.7): measures, and never a value or a row. */
export type DatabaseView = {
  version: string;
  startedAt: number;
  connections: { active: number; idle: number; held: number; most: number };
  longestSeconds: number;
  blocked: number;
  commitsPerSecond: number | null;
  rollbacksPerSecond: number | null;
  cachePercent: number | null;
  deadlocks: number;
  sizeBytes: number;
  walBytes: number;
  tables: TableView[];
  /** Null while PostgreSQL does not count its statements. */
  queries: QueriesView | null;
};

/** What the page may ask of the database (035/AC-017.15). */
export type Ask =
  | { kind: 'tables' }
  | { kind: 'structure'; table: string }
  | {
    kind: 'rows'; table: string; page: number; sort: string | null; down: boolean; find: string;
  }
  | { kind: 'sql'; text: string };
export type Told = { ok: true; value: unknown } | { ok: false; message: string };

/** 035/AC-017.15. `open` says whether a visitor of the product may read it. */
export type TableEntry = { name: string; rows: number; open: boolean };
export type StructureView = TableEntry & {
  bytes: number;
  columns: {
    name: string; type: string; empty: boolean; byDefault: string | null;
    key: boolean; open: boolean;
  }[];
  indexes: { name: string; rule: string; uses: number; bytes: number }[];
  constraints: { name: string; rule: string }[];
};
export type RowsView = { columns: string[]; rows: (string | null)[][]; more: boolean };

/** The cache of the public reads (039/FR-006). `dropped` counts the answers that had no room. */
export type CacheView = {
  usedBytes: number; mostBytes: number; entries: number; hitPercent: number | null; dropped: number;
};

/** The generated pages of the site (039/FR-001). */
export type PagesView = {
  complete: boolean; count: number; running: { done: number; total: number } | null;
  endedAt: number | null; failures: { path: string; reason: string }[];
};

export type BackupView = { at: number; bytes: number };

export type Traffic = {
  requests: number; refused: number; limited: number; failed: number;
  /** Of the limited ones, those that tried to enter. Of the others, too large and out of time. */
  entryLimited: number; tooLarge: number; late: number;
  bytes: number; averageMs: number; slowestMs: number;
};
export type SiteView = {
  key: SiteKey; name: string; published: boolean; certificateEnds: number | null; traffic: Traffic;
};
export type Status = {
  active: number; reading: number; writing: number; waiting: number; requests: number;
};
export type NginxView = {
  status: Omit<Status, 'requests'> | null;
  requestsPerSecond: number | null;
  sites: SiteView[];
  /** x-coach.app holds two apps: the pages, and the one under /app. */
  pages: Traffic;
  app: Traffic;
  settings: NginxSettings;
  defaults: NginxSettings;
};

export type JobsView = { active: number; failed: string[] };

export type LoadPart = 'site' | 'app' | 'api';
/** Why a stress test ended (035/AC-017.18). `busy`: a release or a copy was running. */
export type LoadEnd = 'done' | 'limit' | 'stopped' | 'busy' | 'broken';
export type LoadStep = {
  visitors: number; seconds: number; requests: number; failed: number;
  /** The time of half of the answers, and of nineteen in twenty. */
  halfMs: number; slowMs: number;
  parts: Record<LoadPart, number>;
  cpuPercent: number;
  /** The share of the program of the load itself. */
  ownPercent: number;
  memoryPercent: number;
  held: boolean;
};
export type LoadRun = {
  /** The number of the job of GitHub. */
  job: string; at: number; visitors: number; seconds: number;
  steps: LoadStep[]; end: LoadEnd | null;
};
export type LoadView = { now: LoadRun | null; history: LoadRun[] };
