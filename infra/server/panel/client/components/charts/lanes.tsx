import { extent } from 'd3-array';
import { scaleLinear } from 'd3-scale';
import type { Lane, Task, TaskState } from '../../screens/deploy/model.ts';
import { lasting, moment, spent } from '../../words.ts';
import Stage from './stage.tsx';

const colors: Readonly<Record<TaskState, string>> = {
  waiting: 'var(--muted-foreground)', running: 'var(--chart-1)', good: 'var(--chart-2)', bad: 'var(--bad)', cancelled: 'var(--muted-foreground)',
};
const words: Readonly<Record<TaskState, string>> = {
  waiting: 'espera a vez', running: 'rodando', good: 'passou', bad: 'falhou', cancelled: 'cancelado',
};
const lanes: readonly (readonly [Lane, string])[] = [['checks', 'Testes no GitHub'], ['package', 'Pacote no GitHub'], ['server', 'Neste servidor']];
const row = 24;
const head = 26;
const minute = 60_000;

/**
 * 040/FR-031: every job over one line of time, so what runs together, what waits, and what holds the others is seen.
 * GitHub can end hours before the server begins: the empty time between them is folded.
 */
export default function Lanes({
  tasks, now, chosen, onChoose,
}: { tasks: readonly Task[]; now: number; chosen: string | null; onChoose: (key: string) => void }) {
  const groups = lanes.map(([lane, name]) => ({ lane, name, own: tasks.filter((task) => task.lane === lane) }))
    .filter(({ own }) => own.length > 0);
  const tall = groups.reduce((sum, { own }) => sum + head + own.length * row, 0) + 22;
  const endOf = (task: Task) => task.to ?? (task.from === null ? 0 : Math.max(now, task.from + (task.usual ?? 0)));
  const timed = tasks.filter((task) => task.from !== null);
  const parts = [timed.filter(({ lane }) => lane !== 'server'), timed.filter(({ lane }) => lane === 'server')]
    .map((list) => extent([
      ...list.map(({ from }) => from!), ...list.map(endOf),
    ]) as [number, number] | [undefined, undefined])
    .filter((part): part is [number, number] => part[0] !== undefined)
    .map(([from, to]): [number, number] => [from, Math.max(to, from + 5000)]);
  const folded = parts.length === 2 && parts[1]![0] - parts[0]![1] > 2 * minute;
  return (
    <Stage label="Jobs no tempo" least={tall}>
      {({ width, tip }) => {
        const names = Math.min(168, width * 0.32);
        const right = width - 62;
        const fold = 46;
        const long = parts.map(([from, to]) => to - from);
        const first = folded
          ? (right - names - fold) * Math.min(0.7, Math.max(0.3, long[0]! / (long[0]! + long[1]!)))
          : 0;
        const x = folded
          ? scaleLinear([...parts[0]!, ...parts[1]!], [names, names + first, names + first + fold, right])

          : scaleLinear([
            parts[0]?.[0] ?? now,
            Math.max(...parts.map(([, to]) => to), (parts[0]?.[0] ?? now) + 5000),
          ], [names, right]);
        const ticks = parts.length === 0
          ? []

          : (folded ? parts : [
            [parts[0]![0], Math.max(...parts.map(([, to]) => to))] as [number, number],
          ]).flatMap(([from, to]) => {
            const place = Math.max(1, Math.floor((x(to) - x(from)) / 90));
            const step = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600].map((each) => each * 1000)
              .find((each) => (to - from) / each <= place)
              ?? 3_600_000;
            return Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, index) => ({ at: from + index * step, from, words: index === 0 ? moment(from).slice(-5) : `+${step < minute ? `${Math.round((index * step) / 1000)} s` : spent(index * step)}` }));
          });
        let top = 0;
        return (
          <svg width={width} height={tall}>
            {ticks.map(({ at, from, words: text }) => <g key={`${from}${at}`} transform={`translate(${x(at)} 0)`}><line y2={tall - 18} stroke="var(--border)" strokeOpacity={0.7} /><text y={tall - 5} textAnchor={at === from ? 'start' : 'middle'} className="fill-muted-foreground text-[10.5px]">{text}</text></g>)}
            {folded ? <g transform={`translate(${names + first} 0)`}><rect x={6} width={fold - 12} height={tall - 18} fill="var(--muted)" opacity={0.35} /><text x={fold / 2} y={tall - 5} textAnchor="middle" className="fill-muted-foreground text-[10.5px]">{lasting(parts[1]![0] - parts[0]![1]).split(' ').slice(0, 2).join(' ')}</text></g> : null}
            {groups.map(({ lane, name, own }) => {
              const start = top;
              top += head + own.length * row;
              return (
                <g key={lane} transform={`translate(0 ${start})`}>
                  <text x={4} y={17} className="fill-muted-foreground text-[11px] font-medium">{name}</text>
                  {own.map((task, index) => {
                    const left = task.from === null ? null : x(task.from);
                    const end = task.from === null ? null : x(task.to ?? now);
                    const usual = task.state === 'running' && task.usual !== null ? x(task.from! + task.usual) : null;
                    const steps = task.job?.steps ?? [];
                    let at = task.from ?? 0;
                    const cuts = steps.slice(0, -1)

                      .flatMap(({ seconds }) => {
                        at += (seconds ?? 0) * 1000;
                        return seconds === null || seconds < 2 ? [] : [x(at)];
                      });
                    const time = task.from === null ? null : (task.to ?? now) - task.from;
                    return (
                      <g key={task.key} transform={`translate(0 ${head + index * row})`} role="button" tabIndex={0} aria-pressed={task.key === chosen} aria-label={`${task.name}: ${words[task.state]}${time === null ? '' : `, ${spent(time)}`}`} className="lane-row cursor-pointer outline-none" onClick={() => onChoose(task.key)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onChoose(task.key); } }} onPointerMove={(event) => tip.show(event, <><strong>{task.name}</strong><br />{words[task.state]}{time === null ? '' : ` · ${spent(time)}`}{task.usual === null ? '' : <><br />costuma levar {spent(task.usual)}</>}</>)} onPointerLeave={tip.hide}>
                        <rect width={width} height={row - 2} rx={5} fill="var(--accent)" fillOpacity={task.key === chosen ? 1 : 0} />
                        <circle cx={9} cy={row / 2 - 1} r={3.5} fill={task.state === 'waiting' ? 'none' : colors[task.state]} stroke={colors[task.state]} className={task.state === 'running' ? 'animate-pulse motion-reduce:animate-none' : undefined} />
                        <text x={20} y={row / 2 + 3} className={`text-xs ${task.state === 'waiting' ? 'fill-muted-foreground' : 'fill-foreground'}`}>{task.name.length > (names - 24) / 6.4 ? `${task.name.slice(0, Math.floor((names - 24) / 6.4))}…` : task.name}</text>
                        {left === null ? <text x={names + 2} y={row / 2 + 3} className="fill-muted-foreground text-[11px]">{task.usual === null ? 'espera a vez' : `espera a vez · ~${spent(task.usual)}`}</text> : (
                          <>
                            {usual !== null && usual > end! ? <rect x={left} y={5} width={usual - left} height={row - 12} rx={4} fill={colors.running} fillOpacity={0.1} stroke={colors.running} strokeOpacity={0.5} strokeDasharray="3 3" /> : null}
                            <rect x={left} y={5} width={Math.max(3, end! - left)} height={row - 12} rx={4} fill={colors[task.state]} fillOpacity={task.state === 'cancelled' ? 0.4 : 0.85} style={{ transition: 'width 1s linear' }} />
                            {task.state === 'running' ? <rect x={left} y={5} width={Math.max(3, end! - left)} height={row - 12} rx={4} fill="white" className="animate-pulse motion-reduce:hidden" fillOpacity={0.18} /> : null}
                            {cuts.filter((cut) => cut > left + 3 && cut < end! - 3).map((cut, place) => <line key={place} x1={cut} x2={cut} y1={5} y2={row - 7} stroke="var(--background)" strokeOpacity={0.6} />)}
                            <text x={Math.max(end!, usual ?? 0) + 6} y={row / 2 + 3} className={`text-[11px] tabular-nums ${task.state === 'bad' ? 'fill-bad' : 'fill-muted-foreground'}`}>{spent(time!)}</text>
                          </>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}
            {tasks.some(({ state }) => state === 'running') ? <g transform={`translate(${x(now)} 0)`} aria-hidden="true"><line y1={6} y2={tall - 18} stroke="var(--chart-1)" strokeDasharray="2 3" /><circle cy={6} r={3.5} fill="var(--chart-1)" /></g> : null}
          </svg>
        );
      }}
    </Stage>
  );
}
