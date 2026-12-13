import type { Metadata } from 'next';
import { StackIndex } from '../../components/stack-index';
import type { StackParams } from '../../lib/stack-list';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Stacks' };

export default async function Page({ searchParams }: {
  searchParams: Promise<StackParams>;
}) {
  return <StackIndex params={await searchParams} />;
}
