import type { Metadata } from 'next';
import { StackPage } from '../../../components/stack-page';
import { catalog } from '../../../lib/catalog';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const stack = await catalog.publicStack((await params).slug);
  return { title: stack?.name ?? 'Stack' };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <StackPage slug={(await params).slug} />;
}
