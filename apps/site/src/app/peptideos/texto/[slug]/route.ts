import { catalog } from '../../../../lib/catalog';
import { peptideReading } from '../../../../lib/peptide-reading';
import { requestLocale } from '../../../../lib/site-request-locale';

/**
 * The published reading of one peptide (005/FR-029, AC-029.11).
 * The list asks for the peptide in front. Focus also asks for what it is and how it acts.
 * The site server reads the catalog; the browser does not call the API from this page.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug: name } = await params;
  const slug = name.replace(/\.json$/u, '');
  if (!/^[\w-]+$/u.test(slug)) return new Response(null, { status: 404 });
  try {
    const product = await catalog.publicProduct(slug);
    if (!product || product.type !== 'peptide') return new Response(null, { status: 404 });
    const { places } = await catalog.publicCollaterals();
    return Response.json(peptideReading(product, places, await requestLocale()), {
      headers: {
        'cache-control': 'no-store',
        'x-robots-tag': 'noindex',
      },
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}
