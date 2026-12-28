/**
 * The published shape of every line that the backend writes about itself (038/FR-013). The panel
 * of the server reads it (`infra/server/panel/faults.ts`). A change that an old reader does not
 * understand gets another version.
 */
export const logVersion = 1;

export type LogBase = {
  v: typeof logVersion;
  at: string;
  /** The code that the server made for the request, or null for work without one. */
  request: string | null;
  /** What a caller sent to follow its own chain. It never replaces the code of the server. */
  correlation: string | null;
  /** The method and the pattern of the route, never a value of it. */
  route: string | null;
  version: string;
  process: string;
};

export type LogCause = { name: string; code: string; place: string; message: string };
export type LogError = LogBase & LogCause & {
  kind: 'error'; status: number; causes: LogCause[]; meta: Record<string, string | number | boolean>;
  origin: 'request' | 'start' | 'work';
};
export type LogStep = {
  what: 'query' | 'call' | 'mail' | 'case'; name: string; startMs: number; ms: number; code: string | null;
};
export type LogTrace = LogBase & {
  kind: 'trace'; method: string; status: number; ms: number; steps: LogStep[]; more: number;
};
export type LogWords = LogBase & { kind: 'log'; text: string };
export type LogLine = LogError | LogTrace | LogWords;
