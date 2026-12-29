import { useId } from 'react';
import { bisector } from 'd3-array';
import { scaleLinear, scaleTime } from 'd3-scale';
import { area, curveMonotoneX } from 'd3-shape';
import type { HistoryView, Point } from '../../../history.ts';
import { useAsk, useNow } from '../../live.ts';
import { exact } from '../../words.ts';
import Stage from './stage.tsx';

export type Row = { key: string; name: string; href?: string };
const bands = 4;
const minute = 60_000;
const nearest = bisector<Point, number>(([at]) => at).center;
const calm = [30, 55, 80, 100].map((part) => `color-mix(in oklab, var(--chart-1) ${part}%, var(--card))`);
const strong = [calm[1]!, 'var(--chart-1)', 'var(--warn)', 'var(--bad)'];

/** Many measures of the same scale, one thin row each. What is high folds over itself in a stronger color. */
export default function Horizon({
  rows, minutes, top, format, label,
}: {
  rows: readonly Row[]; minutes: number; top: number; format: (value: number) => string; label: string;
}) {
  const now = useNow();
  const id = useId();
  const to = Math.floor(now / minute) * minute + minute;
  const from = to - minutes * minute;
  const { value } = useAsk<HistoryView>({
    kind: 'history', keys: rows.map(({ key }) => key), from, to,
  });
  // A quiet server still shows its movement: the scale ends near the largest value, and says so.
  const largest = Math.max(
    0,
    ...Object.values(value?.lines ?? {}).flatMap((points) => points.map(([, average]) => average)),
  );
  const scale = [0.05, 0.1, 0.25, 0.5].map((part) => part * top).find((end) => largest <= end) ?? top;
  const shades = scale === top ? strong : calm;
  return (
    <Stage label={label} least={Math.min(420, rows.length * 22 + 20)}>
      {({ width, height, tip }) => {
        const tall = Math.max(14, Math.min(64, (height - 18) / rows.length));
        const x = scaleTime([from, to], [58, width]);
        const y = scaleLinear([0, scale / bands], [tall - 2, 0]);
        return (
          <div className="h-full overflow-auto">
            <svg width={width} height={rows.length * tall + 18}>
              {rows.map(({ key, name, href }, index) => {
                const points = value?.lines[key] ?? [];
                const last = points.at(-1)?.[1];
                return (
                  <g key={key} transform={`translate(0 ${index * tall})`} onPointerMove={(event) => {
                    const place = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
                    const point = points[nearest(points, x.invert(event.clientX - place.left).getTime())];
                    if (point) {
                      tip.show(
                        event,
                        <>
                          <strong>{name}</strong><br />
                          {format(point[1])} · pico {format(point[2])}<br />{exact(point[0])}
                        </>,
                      );
                    }
                  }}>
                    <clipPath id={`${id}${index}`}><rect x={58} width={Math.max(0, width - 58)} height={tall - 2} /></clipPath>
                    <rect x={58} width={Math.max(0, width - 58)} height={tall - 2} fill="var(--muted)" opacity={0.35} />
                    <g clipPath={`url(#${id}${index})`} aria-hidden="true">
                      {shades.map((color, band) => (
                        <path key={color} fill={color} transform={`translate(0 ${band * (tall - 2)})`} d={area<Point>().curve(curveMonotoneX).x(([at]) => x(at)).y0(tall - 2)
                          .y1(([, average]) => y(average))([...points]) ?? ''} />
                      ))}
                    </g>
                    {href ? <a href={href}><text x={0} y={tall / 2} dy="0.32em" className="fill-foreground text-[11px]">{name}</text></a> : <text x={0} y={tall / 2} dy="0.32em" className="fill-foreground text-[11px]">{name}</text>}
                    {last === undefined ? null : <text x={width - 4} y={tall / 2} dy="0.32em" textAnchor="end" className="fill-foreground text-[11px] font-medium tabular-nums" paintOrder="stroke" stroke="var(--card)" strokeWidth={3}>{format(last)}</text>}
                  </g>
                );
              })}
              <text y={rows.length * tall + 13} className="fill-muted-foreground text-[11px]">até {format(scale)}</text>
              {x.ticks(Math.max(2, Math.floor(width / 120))).map((tick) => <text key={tick.getTime()} x={x(tick)} y={rows.length * tall + 13} textAnchor="middle" className="fill-muted-foreground text-[11px]">{minutes > 2880 ? tick.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : tick.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</text>)}
            </svg>
          </div>
        );
      }}
    </Stage>
  );
}
