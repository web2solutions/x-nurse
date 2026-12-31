import type { ReactNode } from 'react';
import {
  Ban, DatabaseBackup, Download, MoreHorizontal, Play, RotateCcw, RotateCw, ShieldCheck, Square, ToggleLeft,
  ToggleRight, Undo2, Zap, SlidersHorizontal, type LucideIcon, Send,
} from 'lucide-react';
import type { ActionName } from '../../../actions.ts';
import {
  Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Spinner,
} from '../../kit.ts';
import { perform, useBusy, type Deed } from '../../shell/toasts.tsx';

export const deedIcons: Readonly<Record<ActionName, LucideIcon>> = {
  'reload-api': RotateCw,
  'reload-site': RotateCw,
  'stop-api': Square,
  'stop-site': Square,
  'start-api': Play,
  'start-site': Play,
  release: Download,
  return: Undo2,
  'update-on': ToggleRight,
  'update-off': ToggleLeft,
  'nginx-reload': RotateCw,
  'nginx-settings': SlidersHorizontal,
  'queries-reset': RotateCcw,
  backup: DatabaseBackup,
  'load-stop': Square,
  'restart-cache': RotateCw,
  'restart-mail': RotateCw,
  'restart-guard': RotateCw,
  'restart-data': RotateCw,
  'load-start': Zap,
  'ci-start': Zap,
  'origin-close': Ban,
  'origin-open': ShieldCheck,
  'mail-reply': Send,
  'mail-send': Send,
  'mail-change': Send,
  'mail-admin': Send,
};

/** One click, and it is done. The notice has the way back. */
export function DeedButton({
  deed, children, variant = 'outline', size = 'sm', disabled = false,
}: {
  deed: Deed; children?: ReactNode; variant?: 'default' | 'outline' | 'destructive' | 'ghost'; size?: 'default' | 'sm' | 'xs'; disabled?: boolean;
}) {
  const busy = useBusy()(deed.action);
  const Icon = deedIcons[deed.action];
  return (
    <Button type="button" variant={variant} size={size} disabled={busy || disabled} title={deed.effect} onClick={() => { perform(deed); }}>
      {busy ? <Spinner role={undefined} aria-label={undefined} aria-hidden="true" /> : <Icon aria-hidden="true" />}
      {children ?? deed.name}
    </Button>
  );
}

export type Way = { name: string; href: string; icon: LucideIcon; outside?: boolean };

/** What to do with one thing, and where else to look at it. */
export function ActionMenu({ name, deeds, ways = [] }: {
  name: string;
  deeds: readonly Deed[];
  ways?: readonly Way[]
}) {
  const busy = useBusy();
  const working = deeds.some(({ action }) => busy(action));
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Ações de ${name}`}>
          {working ? <Spinner role={undefined} aria-label={undefined} aria-hidden="true" /> : <MoreHorizontal aria-hidden="true" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {deeds.map((deed) => {
          const Icon = deedIcons[deed.action];
          return (
            <DropdownMenuItem key={deed.action} variant={deed.heavy ? 'destructive' : 'default'} disabled={busy(deed.action)} className="items-start gap-2 py-1.5" onSelect={() => { perform(deed); }}>
              <Icon aria-hidden="true" className="mt-0.5" />
              <span className="grid"><span>{deed.name}</span><span className="text-xs text-muted-foreground">{deed.effect}</span></span>
            </DropdownMenuItem>
          );
        })}
        {deeds.length > 0 && ways.length > 0 ? <DropdownMenuSeparator /> : null}
        {ways.map(({
          name: words, href, icon: Icon, outside,
        }) => (
          <DropdownMenuItem key={words} asChild className="gap-2 py-1.5">
            <a href={href} className="text-foreground no-underline" {...(outside ? { target: '_blank', rel: 'noopener' } : {})}><Icon aria-hidden="true" />{words}</a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
