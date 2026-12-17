import type { Metadata } from 'next';
import { CompoundGuidePage } from '../../../components/guides/compound-guide-page';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Guia de SARMs',
  description: 'Um dia inteiro em um relógio: veja o que resta de cada SARM, hora por hora.',
  alternates: { canonical: '/guia/sarms' },
};

export default function Page() {
  return <CompoundGuidePage kind="SARM" />;
}
