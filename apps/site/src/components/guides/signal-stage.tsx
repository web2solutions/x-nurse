'use client';

import {
  startTransition, useEffect, useId, useMemo, useOptimistic, useRef, useState, type MouseEvent,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import {
  AtlasCredit, atlasOrgans, bodySystems, DomainStage, PropArt, systemLabels,
  type BodyPlace, type BodySystem, type SceneSpec,
} from '@x-nurse/ui/scenes';
import type { Signal, SignalItem, Source } from '../../lib/compound-scenes';
import type { Compound } from '../../lib/harm-items';
import {
  chainOf, sidesOf, type Chain, type StackLink,
} from '../../lib/harm-map';
import { EvidenceList } from './evidence-list';
import { SignalThreads, type Line, type ThreadsHandle } from './signal-threads';

/** The most names on each side of a chosen collateral; the list below holds the others. */
const SHOWN = 7;

/** The compounds a visitor may have in use, each with the address of its case. */
export type InUse = {
  compounds: (Compound & { href: string })[];
  chosen: string;
  hrefs: Record<string, string>;
};

const inline = 'max-w-full cursor-pointer appearance-none truncate border-b-2 border-dashed border-[var(--domain)] bg-transparent pr-1 text-[var(--domain)] [field-sizing:content] hover:border-solid [&>*]:bg-background [&>*]:text-base [&>*]:text-foreground';

/** Answers a plain click in place; a click for a new tab or window stays with the browser. */
const here = (act: () => void) => (event: MouseEvent) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  act();
};

const end = 'size-1.5 shrink-0 rounded-full';

/** The distance of a side from the body, on a wide screen. */
const far = {
  left: 'lg:left-[max(2rem,calc(50%-36rem))]', right: 'lg:right-[max(2rem,calc(50%-36rem))]',
};

/** The loose end of a line, on the side of the name that looks at the body. */
const Loose = ({ id, danger = false }: { id: string; danger?: boolean }) => (
  <i data-thread={id} aria-hidden className={cn(end, danger ? 'bg-danger' : 'bg-[var(--domain)]')} />
);

/** What to do besides any item, with its source (023/FR-017). */
export function Care({ care }: { care: Signal['care'] }) {
  return care ? (
    <div className="text-sm leading-snug" data-testid="care">
      <p className="font-semibold">O que fazer</p>
      <p className="mt-0.5">{care.text}</p>
      <a href={care.sourceUrl} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex min-h-6 items-center text-xs text-muted underline decoration-[var(--domain)] underline-offset-4 hover:text-foreground">
        Fonte<span className="sr-only">{`: ${care.sourceTitle} (abre em outra aba)`}</span>
      </a>
    </div>
  ) : null;
}

/** Every collateral by its name, around the body, on the side of its point (005/AC-037.1). */
function Names({
  signals, hrefs, headed, onPick, onHot,
}: {
  signals: readonly Signal[]; hrefs?: Record<string, string>;
  /** The sentence stands over the scene, on the left. */
  headed: boolean;
  onPick: (index: number) => void; onHot: (id: string) => void;
}) {
  const sides = useMemo(() => sidesOf(signals), [signals]);
  const name = (index: number, right: boolean) => {
    const {
      key, label, items, place,
    } = signals[index]!;
    const look = cn('group pointer-events-auto flex min-h-10 max-w-full items-center gap-2 text-[13px] font-semibold leading-[1.15] hover:text-[var(--domain)] lg:min-h-9 lg:text-base', right ? 'text-left' : 'flex-row-reverse text-right');
    const body = (
      <>
        {place ? <Loose id={`nome-${key}`} /> : <i className={end} aria-hidden />}
        <span className="min-w-0">{label}</span>
        {items.length ? <span className="hidden shrink-0 font-mono text-xs font-normal text-muted sm:inline">{items.length}</span> : null}
      </>
    );
    const hot = {
      onPointerEnter: () => onHot(`nome-${key}`),
      onPointerLeave: () => onHot(''),
      onFocus: () => onHot(`nome-${key}`),
      onBlur: () => onHot(''),
    };
    return (
      <li key={key} className={cn('flex', !right && 'justify-end')}>
        {hrefs
          ? (
            <Link
              href={hrefs[key]!}
              scroll={false}
              onClick={here(() => onPick(index))}
              className={look}
              {...hot}
            >
              {body}
            </Link>
          )
          : <button type="button" onClick={() => onPick(index)} className={look} {...hot}>{body}</button>}
      </li>
    );
  };
  return (
    <nav aria-label="Colateral" className="contents">
      {(['left', 'right'] as const).map((side) => (
        <ul key={side} className={cn(
          'pointer-events-none absolute bottom-16 top-2 z-20 flex w-[6.9rem] flex-col justify-evenly sm:w-40 lg:w-60',
          side === 'left' ? cn('left-2 lg:bottom-4', far.left, headed && 'lg:top-48') : cn('right-2 lg:bottom-20', far.right, headed && 'lg:top-16'),
        )}>
          {sides[side].map((index) => name(index, side === 'right'))}
        </ul>
      ))}
    </nav>
  );
}

const column = 'relative z-20 min-w-0 lg:pointer-events-none lg:absolute lg:bottom-16 lg:flex lg:w-64 lg:flex-col lg:justify-center';
const row = 'pointer-events-auto group flex min-h-11 items-center gap-2 py-1 leading-tight';

function ItemLink({ id, item, ...hot }: {
  id: string; item: SignalItem; onPointerEnter: () => void; onFocus: () => void;
}) {
  return (
    <Link href={item.href} className={row} {...hot}>
      <span className="hidden lg:contents"><Loose id={id} /></span>
      <span className="min-w-0">
        <span className="block font-semibold group-hover:text-[var(--domain)]">{item.name}</span>
        <span className="block text-xs text-muted">{[item.kind, item.via && `age no ${item.via}`].filter(Boolean).join(', ')}</span>
      </span>
    </Link>
  );
}

/** Who causes the chosen collateral, and what acts on it, on both sides of the body. */
function Sides({
  signal, chain, compound, onHot,
}: {
  signal: Signal; chain: Chain; compound: Compound | null; onHot: (slug: string) => void;
}) {
  const more = (all: readonly unknown[]) => (all.length > SHOWN ? `mais ${all.length - SHOWN}` : '');
  const see = (slug: string) => ({
    onPointerEnter: () => onHot(slug), onFocus: () => onHot(slug),
  });
  return (
    <>
      <div className={cn(column, far.left, 'lg:top-56 lg:items-end lg:text-right')} data-testid="signal-causes">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-danger"><Loose id="causas" danger /> {chain.causes.length ? 'Quem causa' : 'Sem causa com fonte'}</h2>
        <ul className="w-full">
          {chain.causes.slice(0, SHOWN).map(({ id, own }) => (
            <li key={id} className="lg:flex lg:justify-end">
              <Link href={`/controle-de-danos?faixa=${signal.key}&uso=${own.slug}`} scroll={false} className={cn(row, 'lg:min-h-9')} {...see(own.slug)}>
                <span className="font-semibold group-hover:text-danger">{own.name}</span>
                <span className="hidden lg:contents"><Loose id={id} danger /></span>
              </Link>
            </li>
          ))}
        </ul>
        {more(chain.causes) ? <a href={`#colateral-${signal.key}`} className={cn(row, 'text-sm text-muted hover:text-foreground')}>{more(chain.causes)}</a> : null}
      </div>
      <div className={cn(column, far.right, 'lg:top-16')} data-testid="signal-items">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-[var(--domain)]"><Loose id="itens" /> {chain.items.length ? 'O que age' : 'Sem um item que aja aqui'}</h2>
        {compound && chain.items.length && !signal.recorded ? (
          <p className="mb-1 text-xs leading-snug text-muted">{`Nenhuma fonte estudou estes itens com ${compound.name}.`}</p>
        ) : null}
        <ul>
          {chain.items.slice(0, SHOWN).map(({ id, own }) => (
            <li key={id}><ItemLink id={id} item={own} {...see(own.slug)} /></li>
          ))}
        </ul>
        {more(chain.items) ? <a href={`#colateral-${signal.key}`} className={cn(row, 'text-sm text-muted hover:text-foreground')}>{more(chain.items)}</a> : null}
        {chain.items.length ? null : <div className="pointer-events-auto mt-1"><Care care={signal.care} /></div>}
      </div>
    </>
  );
}

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="min-w-0 text-sm leading-snug">
    <p className="font-semibold">{title}</p>
    <div className="mt-0.5">{children}</div>
  </div>
);

/** What the sources say about the line the visitor looks at, and what to do (023/FR-017). */
function Foot({
  signal, source, about, stacks,
}: {
  signal: Signal; source: Source | undefined; about: string; stacks: readonly StackLink[];
}) {
  return (
    <div className="grid gap-x-8 gap-y-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-[1fr_1.4fr_auto] lg:px-8 lg:py-3">
      {signal.care && signal.items.length
        ? <Care care={signal.care} />
        : <Block title={signal.label}>{signal.says}</Block>}
      {source ? <Block title={source.role === 'limit' ? `Cuidado: ${about}` : about}><EvidenceList sources={[source]} /></Block> : <span />}
      <div className="flex flex-wrap items-center gap-x-5 lg:flex-col lg:items-start">
        <a href={`#colateral-${signal.key}`} className="inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-[var(--domain)] hover:underline">
          Todas as fontes<ArrowDown className="size-4" aria-hidden />
        </a>
        {stacks.length ? (
          <a href={`#stacks-${signal.key}`} className="inline-flex min-h-9 items-center text-sm text-muted hover:text-foreground">
            {`${stacks.length} ${stacks.length === 1 ? 'stack usa' : 'stacks usam'} estes itens`}
          </a>
        ) : null}
      </div>
    </div>
  );
}

/** Puts one system of the body in focus (005/FR-036). */
function SystemFocus({ system, onFocus }: {
  system: BodySystem | null; onFocus: (system: BodySystem | null) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-muted">
      Anatomia
      <select
        aria-label="Sistema em foco"
        value={system ?? ''}
        onChange={({ target }) => (
          onFocus(bodySystems.find((own) => own === target.value) ?? null))}
        className="min-h-9 cursor-pointer rounded-full border border-border bg-background px-3 text-sm font-semibold text-foreground hover:border-[var(--domain)]"
      >
        <option value="">Corpo inteiro</option>
        {bodySystems.map((own) => <option key={own} value={own}>{systemLabels[own]}</option>)}
      </select>
    </label>
  );
}

/**
 * The body with what relates to it (005/FR-037). At rest, each collateral is a name joined to its
 * point. A chosen one shows its way: who causes it on one side, what acts on it on the other, and
 * the driver between them on the body.
 */
function SignalBoard({
  signals, at, compound = null, color, className, hrefs, header, rest = null, stacksOf,
  busy = false, onPick,
}: {
  signals: Signal[]; at: number | null; compound?: Compound | null; color: string;
  className?: string;
  /** Where each collateral leads, when the address of the page follows the choice. */
  hrefs?: Record<string, string>;
  header: ReactNode;
  /** The foot of the scene before any choice. */
  rest?: ReactNode;
  stacksOf?: Record<string, StackLink[]>;
  /** The page of the last choice is still on its way. */
  busy?: boolean;
  onPick: (index: number | null) => void;
}) {
  // The list sends new objects on every navigation; the scene changes only with its places.
  const key = JSON.stringify(signals.map(({ place }) => place));
  const spec = useMemo<SceneSpec>(() => ({
    kind: 'signals', color, places: JSON.parse(key) as (BodyPlace | null)[],
  }), [color, key]);
  const signal = at === null ? null : signals[at] ?? null;
  // A chosen collateral brings its system; the visitor may then put any other in focus.
  const [choice, setChoice] = useState<{
    at: number | null; system: BodySystem | null;
  } | null>(null);
  const framed = choice !== null && choice.at === at;
  const system = framed ? choice.system : signal?.place?.system ?? null;
  const [hover, setHover] = useState({ of: '', id: '' });
  const hot = hover.of === (signal?.key ?? '') ? hover.id : '';
  const setHot = (id: string) => setHover({ of: signal?.key ?? '', id });
  const board = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const threads = useRef<ThreadsHandle>(null);
  const chain = useMemo(() => (
    at === null || !signals[at] ? null : chainOf(signals, at)), [signals, at]);
  const lines = useMemo<Line[]>(() => {
    if (!chain || at === null) {
      return signals.map((own, index) => ({ id: `nome-${own.key}`, tone: 'name', to: index }));
    }
    return [
      ...chain.causes.slice(0, SHOWN).map(({ id, to }) => ({ id, to, tone: 'cause' as const })),
      ...chain.items.slice(0, SHOWN).map(({ id, to }) => ({ id, to, tone: 'item' as const })),
    ];
  }, [signals, chain, at]);
  const joins = useMemo(() => (chain && at !== null
    ? chain.drivers.map(({ id, to }) => ({ id, from: to, to: at })) : []), [chain, at]);
  // The name a visitor pressed leaves the screen; the focus goes to what replaced it.
  const shown = signal?.key ?? '';
  const last = useRef(shown);
  useEffect(() => {
    if (last.current === shown) return;
    last.current = shown;
    if (document.activeElement !== document.body) return;
    board.current?.querySelector<HTMLElement>(shown ? '[data-back]' : 'nav a, nav button')
      ?.focus({ preventScroll: true });
  }, [shown]);
  const pick = (index: number | null) => {
    setChoice(null);
    onPick(index);
  };
  // The source of the name the visitor looks at; before that, what matters most in the case.
  const every = signal ? [...signal.limits, ...signal.sources] : [];
  const driven = signal ? signals.flatMap(({ sources }) => sources) : [];
  const source = every.find(({ productSlug }) => productSlug === hot)
    ?? driven.find(({ productSlug, role }) => productSlug === hot && role === 'control')
    ?? every.find(({ productSlug, role }) => compound?.slug === productSlug && role === 'limit')
    ?? every.find(({ role }) => role === 'cause') ?? every[0];
  const named = signal ? [...signal.causes, ...signal.items] : [];
  const names = new Map(named.map((own) => [own.slug, own.name]));
  // At rest the line has the name of the collateral; in a case, that of a cause or an item.
  const thread = chain?.causes.some(({ own }) => own.slug === hot) ? `causa-${hot}` : `item-${hot}`;
  const active = signal && hot ? thread : hot;
  const back = (
    <>
      <ArrowLeft className="size-4" aria-hidden />Todos os colaterais
    </>
  );
  const backLook = 'pointer-events-auto inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--domain)] hover:underline';
  return (
    <div
      ref={board}
      data-testid="signal-stage"
      data-signals={signals.length}
      data-system={system ?? ''}
      data-opening={(!framed && signal?.place?.reach && signal.place.slug) || ''}
      aria-busy={busy}
      className={cn('relative isolate flex flex-col overflow-hidden', className)}
    >
      {busy ? <span aria-hidden className="absolute inset-x-0 top-0 z-40 h-0.5 animate-pulse bg-[var(--domain)] motion-reduce:animate-none" /> : null}
      <div className="relative z-30 px-4 pt-5 lg:pointer-events-none lg:absolute lg:inset-x-0 lg:top-0 lg:px-8">
        {header}
        {signal && hrefs ? <Link data-back href={hrefs['']!} scroll={false} onClick={here(() => pick(null))} className={backLook}>{back}</Link> : null}
        {signal && !hrefs ? <button data-back type="button" onClick={() => pick(null)} className={backLook}>{back}</button> : null}
      </div>
      <div className={cn('relative lg:min-h-0 lg:flex-1', !signal && 'h-[35rem] lg:h-auto')}>
        <div ref={stage} className={cn(signal ? 'relative h-80 lg:absolute lg:inset-0 lg:h-auto' : 'absolute inset-0')}>
          <DomainStage
            spec={spec}
            label={`Corpo com ${signals.length} ${signals.length === 1 ? 'colateral' : 'colaterais'} em 3D`}
            selected={at}
            system={system}
            framed={framed}
            onPick={pick}
            onPlaces={(places) => threads.current?.move(places)}
            nameOf={(index) => signals[index]?.label}
            className="h-full"
            poster={<PropArt prop={{ ...spec as Extract<SceneSpec, { kind: 'signals' }>, lit: at }} system={system} className="h-full" />}
          />
        </div>
        {signal && chain ? (
          <div className="grid grid-cols-2 gap-6 px-4 pb-2 lg:contents">
            <Sides signal={signal} chain={chain} compound={compound} onHot={setHot} />
          </div>
        ) : (
          <Names
            signals={signals}
            hrefs={hrefs}
            headed={header !== null}
            onPick={pick}
            onHot={setHot}
          />
        )}
      </div>
      <SignalThreads
        ref={threads}
        board={board}
        stage={stage}
        lines={lines}
        joins={joins}
        hot={active}
      />
      {signal && at !== null && chain ? (
        <>
          {signal.place ? <span data-pin={at} className="invisible absolute left-0 top-0 z-20 rounded-full bg-[var(--domain)] px-3 py-1 text-sm font-semibold text-background">{signal.label}</span> : null}
          {chain.drivers.map(({ id, to, own }) => (
            hrefs?.[own.key]
              ? <Link key={id} data-pin={to} href={hrefs[own.key]!} scroll={false} onClick={here(() => pick(to))} className="invisible absolute left-0 top-0 z-20 rounded-full bg-warning px-3 py-1 text-sm font-semibold text-warning-foreground hover:underline">{own.label}</Link>
              : <span key={id} data-pin={to} className="invisible absolute left-0 top-0 z-20 rounded-full bg-warning px-3 py-1 text-sm font-semibold text-warning-foreground">{own.label}</span>
          ))}
        </>
      ) : null}
      <div className="relative z-30 min-h-24 border-t border-border bg-background">
        {signal ? (
          <Foot
            signal={signal}
            source={source}
            about={(source && names.get(source.productSlug)) ?? 'O que as fontes dizem'}
            stacks={stacksOf?.[signal.key] ?? []}
          />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-3 lg:px-8">
            <div className="min-w-0 max-w-2xl">
              {system
                ? <p data-testid="system-organs" className="text-sm leading-snug">{`${systemLabels[system]}: ${atlasOrgans[system].join(', ')}.`}</p>
                : rest}
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <SystemFocus system={system} onFocus={(own) => setChoice({ at, system: own })} />
              <div className="max-w-sm">
                <p className="text-xs text-muted">Desenho por colateral. Não indica local de ação.</p>
                <AtlasCredit />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** The scene of the guide: a collateral opens in place. */
export function GuideSignals({ signals, color, className }: {
  signals: Signal[]; color: string; className?: string;
}) {
  const [at, setAt] = useState<number | null>(null);
  return (
    <SignalBoard
      signals={signals}
      at={at}
      color={color}
      className={className}
      onPick={setAt}
      header={null}
      rest={<p className="text-sm text-muted">Toque em um nome ou em um ponto do corpo.</p>}
    />
  );
}

const families = [['steroid', 'Esteroides'], ['SARM', 'SARMs']] as const;

/**
 * The opening of the list: one sentence holds both choices, and the body answers. The address
 * keeps them (005/AC-029.5, 005/FR-037, 023/AC-016.1).
 */
export function ListSignals({
  title, signals, chosen, hrefs, use, kinds, stacksOf, guide, color, className,
}: {
  title: string;
  signals: Signal[];
  /** The key of the collateral the address holds; empty for all of them. */
  chosen: string;
  /** Where each collateral leads, by its key; the empty key shows every item. */
  hrefs: Record<string, string>;
  use: InUse;
  /** How many items of each kind there are, and the list of each one. */
  kinds: { label: string; count: number; href: string; on: boolean }[];
  stacksOf: Record<string, StackLink[]>;
  guide: string; color: string; className?: string;
}) {
  const router = useRouter();
  const id = useId();
  // The scene already holds every collateral, so a choice answers before its page arrives.
  const asked = { chosen, use: use.chosen, busy: false };
  const [now, expect] = useOptimistic(asked);
  const found = signals.findIndex(({ key }) => key === now.chosen);
  const at = found < 0 ? null : found;
  const go = (href: string | undefined, next: Partial<typeof asked>) => {
    if (!href) return;
    startTransition(() => {
      expect({ ...now, ...next, busy: true });
      router.push(href, { scroll: false });
    });
  };
  const choose = (key: string) => go(hrefs[key], { chosen: key });
  const header = (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="public-display text-base text-muted sm:text-lg">{title}</h1>
        <Link href={guide} className="pointer-events-auto inline-flex min-h-9 shrink-0 items-center gap-2 text-sm font-semibold hover:text-[var(--domain)]">Guia<ArrowRight className="size-4" aria-hidden /></Link>
      </div>
      <p className="text-2xl font-semibold leading-[1.35] tracking-tight sm:text-4xl sm:leading-[1.3] lg:pointer-events-auto lg:w-fit ">
          <label htmlFor={`${id}-uso`}>Com<span className="sr-only"> o que está em uso?</span></label>{' '}
          <select id={`${id}-uso`} aria-label="O que está em uso?" value={now.use} onChange={({ target }) => go(use.hrefs[target.value], { use: target.value, chosen: '' })} className={inline}>
            <option value="">qualquer composto</option>
            {families.map(([type, label]) => (
              <optgroup key={type} label={label}>
                {use.compounds.filter((own) => own.type === type).map(({ slug, name }) => (
                  <option key={slug} value={slug}>{name}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <br />
          <label htmlFor={`${id}-colateral`}>controlar</label>{' '}
          <select id={`${id}-colateral`} aria-label="Qual colateral?" value={now.chosen} onChange={({ target }) => choose(target.value)} className={inline}>
            <option value="">o quê?</option>
            {signals.map(({ key, label }) => <option key={key} value={key}>{label.toLocaleLowerCase('pt-BR').replace(/^dht$/u, 'DHT')}</option>)}
          </select>
      </p>
    </>
  );
  return (
    <SignalBoard
      header={header}
      hrefs={hrefs}
      signals={signals}
      at={at}
      compound={use.compounds.find(({ slug }) => slug === use.chosen) ?? null}
      color={color}
      className={className}
      stacksOf={stacksOf}
      busy={now.busy}
      onPick={(index) => { if (index !== at) choose(index === null ? '' : signals[index]?.key ?? ''); }}
      rest={(
        <nav aria-label="Tipo de item" className="flex flex-wrap items-baseline gap-x-5">
          {kinds.map(({
            label, count, href, on,
          }) => (
            <Link key={label} href={href} scroll={false} aria-current={on ? 'true' : undefined} className={cn('inline-flex min-h-9 items-baseline gap-1.5 text-sm hover:text-[var(--domain)]', on && 'text-[var(--domain)] underline underline-offset-4')}>
              <span className="public-display text-2xl">{count}</span>{label.toLocaleLowerCase('pt-BR')}
            </Link>
          ))}
        </nav>
      )}
    />
  );
}
