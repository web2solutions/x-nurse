import Link from 'next/link';
import { cn } from '@x-nurse/ui';
import { PropArt } from '@x-nurse/ui/scenes';
import { requestLocale } from '../../lib/site-request-locale';
import { siteSay } from '../../lib/site-say';
import type { Stall } from '../../lib/food-scenes';
import { foodPhoto } from '../catalog-art';

/** A street market: one stall for each category of the result, and a stall filters it. */
export async function Market({
  stalls, chosen = '', compact = false, to,
}: {
  stalls: Stall[]; chosen?: string;
  /** One row of small stalls, below a scene. */
  compact?: boolean;
  to: (category: string) => string;
}) {
  const locale = await requestLocale();

  return (
    <nav aria-label={siteSay(locale, 'Bancas da feira')} className="px-4 pb-6 sm:px-8 sm:pb-8">
      <ul className={compact ? 'flex gap-3 overflow-x-auto pb-2' : 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5'}>
        {stalls.map(({ category, count }) => {
          const photo = foodPhoto(category);
          const active = category === chosen;
          return (
            <li key={category} className={compact ? 'w-36 shrink-0' : undefined}>
              <Link href={to(active ? '' : category)} scroll={!compact} aria-current={active ? 'true' : undefined} className={cn('group block overflow-hidden rounded-b-2xl rounded-t-lg border-2 bg-card', active ? 'border-[var(--domain)]' : 'border-border hover:border-[var(--domain)]')}>
                <span className="block h-5 bg-[repeating-linear-gradient(90deg,var(--domain)_0_20px,#f4f8ff_20px_40px)] shadow-[0_6px_10px_rgb(0_0_0/0.35)]" aria-hidden />
                <span className={cn('relative block overflow-hidden', compact ? 'h-20' : 'h-28 sm:h-36')}>
                  {photo
                    ? <img src={photo} alt="" width={640} height={480} className="size-full object-cover transition-transform duration-500 group-hover:scale-110 motion-reduce:transition-none" />
                    : <PropArt prop={{ kind: 'jar', color: '#f472b6', pills: count }} className="mx-auto h-full" />}
                </span>
                <span className="flex items-baseline justify-between gap-2 px-3 py-2.5">
                  <span className="min-w-0 text-sm font-semibold leading-tight">{category}</span>
                  <span className="public-display text-xl text-[var(--domain)]">{count}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
