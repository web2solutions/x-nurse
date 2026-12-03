import { publicNews, publishNews } from '@x-nurse/domain';
import type { Locale } from '@x-nurse/i18n';

export type NewsState = 'draft' | 'scheduled' | 'published' | 'withdrawn';

export type NewsItem = {
  id: string;
  title: string;
  date: string;
  source: string;
  summary: string;
  destination: string;
  en: string;
  pt: string;
  state: NewsState;
  publishAt: string;
};

const empty = {
  title: 'Note',
  date: '2026-11-29',
  source: 'desk',
  summary: 'Short',
  destination: 'public',
  en: '',
  pt: '',
  publishAt: '',
};

export const newsDesk = 'news';

export function createNews() {
  let items: NewsItem[] = [];
  let sequence = 0;

  return {
    list: () => items,
    draft() {
      sequence += 1;
      const item: NewsItem = {
        id: `news-${sequence}`,
        ...empty,
        state: 'draft',
      };
      items = [...items, item];
      return item;
    },
    schedule(id: string, publishAt = '') {
      items = items.map((item) => (
        item.id === id ? { ...item, state: 'scheduled', publishAt } : item
      ));
    },
    due(now: string) {
      items = items.map((item) => (
        item.state === 'scheduled' && item.publishAt.length > 0 && item.publishAt <= now
          ? { ...item, state: 'published' as const }
          : item
      ));
      return publicNews(items.filter((item) => item.state === 'published'));
    },
    async publish(id: string, locale: Locale) {
      const item = items.find((row) => row.id === id);
      if (!item || item.en.length === 0 || item.pt.length === 0) {
        return { state: item?.state ?? 'draft', code: 'bilingual_required' };
      }
      const result = await publishNews({
        title: item.title,
        date: item.date,
        source: item.source,
        summary: item.summary,
        destination: item.destination,
      }, async () => undefined, locale);
      if (result.status === 'rejected') {
        return { state: item.state, code: result.error.code };
      }
      items = items.map((row) => (row.id === id ? { ...row, state: 'published' } : row));
      return { state: 'published' as const, code: null };
    },
    withdraw(id: string) {
      items = items.map((item) => (item.id === id ? { ...item, state: 'withdrawn' } : item));
    },
    write(id: string, en: string, pt: string) {
      items = items.map((item) => (item.id === id ? { ...item, en, pt } : item));
    },
  };
}
