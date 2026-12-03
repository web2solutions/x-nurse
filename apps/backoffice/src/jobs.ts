import { finishJob, recordHourlyRate, type RateRow } from '@x-nurse/domain';

export type DeskRate = RateRow & { reason: string };

export function rerun(alreadyApplied: boolean, effect: () => void) {
  return finishJob(
    'hourly-rate',
    new Date('2026-11-29T12:00:00.000Z'),
    new Date('2026-11-29T12:00:01.000Z'),
    alreadyApplied,
    effect,
  );
}

export function failedPtax(history: readonly RateRow[]): RateRow[] {
  return recordHourlyRate(history, { hour: '2026-11-29T15', failed: true });
}

export function recordManual(
  history: readonly DeskRate[],
  value: number,
  reason: string,
): { history: DeskRate[]; code: string | null } {
  if (reason.trim().length === 0) {
    return { history: [...history], code: 'reason_required' };
  }
  return {
    history: [...history, {
      hour: '2026-11-29T15',
      value,
      source: 'manual',
      reason,
    }],
    code: null,
  };
}
