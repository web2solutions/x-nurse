import { useMemo } from 'react';
import {
  CalendarDays, CalendarClock, DatabaseBackup, HardDrive, History, TrendingUp,
} from 'lucide-react';
import { max } from 'd3-array';
import { scaleLinear, scaleTime } from 'd3-scale';
import { area, curveMonotoneX, line } from 'd3-shape';
import type { BackupView } from '../../../views.ts';
import EvidenceLocation from '../../../evidence.ts';
import Calendar from '../../components/charts/calendar.tsx';
import Stage from '../../components/charts/stage.tsx';
import { DeedButton } from '../../components/widgets/menu.tsx';
import { State } from '../../components/widgets/state.tsx';
import { deeds } from '../../deeds.ts';
import { useLive, useNow } from '../../live.ts';
import {
  Board, Nothing, Panel, Waiting,
} from '../../shell/shells.tsx';
import {
  bytes, exact, lasting, many, moment,
} from '../../words.ts';

const day = 86_400_000;
const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0);

function Sizes({ copies }: { copies: readonly BackupView[] }) {
  const sorted = [...copies].sort((one, other) => one.at - other.at);
  return (
    <Stage label="Tamanho de cada cópia" least={140}>
      {({ width, height, tip }) => {
        const x = scaleTime([sorted[0]!.at, Math.max(sorted.at(-1)!.at, sorted[0]!.at + day)], [58, width - 12]);
        const most = max(sorted, (each) => each.bytes) ?? 1;
        // Round numbers in the unit that the words use, and not in bytes.
        const unit = 1024 ** Math.floor(Math.log2(Math.max(1, most)) / 10);
        const round = scaleLinear([0, (most * 1.1) / unit], [height - 22, 8]).nice(4);
        const y = (value: number) => round(value / unit);
        const path = line<BackupView>().x((each) => x(each.at)).y((each) => y(each.bytes)).curve(curveMonotoneX);
        const fill = area<BackupView>().x((each) => x(each.at)).y0(y(0)).y1((each) => y(each.bytes))
          .curve(curveMonotoneX);
        return (
          <svg width={width} height={height}>
            {round.ticks(4).map((each) => each * unit).map((tick) => <g key={tick}><line x1={58} x2={width - 12} y1={y(tick)} y2={y(tick)} stroke="var(--border)" /><text x={52} y={y(tick) + 4} textAnchor="end" className="fill-muted-foreground text-[11px]">{bytes(tick)}</text></g>)}
            {x.ticks(Math.max(2, Math.floor(width / 110))).map((tick) => <text key={+tick} x={x(tick)} y={height - 4} textAnchor="middle" className="fill-muted-foreground text-[11px]">{tick.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</text>)}
            <path d={fill(sorted) ?? ''} fill="var(--chart-1)" opacity={0.15} />
            <path d={path(sorted) ?? ''} fill="none" stroke="var(--chart-1)" strokeWidth={2} />
            {sorted.map((each) => <circle key={each.at} cx={x(each.at)} cy={y(each.bytes)} r={4} fill="var(--chart-1)" stroke="var(--card)" strokeWidth={1.5} onPointerMove={(event) => tip.show(event, <><strong>{bytes(each.bytes)}</strong><br />{moment(each.at)}</>)} onPointerLeave={tip.hide} />)}
          </svg>
        );
      }}
    </Stage>
  );
}

/** 040/FR-006: whether the data can come back, day by day. A day without a copy is seen at once. */
export default function Copies({ backups, ready }: { backups: readonly BackupView[] | undefined; ready: boolean }) {
  const { jobs } = useLive('jobs');
  const now = useNow();
  const today = midnight(now);
  const days = useMemo(() => {
    const first = backups?.at(-1);
    return Array.from({ length: 35 }, (_, index) => midnight(today - (34 - index) * day + day / 2)).map((at) => {
      const found = (backups ?? []).filter((each) => midnight(each.at) === at);
      const missed = found.length === 0 && first !== undefined && at > first.at && at < today;
      return {
        at,
        words: found.length > 0 ? `${many(found.length, 'cópia', 'cópias')}, ${bytes(found[0]!.bytes)}` : (missed && 'Sem cópia neste dia') || 'Nenhuma guardada',
        color: (found.length > 0 && 'var(--good)') || (missed && 'var(--bad)') || null,
      };
    });
  }, [backups, today]);
  if (backups === undefined) return <div className="p-4"><Waiting rows={5} /></div>;
  const [last] = backups;
  const next = jobs?.tasks?.find(({ key }) => key === 'backup');
  if (!last) {
    return <Nothing icon={<DatabaseBackup />} title="Ainda não há cópia"><p className="mb-3">Todo dia às 3h uma é feita sozinha. A primeira pode ser agora.</p>{ready ? <DeedButton deed={deeds.backup} variant="default" /> : null}</Nothing>;
  }
  const old = now - last.at >= 2 * day;
  const missing = days.filter(({ color }) => color === 'var(--bad)').length;
  return (
    <Board className="lg:grid-rows-[auto_minmax(280px,1fr)]">
      <ul className="grid grid-cols-2 gap-3 lg:col-span-12 lg:grid-cols-4">
        {([
          [History, 'Última', `há ${lasting(now - last.at)}`, exact(last.at), old],
          [HardDrive, 'Guardadas', many(backups.length, 'cópia', 'cópias'), `${bytes(backups.reduce((sum, each) => sum + each.bytes, 0))} no disco`, false],
          [CalendarClock, 'Próxima', next?.nextAt ? `em ${lasting(Math.max(0, next.nextAt - now))}` : 'Sem hora', 'Todo dia às 3h', !next?.nextAt],
          [CalendarDays, 'Dias sem cópia', String(missing), 'nos últimos 35', missing > 0],
        ] as const).map(([Icon, name, value, note, warn]) => (
          <li key={name} className="grid grid-cols-[auto_1fr] items-center gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10"><span aria-hidden="true" className="grid size-9 place-items-center rounded-lg bg-muted"><Icon className="size-4" /></span><span className="min-w-0"><span className="block text-xs text-muted-foreground">{name}</span><strong className={`block text-lg font-semibold tabular-nums ${warn ? 'text-warn' : ''}`}>{value}</strong><span className="block truncate text-xs text-muted-foreground">{note}</span></span></li>
        ))}
      </ul>
      <Panel title="Dia a dia" icon={<CalendarDays />} className="lg:col-span-4" help="Verde tem cópia. Vermelho não tem, e devia ter. Cinza é de antes da mais antiga guardada."><Calendar label="Cópias por dia" days={days} /></Panel>
      <Panel title="Tamanho no tempo" icon={<TrendingUp />} className="lg:col-span-4" help="Uma queda grande de um dia para o outro pede atenção: pode faltar dado."><Sizes copies={backups} /></Panel>
      <Panel title="Guardadas" icon={<DatabaseBackup />} className="lg:col-span-4" flush tools={<a className="text-xs" href={EvidenceLocation.href({ screen: 'servidor', kind: 'job', job: 'backup' })}>Ver o log</a>}>
        <ul className="grid px-2 pb-2">
          {backups.map((each, index) => <li key={each.at} className="flex items-center gap-3 rounded-lg px-2 py-2 text-[13px] odd:bg-muted/40"><span className="flex-1">{moment(each.at)}</span>{index === 0 ? <State tone={old ? 'bad' : 'good'}>{old ? 'Antiga' : 'A mais nova'}</State> : null}<span className="text-muted-foreground tabular-nums">{bytes(each.bytes)}</span></li>)}
        </ul>
        <p className="px-4 pb-3 text-xs text-muted-foreground">Cada cópia é cifrada antes de ir para o disco.</p>
      </Panel>
    </Board>
  );
}
