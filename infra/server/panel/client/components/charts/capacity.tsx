import { bisector } from 'd3-array';
import { scaleLinear, scaleLog, scalePoint } from 'd3-scale';
import { area, curveMonotoneX, line } from 'd3-shape';
import type { LoadRun, LoadStep } from '../../../views.ts';
import { percent, speed, whole } from '../../words.ts';
import Stage from './stage.tsx';

export const slowest = 3000;
const margin = {
  top: 26, right: 44, bottom: 34, left: 52,
};
const nearest = bisector<number, number>((at) => at).center;
/** Visitors against the time of the answers: where it is safe, where it broke, and what the processor did. */
export default function Capacity({ run, former, label }: { run: LoadRun; former?: LoadRun | null; label: string }) {
  return (
    <Stage label={label} least={260}>
      {({ width, height, tip }) => {
        const { steps } = run;
        const visitors = [
          ...new Set([...steps, ...(former?.steps ?? [])].map((step) => step.visitors)),
        ].sort((one, other) => one - other);
        const x = scalePoint(visitors, [margin.left + 16, width - margin.right - 16]);
        const most = Math.max(slowest * 1.4, ...steps.map(({ slowMs }) => slowMs));
        const y = scaleLog([1, most], [height - margin.bottom, margin.top]).clamp(true);
        const cpu = scaleLinear([0, 100], [height - margin.bottom, margin.top]);
        const place = (step: LoadStep) => x(step.visitors) ?? 0;
        const draw = (of: (step: LoadStep) => number) => line<LoadStep>().curve(curveMonotoneX)
          .x(place)
          .y((step) => y(Math.max(1, of(step))));
        const held = steps.filter((step) => step.held).at(-1);
        const wide = Math.min(46, (width - margin.left - margin.right) / (2 * Math.max(1, visitors.length)));
        return (
          <svg
            width={width}
            height={height}
            aria-hidden="true"
            onPointerMove={(event) => {
              const left = event.clientX - event.currentTarget.getBoundingClientRect().left;
              const step = steps[nearest(steps.map(place), left)];
              if (step) tip.show(event, <><strong>{whole(step.visitors)} visitantes</strong><br />metade em até {speed(step.halfMs)}<br />95% em até {speed(step.slowMs)}<br />CPU {percent(step.cpuPercent)} · memória {percent(step.memoryPercent)}<br />{step.failed > 0 ? `${whole(step.failed)} falhas` : 'nenhuma falha'}</>);
            }}
          >
            <rect x={margin.left} width={width - margin.left - margin.right} y={y(slowest)} height={height - margin.bottom - y(slowest)} fill="var(--good)" opacity={0.05} />
            <line x1={margin.left} x2={width - margin.right} y1={y(slowest)} y2={y(slowest)} stroke="var(--bad)" strokeDasharray="5 4" />
            <text x={width - margin.right} y={y(slowest) - 5} textAnchor="end" className="fill-bad text-[11px]">lento demais</text>
            {[1, 10, 100, 1000, 10_000].filter((tick) => tick <= most).map((tick) => <g key={tick} transform={`translate(0 ${y(tick)})`}><line x1={margin.left} x2={width - margin.right} stroke="var(--border)" /><text x={margin.left - 8} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px]">{speed(tick)}</text></g>)}
            {[0, 50, 100].map((tick) => <text key={tick} x={width - margin.right + 6} y={cpu(tick)} dy="0.32em" className="fill-muted-foreground text-[11px]">{tick}%</text>)}
            {steps.map((step) => <rect key={step.visitors} x={place(step) - wide / 2} width={wide} y={cpu(step.cpuPercent)} height={height - margin.bottom - cpu(step.cpuPercent)} rx={4} fill={step.held ? 'var(--chart-1)' : 'var(--bad)'} opacity={0.22} />)}
            <path d={area<LoadStep>().curve(curveMonotoneX).x(place).y0((step) => y(Math.max(1, step.halfMs)))
              .y1((step) => y(Math.max(1, step.slowMs)))([...steps]) ?? ''} fill="var(--chart-2)" opacity={0.18} />
            {former ? <path d={draw(({ slowMs }) => slowMs)([...former.steps]) ?? ''} fill="none" stroke="var(--muted-foreground)" strokeDasharray="4 4" strokeWidth={1.5} /> : null}
            <path d={draw(({ halfMs }) => halfMs)([...steps]) ?? ''} fill="none" stroke="var(--chart-2)" strokeWidth={1.4} />
            <path d={draw(({ slowMs }) => slowMs)([...steps]) ?? ''} fill="none" stroke="var(--chart-2)" strokeWidth={2.4} />
            {steps.map((step) => <circle key={step.visitors} cx={place(step)} cy={y(Math.max(1, step.slowMs))} r={4} fill={step.held ? 'var(--chart-2)' : 'var(--bad)'} stroke="var(--card)" strokeWidth={2} />)}
            {held ? <g transform={`translate(${place(held)} 0)`}><line y1={margin.top - 6} y2={height - margin.bottom} stroke="var(--good)" strokeDasharray="2 3" /><text y={margin.top - 11} textAnchor="middle" className="fill-good text-xs font-medium">aguenta {whole(held.visitors)}</text></g> : null}
            {visitors.map((each) => <text key={each} x={x(each)} y={height - 18} textAnchor="middle" className="fill-foreground text-xs tabular-nums">{whole(each)}</text>)}
            <text x={(width + margin.left - margin.right) / 2} y={height - 3} textAnchor="middle" className="fill-muted-foreground text-[11px]">visitantes ao mesmo tempo</text>
          </svg>
        );
      }}
    </Stage>
  );
}
