import {
  Activity, Bug, CloudOff, DatabaseBackup, FileWarning, Link2Off, Mail, Rocket, ShieldAlert, TimerReset, Turtle, type
  LucideIcon,
} from 'lucide-react';
import EvidenceLocation from '../../../evidence.ts';
import type { ServiceKey } from '../../../services.ts';
import type { TicketView } from '../../../tickets.ts';
import { deeds, deedsOf } from '../../deeds.ts';
import type { Deed } from '../../shell/toasts.tsx';
import { hrefOf } from '../../shell/route.ts';
import type { Tone } from '../../words.ts';

export const isActive = ({ state, present, observation }: TicketView): boolean => state !== 'solved' && state !== 'muted'
  && !(state === 'seen' && !present && observation?.state === 'current');

/** What drawing and weight each family of problems has, by the key that the server gives it. */
const families: readonly (readonly [string, LucideIcon, Tone])[] = [
  ['down:', CloudOff, 'bad'], ['backup', DatabaseBackup, 'bad'], ['disk', Activity, 'bad'], ['guard', ShieldAlert, 'bad'],
  ['release', Rocket, 'bad'], ['query:', Turtle, 'warn'], ['job:', TimerReset, 'warn'], ['page:', FileWarning, 'warn'],
  ['link:', Link2Off, 'warn'], ['failed:', Bug, 'bad'], ['late:', Turtle, 'warn'], ['error:', Bug, 'bad'], ['mail:', Mail, 'warn'],
];
export const familyOf = (key: string): { Icon: LucideIcon; tone: Tone } => {
  const [, Icon = Activity, tone = 'warn' as Tone] = families.find(([start]) => key.startsWith(start)) ?? [];
  return { Icon, tone };
};

/** The action that corrects a problem by itself, when there is one. */
export function fixOf(key: string): Deed | null {
  if (key === 'backup') return deeds.backup;
  const service = /^down:([a-z]+)$/u.exec(key)?.[1];
  if (!service) return null;
  const known = service === 'app' || service === 'office' ? 'nginx' : service as ServiceKey;
  return deedsOf(known, false)[0] ?? deedsOf(known, true)[0] ?? null;
}
export const placeOf = (ticket: TicketView): string => (
  ticket.target ? EvidenceLocation.href(ticket.target)
    : (ticket.key.startsWith('mail:') && hrefOf('email', { aba: 'servidor' })) || hrefOf('problemas', { problema: ticket.key }));
