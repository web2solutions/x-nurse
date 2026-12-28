import type { Metadata } from 'next';
import { PeptideGuidePage } from '../../../components/guides/peptide-guide-page';
import { pageMeta } from '../../../lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta(
    'Guia de peptídeos',
    '/guia/peptideos',
    'Gire a corrente de cada peptídeo, toque nos aminoácidos e abra a ficha.',
  );
}

export default function Page() {
  return <PeptideGuidePage />;
}
