import { scaleSqrt } from 'd3-scale';
import { area, curveBumpX } from 'd3-shape';
import { cn } from 'cn';
import { many, whole } from '../../words.ts';
import Stage from './stage.tsx';

export type Step = { key: string; name: string; does: string; lost: number; words: readonly [string, string] };
/** 040/FR-028: the way of a request through the rules, with how many each rule stopped. A step opens its fields. */
export default function Funnel({
  total, steps, chosen, onChoose, label,
}: { total: number; steps: readonly Step[]; chosen: string; onChoose: (key: string) => void; label: string }) {
  let left = total;
  const counts = [total, ...steps.map(({ lost }) => { left = Math.max(0, left - lost); return left; })];
  return (
    <Stage label={label} least={132}>
      {({ width, height }) => {
        const wide = width / steps.length;
        const tall = scaleSqrt([0, Math.max(1, total)], [3, height - 74]);
        const middle = 26 + (height - 66) / 2;
        const places = counts.map((count, index) => [index * wide, count] as const);
        const shape = area<readonly [number, number]>().curve(curveBumpX).x(([x]) => x)
          .y0(([, count]) => middle + tall(count) / 2)
          .y1(([, count]) => middle - tall(count) / 2);
        return (
          <>
            <svg width={width} height={height} aria-hidden="true" className="absolute inset-0">
              <defs><linearGradient id="passing"><stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.5} /><stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0.5} /></linearGradient></defs>
              <path d={shape(places) ?? ''} fill="url(#passing)" />
              {steps.map(({ key, lost }, index) => {
                if (lost === 0) return null;
                const [x, y] = [(index + 0.5) * wide, middle + tall(counts[index]!) / 2];
                const thick = Math.min(9, 1.5 + Math.sqrt(lost) / 2);
                return <path key={key} d={`M${x - 14},${y - thick / 2}C${x + 4},${y - thick / 2} ${x},${y + 4} ${x},${height - 24}`} fill="none" stroke="var(--bad)" strokeWidth={thick} strokeLinecap="round" strokeOpacity={0.7} />;
              })}
            </svg>
            {steps.map(({
              key, name, does, lost, words,
            }, index) => (
              <button key={key} type="button" aria-pressed={key === chosen} title={does} onClick={() => onChoose(key)} className={cn('absolute top-0 bottom-0 flex cursor-pointer flex-col items-center justify-between rounded-lg border border-transparent px-1 py-1 text-center hover:border-border hover:bg-accent/30', key === chosen && 'border-ring/60 bg-accent/40')} style={{ left: index * wide + 2, width: wide - 4 }}>
                <span className="text-xs font-medium"><span className="text-muted-foreground">{index + 1}</span> {name}</span>
                <span className={cn('max-w-full truncate text-[11px]', lost > 0 ? 'text-bad' : 'text-muted-foreground')}>
                  {wide < 110 ? <span aria-hidden="true">{whole(lost)}</span> : null}
                  <span className={wide < 110 ? 'sr-only' : undefined}>{lost > 0 ? many(lost, words[0], words[1]) : 'nenhum barrado'}</span>
                </span>
              </button>
            ))}
            <span className="sr-only">{whole(total)} pedidos chegaram e {whole(counts.at(-1)!)} receberam resposta.</span>
          </>
        );
      }}
    </Stage>
  );
}
