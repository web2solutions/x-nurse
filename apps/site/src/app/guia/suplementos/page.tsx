import type { Metadata } from 'next';
import { CompoundGuidePage } from '../../../components/guides/compound-guide-page';
import { pageMeta } from '../../../lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta(
    'Guia de suplementos',
    '/guia/suplementos',
    'Escolha o objetivo e veja quais suplementos caem no pote.',
  );
}

export default function Page() {
  return <CompoundGuidePage kind="supplement" />;
}
