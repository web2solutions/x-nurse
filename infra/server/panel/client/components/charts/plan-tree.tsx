import { hierarchy, tree } from 'd3-hierarchy';
import { linkHorizontal } from 'd3-shape';
import { scaleSqrt } from 'd3-scale';
import type { PlanStep } from '../../../plans.ts';
import { many, percent } from '../../words.ts';
import Stage from './stage.tsx';

type Branch = { step: PlanStep; index: number; children: Branch[] };
/** The steps come in one list, each with its depth, so the last one above it is its parent. */
export function branchOf(steps: readonly PlanStep[]): Branch | null {
  const path: Branch[] = [];
  let root: Branch | null = null;
  steps.forEach((step, index) => {
    const branch: Branch = { step, index, children: [] };
    path.length = Math.min(path.length, step.depth);
    path.at(-1)?.children.push(branch);
    root ??= branch;
    path.push(branch);
  });
  return root;
}

const row = 58;
/** 040/FR-025: the way of PostgreSQL to the answer. The rows go from the right to the left. */
export default function PlanTree({ steps }: { steps: readonly PlanStep[] }) {
  const branch = branchOf(steps);
  if (!branch) return null;
  const root = hierarchy(branch);
  const lines = root.leaves().length;
  return (
    <>
      <div className="max-md:hidden" style={{ height: Math.max(120, lines * row + 16) }}>
        <Stage label="Caminho que o PostgreSQL escolheu" least={120}>
          {({ width, height, tip }) => {
            const deep = root.height + 1;
            const wide = Math.min(210, (width - (deep - 1) * 34) / deep);
            const placed = tree<Branch>().size([height - 8, Math.max(1, width - wide)]).separation(() => 1)(root);
            const thick = scaleSqrt([0, Math.max(1, ...steps.map(({ rows }) => rows))], [1.5, 14]);
            const line = linkHorizontal<unknown, { x: number; y: number }>().x(({ y }) => y).y(({ x }) => x);
            return (
              <>
                <svg width={width} height={height} aria-hidden="true">
                  {placed.links().map(({ source, target }) => <path key={target.data.index} d={line({ source: { x: source.x, y: source.y + wide }, target: { x: target.x, y: target.y } }) ?? ''} fill="none" stroke="var(--chart-1)" strokeOpacity={0.35} strokeWidth={thick(target.data.step.rows)} />)}
                </svg>
                {placed.descendants().map(({ x, y, data: { step, index } }) => {
                  const heavy = step.sharePercent >= 40;
                  return (
                    <div key={index} className={`absolute overflow-hidden rounded-lg border bg-card px-2 py-1 ${heavy ? 'border-warn' : ''}`} style={{
                      left: y, top: x - 22, width: wide, height: 46,
                    }} onPointerMove={(event) => tip.show(event, <><strong>{step.words}</strong><br />{step.detail}<br />{many(step.rows, 'linha', 'linhas')} · {percent(step.sharePercent)} do custo</>)} onPointerLeave={tip.hide}>
                      <span aria-hidden="true" className={`absolute inset-y-0 left-0 ${heavy ? 'bg-warn/20' : 'bg-chart-1/15'}`} style={{ width: `${step.sharePercent}%` }} />
                      <span className="relative block truncate text-xs font-medium">{step.words}</span>
                      <span className="relative block truncate text-[11px] text-muted-foreground">{percent(step.sharePercent)} · {step.detail || many(step.rows, 'linha', 'linhas')}</span>
                    </div>
                  );
                })}
              </>
            );
          }}
        </Stage>
      </div>
      <ol className="grid gap-1 text-[13px] md:sr-only">
        {steps.map((step, index) => <li key={`${step.words}${index}`}><strong className="font-medium">{step.words}</strong> {step.detail} <span className="text-muted-foreground">{many(step.rows, 'linha', 'linhas')}, {percent(step.sharePercent)} do custo</span></li>)}
      </ol>
    </>
  );
}
