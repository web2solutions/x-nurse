import { useId } from 'react';

/** Insulin-syringe drawing: glass barrel, rubber stopper at the mark, liquid up to the units given. */
export function SyringeArt({ units, capacity = 100, label }: { units: number; capacity?: 30 | 50 | 100; label: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/gu, '');
  const barrel = 300;
  const fill = Math.max(0, Math.min(1, units / capacity)) * barrel;
  const ticks = capacity === 30 ? 6 : 10;
  const step = capacity / ticks;
  const minor = ticks * 5;
  const stopper = 58 + fill;
  return <svg viewBox="0 0 420 92" role="img" aria-label={label} className="h-auto w-full max-w-[460px]">
    <defs>
      <linearGradient id={`${id}-glass`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#dbeafe" stopOpacity=".5" /><stop offset=".22" stopColor="#ffffff" stopOpacity=".35" /><stop offset=".6" stopColor="#bfdbfe" stopOpacity=".08" /><stop offset="1" stopColor="#93c5fd" stopOpacity=".35" /></linearGradient>
      <linearGradient id={`${id}-liquid`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#7dd3fc" stopOpacity=".75" /><stop offset="1" stopColor="#0ea5e9" stopOpacity=".45" /></linearGradient>
      <linearGradient id={`${id}-steel`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f8fafc" /><stop offset="1" stopColor="#64748b" /></linearGradient>
      <linearGradient id={`${id}-rubber`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#475569" /><stop offset=".5" stopColor="#0f172a" /><stop offset="1" stopColor="#334155" /></linearGradient>
      <linearGradient id={`${id}-hub`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fdba74" stopOpacity=".95" /><stop offset="1" stopColor="#ea580c" stopOpacity=".85" /></linearGradient>
      <linearGradient id={`${id}-rod`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f1f5f9" stopOpacity=".9" /><stop offset="1" stopColor="#94a3b8" stopOpacity=".8" /></linearGradient>
    </defs>
    <path d="M4 39h40" stroke={`url(#${id}-steel)`} strokeWidth="1.6" strokeLinecap="round" />
    <path d="M38 31h20v16H38q-4 0-4-4v-8q0-4 4-4Z" fill={`url(#${id}-hub)`} />
    <rect x="58" y="24" width={fill} height="30" fill={`url(#${id}-liquid)`} className="transition-[width] duration-300 motion-reduce:transition-none" />
    <rect x={stopper + 9} y="35" width={Math.max(0, 402 - stopper - 9)} height="8" fill={`url(#${id}-rod)`} />
    <g transform={`translate(${stopper} 0)`}>
      <rect x="-2" y="24" width="11" height="30" rx="2" fill={`url(#${id}-rubber)`} />
      <path d="M1 24v30M5 24v30" stroke="#64748b" strokeWidth=".8" />
    </g>
    <rect x="58" y="22" width={barrel} height="34" rx="5" fill={`url(#${id}-glass)`} stroke="#93a8c6" strokeOpacity=".8" strokeWidth="1.5" />
    <path d="M64 27h288" stroke="#ffffff" strokeOpacity=".55" strokeWidth="2" strokeLinecap="round" />
    <path d="M356 14h8q3 0 3 3v44q0 3-3 3h-8Z" fill="#cbd5e1" fillOpacity=".85" stroke="#94a3b8" />
    <rect x="402" y="22" width="8" height="34" rx="2" fill={`url(#${id}-rod)`} stroke="#94a3b8" />
    {Array.from({ length: minor + 1 }, (_, index) => {
      const x = 58 + (barrel / minor) * index;
      return index % 5 === 0 ? null : <line key={`m${index}`} x1={x} x2={x} y1="47" y2="54" stroke="#334155" strokeOpacity=".55" strokeWidth=".8" />;
    })}
    {Array.from({ length: ticks + 1 }, (_, index) => {
      const x = 58 + (barrel / ticks) * index;
      return <g key={index}>
        <line x1={x} x2={x} y1={index % 2 === 0 ? 42 : 45} y2="54" stroke="#1e293b" strokeOpacity=".8" strokeWidth="1.3" />
        <line x1={x} x2={x} y1="56" y2={index % 2 === 0 ? 66 : 62} className="stroke-muted" strokeWidth="1.5" />
        {index % 2 === 0 ? <text x={x} y="80" textAnchor="middle" className="fill-muted font-mono text-[11px]">{Math.round(step * index)}</text> : null}
      </g>;
    })}
  </svg>;
}

/** The smallest common syringe (30, 50 or 100 units) that holds the volume. */
export function syringeFor(units: number): 30 | 50 | 100 {
  if (units <= 30) return 30;
  if (units <= 50) return 50;
  return 100;
}
