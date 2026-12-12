import { describe, expect, it } from 'bun:test';
import {
  completeProtocol,
  recordItemCycle,
  resumeProtocol,
  saveTimes,
  suggestedDoseMg,
} from './protocol-life';

describe('protocol life', () => {
  it('completes, resumes, drops a time, and opens an ad-hoc cycle only when none is linked', () => {
    expect(completeProtocol('2026-11-29')).toEqual({
      state: 'completed',
      endDate: '2026-11-29',
    });
    const paused = { state: 'paused' as const, endDate: null };
    expect(resumeProtocol(paused)).toEqual({ state: 'active', endDate: null });
    expect(resumeProtocol({ state: 'active', endDate: null })).toEqual({
      state: 'active',
      endDate: null,
    });
    expect(completeProtocol('2026-11-29').state).toBe('completed');
    expect(saveTimes(['08:00', '20:00'], '20:00')).toEqual(['08:00']);
    expect(suggestedDoseMg(null)).toBeNull();
    expect(suggestedDoseMg('nope')).toBeNull();
    expect(suggestedDoseMg('0 mg')).toBeNull();
    expect(suggestedDoseMg('0,5 mg')).toBe(0.5);
    expect(suggestedDoseMg('250 mcg')).toBe(0.25);
    expect(recordItemCycle(null, {
      substanceId: 'sema',
      memberId: 'member-1',
      linkedProtocolId: null,
      suggestedDose: '0.25 mg',
    })).toEqual({
      listed: { substanceId: 'sema', memberId: 'member-1' },
      linked: null,
      dose: '0.25 mg',
      code: null,
    });
    expect(recordItemCycle(null, {
      substanceId: 'sema',
      memberId: 'member-1',
      linkedProtocolId: 'protocol-1',
      suggestedDose: '0.25 mg',
    })).toEqual({
      listed: null,
      linked: 'protocol-1',
      dose: null,
      code: null,
    });
    expect(recordItemCycle(
      { substanceId: 'sema', memberId: 'member-1' },
      {
        substanceId: 'sema',
        memberId: 'member-1',
        linkedProtocolId: null,
        suggestedDose: '0.25 mg',
      },
    ).code).toBe('cycle_already_open');
    expect(recordItemCycle(
      { substanceId: 'sema', memberId: 'member-2' },
      {
        substanceId: 'sema',
        memberId: 'member-1',
        linkedProtocolId: null,
        suggestedDose: '0.25 mg',
      },
    ).listed).toEqual({ substanceId: 'sema', memberId: 'member-1' });
  });
});
