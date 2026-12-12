import { describe, expect, it } from 'bun:test';
import { openCalendar, openProtocol } from './public-screen';

describe('public link', () => {
  it('opens without a session and stops when revoked', () => {
    expect(openProtocol({ revoked: false, name: 'Cut', substances: ['Sema'] })).toEqual({
      name: 'Cut',
      substances: ['Sema'],
    });
    expect(openProtocol({ revoked: true, name: 'Cut', substances: ['Sema'] })).toBeNull();
    const feed = openCalendar(false, [{
      time: '08:00',
      substance: 'Sema',
      dose: '0.5 mg',
      member: 'Ana',
    }]);
    expect(feed).toContain('08:00 Sema 0.5 mg Ana');
    expect(openCalendar(true, [])).toBeNull();
  });
});
