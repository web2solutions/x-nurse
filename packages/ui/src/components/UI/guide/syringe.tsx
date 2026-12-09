/** Insulin-syringe drawing; the fill follows the units given, clipped to the barrel. */
export function SyringeArt({ units, capacity = 100, label }: { units: number; capacity?: 30 | 50 | 100; label: string }) {
  const barrel = 300;
  const fill = Math.max(0, Math.min(1, units / capacity)) * barrel;
  const ticks = capacity === 30 ? 6 : capacity === 50 ? 10 : 10;
  const step = capacity / ticks;
  return <svg viewBox="0 0 420 92" role="img" aria-label={label} className="h-auto w-full max-w-[460px]">
    <rect x="58" y="22" width={barrel} height="34" rx="6" className="fill-background stroke-border" strokeWidth="2" />
    <rect x="58" y="24" width={fill} height="30" rx="5" className="fill-accent/40 transition-[width] duration-300 motion-reduce:transition-none" />
    <rect x={56 + fill} y="18" width="6" height="42" rx="2" className="fill-foreground/70 transition-[x] duration-300 motion-reduce:transition-none" />
    <rect x={62 + fill} y="35" width={Math.max(0, 360 - fill - 62 + 58)} height="8" className="fill-foreground/25" />
    <rect x="356" y="14" width="10" height="50" rx="3" className="fill-foreground/40" />
    <path d="M58 33 L26 37 L2 39 L26 41 L58 45 Z" className="fill-muted/60" />
    {Array.from({ length: ticks + 1 }, (_, index) => {
      const x = 58 + (barrel / ticks) * index;
      return <g key={index}>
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
