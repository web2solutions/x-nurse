import type { Metadata } from 'next';
import { ComparePage } from '../../../../components/compare-page';
import { compareSlugs } from '../../../../lib/compare';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ pair: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slugs = compareSlugs((await params).pair) ?? [];
  return { title: `Comparar ${slugs.join(' × ')}` };
}

export default async function Page({ params }: Props) {
  return <ComparePage pair={(await params).pair} base="/suplementos" />;
}
