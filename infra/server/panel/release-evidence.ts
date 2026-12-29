import { readFile } from 'node:fs/promises';
import {
  readLines, readSteps, type ReleaseEvent, type ReleaseView,
} from './release.ts';
import { safeText } from './safe-text.ts';

type Read = (
  command: readonly string[], longest: number,
) => Promise<{ code: number; text: string }>;
export type ReleaseInvestigation = {
  entry: ReleaseEvent;
  steps: ReleaseView['steps'];
  coverage: { from: number | null; to: number | null; complete: boolean };
};

/** A completed execution has a fixed journal interval, independent of the recent-release screen. */
export default class ReleaseEvidence {
  readonly #read: Read;

  readonly #file: string;

  constructor(read: Read, file = '/var/lib/xnurse/releases.jsonl') {
    this.#read = read;
    this.#file = file;
  }

  async find(commit: string | null, at: number): Promise<ReleaseInvestigation | null> {
    const source = await readFile(this.#file, 'utf8').catch((error: unknown) => {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
      throw error;
    });
    if (source === null) return null;
    const events = readLines<ReleaseEvent>(source);
    const entry = events.find((event) => (
      event.at === at && (commit === null || event.commit === commit)));
    if (!entry) return null;
    const from = entry.at - Math.max(0, entry.seconds) * 1000;
    const answer = await this.#read([
      '/usr/bin/journalctl', '--quiet', '--no-pager', '--identifier=xnurse-release',
      '--output=json', '--output-fields=MESSAGE', `--since=@${from / 1000}`,
      `--until=@${entry.at / 1000}`,
    ], 1_000_000);
    if (answer.code !== 0) throw new Error('O histórico desta execução não respondeu.');
    const steps = readSteps(answer.text).map((step) => ({
      ...step, text: safeText(step.text, 300),
    }));
    return {
      entry: { ...entry, text: safeText(entry.text, 300) },
      steps,
      coverage: { from: steps.at(0)?.at ?? null, to: steps.at(-1)?.at ?? null, complete: false },
    };
  }
}
