import { scaleLinear } from 'd3-scale';
import { line } from 'd3-shape';
import { decimal, whole } from '../../words.ts';
import Stage from './stage.tsx';

export type Rule = { rate: number; burst: number };
/** How many requests of one visitor pass in the first seconds: the slack at once, and then the pace. */
export default function Burst({
  now, next, asked, label,
}: { now: Rule; next: Rule; asked: number; label: string }) {
  const seconds = 20;
  const passed = ({ rate, burst }: Rule, at: number) => Math.min(asked, burst + 1 + rate * at);
  return (
    <Stage label={label} least={170}>
      {({ width, height, tip }) => {
        const x = scaleLinear([0, seconds], [40, width - 8]);
        const y = scaleLinear([0, asked * 1.08], [height - 22, 8]);
        const times = Array.from({ length: seconds * 4 + 1 }, (_, index) => index / 4);
        const same = now.rate === next.rate && now.burst === next.burst;
        return (
          <svg
            width={width}
            height={height}
            aria-hidden="true"
            onPointerMove={(event) => {
              const at = Math.max(
                0,
                Math.min(seconds, x.invert(event.clientX - event.currentTarget.getBoundingClientRect().left)),
              );
              tip.show(
                event,
                <>Em <strong>{decimal(at)} s</strong> passam {whole(passed(next, at))}<br />Recebem erro: {whole(
                  Math.max(0, asked - passed(next, at)),
                )}{same
                  ? null
                  : <><br />Hoje passam {whole(passed(now, at))}</>}</>,
              );
            }}
          >
            {y.ticks(4).map((tick) => <g key={tick} transform={`translate(0 ${y(tick)})`}><line x1={40} x2={width - 8} stroke="var(--border)" /><text x={34} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px]">{tick}</text></g>)}
            {x.ticks(5).map((tick) => <text key={tick} x={x(tick)} y={height - 6} textAnchor="middle" className="fill-muted-foreground text-[11px]">{tick} s</text>)}
            <path d={`${line<number>().x((at) => x(at)).y((at) => y(passed(next, at)))(times)}L${x(seconds)},${y(0)}L${x(0)},${y(0)}Z`} fill="var(--chart-1)" opacity={0.14} />
            {same ? null : <path d={line<number>().x((at) => x(at)).y((at) => y(passed(now, at)))(times) ?? ''} fill="none" stroke="var(--muted-foreground)" strokeDasharray="4 4" strokeWidth={1.5} />}
            <path d={line<number>().x((at) => x(at)).y((at) => y(passed(next, at)))(times) ?? ''} fill="none" stroke="var(--chart-1)" strokeWidth={2.2} className="transition-[d] duration-300" />
          </svg>
        );
      }}
    </Stage>
  );
}
