/** What the newest promotion of main waits for. `update.sh` writes it. */
export type Waiting =
  | 'current' | 'building' | 'ready' | 'hour' | 'failed' | 'refused' | 'unreachable';

export type ReleaseEvent = {
  at: number; kind: 'release' | 'return'; commit: string; code: number; seconds: number; text: string;
};

export type ReleaseView = {
  current: string | null;
  former: string | null;
  since: number | null;
  automatic: boolean;
  /** The last look at GitHub, and what it found. */
  newest: { at: number; commit: string | null; state: Waiting } | null;
  running: { commit: string; at: number } | null;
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
