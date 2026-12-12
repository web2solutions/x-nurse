import { describe, expect, it } from 'bun:test';
import { finishJob } from './job-run';

describe('job run', () => {
  it('records the run and does not repeat the effect', () => {
    let effects = 0;
    const startedAt = new Date('2026-11-29T12:00:00.000Z');
    const endedAt = new Date('2026-11-29T12:00:01.000Z');
    const first = finishJob('assume', startedAt, endedAt, false, () => {
      effects += 1;
    });
    const second = finishJob('assume', startedAt, endedAt, true, () => {
      effects += 1;
    });
    expect(first).toEqual({
      name: 'assume', startedAt, endedAt, items: 1, failures: 0,
    });
    expect(second.items).toBe(0);
    expect(effects).toBe(1);
  });
});
