import type { CiRun } from '../../../outside.ts';
import type { LoadEnd, LoadRun, LoadStep } from '../../../views.ts';
import type { Tone } from '../../words.ts';

export const ends: Readonly<Record<LoadEnd, readonly [string, Tone]>> = {
  done: ['Aguentou tudo', 'good'], limit: ['Achou o limite', 'warn'], stopped: ['Parado por você', 'warn'], busy: ['Não começou', 'warn'], broken: ['Interrompido', 'bad'],
};
export const ci: Readonly<Record<CiRun['state'], readonly [string, Tone]>> = {
  waiting: ['Na fila', 'calm'], running: ['Rodando', 'warn'], good: ['Passou', 'good'], bad: ['Falhou', 'bad'], cancelled: ['Cancelado', 'calm'],
};
export const pace = ({ requests, seconds }: LoadStep): number => (seconds > 0
  ? requests / seconds
  : 0);
export const heldOf = (run: LoadRun | null | undefined): LoadStep | undefined => (
  run?.steps.filter(({ held }) => held).at(-1));
