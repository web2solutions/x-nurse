import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from 'cn';
import type { SparkView } from '../../../history.ts';
import { ranges, type RangeValue } from '../../chart.tsx';
import { useAsk, useNow } from '../../live.ts';
import { isHere, useHash } from '../../shell/route.ts';
import { decimal, type Tone } from '../../words.ts';
import Spark from './spark.tsx';
import { toneText } from './state.tsx';

const minute = 60_000;
/** The small lines of a screen, in one question for each minute. */
export function useSparks(keys: readonly string[], range: RangeValue): Record<string, SparkView> {
  const now = useNow();
  const end = Math.floor(now / minute) * minute + minute;
  const { value } = useAsk<Record<string, SparkView>>(keys.length === 0 ? null : {
    kind: 'sparks', keys: [...keys], from: end - Number(range) * minute, to: end,
  });
  return value ?? {};
}

const strokes: Readonly<Record<Tone, string>> = {
  good: 'var(--chart-2)', warn: 'var(--warn)', bad: 'var(--bad)', calm: 'var(--chart-1)',
};

/** How much a measure changed, against a period of the same length before this one. */
export function Change({ spark, good = 'none', range }: { spark: SparkView | undefined; good?: 'up' | 'down' | 'none'; range: RangeValue }) {
  if (!spark || spark.now === null || spark.before === null || spark.before === 0) return null;
  const change = ((spark.now - spark.before) / Math.abs(spark.before)) * 100;
  const flat = Math.abs(change) < 1;
  const Icon = (flat && Minus) || (change > 0 && ArrowUpRight) || ArrowDownRight;
  const better = (good === 'none' || flat) ? 'calm' : (((change > 0) === (good === 'up') && 'good') || 'warn');
  const name = ranges.find(({ value }) => value === range)?.name ?? '';
  return (
    <span title={`Média contra os ${name} anteriores`} className={cn('inline-flex items-center gap-0.5 text-xs font-medium tabular-nums', toneText[better])}>
      <Icon aria-hidden="true" className="size-3" />
      <span className="sr-only">Mudança contra o período anterior: {change > 0 ? 'mais' : 'menos'} </span>
      {flat ? 'igual' : `${Math.abs(change) >= 1000 ? '> 999' : decimal(Math.abs(change), Math.abs(change) < 10 ? 1 : 0)}%`}
    </span>
  );
}

/** One number with its trend, its limit, and the way to its cause (040/FR-025). */
export function Kpi({
  icon, label, value, note, href, spark, top, tone = 'calm', good = 'none', range, children,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  note?: ReactNode;
  href: string;
  spark?: SparkView | undefined;
  top?: number;
  tone?: Tone;
  good?: 'up' | 'down' | 'none';
  range: RangeValue;
  /** In place of the small line. */
  children?: ReactNode;
}) {
  const hash = useHash();
  const shape = 'group relative flex min-w-0 flex-col gap-1 overflow-hidden rounded-xl bg-card p-3 text-foreground ring-1 ring-foreground/10';
  const body = (
    <>
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <span aria-hidden="true" className={cn('grid size-6 place-items-center rounded-md bg-muted [&_svg]:size-3.5', tone !== 'calm' && toneText[tone])}>{icon}</span>
        {label}
        <span className="ml-auto"><Change spark={spark} good={good} range={range} /></span>
      </span>
      <span className="flex items-baseline gap-2">
        <strong className={cn('whitespace-nowrap text-[26px] leading-8 font-semibold tracking-tight tabular-nums', tone === 'bad' && 'text-bad', tone === 'warn' && 'text-warn')}>{value}</strong>
        {note ? <span className="min-w-0 truncate text-xs text-muted-foreground">{note}</span> : null}
      </span>
      {children ?? <Spark className="mt-auto h-7" values={spark?.points.map(([, average]) => average) ?? []} color={strokes[tone]} {...(top === undefined ? {} : { top })} />}
    </>
  );
  // A link to what is already on the screen would do nothing, so it is only a number (040/FR-032).
  return isHere(href, hash) ? <div className={shape}>{body}</div>
    : <a href={href} className={cn(shape, 'no-underline transition-shadow hover:ring-ring')}>{body}</a>;
}
