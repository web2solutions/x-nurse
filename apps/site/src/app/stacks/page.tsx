import type { Metadata } from 'next';
import { pageMeta } from '../../lib/seo';
import { StackIndex } from '../../components/stack-index';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = pageMeta('Stacks', '/stacks');

export default function Page() {
  return <StackIndex />;
}
