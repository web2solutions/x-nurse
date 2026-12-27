import { ArrowRight } from 'lucide-react';
import { Button, cn } from '@x-nurse/ui';
import { APP_URL } from '../../lib/urls';
import { AccountOffer } from '../account-nav';
import {
  dailyNeeds, mainNeeds, mineralKeys, needLevel, referenceProfile, referenceSource, vitaminKeys,
  type DailyNeed, type Micronutrients, type NeedLevel,
} from '../../lib/daily-reference';

const figure = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

const groups = [['Vitaminas', vitaminKeys], ['Minerais e fibra', mineralKeys]] as const;

export const needColors: Record<NeedLevel, string> = {
  none: 'bg-transparent',
  low: 'bg-muted/70',
  some: 'bg-[color-mix(in_oklab,var(--color-warning)_22%,#f59e0b)]',
  high: 'bg-success',
  full: 'bg-success',
  over: 'bg-danger',
};

const ringColors: Record<NeedLevel, string> = {
  none: 'text-transparent',
  low: 'text-muted',
  some: 'text-[color-mix(in_oklab,var(--color-warning)_22%,#f59e0b)]',
  high: 'text-success',
  full: 'text-success',
  over: 'text-danger',
};

/** The part of the day as a ring, with the number inside it. A whole day fills the disc. */
function DayRing({ percent, level }: { percent: number; level: NeedLevel }) {
  const whole = percent >= 100;
  const text = `${figure.format(percent)}%`;
  return (
    <span className="relative grid size-14 shrink-0 place-items-center max-sm:size-11">
      <svg viewBox="0 0 56 56" className={cn('absolute inset-0 -rotate-90', ringColors[level])} aria-hidden>
        <circle cx="28" cy="28" r="25" fill={whole ? 'currentColor' : 'none'} strokeWidth="5" className={whole ? 'stroke-success' : 'stroke-border/60'} />
        {whole ? null : (
          <circle cx="28" cy="28" r="25" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" pathLength="100" strokeDasharray={`${percent} 100`} />
        )}
      </svg>
      <span className={cn('relative font-bold tabular-nums', text.length > 5 ? 'text-[0.6875rem] max-sm:text-[0.5625rem]' : 'text-sm max-sm:text-xs', whole ? 'text-background' : 'text-foreground')}>
        {text}
      </span>
    </span>
  );
}

/** What each color says. */
export function NeedLegend({ sodium }: { sodium: boolean }) {
  const entries: [NeedLevel, string][] = [
    ['high', '20% do dia ou mais'],
    ['some', 'De 5 a 19%'],
    ['low', 'Menos de 5%'],
    ...(sodium ? [['over', 'Sódio: 100% ou mais'] satisfies [NeedLevel, string]] : []),
  ];
  return (
    <ul aria-label="O que cada cor diz" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {entries.map(([level, text]) => (
        <li key={level} className="flex items-center gap-1.5">
          <span className={cn('size-2.5 rounded-full', needColors[level])} aria-hidden />
          {text}
        </li>
      ))}
    </ul>
  );
}

const quantity = ({ amount, need, unit }: DailyNeed) => (
  `${amount === null ? '—' : figure.format(amount)} / ${figure.format(need)} ${unit}`
);

/** The ones 100 g covers most, large, so they are read first. */
function MainNeeds({ needs, className }: { needs: DailyNeed[]; className: string }) {
  return (
    <dl aria-label="Os que este alimento mais cobre" className={cn('grid gap-2', className)}>
      {needs.map((need) => (
        <div key={need.key} data-need={need.key} data-level={needLevel(need)} className={cn(
          'grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 rounded-2xl p-2.5 leading-tight max-sm:gap-x-2 max-sm:p-2',
          (need.percent ?? 0) >= 20
            ? 'bg-[color-mix(in_srgb,var(--domain,var(--color-success))_26%,var(--color-background))]'
            : 'bg-background/70',
        )}
        >
          <dt className="col-start-2 self-end truncate text-sm font-semibold max-sm:text-xs">{need.label}</dt>
          <dd className="col-start-1 row-span-2 row-start-1"><DayRing percent={need.percent!} level={needLevel(need)} /></dd>
          <dd className="col-start-2 mt-0.5 truncate text-xs tabular-nums text-foreground/80 max-sm:text-[0.6875rem]">{quantity(need)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The others, one quiet line each: nothing is left out. */
function OtherNeeds({ label, needs }: { label: string; needs: DailyNeed[] }) {
  if (needs.length === 0) return null;
  return (
    <div>
      <h3 className="mb-0.5 text-sm font-semibold">{label}</h3>
      <dl aria-label={label} className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
        {needs.map((need) => (
          <div key={need.key} data-need={need.key} data-level={needLevel(need)} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-2 py-1 text-[0.8125rem] leading-tight">
            <dt className="truncate font-medium">{need.label}</dt>
            <dd className="text-xs tabular-nums text-muted">{quantity(need)}</dd>
            <dd className="min-w-9 text-right font-semibold tabular-nums">
              {need.percent === null ? <span className="text-xs font-normal text-muted">sem dado</span> : `${figure.format(need.percent)}%`}
              <span className="sr-only"> do dia</span>
            </dd>
            <dd aria-hidden className="col-span-3 mt-1 h-1 overflow-hidden rounded-full bg-border/70">
              <span className={cn('block h-full rounded-full', needColors[needLevel(need)])} style={{ width: `${Math.min(100, need.percent ?? 0)}%`, minWidth: need.amount ? '0.25rem' : 0 }} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const reference = 'Em 100 g / valor diário de referência';

/** Whom the daily values describe, always beside them. */
export function ReferenceProfile({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-xl border border-[var(--domain,var(--color-border))] bg-background/60 px-3 py-2 text-xs', className)}>
      <h3 className="font-semibold">Perfil considerado</h3>
      <dl className="contents">
        {referenceProfile.map(([name, value]) => (
          <div key={name} className="flex gap-1">
            <dt className="text-muted">{`${name}:`}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <a href={referenceSource.href} target="_blank" rel="noreferrer" className="text-muted underline underline-offset-2 hover:text-foreground">{`Fonte: ${referenceSource.name}`}</a>
    </div>
  );
}

/** The way to the amounts for one person: the account, then the profile, then the numbers. */
export function ProfileOffer({ className }: { className?: string }) {
  const profile = '/nutricao/avaliacao';
  return (
    <AccountOffer
      anonymousHref={`${APP_URL}/criar-conta?retorno=${encodeURIComponent(profile)}`}
      anonymousLabel="Ver valores para o meu perfil"
      signedInHref={`${APP_URL}${profile}`}
      signedInLabel="Ver valores para o meu perfil"
      className={cn('inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--domain,var(--color-primary))] px-4 text-sm font-semibold text-[#0b1020] hover:opacity-90', className)}
    />
  );
}

/** The few vitamins and minerals 100 g covers most, and the button that says how many there are. */
export function NeedsSummary({
  amounts, onOpen, className,
}: { amounts: Micronutrients; onOpen: () => void; className?: string }) {
  const main = mainNeeds(amounts);
  return (
    <section aria-label="Vitaminas e minerais" className={cn('border-t border-border pt-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="font-semibold">Vitaminas e minerais</h2>
          <p className="text-xs text-muted">{reference}</p>
        </div>
        <button type="button" onClick={onOpen} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--domain)] px-4 text-sm font-semibold hover:bg-[color-mix(in_srgb,var(--domain)_18%,transparent)] max-md:w-full max-md:justify-center">
          {`Ver ${vitaminKeys.length} vitaminas e ${mineralKeys.length - 1} minerais`}
          <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>
      <ReferenceProfile className="mt-3" />
      {main.length > 0
        ? <MainNeeds needs={main} className="mt-3 grid-cols-2 md:grid-cols-4" />
        : <p className="mt-3 text-sm text-muted">Sem quantidade relevante em 100 g.</p>}
    </section>
  );
}

/**
 * Every vitamin and mineral of the food in focus, and its fiber. The amounts are undefined while
 * they are on their way.
 */
export function NeedsPanel({
  amounts, failed, onRetry,
}: {
  amounts: Micronutrients | undefined; failed: boolean; onRetry: () => void;
}) {
  const highSodium = dailyNeeds(['sodium'], amounts ?? {})
    .some((need) => needLevel(need) === 'over');
  const main = mainNeeds(amounts ?? {}, 6);
  const large = new Set(main.map(({ key }) => key));
  return (
    <section aria-label="Vitaminas e minerais" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="font-semibold">Vitaminas e minerais</h2>
          <p className="text-xs text-muted">{reference}</p>
        </div>
        <ProfileOffer className="max-md:w-full" />
      </div>
      <ReferenceProfile />
      {amounts ? (
        <>
          {main.length > 0 ? <MainNeeds needs={main} className="grid-cols-2 lg:grid-cols-3" /> : null}
          <NeedLegend sodium={highSodium} />
          {groups.map(([name, keys]) => (
            <OtherNeeds
              key={name}
              label={main.length > 0 ? `Demais ${name.toLocaleLowerCase('pt-BR')}` : name}
              needs={dailyNeeds(keys.filter((key) => !large.has(key)), amounts)}
            />
          ))}
        </>
      ) : (
        <div role="status" className="flex min-h-80 flex-wrap items-center gap-3 text-sm text-muted">
          {failed ? (
            <>
              Não foi possível carregar as vitaminas e os minerais.
              <Button type="button" variant="outline" onClick={onRetry}>Tentar de novo</Button>
            </>
          ) : 'Carregando vitaminas e minerais…'}
        </div>
      )}
    </section>
  );
}
