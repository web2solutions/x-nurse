import type { RuleResult } from '@x-nurse/domain';

export const rejectedOutcome = 'rejected';

export function outcomeCode<T>(result: RuleResult<T>): { ok: T | null; code: string | null } {
  if (result.status === rejectedOutcome) {
    return { ok: null, code: result.error.code };
  }
  return { ok: result.value, code: null };
}
