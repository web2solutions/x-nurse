import { describe, expect, it } from 'bun:test';
import AttendanceConsent from './attendance-consent';

describe('attendance consent', () => {
  it('refuses recording until both parties consent', () => {
    expect(AttendanceConsent.canRecord(false, false)).toBe(false);
    expect(AttendanceConsent.canRecord(true, false)).toBe(false);
    expect(AttendanceConsent.canRecord(false, true)).toBe(false);
    expect(AttendanceConsent.canRecord(true, true)).toBe(true);
  });
});
