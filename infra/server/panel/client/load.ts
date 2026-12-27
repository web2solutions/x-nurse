import { duration, loadProblems } from '../advice.ts';
import type { Snapshot } from '../metrics.ts';
import type { LoadEnd, LoadRun, LoadStep } from '../views.ts';
import {
  at, decimal, moment, newChip, newRow, setChip, setRows, setText, showVerdict, whole,
} from './screen.ts';

const ends: Readonly<Record<LoadEnd, readonly [string, string]>> = {
  done: ['Aguentou tudo', 'good'],
  limit: ['Achou o limite', 'warn'],
  stopped: ['Parado por você', 'warn'],
  busy: ['Não começou', 'warn'],
  broken: ['Interrompido', 'bad'],
};
const running = ['Em andamento', 'warn'] as const;
const pace = ({ requests, seconds }: LoadStep) => (seconds > 0 ? requests / seconds : 0);
const percent = (value: number) => `${whole(value)}%`;

function stepRow(step: LoadStep): HTMLTableRowElement {
  const { site, app, api } = step.parts;
  return newRow([
    whole(step.visitors),
    decimal(pace(step)),
    duration(step.halfMs),
    duration(step.slowMs),
    [site, app, api].map((ms) => (ms === 0 ? '—' : duration(ms))).join(' · '),
    step.failed === 0 ? '0' : `${whole(step.failed)} (${decimal((step.failed / step.requests) * 100)}%)`,
    `${percent(step.cpuPercent)} (${percent(step.ownPercent)} do teste)`,
    percent(step.memoryPercent),
    step.held ? newChip('Aguentou', 'good') : newChip('Não aguentou', 'bad'),
  ]);
}

function historyRow({ at: when, end, steps }: LoadRun): HTMLTableRowElement {
  const held = steps.filter((step) => step.held).at(-1);
  return newRow([
    moment(when),
    held ? whole(held.visitors) : '—',
    held ? decimal(pace(held)) : '—',
    held ? duration(held.slowMs) : '—',
    newChip(...(end ? ends[end] : running)),
  ]);
}

/** 035/AC-017.19 (T-042): the test that runs, or the last one, and the ones before. */
export default function showLoad(snapshot: Snapshot): void {
  const { load: { now, history } } = snapshot;
  const run = now ?? history[0] ?? null;
  const held = run?.steps.filter((step) => step.held).at(-1);
  showVerdict('load-verdict', loadProblems(snapshot), run === null
    ? 'Nenhum teste ainda. Dispare o primeiro no GitHub.'
    : 'O último teste passou em todos os degraus.');
  const [word, tone] = (now && running) || (run?.end && ends[run.end]) || ['Nenhum teste', 'warn'];
  setChip(at('load-state'), word, tone);
  const [step] = run?.steps.slice(-1) ?? [];
  setText('load-visitors', step ? `${whole(step.visitors)} de ${whole(run!.visitors)}` : '—');
  setText('load-pace', step ? `${decimal(pace(step))} por s` : '—');
  setText('load-slow', step ? duration(step.slowMs) : '—');
  setText('load-held', held ? `${whole(held.visitors)} ao mesmo tempo` : '—');
  setText('load-when', run ? `Começou em ${moment(run.at)}.` : '');
  const link = at<HTMLAnchorElement>('load-job');
  link.hidden = run === null;
  const address = `https://github.com/web2solutions/x-nurse/actions/runs/${run?.job ?? ''}`;
  if (run && link.href !== address) {
    link.href = address;
  }
  setRows(at('load-steps'), run?.steps.map(stepRow) ?? []);
  at('no-load-step').hidden = (run?.steps.length ?? 0) > 0;
  setRows(at('load-history'), history.map(historyRow));
  at('no-load').hidden = history.length > 0;
}
