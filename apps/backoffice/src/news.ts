import { publishNews } from '@x-nurse/domain';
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
};

const empty = {
  title: 'Note',
  date: '2026-11-29',
  source: 'desk',
  summary: 'Short',
  destination: 'public',
  en: '',
  pt: '',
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
    schedule(id: string) {
      items = items.map((item) => (item.id === id ? { ...item, state: 'scheduled' } : item));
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
