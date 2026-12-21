import type { Metadata } from 'next';
import { ComparePage, compareTitle } from '../../../../components/compare-page';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ pair: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: await compareTitle((await params).pair) };
}

export default async function Page({ params }: Props) {
  return <ComparePage pair={(await params).pair} base="/controle-de-danos" />;
}
