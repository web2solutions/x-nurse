import { scaleLinear } from 'd3-scale';
import Stage from './stage.tsx';

export type Day = { at: number; words: string; color: string | null; onOpen?: () => void };
const day = 86_400_000;
/** One square for each day, in weeks, so a day that is missing is seen. */
export default function Calendar({ days, label }: { days: readonly Day[]; label: string }) {
  const first = new Date(days[0]?.at ?? Date.now());
  const start = new Date(first.getFullYear(), first.getMonth(), first.getDate() - first.getDay()).getTime();
  const weeks = Math.ceil(((days.at(-1)?.at ?? start) - start + day) / (7 * day));
  return (
    <Stage label={label} least={128}>
      {({ width, height, tip }) => {
        const size = Math.max(9, Math.min(44, (width - 30) / weeks, (height - 16) / 7));
        const x = scaleLinear([0, weeks], [30, 30 + weeks * size]);
        return (
          <svg width={width} height={7 * size + 16}>
            {['dom', 'ter', 'qui', 'sáb'].map((name, index) => <text key={name} y={(index * 2 + 0.7) * size + 14} className="fill-muted-foreground text-[10px]">{name}</text>)}
            {days.map((each) => {
              const passed = Math.round((new Date(each.at).setHours(12) - start) / day - 0.5);
              const [week, place] = [Math.floor(passed / 7), passed % 7];
              const date = new Date(each.at);
              return (
                <g key={each.at}>
                  {date.getDate() === 1 || each === days[0] ? <text x={x(week)} y={9} className="fill-muted-foreground text-[10px]">{date.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</text> : null}
                  <rect x={x(week) + 1} y={place * size + 15} width={size - 2.5} height={size - 2.5} rx={3} fill={each.color ?? 'var(--muted)'} className={each.onOpen ? 'cursor-pointer hover:brightness-125' : undefined} onClick={each.onOpen} onPointerMove={(event) => tip.show(event, <><strong>{date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })}</strong><br />{each.words}</>)} onPointerLeave={tip.hide} />
                </g>
              );
            })}
          </svg>
        );
      }}
    </Stage>
  );
}
