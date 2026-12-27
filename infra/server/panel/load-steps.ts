import type { LoadEnd, LoadPart, LoadStep } from './views.ts';

/** One answer that the load received (035/AC-017.18). */
export type Answer = { part: LoadPart; ms: number; ok: boolean };
export type Host = { cpuPercent: number; ownPercent: number; memoryPercent: number };

/** When the pages are slow or fail for so long, the server has found its limit. */
export const slowMs = 3000;
export const failedShare = 0.05;
export const badReadings = 3;

const first = 5;

/** Each step has twice the visitors of the one before. */
export function stepsUpTo(most: number): number[] {
  const steps: number[] = [];
  for (let visitors = first; visitors < most; visitors *= 2) {
    steps.push(visitors);
  }
  return [...steps, most];
}

/** The time in which this share of the answers arrived. */
export function within(sorted: readonly number[], share: number): number {
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? 0;
}

const sortedTimes = (answers: readonly Answer[]) => (
  answers.filter(({ ok }) => ok).map(({ ms }) => ms).sort((left, right) => left - right)
);

/** A reading without any answer is a server that does not answer. */
export function isBad(answers: readonly Answer[]): boolean {
  const failed = answers.filter(({ ok }) => !ok).length;
  return answers.length === 0 || failed / answers.length > failedShare
    || within(sortedTimes(answers), 0.95) > slowMs;
}

const average = (values: readonly number[]) => (
  values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length);

export function stepOf(
  visitors: number,
  ms: number,
  answers: readonly Answer[],
  hosts: readonly Host[],
  held: boolean,
): LoadStep {
  const times = sortedTimes(answers);
  return {
    visitors,
    seconds: ms / 1000,
    requests: answers.length,
    failed: answers.length - times.length,
    halfMs: within(times, 0.5),
    slowMs: within(times, 0.95),
    parts: {
      site: within(sortedTimes(answers.filter(({ part }) => part === 'site')), 0.95),
      app: within(sortedTimes(answers.filter(({ part }) => part === 'app')), 0.95),
      api: within(sortedTimes(answers.filter(({ part }) => part === 'api')), 0.95),
    },
    cpuPercent: average(hosts.map(({ cpuPercent }) => cpuPercent)),
    ownPercent: average(hosts.map(({ ownPercent }) => ownPercent)),
    memoryPercent: Math.max(0, ...hosts.map(({ memoryPercent }) => memoryPercent)),
    held,
  };
}

/** One line of the program of the load. The last one is the whole state. */
export type LoadLine = { steps: LoadStep[]; end: LoadEnd | null };
