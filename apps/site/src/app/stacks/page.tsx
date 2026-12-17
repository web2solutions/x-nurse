import type { Metadata } from 'next';
import { pageMeta } from '../../lib/seo';
import { StackIndex } from '../../components/stack-index';
import type { StackParams } from '../../lib/stack-list';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = pageMeta('Stacks', '/stacks');

export default async function Page({ searchParams }: {
  searchParams: Promise<StackParams>;
}) {
  return <StackIndex params={await searchParams} />;
}
