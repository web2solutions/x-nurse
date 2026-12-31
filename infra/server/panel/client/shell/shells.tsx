import {
  createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject,
} from 'react';
import { ArrowLeft, CircleHelp } from 'lucide-react';
import { cn } from 'cn';
import type { PanelScreen } from '../../evidence.ts';
import type { TopicName } from '../../live.ts';
import {
  Button, Card, Popover, PopoverContent, PopoverTrigger, Skeleton,
} from '../kit.ts';
import { useNow, useSources } from '../live.ts';
import { lasting } from '../words.ts';
import { hrefOf, type Tab } from './route.ts';

/** The words that a card does not need every day. */
export function Help({ children, label = 'O que é isto' }: { children: ReactNode; label?: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-xs" aria-label={label} className="text-muted-foreground"><CircleHelp aria-hidden="true" /></Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="max-w-80 text-[13px] leading-relaxed">{children}</PopoverContent>
    </Popover>
  );
}

const Stale = createContext<string | null>(null);
/** What a source that stopped says in every panel that it feeds. */
export function useStale(topics: readonly TopicName[]): string | null {
  const sources = useSources();
  const now = useNow();
  const found = topics.map((name) => sources[name]).find((source) => source && source.state !== 'current');
  if (!found) return null;
  return found.lastValidAt === null ? 'Sem leitura' : `Parado há ${lasting(Math.max(0, now - found.lastValidAt))}`;
}

/** Whether a region has more than it shows. Only then the keyboard has to reach it, to scroll it (040/NFR-002). */
function useScrolls(box: RefObject<HTMLElement | null>): boolean {
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const node = box.current;
    if (!node) return undefined;
    const measure = () => setScrolls(
      node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth,
    );
    const sizes = new ResizeObserver(measure);
    const follow = () => {
      sizes.disconnect();
      [node, ...node.children].forEach((each) => sizes.observe(each));
    };
    // What grows deep inside can overflow without a new size of a child, so any new content is measured, once for
    // each drawing of the browser.
    let asked = 0;
    const parts = new MutationObserver(() => {
      cancelAnimationFrame(asked);
      asked = requestAnimationFrame(() => {
        follow();
        measure();
      });
    });
    parts.observe(node, { childList: true, characterData: true, subtree: true });
    follow();
    return () => {
      cancelAnimationFrame(asked);
      sizes.disconnect();
      parts.disconnect();
    };
  }, [box]);
  return scrolls;
}

/** One region of a screen. Its content scrolls, and the page does not. */
export function Panel({
  title, icon, note, help, tools, children, className, flush = false, topics = [], label,
}: {
  title: string;
  icon?: ReactNode;
  note?: ReactNode;
  help?: ReactNode;
  tools?: ReactNode;
  children: ReactNode;
  className?: string | undefined;
  /** The content touches the border, as a table does. */
  flush?: boolean;
  topics?: readonly TopicName[];
  label?: string;
}) {
  const stale = useStale(topics);
  const body = useRef<HTMLDivElement>(null);
  const scrolls = useScrolls(body);
  return (
    <Card role="region" aria-label={label ?? title} className={cn('min-h-0 min-w-0 gap-0 py-0', className)}>
      <header className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 px-4 pt-2 pb-1">
        {icon ? <span aria-hidden="true" className="text-muted-foreground [&_svg]:size-4">{icon}</span> : null}
        <h2 className="text-sm font-medium">{title}</h2>
        {help ? <Help label={`O que é: ${title}`}>{help}</Help> : null}
        {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
        {stale ? <span className="rounded-full bg-warn/15 px-2 py-0.5 text-xs text-warn">{stale}</span> : null}
        {tools ? <div className="ml-auto flex flex-wrap items-center gap-1.5">{tools}</div> : null}
      </header>
      <Stale value={stale}>
        <div ref={body} tabIndex={scrolls ? 0 : undefined} className={cn('min-h-0 flex-1 overflow-auto', flush ? '' : 'px-4 pt-1 pb-4', stale && 'opacity-85 grayscale')}>{children}</div>
      </Stale>
    </Card>
  );
}
export const useIsStale = () => useContext(Stale) !== null;

/** The tabs of a screen and its own actions, under the header. */
export function Bar<Key extends string>({
  screen, tabs, tab, children, keep = {},
}: {
  screen: PanelScreen;
  tabs: readonly Tab<Key>[];
  tab: Key;
  children?: ReactNode;
  /** What stays in the address when the tab changes. */
  keep?: Readonly<Record<string, string>>;
}) {
  return (
    <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b px-4">
      <nav aria-label="Partes da tela" className="flex min-w-0 gap-1 self-stretch overflow-x-auto [scrollbar-width:none]">
        {tabs.map(({
          key, name, count, tone,
        }) => (
          <a
            key={key}
            href={hrefOf(screen, { ...keep, aba: key })}
            aria-current={key === tab ? 'page' : undefined}
            className="relative inline-flex min-h-11 items-center gap-1.5 px-2.5 text-sm whitespace-nowrap text-muted-foreground no-underline hover:text-foreground aria-[current]:font-medium aria-[current]:text-foreground aria-[current]:after:absolute aria-[current]:after:inset-x-2 aria-[current]:after:bottom-0 aria-[current]:after:h-0.5 aria-[current]:after:rounded-full aria-[current]:after:bg-ring"
          >
            {name}
            {count === undefined ? null : (
              <span className={cn('rounded-full bg-muted px-1.5 text-xs tabular-nums', tone === 'bad' && 'bg-bad/15 text-bad', tone === 'warn' && 'bg-warn/15 text-warn')}>{count}</span>
            )}
          </a>
        ))}
      </nav>
      {children ? <div className="ml-auto flex flex-wrap items-center gap-2 py-1.5">{children}</div> : null}
    </div>
  );
}

/** 040/FR-024: numbers above, and a grid of twelve columns that takes the rest of the window. */
export const Board = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn('grid grid-cols-1 content-start gap-3 p-3 sm:p-4 lg:min-h-[690px] lg:flex-1 lg:grid-cols-12 lg:content-stretch', className)}>{children}</div>
);
export const Kpis = ({ children, label = 'Números principais' }: { children: ReactNode; label?: string }) => (
  <div role="group" aria-label={label} className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:col-span-12 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none max-md:[&>*:last-child:nth-child(odd)]:col-span-2 md:max-lg:[&>*:last-child:nth-child(3n+1)]:col-span-3">{children}</div>
);

/** A list beside what it opens. On a phone only one of them is on the screen. */
export function Split({
  list, children, open, onBack, label, wide = false,
}: {
  list: ReactNode; children: ReactNode; open: boolean; onBack: () => void; label: string; wide?: boolean;
}) {
  return (
    <div className="flex min-h-0 flex-1 lg:overflow-hidden">
      <section aria-label={label} className={cn('min-h-0 w-full shrink-0 flex-col lg:flex lg:border-r', wide ? 'lg:w-[460px]' : 'lg:w-[380px]', open ? 'hidden' : 'flex')}>{list}</section>
      <div className={cn('min-h-0 min-w-0 flex-1 flex-col lg:flex lg:overflow-auto', open ? 'flex' : 'hidden')}>
        <div className="border-b p-2 lg:hidden"><Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft aria-hidden="true" />Voltar à lista</Button></div>
        {children}
      </div>
    </div>
  );
}

/** A screen of one table: its filters stay above, and its pages below. */
export const Sheet = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-0 flex-1 flex-col lg:overflow-hidden">{children}</div>
);

/** Fields beside what they change. */
export function Config({ children, side, bar }: { children: ReactNode; side: ReactNode; bar?: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col lg:overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row lg:overflow-hidden">
        <div className="min-w-0 flex-1 p-3 sm:p-4 lg:overflow-auto">{children}</div>
        <aside aria-label="O que muda" className="shrink-0 border-t p-3 sm:p-4 lg:w-[400px] lg:overflow-auto lg:border-t-0 lg:border-l">{side}</aside>
      </div>
      {bar}
    </div>
  );
}

export const Waiting = ({ rows = 4 }: { rows?: number }) => (
  <div role="status" className="grid gap-2 py-1">
    <span className="sr-only">Lendo o servidor…</span>
    {Array.from({ length: rows }, (_, index) => <Skeleton key={index} className="h-9 w-full" />)}
  </div>
);

export function Nothing({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="grid h-full min-h-28 place-content-center justify-items-center gap-1.5 p-4 text-center">
      {icon ? <span aria-hidden="true" className="grid size-9 place-items-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-5">{icon}</span> : null}
      <p className="font-medium">{title}</p>
      {children ? <div className="max-w-sm text-[13px] text-muted-foreground">{children}</div> : null}
    </div>
  );
}

/** Two or three ways to look at the same data. */
export function Views({
  label, value, options, onChange,
}: {
  label: string;
  value: string;
  options: readonly { value: string; name: string }[];
  onChange: (value: string) => void
}) {
  return (
    <span role="group" aria-label={label} className="flex max-w-full flex-wrap rounded-lg bg-muted p-0.5">
      {options.map((each) => <Button key={each.value} type="button" size="xs" variant={each.value === value ? 'outline' : 'ghost'} aria-pressed={each.value === value} onClick={() => onChange(each.value)}>{each.name}</Button>)}
    </span>
  );
}
