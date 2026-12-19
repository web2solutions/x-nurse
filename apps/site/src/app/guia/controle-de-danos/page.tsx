import type { Metadata } from 'next';
import { CompoundGuidePage } from '../../../components/guides/compound-guide-page';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Guia de controle de danos',
  description: 'Abra o colateral publicado e chegue à ficha do item.',
  alternates: { canonical: '/guia/controle-de-danos' },
};

export default function Page() {
  return <CompoundGuidePage kind="supply" />;
}
