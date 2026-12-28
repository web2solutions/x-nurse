import { GuideModel } from '@x-nurse/ui/guide';
import { catalog } from '../../../lib/catalog';

/**
 * The published 3D structure of one item as text, for the cards of the lists (005/FR-029). It is
 * the same source the item page draws; an item without one answers not-found.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let product;
  try {
    product = await catalog.publicProduct(slug);
  } catch {
    // An item that is not published gives null. A read that failed keeps the file (039/FR-004).
    return new Response(null, { status: 503 });
  }
  const structure = product ? new GuideModel(product.guide).scalar('moleculeStructure') : '';
  if (!structure) return new Response(null, { status: 404 });
  return new Response(structure, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      // The browser asks each time, so a published change shows on the next load (005/AC-019.1).
      'cache-control': 'no-cache',
      'x-robots-tag': 'noindex',
    },
  });
}
