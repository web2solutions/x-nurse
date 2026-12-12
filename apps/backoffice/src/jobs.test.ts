import { describe, expect, it } from 'bun:test';
import { failedPtax, recordManual, rerun } from './jobs';

describe('scheduled work', () => {
  it('does not repeat an applied effect and refuses an empty manual reason', () => {
    let applied = 0;
    const first = rerun(false, () => {
      applied += 1;
    });
    const second = rerun(true, () => {
      applied += 1;
    });
    expect(applied).toBe(1);
    expect(first.items).toBe(1);
    expect(second.items).toBe(0);
    const history = [{
      hour: '2026-11-29T14', value: 5.1, source: 'ptax' as const, reason: '',
    }];
    expect(failedPtax(history)).toEqual(history);
    expect(recordManual(history, 5.2, '').code).toBe('reason_required');
    expect(recordManual(history, 5.2, 'source down').history[1]).toEqual({
      hour: '2026-11-29T15',
      value: 5.2,
      source: 'manual',
      reason: 'source down',
    });
  });
});
