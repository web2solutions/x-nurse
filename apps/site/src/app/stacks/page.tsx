import type { Metadata } from 'next';
import { pageMeta } from '../../lib/seo';
import { StackIndex } from '../../components/stack-index';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  return pageMeta('Stacks', '/stacks');
}

export default function Page() {
  return <StackIndex />;
}
