import { scaleLinear } from 'd3-scale';
import type { Day } from '../../../mail-stats.ts';
import { whole } from '../../words.ts';

export const series = [
  { key: 'received', name: 'Recebidas', color: 'var(--chart-1)' },
  { key: 'spam', name: 'Spam', color: 'var(--warn)' },
  { key: 'sent', name: 'Enviadas', color: 'var(--chart-2)' },
  { key: 'refused', name: 'Recusadas', color: 'var(--bad)' },
] as const;

const width = 700;
const height = 200;
// Noon of the day of the server, so that a browser in another zone names the same day.
const dayName = (at: number) => new Date(at + 43_200_000).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

/** The counts of each day, side by side. The same numbers are in a table for who does not see it. */
export default function Bars({ days }: { days: readonly Day[] }) {
  const top = Math.max(1, ...days.flatMap((day) => series.map(({ key }) => day[key])));
  const tall = scaleLinear([0, top], [0, height - 30]);
  const step = width / days.length;
  const bar = (step - 6) / series.length;
  return (
    <figure className="m-0 grid gap-2">
      <ul aria-hidden="true" className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {series.map(({ key, name, color }) => (
          <li key={key} className="flex items-center gap-1.5">
            <svg width="10" height="10"><rect width="10" height="10" rx="2" fill={color} /></svg>
            {name}: <strong className="text-foreground tabular-nums">{whole(days.reduce((sum, day) => sum + day[key], 0))}</strong>
          </li>
        ))}
      </ul>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" aria-hidden="true">
        {[0.5, 1].map((part) => (
          <g key={part}>
            <line x1="0" x2={width} y1={height - 20 - tall(top * part)} y2={height - 20 - tall(top * part)} stroke="var(--border)" />
            <text x="0" y={height - 24 - tall(top * part)} fontSize="10" fill="var(--muted-foreground)">{whole(top * part)}</text>
          </g>
        ))}
        {days.map((day, index) => (
          <g key={day.at} transform={`translate(${index * step + 3} 0)`}>
            {series.map(({ key, name, color }, at) => (
              <rect key={key} x={at * bar} y={height - 20 - tall(day[key])} width={Math.max(1, bar - 1)} height={tall(day[key])} rx="1.5" fill={color}>
                <title>{`${dayName(day.at)}: ${name} ${day[key]}`}</title>
              </rect>
            ))}
            <text x={(step - 6) / 2} y={height - 6} textAnchor="middle" fontSize="10" fill="var(--muted-foreground)">{dayName(day.at)}</text>
          </g>
        ))}
        <line x1="0" x2={width} y1={height - 20} y2={height - 20} stroke="var(--border)" />
      </svg>
      <table className="sr-only">
        <caption>Mensagens por dia</caption>
        <thead><tr><th>Dia</th>{series.map(({ key, name }) => <th key={key}>{name}</th>)}</tr></thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.at}><td>{dayName(day.at)}</td>{series.map(({ key }) => <td key={key}>{day[key]}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** One measure of several things, as bars from the largest. */
export function Ranks({ rows, format }: {
  rows: readonly { name: string; value: number }[];
  format: (value: number) => string;
}) {
  const top = Math.max(1, ...rows.map(({ value }) => value));
  return (
    <ul className="grid gap-2">
      {rows.map(({ name, value }) => (
        <li key={name} className="grid gap-1 text-[13px]">
          <span className="flex gap-2"><span className="min-w-0 flex-1 truncate">{name}</span><span className="text-muted-foreground tabular-nums">{format(value)}</span></span>
          <svg className="h-1.5 w-full rounded-full bg-muted" aria-hidden="true"><rect width={`${(value / top) * 100}%`} height="100%" rx="3" fill="var(--chart-1)" /></svg>
        </li>
      ))}
    </ul>
  );
}
