import {
  BellRing, Coins, DatabaseBackup, FileText, Hourglass, PencilRuler, RefreshCw, Rocket, TimerReset, type LucideIcon,
} from 'lucide-react';
import type { JobView } from '../../../job-timers.ts';
import EvidenceLocation from '../../../evidence.ts';
import { useInvestigation } from '../../components/UI/navigation.ts';
import Summary from '../../components/UI/summary.tsx';
import { LogLines } from '../../components/widgets/log.tsx';
import { DeedButton } from '../../components/widgets/menu.tsx';
import { State } from '../../components/widgets/state.tsx';
import { DataTable, type Column } from '../../components/widgets/table.tsx';
import { deeds } from '../../deeds.ts';
import { Button } from '../../kit.ts';
import { useLive, useNow } from '../../live.ts';
import { Nothing, Sheet, Waiting } from '../../shell/shells.tsx';
import {
  exact, lasting, moment, speed, type Tone,
} from '../../words.ts';

const known: Readonly<Record<string, readonly [name: string, does: string, Icon: LucideIcon]>> = {
  'site-refresh': ['Atualizar o site', 'Refaz as páginas do que mudou, a cada minuto', RefreshCw],
  'device-alerts': ['Alertas de aparelhos', 'Avisa quando uma medida sai do normal, a cada minuto', BellRing],
  'exam-proposal-expiry': ['Vencer propostas de exame', 'Encerra o que passou do prazo, todo dia', Hourglass],
  'training-drafts': ['Rascunhos de treino', 'Prepara e limpa os rascunhos, a cada hora', PencilRuler],
  'exchange-rate': ['Câmbio', 'Busca a cotação do dia, a cada hora', Coins],
  backup: ['Cópia do banco', 'Copia, cifra e guarda, todo dia às 3h', DatabaseBackup],
  update: ['Deploy automático', 'Procura versão nova na main', Rocket],
};
export const jobName = (key: string): string => known[key]?.[0] ?? key;
const stateOf = (job: JobView): readonly [string, Tone] => {
  if (job.running) return ['Rodando', 'good'];
  if (job.result !== null && job.result !== 'success') return ['Falhou', 'bad'];
  if (!job.active) return ['Desligada', 'warn'];
  return job.result === null ? ['Ainda não rodou', 'calm'] : ['Em dia', 'good'];
};

export function JobWindow({ job, onClose }: { job: string; onClose: () => void }) {
  const { jobs } = useLive('jobs');
  const now = useNow();
  const found = jobs?.tasks?.find(({ key }) => key === job);
  return (
    <Summary title={jobName(job)} onClose={onClose} context={known[job]?.[1]}>
      {found ? (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[['Situação', stateOf(found)[0]], ['Última', found.startedAt ? `há ${lasting(now - found.startedAt)}` : 'Nunca'], ['Durou', found.startedAt && found.endedAt && found.endedAt >= found.startedAt ? speed(found.endedAt - found.startedAt) : '—'], ['Próxima', found.nextAt ? moment(found.nextAt) : 'Sem hora']].map(([label, value]) => <div key={label} className="rounded-lg bg-muted/50 p-2.5"><dt className="text-xs">{label}</dt><dd className="text-sm">{value}</dd></div>)}
        </dl>
      ) : <p className="text-[13px] text-muted-foreground">Os horários desta tarefa estão sem leitura.</p>}
      {job === 'backup' ? <div><DeedButton deed={deeds.backup} /></div> : null}
      <section aria-label="Log da tarefa" className="flex h-[55vh] flex-col overflow-hidden rounded-lg border">{job === 'update' ? <LogLines source="release" /> : <LogLines source="jobs" job={job} />}</section>
    </Summary>
  );
}

/** 040/FR-025: what runs by itself, when it ran, how it ended, and when it runs again. */
export default function Jobs() {
  const { jobs } = useLive('jobs');
  const now = useNow();
  const investigation = useInvestigation();
  if (!jobs) return <div className="p-4"><Waiting rows={6} /></div>;
  if (!jobs.tasks) return <Nothing icon={<TimerReset />} title="Os horários estão sem leitura">{jobs.active} tarefas ligadas{jobs.failed.length > 0 ? `, com falha em ${jobs.failed.join(', ')}` : ''}.</Nothing>;
  const open = (job: JobView) => investigation.open({ screen: 'servidor', kind: 'job', job: job.key });
  const columns: Column<JobView>[] = [
    {
      key: 'name',
      name: 'Tarefa',
      opens: false,
      value: ({ key }) => jobName(key),
      cell: ({ key }) => {
        const Icon = known[key]?.[2] ?? TimerReset;
        return <span className="flex items-center gap-3"><span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-md bg-muted"><Icon className="size-4" /></span><span className="grid"><a className="font-medium text-foreground no-underline hover:underline" href={EvidenceLocation.href({ screen: 'servidor', kind: 'job', job: key })}>{jobName(key)}</a><span className="text-xs text-muted-foreground">{known[key]?.[1] ?? key}</span></span></span>;
      },
    },
    {
      key: 'state', name: 'Situação', value: (job) => stateOf(job)[0], cell: (job) => <State tone={stateOf(job)[1]}>{stateOf(job)[0]}</State>,
    },
    {
      key: 'last', name: 'Última', value: ({ startedAt }) => startedAt, cell: ({ startedAt }) => (startedAt ? <span title={exact(startedAt)}>há {lasting(now - startedAt)}</span> : 'Nunca'), from: 'sm',
    },
    {
      key: 'time', name: 'Durou', right: true, value: ({ startedAt, endedAt }) => (startedAt && endedAt && endedAt >= startedAt ? endedAt - startedAt : null), cell: ({ startedAt, endedAt }) => (startedAt && endedAt && endedAt >= startedAt ? speed(endedAt - startedAt) : '—'), from: 'md',
    },
    {
      key: 'next', name: 'Próxima', value: ({ nextAt }) => nextAt, cell: ({ nextAt }) => (nextAt ? <span title={exact(nextAt)}>em {lasting(Math.max(0, nextAt - now))}</span> : '—'), from: 'sm',
    },
    {
      key: 'log', name: '', right: true, cell: (job) => <Button size="xs" variant="outline" aria-label={`Ver log de ${jobName(job.key)}`} onClick={() => open(job)}><FileText aria-hidden="true" />Ver log</Button>,
    },
  ];
  return <Sheet><DataTable name="tarefas" label="Tarefas agendadas" rows={jobs.tasks} columns={columns} keyOf={({ key }) => key} onOpen={open} order={{ key: 'last', down: true }} empty={<Nothing title="Nenhuma tarefa neste servidor" />} /></Sheet>;
}
