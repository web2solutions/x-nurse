import type { ReactNode } from 'react';
import { CircleUserRound, LogOut, type LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import type { PanelScreen } from '../../evidence.ts';
import { Button } from '../kit.ts';

export type Item = { key: PanelScreen; name: string; Icon: LucideIcon; count?: number; down?: boolean };
export type Group = { name: string; items: readonly Item[] };

/** The screens in their groups. Narrow, it has only the drawings, each with its name for who points or reads. */
export default function Side({ groups, screen, narrow = false }: {
  groups: readonly Group[];
  screen: PanelScreen;
  narrow?: boolean
}): ReactNode {
  const line = cn('flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm text-sidebar-foreground no-underline hover:bg-sidebar-accent [&_svg]:size-4 [&_svg]:shrink-0 max-lg:h-11', narrow && 'justify-center px-0');
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn('brand flex h-12 shrink-0 items-center gap-2.5 px-4', narrow && 'justify-center px-0')}>
        <img src="/icone.svg" alt="" width="26" height="26" />
        {narrow ? null : <strong className="text-sm">X-Nurse <span className="font-normal text-muted-foreground">servidor</span></strong>}
      </div>
      <nav aria-label="Telas" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {groups.map((group) => (
          <div key={group.name} className="mt-3 first:mt-1">
            <p className={cn('px-2.5 pb-1 text-xs text-muted-foreground', narrow && 'sr-only')}>{group.name}</p>
            <ul aria-label={group.name} className="grid gap-0.5">
              {group.items.map(({
                key, name, Icon, count, down,
              }) => (
                <li key={key}>
                  <a href={`#${key}`} title={narrow ? name : undefined} aria-current={key === screen ? 'page' : undefined} className={cn(line, 'relative aria-[current]:bg-sidebar-accent aria-[current]:font-medium aria-[current]:[&_svg]:text-primary')}>
                    <Icon aria-hidden="true" /><span className={narrow ? 'sr-only' : 'truncate'}>{name}</span>
                    {count ? <strong className={cn('badge grid h-5 min-w-5 place-items-center rounded-full bg-warn px-1.5 text-xs text-black', narrow ? 'absolute top-0 right-0 h-4 min-w-4 text-[10px]' : 'ml-auto')}>{count}</strong> : null}
                    {down && !count ? <span className={cn('size-2 rounded-full bg-bad', narrow ? 'absolute top-1 right-1' : 'ml-auto')}><span className="sr-only">Algo parado</span></span> : null}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="grid gap-0.5 border-t p-2">
        <a href="/conta" className={line} title={narrow ? 'Minha conta' : undefined}><CircleUserRound aria-hidden="true" /><span className={narrow ? 'sr-only' : ''}>Minha conta</span></a>
        <form method="post" action="/sair"><Button type="submit" variant="ghost" className={cn(line, 'w-full justify-start font-normal', narrow && 'justify-center')} title={narrow ? 'Sair' : undefined}><LogOut aria-hidden="true" /><span className={narrow ? 'sr-only' : ''}>Sair</span></Button></form>
      </div>
    </div>
  );
}
