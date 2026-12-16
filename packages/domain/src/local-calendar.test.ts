import { describe, expect, it } from 'bun:test';
import LocalCalendar from './local-calendar';

describe('LocalCalendar (001/NFR-003, decision 0010)', () => {
  it('reads the local day on both sides of UTC midnight', () => {
    const instant = new Date('2026-12-06T23:30:00Z');
    expect(new LocalCalendar('Pacific/Kiritimati').dayOf(instant)).toBe('2026-12-07');
    expect(new LocalCalendar('Pacific/Pago_Pago').dayOf(instant)).toBe('2026-12-06');
  });

  it('knows IANA names and refuses unknown or empty ones', () => {
    expect(LocalCalendar.knows('America/Sao_Paulo')).toBe(true);
    expect(LocalCalendar.knows('Mars/Olympus')).toBe(false);
    expect(LocalCalendar.knows('')).toBe(false);
  });

  it('shifts a day across month and year ends', () => {
    expect(LocalCalendar.shift('2026-12-31', 1)).toBe('2027-01-01');
    expect(LocalCalendar.shift('2026-03-01', -7)).toBe('2026-02-22');
  });

  it('reads the local wall time as HH:MM, with midnight as 00 (001/FR-038)', () => {
    const calendar = new LocalCalendar('America/Sao_Paulo');
    expect(calendar.timeOf(new Date('2026-12-16T03:05:00Z'))).toBe('00:05');
    expect(calendar.timeOf(new Date('2026-12-16T15:30:00Z'))).toBe('12:30');
    expect(calendar.timeOf(new Date('2026-12-16T02:59:00Z'))).toBe('23:59');
  });
});
