import type { Metadata } from 'next';
import { PeptideGuidePage } from '../../../components/guides/peptide-guide-page';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Guia de peptídeos',
  description: 'Gire a corrente de cada peptídeo, toque nos aminoácidos e abra a ficha.',
  alternates: { canonical: '/guia/peptideos' },
};

export default function Page() {
  return <PeptideGuidePage />;
}
