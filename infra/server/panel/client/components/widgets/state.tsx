import {
  CircleAlert, CircleCheck, CircleDashed, CircleX, LoaderCircle,
} from 'lucide-react';
import { cn } from 'cn';
import type { CiRun } from '../../../outside.ts';
import type { Tone } from '../../words.ts';

export const toneText: Readonly<Record<Tone, string>> = {
  good: 'text-good', warn: 'text-warn', bad: 'text-bad', calm: 'text-muted-foreground',
};
export const toneFill: Readonly<Record<Tone, string>> = {
  good: 'bg-good', warn: 'bg-warn', bad: 'bg-bad', calm: 'bg-muted-foreground',
};
const icons = {
  good: CircleCheck, warn: CircleAlert, bad: CircleX, calm: CircleDashed,
} as const;

/** A state is always a drawing and a word, and never only a color. */
export function State({ tone, children, className }: { tone: Tone; children: string; className?: string }) {
  const Icon = icons[tone];
  return (
    <span className={cn('inline-flex items-center gap-1 align-middle text-xs font-medium whitespace-nowrap', toneText[tone], className)}>
      <Icon aria-hidden="true" className="size-3.5" />{children}
    </span>
  );
}

const jobs: Readonly<Record<Exclude<CiRun['state'], 'running'>, readonly [string, Tone]>> = {
  waiting: ['Na fila', 'calm'], good: ['Passou', 'good'], bad: ['Falhou', 'bad'], cancelled: ['Cancelado', 'calm'],
};
/** What runs is no warning, so it has its own drawing. */
export function JobState({ state }: { state: CiRun['state'] }) {
  if (state !== 'running') return <State tone={jobs[state][1]}>{jobs[state][0]}</State>;
  return <span className="inline-flex items-center gap-1 align-middle text-xs font-medium whitespace-nowrap text-chart-1"><LoaderCircle aria-hidden="true" className="size-3.5 animate-spin motion-reduce:animate-none" />Rodando</span>;
}
