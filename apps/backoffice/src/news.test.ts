import { describe, expect, it } from 'vitest';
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
    desk.withdraw(item.id);
    expect(desk.list()[0]?.state).toBe('withdrawn');
  });
});
