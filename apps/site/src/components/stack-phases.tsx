'use client';

import type { Stack } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { useAddress } from '../lib/address';
import { siteSay } from '../lib/site-say';
import { publicProductHref } from '../lib/catalog';
import { useSiteLocale } from './site-locale-provider';
import SiteLocale from '../lib/site-locale';
import {
  barBox, doseLabel, horizon, memberHref,
} from '../lib/stack-timeline';
import Link from './page-link';

function overlaps(
  member: Stack['members'][number],
  phase: Stack['phases'][number] | undefined,
): boolean {
  if (!phase || member.weekFrom === null || member.weekTo === null) return true;
  return member.span === phase.span
    && member.weekFrom <= phase.weekTo
    && member.weekTo >= phase.weekFrom;
}

/** Phase selector and one bar per member. The dose stays next to the bar. */
export function StackPhases({ stack }: { stack: Stack }) {
  const locale = useSiteLocale();
  const asked = Number(useAddress().fase ?? '0');
  const phaseIndex = Number.isInteger(asked) && asked >= 0 ? asked : 0;
  const phase = stack.phases[phaseIndex];
  const members = stack.members.filter((member) => overlaps(member, phase));
  const total = horizon(members.map((member) => member.weekTo));
  return (
    <>
      {stack.phases.length > 0 ? (
        <nav aria-label={siteSay(locale, 'Fases')} className="mt-6 flex flex-wrap gap-2">
          {stack.phases.map((item, index) => (
            <Link
              key={item.label}
              href={index === 0
                ? SiteLocale.publicPath(locale, `/stacks/${stack.slug}`)
                : `${SiteLocale.publicPath(locale, `/stacks/${stack.slug}`)}?fase=${index}`}
              aria-current={index === phaseIndex ? 'true' : undefined}
              className={cn(
                'rounded-full border px-3 py-1 text-xs',
                index === phaseIndex ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted',
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      ) : null}
      {members.length === 0 ? (
        <p className="mt-8 text-sm text-muted">{siteSay(locale, 'Esta ficha não traz uma tabela de protocolo.')}</p>
      ) : (
        <ol className="mt-8 space-y-4">
          {members.map((member) => {
            const href = member.productType
              ? publicProductHref(locale, { type: member.productType, slug: member.slug })
              : memberHref(member.slug, member.productType);
            const dose = doseLabel(member.doseMin, member.doseMax, member.unit);
            const box = member.weekFrom !== null && member.weekTo !== null && total > 0
              ? barBox(member.weekFrom, member.weekTo, total)
              : null;
            const name = href
              ? <Link href={href} className="font-medium hover:text-primary">{member.name}</Link>
              : <span className="font-medium">{member.name}</span>;
            return (
              <li key={`${member.slug}-${member.weekFrom}-${dose}`} className="rounded-xl border border-border p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  {name}
                  <span className="font-mono text-sm">{dose}</span>
                </div>
                {member.frequency ? <p className="mt-1 text-sm text-muted">{member.frequency}</p> : null}
                {box ? (
                  <div className="mt-3 h-2 rounded-full bg-muted/40" aria-hidden>
                    <div className="h-full rounded-full bg-primary" style={box} />
                  </div>
                ) : null}
                {member.note ? <p className="mt-2 text-sm text-muted">{member.note}</p> : null}
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
