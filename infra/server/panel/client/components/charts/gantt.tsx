import { scaleLinear } from 'd3-scale';
import { spent, type Tone } from '../../words.ts';
import Stage from './stage.tsx';

export type Span = {
  key: string;
  name: string;
  from: number;
  to: number;
  tone: Tone;
  running?: boolean;
  onOpen?: () => void;
  on?: boolean
};
const colors: Readonly<Record<Tone, string>> = {
  good: 'var(--good)', warn: 'var(--warn)', bad: 'var(--bad)', calm: 'var(--chart-1)',
};

/** Steps over one line of time: which ran together, which waited, and which took long. */
export default function Gantt({ spans, label }: { spans: readonly Span[]; label: string }) {
  const start = Math.min(...spans.map(({ from }) => from));
  const end = Math.max(start + 1000, ...spans.map(({ to }) => to));
  const tall = 30;
  return (
    <Stage label={label} least={spans.length * tall + 26}>
      {({ width, tip }) => {
        const names = Math.min(170, width * 0.34);
        const x = scaleLinear([0, end - start], [names, width - 56]);
        return (
          <svg width={width} height={spans.length * tall + 26}>
            {x.ticks(Math.max(2, Math.floor(width / 140))).map((tick) => <g key={tick} transform={`translate(${x(tick)} 0)`}><line y2={spans.length * tall} stroke="var(--border)" /><text y={spans.length * tall + 16} textAnchor="middle" className="fill-muted-foreground text-[11px]">{spent(tick)}</text></g>)}
            {spans.map((span, index) => {
              const [left, right] = [x(span.from - start), x(span.to - start)];
              return (
                <g key={span.key} transform={`translate(0 ${index * tall})`} role={span.onOpen ? 'button' : undefined} tabIndex={span.onOpen ? 0 : undefined} aria-label={span.onOpen ? `${span.name}: ${spent(span.to - span.from)}` : undefined} aria-pressed={span.onOpen ? span.on ?? false : undefined} className={span.onOpen ? 'cursor-pointer' : undefined} onClick={span.onOpen} onKeyDown={({ key }) => { if (key === 'Enter') span.onOpen?.(); }} onPointerMove={(event) => tip.show(event, <><strong>{span.name}</strong><br />{spent(span.to - span.from)}, começou em {spent(span.from - start)}</>)} onPointerLeave={tip.hide}>
                  <rect width={width} height={tall - 2} rx={5} fill="var(--accent)" opacity={span.on ? 1 : 0} />
                  <text x={4} y={tall / 2} dy="0.3em" className="fill-foreground text-xs">{span.name.length > names / 6.6 ? `${span.name.slice(0, Math.floor(names / 6.6))}…` : span.name}</text>
                  <rect x={left} y={6} width={Math.max(3, right - left)} height={tall - 14} rx={4} fill={colors[span.tone]} fillOpacity={0.75} className={span.running ? 'animate-pulse motion-reduce:animate-none' : undefined} />
                  <text x={right + 6} y={tall / 2} dy="0.3em" className="fill-muted-foreground text-[11px] tabular-nums">{spent(span.to - span.from)}</text>
                </g>
              );
            })}
          </svg>
        );
      }}
    </Stage>
  );
}
