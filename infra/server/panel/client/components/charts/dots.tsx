import { useEffect, useRef } from 'react';
import { quantileSorted } from 'd3-array';
import { brush, type D3BrushEvent } from 'd3-brush';
import { scaleLog, scaleTime } from 'd3-scale';
import { select } from 'd3-selection';
import { exact, speed } from '../../words.ts';
import Stage, { type Tip } from './stage.tsx';

export type Dot = { id: number; at: number; value: number; color: string; name: string };
const margin = {
  top: 10, right: 10, bottom: 22, left: 46,
};

function Drawing({
  dots, from, to, limit, onOpen, onChoose, width, height, tip,
}: DotsAsked & { width: number; height: number; tip: Tip }) {
  const layer = useRef<SVGGElement>(null);
  const x = scaleTime([from, to], [margin.left, width - margin.right]);
  const most = Math.max(1000, ...dots.map(({ value }) => value));
  const y = scaleLog([1, most * 1.2], [height - margin.bottom, margin.top]).clamp(true);
  const sorted = dots.map(({ value }) => value).sort((one, other) => one - other);
  useEffect(() => {
    const own = brush<unknown>().extent([[margin.left, margin.top], [width - margin.right, height - margin.bottom]])
      .on('end', ({ selection, sourceEvent }: D3BrushEvent<unknown>) => {
        if (!selection || !sourceEvent) return;
        const [[left], [right]] = selection as [[number, number], [number, number]];
        select(layer.current!).call(own.move as never, null);
        if (right - left > 6) onChoose(Math.round(x.invert(left).getTime()), Math.round(x.invert(right).getTime()));
      });
    const node = select(layer.current!);
    node.call(own as never);
    return () => { node.on('.brush', null); node.selectAll('*').remove(); };
  }, [width, height, from, to, most]);
  return (
    <svg width={width} height={height} aria-hidden="true">
      {[1, 10, 100, 1000, 10_000, 60_000].filter((tick) => tick <= most * 1.2).map((tick) => (
        <g key={tick} transform={`translate(0 ${y(tick)})`}><line x1={margin.left} x2={width - margin.right} stroke="var(--border)" /><text x={margin.left - 6} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px]">{speed(tick)}</text></g>
      ))}
      {x.ticks(Math.max(2, Math.floor(width / 110))).map((tick) => <text key={tick.getTime()} x={x(tick)} y={height - 6} textAnchor="middle" className="fill-muted-foreground text-[11px]">{to - from > 2 * 86_400_000 ? tick.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : tick.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</text>)}
      <g ref={layer} className="brush" />
      {dots.map((dot) => (
        <circle key={dot.id} cx={x(dot.at)} cy={y(Math.max(1, dot.value))} r={dot.value > limit ? 3.6 : 2.4} fill={dot.color} fillOpacity={0.6} className="cursor-pointer hover:[r:6px]" onClick={() => onOpen(dot.id)} onPointerMove={(event) => tip.show(event, <><strong>{speed(dot.value)}</strong> · {exact(dot.at)}<br /><span className="[overflow-wrap:anywhere]">{dot.name}</span></>)} onPointerOut={tip.hide} />
      ))}
      {sorted.length > 5 ? ([[0.5, 'metade'], [0.95, '95%']] as const).map(([part, name]) => {
        const value = quantileSorted(sorted, part) ?? 0;
        const place = y(Math.max(1, value));
        return <g key={name} pointerEvents="none"><line x1={margin.left} x2={width - margin.right} y1={place} y2={place} stroke="var(--foreground)" strokeDasharray="3 4" opacity={0.6} /><text x={width - margin.right} y={place - 4} textAnchor="end" className="fill-foreground text-[11px]" paintOrder="stroke" stroke="var(--card)" strokeWidth={3}>{name} até {speed(value)}</text></g>;
      }) : null}
    </svg>
  );
}
type DotsAsked = {
  dots: readonly Dot[]; from: number; to: number;
  /** Above this a dot is larger. */
  limit: number;
  onOpen: (id: number) => void; onChoose: (from: number, to: number) => void;
};
/** One dot for each request: when, and how long it took. A drag chooses a period. */
export default function Dots({ label, ...asked }: DotsAsked & { label: string }) {
  return <Stage label={label} least={190}>{(size) => <Drawing {...asked} {...size} />}</Stage>;
}
