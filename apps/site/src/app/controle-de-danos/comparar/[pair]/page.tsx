import type { Metadata } from 'next';
import { ComparePage, compareTitle } from '../../../../components/compare-page';
import { pageMeta } from '../../../../lib/seo';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ pair: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { pair } = await params;
  return pageMeta(await compareTitle(pair), `/controle-de-danos/comparar/${pair}`);
}

export default async function Page({ params }: Props) {
  return <ComparePage pair={(await params).pair} base="/controle-de-danos" />;
}
