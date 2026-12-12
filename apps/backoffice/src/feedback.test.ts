import { describe, expect, it } from 'bun:test';
import { createFeedback } from './feedback';

describe('feedback', () => {
  it('reads, resolves with a note, and archives', () => {
    const desk = createFeedback([{ id: 'fb-1', state: 'new', note: '' }]);
    desk.markRead('fb-1');
    expect(desk.list()[0]?.state).toBe('read');
    desk.resolve('fb-1', 'replied');
    expect(desk.list()[0]).toEqual({ id: 'fb-1', state: 'resolved', note: 'replied' });
    desk.archive('fb-1');
    expect(desk.list()[0]?.state).toBe('archived');
  });
});
