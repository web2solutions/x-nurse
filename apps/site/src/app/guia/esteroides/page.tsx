import type { Metadata } from 'next';
import { CompoundGuidePage } from '../../../components/guides/compound-guide-page';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Guia de esteroides',
  description: 'Arraste o tempo e veja cada ampola esvaziar pela meia-vida publicada.',
  alternates: { canonical: '/guia/esteroides' },
};

export default function Page() {
  return <CompoundGuidePage kind="steroid" />;
}
