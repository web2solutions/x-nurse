import { loadSearchRecords } from '../../lib/search-data';

export const dynamic = 'force-dynamic';

/** The index of the search, one file for the pages of each language (039/FR-005). */
export async function GET(): Promise<Response> {
  return Response.json(await loadSearchRecords(), { headers: { 'cache-control': 'no-cache' } });
}
