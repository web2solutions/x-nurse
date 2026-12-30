import { cn } from 'cn';

/** A small line without a scale. The number beside it has the value. */
export default function Spark({
  values, top, color = 'var(--chart-1)', className, label,
}: {
  values: readonly number[];
  /** The end of the scale, for a value that has one. */
  top?: number;
  color?: string;
  className?: string;
  label?: string;
}) {
  if (values.length < 2) {
    return <div aria-hidden="true" className={cn('h-8 border-b border-dashed', className)} />;
  }
  const most = Math.max(top ?? Math.max(...values) * 1.1, 1e-9);
  const points = values.map((value, index) => (
    `${((index / (values.length - 1)) * 100).toFixed(2)},${(31 - Math.min(1, value / most) * 30).toFixed(2)}`));
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className={cn('block h-8 w-full overflow-visible', className)} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
      <polygon points={`0,32 ${points.join(' ')} 100,32`} fill={color} opacity={0.14} />
      <polyline points={points.join(' ')} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
