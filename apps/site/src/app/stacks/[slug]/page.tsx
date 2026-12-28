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

export default async function Page({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ fase?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const phase = Number(query.fase ?? '0');
  return <StackPage slug={slug} phaseIndex={Number.isInteger(phase) && phase >= 0 ? phase : 0} />;
}
