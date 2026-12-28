import type { Metadata } from 'next';
import { StackPage } from '../../../components/stack-page';
import { catalog } from '../../../lib/catalog';
import { pageMeta } from '../../../lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const stack = await catalog.publicStack(slug);
  return pageMeta(stack?.name ?? 'Stack', `/stacks/${slug}`);
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <StackPage slug={(await params).slug} />;
}
