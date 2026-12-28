import { revalidateTag } from 'next/cache';
import { sitePages } from '../../../lib/pages/site-pages';
import handleRefresh from './refresh-handler';

export async function POST(request: Request) {
  // { expire: 0 }: the hook is a webhook from the API, not a Server Action, so updateTag is
  // not available; expiring immediately makes the next load a blocking re-fetch, which is
  // what AC-019.1 promises ("the site shows it on the next load"). The 'max' profile would
  // serve the stale read once more while revalidating in the background.
  return handleRefresh(request, {
    revalidate: (tag) => revalidateTag(tag, { expire: 0 }),
    pages: sitePages(),
  });
}
