import { describe, expect, it } from 'bun:test';
import { createNews } from './news';

describe('news desk', () => {
  it('drafts, schedules, publishes both languages, and withdraws', async () => {
    const desk = createNews();
    const item = desk.draft();
    desk.write(item.id, 'English note', '');
    expect((await desk.publish(item.id, 'en')).code).toBe('bilingual_required');
    desk.write(item.id, 'English note', 'Nota em português');
    desk.schedule(item.id);
    expect(desk.list()[0]?.state).toBe('scheduled');
    expect((await desk.publish(item.id, 'pt')).state).toBe('published');
    const saved = desk.list()[0];
    if (saved) {
      saved.title = '';
    }
    expect((await desk.publish(item.id, 'en')).code).toBe('validation_failed');
    desk.withdraw(item.id);
    expect(desk.list()[0]?.state).toBe('withdrawn');
  });

  it('shows scheduled news in the public feed only after its time', () => {
    const desk = createNews();
    const item = desk.draft();
    desk.write(item.id, 'English note', 'Nota em português');
    desk.schedule(item.id, '2026-11-30');
    expect(desk.due('2026-11-29')).toEqual([]);
    expect(desk.due('2026-11-30')).toEqual([{
      title: 'Note',
      date: '2026-11-29',
      source: 'desk',
      summary: 'Short',
    }]);
  });
});
