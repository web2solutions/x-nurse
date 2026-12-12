import { describe, expect, it } from 'bun:test';
import { adHocPending, logAdHoc, logRetroactiveBatch } from './use-log';

describe('use log', () => {
  it('deducts ad-hoc use and confirms today when a batch adds up', () => {
    expect(logAdHoc(10, 0.5)).toEqual({ remaining: 9.5, pendingRequired: adHocPending });
    expect(logRetroactiveBatch(10, [0.2, 0.3], 0.5)).toEqual({
      remaining: 9.5,
      today: 'confirmed',
    });
    expect(logRetroactiveBatch(10, [0.2], 0.5).today).toBe('pending');
  });
});
