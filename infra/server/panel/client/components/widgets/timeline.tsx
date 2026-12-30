import {
  Ban, CloudOff, DatabaseBackup, MousePointerClick, Rocket, ShieldCheck, Undo2, type LucideIcon,
} from 'lucide-react';
import { cn } from 'cn';
import type { EventRow } from '../../../action-journal.ts';
import type { ActionName } from '../../../actions.ts';
import EvidenceLocation from '../../../evidence.ts';
import {
  automatic, block, deeds, deedsOf, giveBack, open, release,
} from '../../deeds.ts';
import { useNow } from '../../live.ts';
import { hrefOf } from '../../shell/route.ts';
import {
  exact, lasting, serviceNames, type Tone,
} from '../../words.ts';
import { fields } from '../../../nginx-settings.ts';
import { units, type ServiceKey } from '../../../services.ts';
import { deedIcons } from './menu.tsx';
import { toneText } from './state.tsx';

const actionWords: Readonly<Partial<Record<ActionName, string>>> = Object.fromEntries([
  ...(['api', 'site', 'nginx', 'cache', 'mail', 'guard', 'data'] as const).flatMap((key) => [...deedsOf(key, true), ...deedsOf(key, false)]),
  ...Object.values(deeds), automatic(true), automatic(false), release(null), giveBack(null),
].map(({ action, name }) => [action, name]));
const own: Readonly<Partial<Record<ActionName, string>>> = {
  'nginx-settings': 'Mudar os limites do nginx', 'load-start': 'Começar um teste de carga', 'ci-start': 'Começar um teste pelo GitHub', 'origin-close': block(['endereço'], 24).name, 'origin-open': open(['endereço']).name,
};
export const nameOfAction = (action: string): string => (
  own[action as ActionName] ?? actionWords[action as ActionName] ?? action);

/** The values of an action, as the owner says them. The record keeps the names that the program uses. */
const said: Readonly<Record<string, (value: string) => string>> = {
  network: (value) => value,
  networks: (value) => value,
  hours: (value) => `por ${value} h`,
  reason: (value) => (value === '' ? '' : `motivo: ${value}`),
  visitors: (value) => `até ${value} visitantes`,
  seconds: (value) => `degraus de ${value} s`,
  release: (value) => `versão ${value}`,
};
export const detailOf = (detail: string): string => detail.split(' · ').map((part) => {
  const [, name = '', value = ''] = /^([\w.]+): ?(.*)$/u.exec(part) ?? [];
  const setting = fields.find(({ key }) => key === name);
  if (setting) return `${setting.label} ${value}${setting.unit ? ` ${setting.unit}` : ''}`;
  return said[name]?.(value) ?? part;
}).filter(Boolean).join(' · ');

const kinds: Readonly<Record<EventRow['kind'], { Icon: LucideIcon; tone: Tone }>> = {
  action: { Icon: MousePointerClick, tone: 'calm' },
  release: { Icon: Rocket, tone: 'good' },
  return: { Icon: Undo2, tone: 'warn' },
  incident: { Icon: CloudOff, tone: 'bad' },
  closed: { Icon: Ban, tone: 'warn' },
  reopened: { Icon: ShieldCheck, tone: 'calm' },
  backup: { Icon: DatabaseBackup, tone: 'good' },
};

/** The mark of a version keeps the start of its commit. */
const versionOf = (commit: string): string => (/^[a-f\d]{7,64}$/iu.test(commit)
  ? EvidenceLocation.href({
    screen: 'deploy', kind: 'release', commit, at: null,
  }) : hrefOf('deploy', { aba: 'versoes' }));

function wordsOf(event: EventRow): { text: string; href: string } {
  switch (event.kind) {
    case 'action': return { text: event.ok ? nameOfAction(event.what) : `${nameOfAction(event.what)}: não foi feito`, href: hrefOf('firewall', { aba: 'historico' }) };
    case 'release': return { text: `Versão ${event.what} entrou`, href: versionOf(event.what) };
    case 'return': return { text: `Voltou para ${event.what}`, href: versionOf(event.what) };
    case 'incident': return { text: `${serviceNames[event.what] ?? event.what} caiu`, href: Object.hasOwn(units, event.what) ? EvidenceLocation.href({ screen: 'servidor', kind: 'service', service: event.what as ServiceKey }) : hrefOf('servidor', { aba: 'servicos' }) };
    case 'closed': return { text: `${event.what} bloqueado`, href: EvidenceLocation.href({ screen: 'acessos', kind: 'origin', network: event.what }) };
    case 'reopened': return { text: `${event.what} desbloqueado`, href: EvidenceLocation.href({ screen: 'acessos', kind: 'origin', network: event.what }) };
    default: return { text: 'Cópia do banco pronta', href: hrefOf('postgresql', { aba: 'copias' }) };
  }
}

/** When it happened, who did it, and whether its record still waits (040/FR-027). */
export function aboutOf(event: EventRow, now: number, long: boolean): string {
  const from = event.by && long ? `, de ${event.by}` : '';
  return [
    `há ${lasting(now - event.at)}`,
    event.kind === 'action' ? `você${from}` : '',
    event.detail && (long || !event.ok) ? detailOf(event.detail) : '',
    event.waiting ? 'registro pendente, o painel tenta de novo' : '',
  ].filter(Boolean).join(' · ');
}

/** The words that a search in the history looks at. */
export const textOf = (event: EventRow): string => `${wordsOf(event).text} ${detailOf(event.detail)}`;

/** What happened in the server and who did it, the newest first (040/FR-027). */
export function Timeline({ events, long = false }: { events: readonly EventRow[]; long?: boolean }) {
  const now = useNow();
  return (
    <ol className="relative grid gap-3 before:absolute before:top-2 before:bottom-2 before:left-[11px] before:w-px before:bg-border">
      {events.map((event) => {
        const { Icon, tone } = kinds[event.kind];
        const Own = event.kind === 'action' ? deedIcons[event.what as ActionName] ?? Icon : Icon;
        const { text, href } = wordsOf(event);
        return (
          <li key={event.id} className="relative grid grid-cols-[24px_1fr] gap-2.5">
            <span aria-hidden="true" className={cn('z-10 grid size-6 place-items-center rounded-full bg-muted ring-4 ring-card', toneText[event.ok ? tone : 'bad'])}><Own className="size-3" /></span>
            <span className="grid min-w-0 gap-0.5 pt-0.5">
              {event.kind === 'action' ? <span className="text-[13px]">{text}</span> : <a href={href} className="truncate text-[13px] text-foreground no-underline hover:underline">{text}</a>}
              <span className="line-clamp-3 text-xs text-muted-foreground" title={exact(event.at)}>{long ? `${exact(event.at).slice(-8)}, ` : ''}{aboutOf(event, now, long)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
