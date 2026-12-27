import type { Metadata } from 'next';
import { siteSay } from '../../../lib/site-say';
import { requestLocale } from '../../../lib/site-request-locale';
import { StackPage } from '../../../components/stack-page';
import { catalog } from '../../../lib/catalog';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const locale = await requestLocale();

  const stack = await catalog.publicStack((await params).slug);
  return { title: stack?.name ?? siteSay(locale, 'Stack') };
}

export default async function Page({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ fase?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const phase = Number(query.fase ?? '0');
  return <StackPage slug={slug} phaseIndex={Number.isInteger(phase) && phase >= 0 ? phase : 0} />;
}
