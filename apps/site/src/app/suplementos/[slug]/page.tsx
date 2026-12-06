import { ProductPage, productMeta, productParams } from '../../../components/product-page';

export const generateStaticParams = () => productParams('supplement');
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return productMeta((await params).slug);
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <ProductPage slug={(await params).slug} type="supplement" />;
}
