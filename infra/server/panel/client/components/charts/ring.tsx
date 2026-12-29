import type { ReactNode } from 'react';
import { scaleLinear } from 'd3-scale';
import { arc } from 'd3-shape';

/** One value against its limit, as the needle of an instrument. */
export default function Ring({
  value, top, warn = 0.75, bad = 0.9, children, label, size = 132,
}: { value: number; top: number; warn?: number; bad?: number; children: ReactNode; label: string; size?: number }) {
  const angle = scaleLinear([0, Math.max(top, 1e-9)], [-2.2, 2.2]).clamp(true);
  const draw = arc<{ from: number; to: number }>().innerRadius(44).outerRadius(54).cornerRadius(5)
    .startAngle(({ from }) => from)
    .endAngle(({ to }) => to);
  const share = value / Math.max(top, 1e-9);
  const color = (share >= bad && 'var(--bad)') || (share >= warn && 'var(--warn)') || 'var(--chart-1)';
  return (
    <div role="img" aria-label={label} className="relative mx-auto shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="-60 -60 120 120" className="size-full">
        <path d={draw({ from: -2.2, to: 2.2 }) ?? ''} fill="var(--muted)" />
        <path d={draw({ from: -2.2, to: angle(value) }) ?? ''} fill={color} />
        {[warn, bad].filter((part) => part < 1).map((part) => <line key={part} y1={-57} y2={-60} stroke="var(--muted-foreground)" strokeWidth={1.5} transform={`rotate(${(angle(part * top) * 180) / Math.PI})`} />)}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">{children}</div>
    </div>
  );
}
