import type { Metadata } from 'next';
import { CompoundGuidePage } from '../../../components/guides/compound-guide-page';
import { pageMeta } from '../../../lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta(
    'Guia de controle de danos',
    '/guia/controle-de-danos',
    'Escolha um sinal do corpo e chegue à ficha de cada item.',
  );
}

export default function Page() {
  return <CompoundGuidePage kind="supply" />;
}
