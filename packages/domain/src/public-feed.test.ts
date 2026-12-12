import { describe, expect, it } from 'bun:test';
import {
  calendarFeed,
  protocolPage,
  publicNews,
  recordAffiliateClick,
} from './public-feed';

describe('public feeds', () => {
  it('answers without a session and stays silent when the token is revoked', () => {
    expect(protocolPage({ revoked: true, name: 'Cut', substances: ['sema'] })).toBeNull();
    expect(protocolPage({ revoked: false, name: 'Cut', substances: ['sema'] })).toEqual({
      name: 'Cut',
      substances: ['sema'],
    });

    const feed = calendarFeed({ revoked: false }, [{
      time: '08:00',
      substance: 'Sema',
      dose: '0.5 mg',
      member: 'Ana',
      healthNotes: 'private note',
      stock: 4,
    }]);
    expect(feed).toBe('BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:08:00 Sema 0.5 mg Ana\nEND:VEVENT\nEND:VCALENDAR');
    expect(calendarFeed({ revoked: true }, [])).toBeNull();

    expect(publicNews([{
      title: 'Study',
      date: '2026-11-29',
      source: 'Desk',
      summary: 'Short',
      destination: '/internal',
    }])).toEqual([{
      title: 'Study',
      date: '2026-11-29',
      source: 'Desk',
      summary: 'Short',
    }]);
    expect(recordAffiliateClick([], 'ana')).toEqual(['ana']);
  });
});
