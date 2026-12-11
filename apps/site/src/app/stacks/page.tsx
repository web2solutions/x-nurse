import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHeader } from '@x-nurse/ui';
import { catalog } from '../../lib/catalog';
import { categoryLabel, riskLabel } from '../../lib/stack-timeline';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Stacks' };

export default async function Page() {
  const stacks = await catalog.publicStacks().catch(() => []);
  if (stacks.length === 0) notFound();
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10">
      <PageHeader
        eyebrow="Catálogo"
        title="Stacks"
        description="Combinações informativas. Não são prescrição nem oferta de dose."
      />
      <ul className="mt-8 divide-y divide-border rounded-xl border border-border">
        {stacks.map((stack) => {
          const risk = riskLabel(stack.risk);
          const span = stack.weekFrom && stack.weekTo
            ? `${stack.span === 'day' ? 'Dias' : 'Semanas'} ${stack.weekFrom}–${stack.weekTo}`
            : null;
          return (
            <li key={stack.slug}>
              <Link href={`/stacks/${stack.slug}`} className="block px-4 py-4 hover:bg-elevated/40">
                <span className="font-medium">{stack.name}</span>
                <span className="mt-1 block text-sm text-muted">
                  {[stack.categories.map(categoryLabel).join(' · '), span, risk].filter(Boolean).join(' · ')}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
