import type { ReactNode } from 'react';
import { decimal, whole } from '../../words.ts';

export type Slice = { key: string; name: string; value: number; color: string; href?: string; title?: string };
const around = 2 * Math.PI * 40;

/** Parts of one whole, each with its words and its number beside the ring. */
export default function Donut({ slices, middle, label }: {
  slices: readonly Slice[];
  middle: ReactNode;
  label: string
}) {
  const total = slices.reduce((sum, { value }) => sum + value, 0);
  let passed = 0;
  return (
    <div className="flex h-full flex-wrap items-center justify-center gap-x-5 gap-y-3">
      <div className="relative size-32 shrink-0">
        <svg viewBox="0 0 100 100" aria-hidden="true" className="size-full -rotate-90">
          <circle cx={50} cy={50} r={40} fill="none" stroke="var(--muted)" strokeWidth={12} />
          {slices.filter(({ value }) => value > 0).map(({ key, value, color }) => {
            const long = (value / total) * around;
            const start = passed;
            passed += long;
            return <circle key={key} cx={50} cy={50} r={40} fill="none" stroke={color} strokeWidth={12} strokeDasharray={`${Math.max(0.5, long - 1.5)} ${around}`} strokeDashoffset={-start} />;
          })}
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">{middle}</div>
      </div>
      <ul aria-label={label} className="grid min-w-44 flex-1 gap-0.5 text-[13px]">
        {slices.map(({
          key, name, value, color, href, title,
        }) => {
          const words = <><i aria-hidden="true" className="size-2.5 shrink-0 rounded-sm" style={{ background: color }} /><span className="min-w-0 flex-1 truncate">{name}</span><span className="text-muted-foreground tabular-nums">{total > 0 ? decimal((value / total) * 100, 1) : 0}%</span><strong className="min-w-10 text-right tabular-nums">{whole(value)}</strong></>;
          return <li key={key} title={title}>{href ? <a href={href} className="flex min-h-7 items-center gap-2 rounded-md px-1.5 text-foreground no-underline hover:bg-accent">{words}</a> : <span className="flex min-h-7 items-center gap-2 px-1.5">{words}</span>}</li>;
        })}
      </ul>
    </div>
  );
}
