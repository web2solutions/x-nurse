import type { Metadata } from 'next';
import { CompoundGuidePage } from '../../../components/guides/compound-guide-page';
import { pageMeta } from '../../../lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta(
    'Guia de SARMs',
    '/guia/sarms',
    'Um dia inteiro em um relógio: veja o que resta de cada SARM, hora por hora.',
  );
}

export default function Page() {
  return <CompoundGuidePage kind="SARM" />;
}
