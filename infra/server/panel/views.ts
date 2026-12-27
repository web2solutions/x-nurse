import type { NginxSettings, SiteKey } from './nginx-settings.ts';

export type TableView = {
  name: string; bytes: number; rows: number; dead: number; cleanedAt: number | null;
};

/** What the panel shows of PostgreSQL (035/AC-017.7): measures, and never a query or a row. */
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
};

export type BackupView = { at: number; bytes: number };

export type Traffic = {
  requests: number; refused: number; limited: number; failed: number;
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
