import { describe, expect, it } from 'bun:test';
import RoutineWindows from './routine-windows';

// 001/FR-038, AC-038.3 (decision 0019 item 20): the member override replaces the group's set,
// a dose falls into the window containing its time, and overlapping sets are refused.

const group = [
  {
    memberId: null, name: 'Manhã', startsAt: '00:00', endsAt: '12:00', position: 0,
  },
  {
    memberId: null, name: 'Tarde', startsAt: '12:00', endsAt: '18:00', position: 1,
  },
  {
    memberId: null, name: 'Noite', startsAt: '18:00', endsAt: '24:00', position: 2,
  },
];

describe('RoutineWindows (001/FR-038)', () => {
  it('gives the member the group windows and replaces them with their own (AC-038.3)', () => {
    const own = [{
      memberId: 'mem-1', name: 'Almoço', startsAt: '11:00', endsAt: '13:00', position: 0,
    }];
    expect(RoutineWindows.effective([...group, ...own], 'mem-2').map((window) => window.name))
      .toEqual(['Manhã', 'Tarde', 'Noite']);
    expect(RoutineWindows.effective([...group, ...own], 'mem-1').map((window) => window.name))
      .toEqual(['Almoço']);
    expect(RoutineWindows.effective([...group, ...own], null).map((window) => window.name))
      .toEqual(['Manhã', 'Tarde', 'Noite']);
  });

  it('finds the window containing a time, with an exclusive end and gaps reading as none', () => {
    expect(RoutineWindows.containing(group, '12:00')?.name).toBe('Tarde');
    expect(RoutineWindows.containing(group, '11:59')?.name).toBe('Manhã');
    expect(RoutineWindows.containing(group, '23:59')?.name).toBe('Noite');
    const gapped = group.slice(0, 2);
    expect(RoutineWindows.containing(gapped, '19:00')).toBeNull();
  });

  it('refuses malformed, inverted, and overlapping sets', () => {
    expect(RoutineWindows.check(group)).toBe('ok');
    expect(RoutineWindows.check([])).toBe('ok');
    expect(RoutineWindows.check([{ name: 'X', startsAt: '12:00', endsAt: '08:00' }])).toBe('invalid');
    expect(RoutineWindows.check([{ name: 'X', startsAt: '24:00', endsAt: '24:00' }])).toBe('invalid');
    expect(RoutineWindows.check([{ name: '', startsAt: '08:00', endsAt: '09:00' }])).toBe('invalid');
    expect(RoutineWindows.check([
      { name: 'A', startsAt: '08:00', endsAt: '12:00' },
      { name: 'B', startsAt: '11:00', endsAt: '13:00' },
    ])).toBe('invalid');
    expect(RoutineWindows.check([
      { name: 'A', startsAt: '08:00', endsAt: '12:00' },
      { name: 'B', startsAt: '12:00', endsAt: '13:00' },
    ])).toBe('ok');
  });
});
