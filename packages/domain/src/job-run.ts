export type JobRun = {
  name: string;
  startedAt: Date;
  endedAt: Date;
  items: number;
  failures: number;
};

export const jobRunFields = ['name', 'startedAt', 'endedAt', 'items', 'failures'] as const;

export function finishJob(
  name: string,
  startedAt: Date,
  endedAt: Date,
  alreadyApplied: boolean,
  effect: () => void,
): JobRun {
  if (!alreadyApplied) {
    effect();
  }
  return {
    name,
    startedAt,
    endedAt,
    items: alreadyApplied ? 0 : 1,
    failures: 0,
  };
}
