import {
  useId, useState, type KeyboardEvent, type PointerEvent, type ReactNode,
} from 'react';
import { cn } from '@x-nurse/ui';
import { shiftDay } from './amounts';
import {
  axisDays, axisTicks, dayCount, pointAt, shortDay, type Point,
} from './evolution-data';
import { say, spokenTree } from '../../say';

/** Categorical colors in fixed order, validated on the card surface for color vision. */
export const seriesColors = spokenTree([
  'var(--series-blue)', 'var(--series-orange)', 'var(--series-green)',
  'var(--series-gold)', 'var(--series-pink)',
] as const);

const patterns = [undefined, '8 3', '2 3', '9 3 2 3', '12 3 4 3'];

export type Series = {
  name: string;
  color: string;
  points: readonly Point[];
  /** Marks each record while there is room for the marks; a computed line has none. */
  dots?: boolean;
};

export type ChartRange = { from: string; to: string };

const pathOf = (points: readonly { x: number; y: number }[]): string => (
  points.map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`).join('')
);

export function Legend({ items }: {
  items: readonly { name: string; color: string; shape?: 'line' | 'dashed' | 'box' }[];
}) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {items.map((item, index) => (
        <li key={item.name} className="flex items-center gap-1.5">
          {item.shape === 'box' ? (
            <span aria-hidden className="size-2.5 rounded-sm" style={{ background: item.color }} />
          ) : (
            <svg aria-hidden width="30" height="8">
              <path d="M0 4H30" stroke={item.color} strokeWidth="2" strokeDasharray={item.shape === 'dashed' ? '6 4' : patterns[index % patterns.length]} />
            </svg>
          )}
          {item.name}
        </li>
      ))}
    </ul>
  );
}

/**
 * Lines over the days of a range. The chosen day is a vertical line shared by every chart of the
 * screen. With `slider` the chart takes the keyboard: arrows move a day, Page keys move a week.
 */
export function LineChart({
  label, range, series, reference, chosen, onChoose, format, className, slider, children,
}: {
  label: string;
  range: ChartRange;
  series: readonly Series[];
  reference?: { name: string; value: number } | undefined;
  chosen: string;
  onChoose: (day: string) => void;
  format: (value: number) => string;
  className?: string;
  /** What the chosen day says aloud; only the main timeline has it. */
  slider?: string;
  children?: ReactNode;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const readout = useId();
  const { from, to } = range;
  const count = dayCount(from, to);
  const values = [
    ...series.flatMap(({ points }) => points.map(({ value }) => value)),
    ...(reference === undefined ? [] : [reference.value]),
  ];
  // With nothing recorded the days can still be chosen, over a scale with no numbers.
  const ticks = values.length === 0 ? [] : axisTicks(Math.min(...values), Math.max(...values));
  const low = ticks[0] ?? 0;
  const high = ticks.at(-1) ?? 1;
  const xOf = (day: string) => (count === 1 ? 50 : ((dayCount(from, day) - 1) / (count - 1)) * 100);
  const yOf = (value: number) => 100 - ((value - low) / (high - low)) * 100;
  const dayUnder = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    return shiftDay(from, Math.round(share * (count - 1)));
  };
  const onKey = (event: KeyboardEvent) => {
    const moves: Record<string, string> = {
      ArrowLeft: shiftDay(chosen, -1),
      ArrowDown: shiftDay(chosen, -1),
      ArrowRight: shiftDay(chosen, 1),
      ArrowUp: shiftDay(chosen, 1),
      PageDown: shiftDay(chosen, -7),
      PageUp: shiftDay(chosen, 7),
      Home: from,
      End: to,
    };
    const next = moves[event.key];
    if (next !== undefined) {
      event.preventDefault();
      setHover(null);
      onChoose([from, [next, to].sort()[0]!].sort()[1]!);
    }
  };
  const marked = series.filter((one) => one.dots === true && one.points.length <= 45);
  const shown = hover ?? chosen;
  const inside = shown >= from && shown <= to;
  const rows = series.flatMap((one) => {
    const point = pointAt(one.points, shown);
    return point === undefined ? [] : [{ ...one, point }];
  });
  const keyboard = slider === undefined ? { 'aria-hidden': true } : {
    role: 'slider',
    tabIndex: 0,
    'aria-label': label,
    'aria-valuemin': 1,
    'aria-valuemax': count,
    'aria-valuenow': dayCount(from, chosen),
    'aria-valuetext': slider,
    onKeyDown: onKey,
  };
  return (
    <div className="flex gap-2">
      <div className={cn('relative min-w-9 w-auto shrink-0 text-right font-mono text-[11px] tabular-nums text-subtle', className)} aria-hidden>
        {ticks.map((tick) => (
          <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${yOf(tick)}%` }}>
            {format(tick)}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div
          {...keyboard}
          data-testid={slider === undefined ? undefined : 'timeline'}
          className={cn('relative cursor-crosshair touch-pan-y rounded outline-offset-4 focus-visible:outline-2 focus-visible:outline-focus', className)}
          onPointerMove={(event) => {
            if (event.pointerType !== 'touch') setHover(dayUnder(event));
          }}
          onPointerLeave={() => setHover(null)}
          onPointerUp={(event) => onChoose(dayUnder(event))}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio={'none'} className="absolute inset-0 size-full overflow-visible" aria-hidden>
            {ticks.map((tick) => (
              <path key={tick} d={`${'M0 '}${yOf(tick)}${'H100'}`} className="stroke-border" strokeWidth="1" vectorEffect={'non-scaling-stroke'} />
            ))}
            {reference === undefined ? null : (
              <path d={`${'M0 '}${yOf(reference.value)}${'H100'}`} className="stroke-muted" strokeWidth="1.5" strokeDasharray="6 4" vectorEffect={'non-scaling-stroke'} />
            )}
            {series.map((one, index) => (
              <path key={one.name} strokeDasharray={patterns[index % patterns.length]} d={pathOf(one.points.map((point) => ({ x: xOf(point.day), y: yOf(point.value) })))} fill="none" stroke={one.color} strokeWidth="2" strokeLinejoin={'round'} strokeLinecap={'round'} vectorEffect={'non-scaling-stroke'} />
            ))}
          </svg>
          {marked.map((one) => one.points.map((point) => (
            <span
              key={`${one.name} ${point.day}`}
              aria-hidden
              className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card"
              style={{ left: `${xOf(point.day)}%`, top: `${yOf(point.value)}%`, background: one.color }}
            />
          )))}
          {reference === undefined ? null : (
            <span aria-hidden className="absolute right-0 -translate-y-full rounded bg-card/80 px-1 text-[11px] text-muted" style={{ top: `${yOf(reference.value)}%` }}>
              {`${reference.name} ${format(reference.value)}`}
            </span>
          )}
          {chosen >= from && chosen <= to ? (
            <span aria-hidden className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-foreground" style={{ left: `${xOf(chosen)}%` }} />
          ) : null}
          {hover === null ? null : (
            <span aria-hidden className="absolute inset-y-0 w-px bg-muted" style={{ left: `${xOf(hover)}%` }} />
          )}
          {hover !== null && inside && rows.length > 0 ? (
            <div
              id={readout}
              aria-hidden
              className="pointer-events-none absolute top-1 z-10 w-max max-w-56 rounded-lg border border-input bg-elevated px-3 py-2 text-xs shadow-lg"
              style={xOf(hover) > 55 ? { right: `${102 - xOf(hover)}%` } : { left: `${xOf(hover) + 2}%` }}
            >
              <p className="mb-1 font-medium">{shortDay(hover)}</p>
              {rows.map((row) => (
                <p key={row.name} className="flex items-center gap-2">
                  <span className="w-3 border-t-2" style={{ borderColor: row.color }} />
                  <span className="font-semibold tabular-nums">{format(row.point.value)}</span>
                  <span className="text-muted">
                    {`${row.name}${row.point.day === hover ? '' : `, ${shortDay(row.point.day)}`}`}
                  </span>
                </p>
              ))}
            </div>
          ) : null}
          {children}
        </div>
        <div className="relative mt-2 h-4 font-mono text-[11px] tabular-nums text-subtle" aria-hidden>
          {axisDays(from, to, 4).map((day, index, all) => (
            <span
              key={day}
              className={cn('absolute', index === all.length - 1 && all.length > 1 && '-translate-x-full', index > 0 && index < all.length - 1 && '-translate-x-1/2')}
              style={{ left: `${xOf(day)}%` }}
            >
              {shortDay(day)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export type Column = {
  key: string;
  label: string;
  spoken: string;
  value: number | null;
  target: number | null;
  chosen?: boolean;
  onChoose?: () => void;
};

/** Columns with the target of each one drawn over them. A column with no value is a gap. */
export function ColumnChart({
  columns, color, format, every = 1,
}: {
  columns: readonly Column[];
  color: string;
  format: (value: number) => string;
  /** Names one column in this many, so the labels do not touch. */
  every?: number;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const ticks = axisTicks(0, Math.max(1, ...columns.flatMap(({ value, target }) => (
    [value ?? 0, target ?? 0]
  ))));
  const top = ticks.at(-1)!;
  const shown = columns.find(({ key }) => key === hover) ?? columns.find((one) => one.chosen);
  return (
    <div aria-hidden>
      <p className="mb-2 min-h-5 text-xs text-muted">{shown?.spoken ?? ''}</p>
      <div className="flex gap-2">
        <div className="relative h-44 w-9 shrink-0 text-right font-mono text-[11px] tabular-nums text-subtle">
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - (tick / top) * 100}%` }}>{format(tick)}</span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1" onPointerLeave={() => setHover(null)}>
          <div className="absolute inset-x-0 top-0 h-44">
            {ticks.map((tick) => (
              <span key={tick} className="absolute inset-x-0 border-t border-border" style={{ top: `${100 - (tick / top) * 100}%` }} />
            ))}
          </div>
          <div className="relative flex">
            {columns.map((column, index) => (
              <div
                key={column.key}
                className={cn('min-w-0 flex-1', column.onChoose && 'cursor-pointer')}
                onPointerEnter={() => setHover(column.key)}
                onPointerUp={column.onChoose}
              >
                <div className={cn('relative flex h-44 items-end justify-center px-px', (column.key === hover || column.chosen) && 'bg-elevated')}>
                  {column.value === null ? null : (
                    <span
                      className={cn('w-full max-w-6 rounded-t', column.chosen === false && columns.some((one) => one.chosen) && 'opacity-70')}
                      style={{ height: `${Math.max(0.5, (column.value / top) * 100)}%`, background: color }}
                    />
                  )}
                  {column.target === null ? null : (
                    <span className="absolute inset-x-0 border-t-2 border-foreground/80" style={{ bottom: `${(column.target / top) * 100}%` }} />
                  )}
                </div>
                <span className="mt-1 block h-4 overflow-visible whitespace-nowrap text-center text-[11px] text-subtle">
                  {index % every === 0 ? column.label : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The numbers behind a chart, always reachable (014/NFR-002). */
export function DataTable({
  caption, head, rows, testId, label = say('Ver em tabela'),
}: {
  caption: string;
  label?: string;
  head: readonly string[];
  rows: readonly (readonly string[])[];
  testId?: string;
}) {
  return (
    <details className="group text-sm" data-testid={testId}>
      <summary className="w-fit cursor-pointer rounded text-xs font-medium text-primary-text underline-offset-2 hover:underline">{label}</summary>
      <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-border" tabIndex={0} role="region" aria-label={caption}>
        <table className="w-full text-left text-xs tabular-nums">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-elevated">
            <tr>{head.map((cell) => <th key={cell} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">{cell}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.join(' ')} className="border-t border-border">
                {row.map((cell, index) => (index === 0
                  ? <th key={head[index]} scope="row" className="whitespace-nowrap px-3 py-1.5 font-normal">{cell}</th>
                  : <td key={head[index]} className="whitespace-nowrap px-3 py-1.5">{cell}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
