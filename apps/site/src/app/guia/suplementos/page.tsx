import type { Metadata } from 'next';
import { CompoundGuidePage } from '../../../components/guides/compound-guide-page';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Guia de suplementos',
  description: 'Escolha o objetivo e veja quais suplementos caem no pote.',
  alternates: { canonical: '/guia/suplementos' },
};

export default function Page() {
  return <CompoundGuidePage kind="supplement" />;
}
