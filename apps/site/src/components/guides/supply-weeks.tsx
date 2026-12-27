import { ArrowRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import Link from '../page-link';
import { catalog, type Product } from '../../lib/catalog';
import { entryPlans, type EntryPlan } from '../../lib/stack-scenes';
import { barBox } from '../../lib/stack-timeline';
import { Heading } from './guide-frame';

const words = {
  week: ['semana', 'semanas'], day: ['dia', 'dias'],
} as const;

/** "semanas 1–8 e 9–12", from the published times. */
const timesLabel = (times: readonly [number, number][], span: EntryPlan['span']): string => {
  const [one, many] = words[span];
  const single = times.length === 1 && times[0]![0] === times[0]![1];
  return `${single ? one : many} ${times.map(([from, to]) => (from === to ? from : `${from}–${to}`)).join(' e ')}`;
};

function Row({
  name, times, plan, strong,
}: {
  name: string; times: [number, number][]; plan: EntryPlan; strong: boolean;
}) {
  return (
    <li className="grid gap-1">
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className={strong ? 'font-semibold' : 'text-muted'}>{name}</span>
        <span className="text-xs text-muted">{timesLabel(times, plan.span)}</span>
      </span>
      <span className="relative block h-4 overflow-hidden rounded-full bg-elevated" aria-hidden>
        {times.map(([from, to]) => (
          <span key={from} className={cn('absolute inset-y-0 rounded-full border-2 border-card', strong ? 'bg-[var(--domain)]' : 'bg-muted/40')} style={barBox(from, to, plan.length)} />
        ))}
      </span>
    </li>
  );
}

/** When each supply enters the published stacks, beside the other compounds (005/AC-028.11). */
export async function SupplyWeeks({ products }: { products: Product[] }) {
  const slugs = new Set(products.map(({ slug }) => slug));
  const cited = (await catalog.publicStacks().catch(() => []))
    .filter(({ memberSlugs }) => memberSlugs.some((slug) => slugs.has(slug)));
  const stacks = await Promise.all(cited.map(({ slug }) => (
    catalog.publicStack(slug).catch(() => null))));
  const plans = entryPlans(stacks.filter((stack) => stack !== null), slugs);
  if (!plans.length) return null;
  return (
    <section className="mx-auto max-w-7xl px-4 py-16 lg:px-8" aria-labelledby="semanas" data-testid="supply-weeks">
      <Heading id="semanas">Quando cada um entra.</Heading>
      <p className="mt-4 text-center text-muted">As semanas de cada item nos stacks publicados.</p>
      <ul className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {plans.map((plan) => (
          <li key={plan.href} className="flex flex-col rounded-3xl border border-border bg-card p-5">
            <Link href={plan.href} className="group flex min-h-11 items-center justify-between gap-3 font-semibold leading-snug hover:text-[var(--domain)]">
              {plan.name}<ArrowRight className="size-4 shrink-0 text-[var(--domain)]" aria-hidden />
            </Link>
            <ul className="mt-4 space-y-3">
              {plan.entries.map((entry) => (
                <Row key={entry.slug} name={entry.name} times={entry.times} plan={plan} strong />
              ))}
              {plan.others.length ? <Row name="Outros compostos" times={plan.others} plan={plan} strong={false} /> : null}
            </ul>
            <p className="mt-auto flex justify-between pt-3 text-xs text-muted" aria-hidden><span>{words[plan.span][0]} 1</span><span>{words[plan.span][0]} {plan.length}</span></p>
          </li>
        ))}
      </ul>
    </section>
  );
}
