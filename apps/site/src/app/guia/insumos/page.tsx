import type { Metadata } from 'next';
import { CompoundGuidePage } from '../../../components/guides/compound-guide-page';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Guia de insumos',
  description: 'Abra a gaveta de cada classe e chegue à ficha do insumo.',
  alternates: { canonical: '/guia/insumos' },
};

export default function Page() {
  return <CompoundGuidePage kind="supply" />;
}
