import { describe, expect, it } from 'bun:test';
import { adjustDose, copyMemberUse, phaseDose } from './uses';

describe('member uses', () => {
  it('keeps each member dose after a copy and records the adjustment reason', () => {
    const source = { memberId: 'member-1', dose: '0.5 mg', frequency: 'weekly' };
    const copied = copyMemberUse(source, 'member-2', '0.25 mg');
    expect(copied[0]?.dose).toBe('0.5 mg');
    expect(copied[1]?.dose).toBe('0.25 mg');
    expect(adjustDose(source, '0.25 mg', '2026-11-30')).toMatchObject({
      previousDose: '0.5 mg',
      nextDose: '0.25 mg',
      reason: 'titration down',
      effectiveDate: '2026-11-30',
    });
    expect(phaseDose([
      { dose: '0.25 mg', endAfterDoses: 4, endOn: null },
      { dose: '0.5 mg', endAfterDoses: null, endOn: '2026-12-31' },
    ], 1, '2026-11-29')).toBe('0.25 mg');
  });
});
