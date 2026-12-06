import { publicNews, publishNews, type PublicNews } from '@x-nurse/domain';

export const newsScreen = 'news' as const;

const fields = ['title', 'date', 'source', 'summary', 'destination'] as const;

export async function saveNews(
  input: Record<string, string>,
): Promise<{ saved: Record<string, string> | null; code: string | null }> {
  const result = await publishNews(input, async () => undefined);
  if (result.status === 'rejected') {
    return { saved: null, code: result.error.code };
  }
  return { saved: result.value, code: null };
}

export function readNews(items: readonly PublicNews[]): PublicNews[] {
  return publicNews(items);
}

export { fields as newsFields };
