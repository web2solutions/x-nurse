import { loadSearchRecords } from '../../lib/search-data';

export const dynamic = 'force-dynamic';

/** The index of the search, one file for every page (039/FR-005). */
export async function GET(): Promise<Response> {
  return Response.json(await loadSearchRecords(), { headers: { 'cache-control': 'no-cache' } });
}
