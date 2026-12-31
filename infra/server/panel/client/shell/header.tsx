import {
  Bell, CircleCheck, Menu, PanelLeft, Search,
} from 'lucide-react';
import {
  useEffect, useState, type ReactNode, type RefObject,
} from 'react';
import type { TopicName } from '../../live.ts';
import { ranges, useRange, type RangeValue } from '../chart.tsx';
import {
  familyOf, fixOf, isActive, placeOf,
} from '../components/widgets/cause.tsx';
import { DeedButton } from '../components/widgets/menu.tsx';
import { toneText } from '../components/widgets/state.tsx';
import {
  Button, NativeSelect, NativeSelectOption, Popover, PopoverContent, PopoverTrigger,
} from '../kit.ts';
import { useLive, useNow } from '../live.ts';
import { lasting } from '../words.ts';
import { hasOwnPeriod, withoutOwnPeriod } from './period.ts';
import { useHash } from './route.ts';
import Freshness from './sources.tsx';

function Alerts() {
  const { problems } = useLive('problems');
  const now = useNow();
  const active = (problems?.tickets ?? []).filter(isActive);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={active.length === 0 ? 'Nenhum problema aberto' : `${active.length} problemas abertos`} className="relative">
          <Bell aria-hidden="true" />
          {active.length > 0 ? <span aria-hidden="true" className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-warn px-1 text-[10px] font-bold text-black">{active.length}</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[70vh] w-96 max-w-[calc(100vw-24px)] gap-0 overflow-auto p-0">
        {active.length === 0 ? <p className="flex items-center gap-2 p-4"><CircleCheck aria-hidden="true" className="size-4 text-good" />Nada precisa de você.</p> : null}
        <ul className="divide-y">
          {active.slice(0, 12).map((ticket) => {
            const { Icon, tone } = familyOf(ticket.key);
            const fix = fixOf(ticket.key);
            return (
              <li key={ticket.key} className="grid grid-cols-[auto_1fr] gap-x-2.5 px-3 py-2.5">
                <Icon aria-hidden="true" className={`mt-0.5 size-4 ${toneText[tone]}`} />
                <div className="grid gap-1.5"><a href={placeOf(ticket)} className="text-[13px] text-foreground no-underline hover:underline">{ticket.text}</a>
                  <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">há {lasting(now - ticket.firstAt)}{fix ? <DeedButton deed={fix} size="xs" /> : null}</span></div>
              </li>
            );
          })}
        </ul>
        <a href="#problemas" className="border-t px-3 py-2 text-center text-[13px]">Abrir Problemas</a>
      </PopoverContent>
    </Popover>
  );
}

export default function Header({
  name, part, title, topics, dated, onMenu, onSide, onSearch,
}: {
  name: string;
  part: ReactNode;
  title: RefObject<HTMLHeadingElement | null>;
  topics: readonly TopicName[];
  /** What is on the screen follows the period. */
  dated: boolean;
  onMenu: () => void;
  onSide: () => void;
  onSearch: () => void;
}) {
  const [range, setRange] = useRange();
  const own = hasOwnPeriod(useHash());
  const [mac, setMac] = useState(true);
  useEffect(() => setMac(/Mac|iPhone|iPad/u.test(navigator.userAgent)), []);
  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-2 sm:px-4 lg:static">
      <Button variant="ghost" size="icon-sm" aria-label="Abrir o menu" className="lg:hidden" onClick={onMenu}><Menu aria-hidden="true" /></Button>
      <Button variant="ghost" size="icon-sm" aria-label="Recolher ou abrir o menu" className="max-lg:hidden" onClick={onSide}><PanelLeft aria-hidden="true" /></Button>
      <h1 ref={title} tabIndex={-1} className="truncate">{name}</h1>
      {part ? <span className="truncate text-sm text-muted-foreground max-md:hidden"><span aria-hidden="true" className="mr-2">/</span>{part}</span> : null}
      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <Button variant="outline" size="sm" className="text-muted-foreground md:w-56 md:justify-start" onClick={onSearch}>
          <Search aria-hidden="true" /><span className="max-md:sr-only">Buscar ou agir</span><kbd aria-hidden="true" className="ml-auto text-xs max-md:hidden">{mac ? '⌘K' : 'Ctrl K'}</kbd>
        </Button>
        {dated ? <span className={own ? 'w-32' : 'w-24'}><NativeSelect size="sm" aria-label="Período" value={own ? '' : range} onChange={({ target }) => {
          setRange(target.value as RangeValue);
          if (own) window.location.hash = withoutOwnPeriod(window.location.hash);
        }}>
          {own ? <NativeSelectOption value="" disabled>Do filtro</NativeSelectOption> : null}
          {ranges.map(({ value, name: text }) => <NativeSelectOption key={value} value={value}>
            {text}
          </NativeSelectOption>)}
        </NativeSelect></span> : null}
        <Freshness topics={topics} />
        <Alerts />
      </div>
    </header>
  );
}
