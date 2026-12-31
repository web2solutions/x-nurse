/** What the newest promotion of main waits for. `update.sh` writes it. */
export type Waiting =
  | 'current' | 'building' | 'ready' | 'hour' | 'failed' | 'refused' | 'unreachable';

/** A part of a release that takes time. `xnurse-release` says when each one begins (040/FR-031). */
export const stageKeys = ['package', 'backup', 'migrate', 'seed', 'trial', 'swap', 'prepare', 'back'] as const;
export type StageKey = (typeof stageKeys)[number];
export type Stage = { key: StageKey; at: number };
export type ReleaseEvent = {
  /** Absent in what a version before this one recorded. */
  stages?: Stage[];
  at: number; kind: 'release' | 'return'; commit: string; code: number; seconds: number; text: string;
};

export type ReleaseView = {
  current: string | null;
  former: string | null;
  since: number | null;
  automatic: boolean;
  /** The last look at GitHub, and what it found. */
  newest: { at: number; commit: string | null; state: Waiting } | null;
  running: {
    commit: string; at: number; stages: Stage[];
    /** The public pages that the version on trial made until now. */
    pages: { done: number; total: number } | null;
  } | null;
  history: ReleaseEvent[];
  steps: { at: number; text: string }[];
};

/** The lines of a file with one JSON object in each. A line that a cut left in half is not used. */
export function readLines<T>(text: string): T[] {
  return text.split('\n').flatMap((line) => {
    try {
      const value = JSON.parse(line) as unknown;
      return value !== null && typeof value === 'object' ? [value as T] : [];
    } catch {
      return [];
    }
  });
}

export const readStages = (value: unknown): Stage[] => (
  Array.isArray(value) ? value : []
).flatMap((each: unknown) => {
  const { key, at } = Object(each) as Partial<Stage>;
  return stageKeys.includes(key!) && Number.isFinite(at) ? [{ key: key!, at: at! }] : [];
}).slice(0, 20);

/** The words of `xnurse-release` in the journal. */
export function readSteps(text: string): ReleaseView['steps'] {
  return readLines<{ MESSAGE?: unknown; __REALTIME_TIMESTAMP?: unknown }>(text)
    .map((entry) => ({
      // eslint-disable-next-line no-underscore-dangle
      at: Number(entry.__REALTIME_TIMESTAMP) / 1000,
      text: String(entry.MESSAGE ?? '').slice(0, 300),
    }))
    .filter(({ at }) => Number.isFinite(at));
}
