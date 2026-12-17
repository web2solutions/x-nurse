import { describe, expect, it } from 'bun:test';
import { checkCombinedInjection, type CombinedDose } from './combined-injection';

// 001/FR-039 (AC-039.1): the grouping rule of a combined injection — two or more pending uses
// of the same member at the same local day and time.

const dose = (overrides: Partial<CombinedDose> = {}): CombinedDose => ({
  memberId: '00000000-0000-4000-8000-0000000000b1',
  dueOn: '2026-12-17',
  dueTime: '08:00',
  state: 'pending',
  ...overrides,
});

describe('checkCombinedInjection (001/FR-039)', () => {
  it('accepts two pending doses of the same member at the same time', () => {
    expect(checkCombinedInjection([dose(), dose()])).toEqual({ status: 'ok' });
  });

  it('accepts more than two and keeps the time comparison on day and time together', () => {
    expect(checkCombinedInjection([dose(), dose(), dose({ dueTime: '08:00' })]))
      .toEqual({ status: 'ok' });
    expect(checkCombinedInjection([dose(), dose({ dueOn: '2026-12-18' })]))
      .toEqual({ status: 'refused', code: 'time_mismatch' });
    expect(checkCombinedInjection([dose(), dose({ dueTime: '09:00' })]))
      .toEqual({ status: 'refused', code: 'time_mismatch' });
  });

  it('refuses a single dose and a dose of another member', () => {
    expect(checkCombinedInjection([dose()])).toEqual({ status: 'refused', code: 'too_few' });
    expect(checkCombinedInjection([
      dose(),
      dose({ memberId: '00000000-0000-4000-8000-0000000000b2' }),
    ])).toEqual({ status: 'refused', code: 'member_mismatch' });
  });

  it('refuses a dose that is no longer pending', () => {
    expect(checkCombinedInjection([dose(), dose({ state: 'taken' })]))
      .toEqual({ status: 'refused', code: 'not_pending' });
  });
});
