import readPageList from '../../../lib/pages/page-list';
import { readFailures } from '../../../lib/pages/read-failures';

export const dynamic = 'force-dynamic';

/**
 * The pages that `StaticPages` makes (spec 039). It holds only public addresses, and nginx refuses
 * `/internal/` from outside the server.
 */
export async function GET(): Promise<Response> {
  const before = readFailures();
  try {
    const list = await readPageList();
    if (readFailures() === before) return Response.json(list);
  } catch {
    // The answer below says it: a list that misses a read would remove good pages.
  }
  return Response.json({ code: 'unavailable' }, { status: 503 });
}
