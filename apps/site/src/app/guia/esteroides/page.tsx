import type { Metadata } from 'next';
import { CompoundGuidePage } from '../../../components/guides/compound-guide-page';
import { pageMeta } from '../../../lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta(
    'Guia de esteroides',
    '/guia/esteroides',
    'Arraste o tempo e veja cada ampola esvaziar pela meia-vida publicada.',
  );
}

export default function Page() {
  return <CompoundGuidePage kind="steroid" />;
}
