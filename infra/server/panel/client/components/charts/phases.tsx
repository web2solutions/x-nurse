import { arc } from 'd3-shape';
import {
  Check, X, Ban,
} from 'lucide-react';
import { cn } from 'cn';
import type { Phase, TaskState } from '../../screens/deploy/model.ts';
import { spent } from '../../words.ts';

const colors: Readonly<Record<TaskState, string>> = {
  waiting: 'var(--muted-foreground)', running: 'var(--chart-1)', good: 'var(--good)', bad: 'var(--bad)', cancelled: 'var(--muted-foreground)',
};
const words: Readonly<Record<TaskState, string>> = {
  waiting: 'espera', running: 'rodando', good: 'pronto', bad: 'falhou', cancelled: 'saiu',
};
const draw = arc<{ to: number; from: number }>().innerRadius(25).outerRadius(29.5).cornerRadius(3)
  .startAngle(({ from }) => from * 2 * Math.PI)
  .endAngle(({ to }) => to * 2 * Math.PI);

/** The big parts of the way, each with a ring that fills as its jobs end. */
export default function Phases({
  phases, now, places,
}: {
  phases: readonly Phase[];
  now: number;
  /** What a press opens: a part of this screen, or an address. Without one it is only a drawing. */
  places: Readonly<Partial<Record<Phase['key'], string | (() => void)>>>;
}) {
  return (
    <ol aria-label="Caminho da versão" className="flex min-w-0 items-start overflow-x-auto px-1 py-2">
      {phases.map(({
        key, name, Icon, state, done, total, from, to, usual,
      }, index) => {
        const former = phases[index - 1];
        const moving = state === 'running';
        const passed = from === null || (to === null && !moving) ? null : (to ?? now) - from;
        const Mark = (state === 'good' && Check) || (state === 'bad' && X) || (state === 'cancelled' && Ban) || null;
        const share = (state === 'good' && 1) || (total === 0 ? 0 : done / total);
        const inUse = (state === 'good' && 'visitantes usam') || (state === 'cancelled' && 'outra no lugar') || 'depois da troca';
        const note = (key === 'code' && 'na main') || (key === 'live' && inUse)
          || (state === 'waiting' && (usual === null ? 'espera' : `leva ~${spent(usual)}`)) || `${done} de ${total}${passed === null ? '' : ` · ${spent(passed)}`}`;
        const place = places[key];
        const shape = 'grid w-[62px] shrink-0 sm:w-[104px] justify-items-center gap-0.5 rounded-lg text-center text-foreground no-underline';
        const body = (
          <>
            <span className={cn('relative size-[54px] sm:size-[70px]', moving && 'drop-shadow-[0_0_10px_var(--chart-1)]')}>
              <svg viewBox="-35 -35 70 70" className="size-full" aria-hidden="true">
                <path d={draw({ from: 0, to: 1 }) ?? ''} fill="var(--muted)" />
                {share > 0 ? <path d={draw({ from: 0, to: share }) ?? ''} fill={colors[state]} /> : null}
                {moving ? <path d={draw({ from: 0, to: 0.12 }) ?? ''} fill={colors.running} className="animate-spin motion-reduce:animate-none" /> : null}
              </svg>
              <Icon aria-hidden="true" className="absolute inset-0 m-auto size-6" style={{ color: state === 'waiting' || state === 'cancelled' ? 'var(--muted-foreground)' : 'var(--foreground)' }} />
              {Mark ? <span className="absolute right-0.5 bottom-0.5 grid size-5 place-items-center rounded-full ring-2 ring-background" style={{ background: colors[state] }}><Mark aria-hidden="true" className="size-3 text-background" strokeWidth={3.5} /></span> : null}
            </span>
            <span className="text-xs font-medium sm:text-[13px]">{name}<span className="sr-only">: {words[state]}</span></span>
            <span className="hidden text-[11px] leading-tight text-muted-foreground tabular-nums sm:block">{note}</span>
          </>
        );
        return (
          <li key={key} aria-current={moving ? 'step' : undefined} className={cn('flex items-start', index > 0 && 'flex-1')}>
            {former ? (
              <svg aria-hidden="true" className="mt-[23px] h-2 w-0 min-w-1 flex-1 sm:mt-[31px] sm:min-w-6" preserveAspectRatio="none">
                <line x1="0" x2="100%" y1="4" y2="4" stroke={former.state === 'good' && state !== 'waiting' ? colors[state === 'bad' ? 'bad' : former.state] : 'var(--border)'} strokeWidth={2} strokeDasharray={former.state === 'good' && state !== 'waiting' ? undefined : '3 5'} />
                {moving ? <line x1="0" x2="100%" y1="4" y2="4" stroke="var(--chart-1)" strokeWidth={5} strokeLinecap="round" strokeDasharray="0 18" className="points" style={{ '--gap': '18px', animationDuration: '0.6s' } as React.CSSProperties} /> : null}
              </svg>
            ) : null}
            {typeof place === 'function' ? <button type="button" onClick={place} className={cn(shape, 'cursor-pointer hover:bg-accent/40')}>{body}</button> : null}
            {typeof place === 'string' ? <a href={place} target="_blank" rel="noopener" className={cn(shape, 'hover:bg-accent/40')}>{body}</a> : null}
            {place === undefined ? <div className={shape}>{body}</div> : null}
          </li>
        );
      })}
    </ol>
  );
}
