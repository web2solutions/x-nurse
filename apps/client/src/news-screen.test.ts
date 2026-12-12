import { describe, expect, it } from 'bun:test';
import { newsFields, readNews, saveNews } from './news-screen';

const item = {
  title: 'Study',
  date: '2026-11-29',
  source: 'Desk',
  summary: 'Short',
  destination: '/news/study',
};

describe('news', () => {
  it('keeps the five fields on the public feed and inside the account', async () => {
    expect(newsFields).toEqual(['title', 'date', 'source', 'summary', 'destination']);
    const saved = await saveNews(item, 'en');
    expect(saved.saved).toEqual(item);
    expect(await saveNews({ ...item, body: 'extra' }, 'en')).toEqual({
      saved: null,
      code: 'news_fields',
    });
    expect(readNews([{ ...item, destination: '/internal' }])).toEqual([{
      title: 'Study',
      date: '2026-11-29',
      source: 'Desk',
      summary: 'Short',
    }]);
  });
});
