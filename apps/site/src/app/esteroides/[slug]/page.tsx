import { ProductPage, productMeta } from '../../../components/product-page';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return productMeta((await params).slug, 'esteroides');
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <ProductPage slug={(await params).slug} section="esteroides" />;
}
