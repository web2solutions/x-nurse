'use client';

import {
  startTransition, useEffect, useId, useMemo, useOptimistic, useRef, useState, type MouseEvent,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import type { Locale } from '@x-nurse/i18n';
import {
  AtlasCredit, atlasOrgans, bodySystems, DomainStage, PropArt, systemLabels,
  type BodyPlace, type BodySystem, type Look, type SceneSpec, type Sex,
} from '@x-nurse/ui/scenes';
import { siteLower } from '../../lib/site-say';
import { useSiteSay } from '../site-locale-provider';
import type {
  Effect, Signal, SignalItem, Source,
} from '../../lib/compound-scenes';
import type { Compound } from '../../lib/harm-items';
import {
  chainOf, effectsIn, inSentence, placeIn, pointsOf, sidesOf, type Chain, type StackLink,
} from '../../lib/harm-map';
import SiteLocale from '../../lib/site-locale';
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
  const say = useSiteSay();

  return care ? (
    <div className="text-sm leading-snug" data-testid="care">
      <p className="font-semibold">{say('O que fazer')}</p>
      <p className="mt-0.5">{care.text}</p>
      <a href={care.sourceUrl} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex min-h-6 items-center text-xs text-muted underline decoration-[var(--domain)] underline-offset-4 hover:text-foreground">
        {say('Fonte')}<span className="sr-only">{`: ${care.sourceTitle} (abre em outra aba)`}</span>
      </a>
    </div>
  ) : null;
}

/** Every collateral by its name, around the body, on the side of its point (005/AC-037.1). */
function Names({
  signals, sex, hrefs, headed, onPick, onHot,
}: {
  signals: readonly Signal[]; sex: Sex; hrefs?: Record<string, string>;
  /** The sentence stands over the scene, on the left. */
  headed: boolean;
  onPick: (index: number) => void; onHot: (id: string) => void;
}) {
  const say = useSiteSay();

  const sides = useMemo(() => sidesOf(signals, sex), [signals, sex]);
  const name = (index: number, right: boolean) => {
    const { key, label, items } = signals[index]!;
    const place = placeIn(signals[index]!, sex);
    const look = cn('group pointer-events-auto flex min-h-10 max-w-full items-center gap-2 text-[13px] font-semibold leading-[1.15] hover:text-[var(--domain)] lg:min-h-6 lg:text-base', right ? 'text-left' : 'flex-row-reverse text-right');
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
    <nav aria-label={say('Colateral')} className="contents">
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

const sexes = { men: 'Homem', women: 'Mulher' } as const;
const described = {
  both: 'Em homens e mulheres', men: 'As fontes descrevem em homens', women: 'As fontes descrevem em mulheres',
} as const;

/** The model of a man or of a woman (005/AC-036.4). */
const SexChoice = ({ sex, onSex, className }: {
  sex: Sex; onSex: (sex: Sex) => void; className?: string;
}) => {
  const say = useSiteSay();
  return (
    <div role="group" aria-label={say('Em quem')} className={cn('pointer-events-auto inline-flex rounded-full border border-border bg-background p-0.5', className)}>
      {(['men', 'women'] as const).map((own) => (
        <button key={own} type="button" aria-pressed={sex === own} onClick={() => onSex(own)} className={cn('min-h-9 whitespace-nowrap rounded-full px-3 text-sm font-semibold lg:px-4', sex === own ? 'bg-foreground text-background' : 'text-muted hover:text-foreground')}>{say(sexes[own])}</button>
      ))}
    </div>
  );
};

const adapted = 'Pelve, útero, ovários e mamas de atlas feminino. Os demais órgãos e os músculos: atlas masculino adaptado.';

/** What of the model is adapted, or only an illustration (005/AC-036.4, 023/FR-023). */
const About = ({ sex, skin, className }: { sex: Sex; skin: boolean; className?: string }) => {
  const say = useSiteSay();

  if (skin) return <p className={className}>{say('Ilustração do efeito em um corpo sintético.')}</p>;
  return sex === 'women'
    ? <p className={className}>{say(adapted)}</p>
    : null;
};

const more = (all: readonly unknown[], say: (source: string) => string) => (all.length > SHOWN ? `${say('mais')} ${all.length - SHOWN}` : '');

/** Where the chosen collateral acts, in whom, and what acts on it, beside the body (023/FR-022). */
function Sides({
  signal, chain, compound, acts, chosen, skin, onSex, onEffect, onHot,
}: {
  signal: Signal; chain: Chain; compound: Compound | null;
  acts: ReturnType<typeof effectsIn>;
  /** The place of the effect in focus. */
  chosen: string;
  /** The body shows its skin. */
  skin: boolean;
  onSex: (sex: Sex) => void; onEffect: (place: string) => void; onHot: (id: string) => void;
}) {
  const say = useSiteSay();

  const high = ({ place }: Effect) => place[acts.sex]?.y ?? 0;
  return (
    <>
      <div className={cn(column, far.left, 'lg:top-56 lg:w-72 lg:items-end lg:text-right')} data-testid="signal-effects">
        <h2 className="mb-1 text-sm font-semibold text-danger">{acts.effects.length ? say('Onde afeta o corpo') : say('Sem local descrito com fonte')}</h2>
        {acts.effects.length && acts.only ? <p className="mb-1 text-xs text-muted">{say(described[acts.only])}</p> : null}
        {acts.only === 'men' || acts.only === 'women' ? null : <SexChoice sex={acts.sex} onSex={onSex} className="mb-1" />}
        <ul className="w-full">
          {[...acts.effects].sort((a, b) => high(b) - high(a)).map(({ place, what }) => (
            <li key={place.slug} className="lg:flex lg:justify-end">
              <button
                type="button"
                aria-pressed={chosen === place.slug}
                onClick={() => onEffect(place.slug)}
                onPointerEnter={() => onHot(`efeito-${place.slug}`)}
                onPointerLeave={() => onHot('')}
                className={cn(row, 'text-left lg:text-right')}
              >
                <span className="min-w-0">
                  <span className={cn('block font-semibold group-hover:text-danger', chosen === place.slug && 'text-danger underline underline-offset-4')}>{what}</span>
                  <span className="block text-xs text-muted">{place.name}</span>
                </span>
                <span className="hidden lg:contents"><Loose id={`efeito-${place.slug}`} danger /></span>
              </button>
            </li>
          ))}
        </ul>
        <About sex={acts.sex} skin={skin} className="mt-1 text-xs leading-snug text-muted lg:max-w-60" />
      </div>
      <div className={cn(column, far.right, 'lg:top-16')} data-testid="signal-items">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-[var(--domain)]"><Loose id="itens" /> {chain.items.length ? say('O que age') : say('Sem um item que aja aqui')}</h2>
        {compound && chain.items.length && !signal.recorded ? (
          <p className="mb-1 text-xs leading-snug text-muted">{`${say('Nenhuma fonte estudou estes itens com')} ${compound.name}.`}</p>
        ) : null}
        <ul>
          {chain.items.slice(0, SHOWN).map(({ id, own }) => (
            <li key={id}>
              <ItemLink
                id={id}
                item={own}
                onPointerEnter={() => onHot(id)}
                onFocus={() => onHot(id)}
              />
            </li>
          ))}
        </ul>
        {more(chain.items, say) ? <a href={`#colateral-${signal.key}`} className={cn(row, 'text-sm text-muted hover:text-foreground')}>{more(chain.items, say)}</a> : null}
        {chain.items.length ? null : <div className="pointer-events-auto mt-1"><Care care={signal.care} /></div>}
      </div>
    </>
  );
}

/** Who causes the chosen collateral, each a link to its own case (005/AC-037.2). */
const Causes = ({
  signal, chain, onHot, locale,
}: {
  signal: Signal; chain: Chain; onHot: (id: string) => void; locale: Locale;
}) => {
  const say = useSiteSay();
  return (
  <div className="flex flex-wrap items-baseline gap-x-5 border-b border-border px-4 py-1 lg:px-8" data-testid="signal-causes">
    <h2 className="text-sm font-semibold">{chain.causes.length ? say('Quem causa') : say('Sem causa com fonte')}</h2>
    {chain.causes.slice(0, SHOWN).map(({ id, own }) => (
      <Link key={id} href={`${SiteLocale.publicPath(locale, '/controle-de-danos')}?faixa=${signal.key}&uso=${own.slug}`} scroll={false} className="inline-flex min-h-9 items-center text-sm hover:text-danger hover:underline" onPointerEnter={() => onHot(id)} onFocus={() => onHot(id)}>{own.name}</Link>
    ))}
    {more(chain.causes, say) ? <a href={`#colateral-${signal.key}`} className="inline-flex min-h-9 items-center text-sm text-muted hover:text-foreground">{more(chain.causes, say)}</a> : null}
  </div>
  );
};

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="min-w-0 text-sm leading-snug">
    <p className="font-semibold">{title}</p>
    <div className="mt-0.5">{children}</div>
  </div>
);

/** What the sources say about the line the visitor looks at, and what to do (023/FR-017). */
function Foot({
  signal, effect, source, about, stacks,
}: {
  signal: Signal;
  /** The effect in focus says how it happens, before any other source. */
  effect: Effect | undefined;
  source: Source | undefined; about: string; stacks: readonly StackLink[];
}) {
  const say = useSiteSay();

  return (
    <div className="grid gap-x-8 gap-y-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-[1fr_1.4fr_auto] lg:py-3 lg:pl-8 lg:pr-20">
      {signal.care && signal.items.length
        ? <Care care={signal.care} />
        : <Block title={signal.label}>{signal.says}</Block>}
      {effect ? (
        <div data-testid="effect-how">
          <Block title={`${effect.what}: ${effect.place.name}`}>
            {effect.how}{' '}
            <a href={effect.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-6 items-center text-xs text-muted underline decoration-[var(--domain)] underline-offset-4 hover:text-foreground">
              {say('Fonte')}<span className="sr-only">{`: ${effect.sourceTitle} ${say('(abre em outra aba)')}`}</span>
            </a>
          </Block>
        </div>
      ) : null}
      {effect ? null : (source && <Block title={source.role === 'limit' ? `${say('Cuidado:')} ${about}` : about}><EvidenceList sources={[source]} /></Block>) ?? <span />}
      <div className="flex flex-wrap items-center gap-x-5 lg:flex-col lg:items-start">
        <a href={`#colateral-${signal.key}`} className="inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-[var(--domain)] hover:underline">
          {say('Todas as fontes')}<ArrowDown className="size-4" aria-hidden />
        </a>
        {stacks.length ? (
          <a href={`#stacks-${signal.key}`} className="inline-flex min-h-9 items-center text-sm text-muted hover:text-foreground">
            {`${stacks.length} ${stacks.length === 1 ? say('stack usa') : say('stacks usam')} ${say('estes itens')}`}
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
  const say = useSiteSay();

  return (
    <label className="flex shrink-0 items-center gap-2 text-sm text-muted">
      {say('Anatomia')}
      <select
        aria-label={say('Sistema em foco')}
        value={system ?? ''}
        onChange={({ target }) => (
          onFocus(bodySystems.find((own) => own === target.value) ?? null))}
        className="min-h-9 cursor-pointer rounded-full border border-border bg-background px-3 text-sm font-semibold text-foreground hover:border-[var(--domain)]"
      >
        <option value="">{say('Corpo inteiro')}</option>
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
  busy = false, onPick, locale = 'pt',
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
  locale?: Locale;
}) {
  const say = useSiteSay();

  // The list sends new objects on every navigation; the scene changes only with its places.
  const key = JSON.stringify(pointsOf(signals));
  const spec = useMemo<SceneSpec>(() => ({
    kind: 'signals', color, places: JSON.parse(key) as (BodyPlace | null)[],
  }), [color, key]);
  const signal = at === null ? null : signals[at] ?? null;
  // A chosen collateral brings its system; the visitor may then put any other in focus.
  const [choice, setChoice] = useState<{
    at: number | null; system: BodySystem | null;
  } | null>(null);
  const framed = choice !== null && choice.at === at;
  // Where it acts, in men or in women; the visitor may look at one place at a time.
  const [asked, setAsked] = useState<Sex | null>(null);
  const [look, setLook] = useState<{ of: string; place: string | null }>({ of: '', place: null });
  const view = signal && look.of === signal.key ? look : { of: '', place: null };
  const acts = signal ? effectsIn(signal, asked) : null;
  const sex = acts?.sex ?? asked ?? 'men';
  const seen = acts?.effects ?? [];
  const placed = seen.find(({ place }) => place.slug === view.place)
    ?? (seen.length === 1 ? seen[0] : undefined);
  const spots = new Map((spec as Extract<SceneSpec, { kind: 'signals' }>).places
    .flatMap((place, index) => (place ? [[place.slug, index] as const] : [])).reverse());
  // At rest, the point of each collateral on the body of this sex.
  const dots = signals.map((own) => spots.get(placeIn(own, sex)?.slug ?? ''));
  const home = seen.find(({ place }) => place.slug === signal?.place?.slug) ?? seen[0];
  // What acts on the collateral joins its own place, or the first one where it acts.
  const target = home ? spots.get(home.place.slug)! : at;
  const lit = placed ? spots.get(placed.place.slug)! : null;
  const drawn = JSON.stringify(signal && at !== null
    ? [...new Set([
      ...seen.map(({ place }) => spots.get(place.slug)!),
      ...(seen.length ? [] : [at]),
    ])] : dots.flatMap((dot) => dot ?? []));
  const only = useMemo(() => JSON.parse(drawn) as number[], [drawn]);
  // The whole body shows every place; one place in focus shows its own system.
  const organ = seen.length ? placed?.place.system : signal?.place?.system;
  const system = framed ? choice.system : organ ?? null;
  // An effect on the hair or on the skin shows on the skin; an inner one, on the anatomical model.
  const outer = placed ? [placed.look] : seen.map((own) => own.look);
  const looked = !framed && outer.length > 0 && !outer.includes(null) ? [...new Set(outer)].join() : '';
  const looks = useMemo(() => looked.split(',').filter(Boolean) as Look[], [looked]);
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
      return at === null ? signals.flatMap((own) => {
        const to = spots.get(placeIn(own, sex)?.slug ?? '');
        return to === undefined ? [] : [{ id: `nome-${own.key}`, tone: 'name' as const, to }];
      }) : [];
    }
    return [
      ...only.flatMap((to) => {
        const slug = (spec as Extract<SceneSpec, { kind: 'signals' }>).places[to]?.slug;
        return slug ? [{ id: `efeito-${slug}`, to, tone: 'effect' as const }] : [];
      }),
      ...chain.items.slice(0, SHOWN).map(({ id, to }) => ({
        id, to: to === at ? target ?? to : dots[to] ?? target ?? to, tone: 'item' as const,
      })),
    ];
  // `drawn` follows the points, and `spec` the places they come from.
  }, [signals, chain, at, only, spec, target, sex]);
  const joins = useMemo(() => (chain && at !== null
    ? chain.drivers.flatMap(({ id, to }) => (
      dots[to] === undefined ? [] : [{ id, from: dots[to], to: target ?? at }]))
    : []), [chain, at, target, sex]);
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
  const show = (place: string | null) => {
    setChoice(null);
    setLook({ of: shown, place });
  };
  // On the body, a point is a collateral before a choice, and an effect after it.
  const touch = (index: number | null) => {
    if (!signal || !seen.length) {
      const own = index === null || signal ? index : dots.indexOf(index);
      if (own === null || (own >= 0 && own < signals.length)) pick(own);
      return;
    }
    if (index === null) {
      if (view.place) show(null);
      else pick(null);
      return;
    }
    const slug = (spec as Extract<SceneSpec, { kind: 'signals' }>).places[index]?.slug;
    if (seen.some(({ place }) => place.slug === slug)) show(slug!);
  };
  // The source of the name the visitor looks at; before that, what matters most in the case.
  const every = signal ? [...signal.limits, ...signal.sources] : [];
  const driven = signal ? signals.flatMap(({ sources }) => sources) : [];
  const under = hot.replace(/^(?:item|causa)-/u, '');
  const wanted = every.find(({ productSlug }) => productSlug === under)
    ?? driven.find(({ productSlug, role }) => productSlug === under && role === 'control');
  const source = wanted ?? every.find(({ productSlug, role }) => compound?.slug === productSlug && role === 'limit')
    ?? every.find(({ role }) => role === 'cause') ?? every[0];
  const named = signal ? [...signal.causes, ...signal.items] : [];
  const names = new Map(named.map((own) => [own.slug, own.name]));
  // The place under the pointer, the one in focus, or the first: how it happens is always in view.
  const hovered = seen.find(({ place }) => hot === `efeito-${place.slug}`);
  const effect = hovered ?? (wanted ? undefined : placed ?? home);
  const back = (
    <>
      <ArrowLeft className="size-4" aria-hidden />{say('Todos os colaterais')}
    </>
  );
  const backLook = 'pointer-events-auto inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--domain)] hover:underline';
  return (
    <div
      ref={board}
      data-testid="signal-stage"
      data-signals={signals.length}
      data-system={system ?? ''}
      data-sex={sex}
      data-looks={looked}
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
            label={`${say('Corpo com')} ${signals.length} ${signals.length === 1 ? say('colateral') : say('colaterais')} ${say('em 3D')}`}
            selected={signal && seen.length ? lit : at}
            shown={only}
            system={system}
            framed={framed}
            sex={sex}
            looks={looks}
            onPick={touch}
            onPlaces={(places) => threads.current?.move(places)}
            nameOf={(index) => (signal
              ? seen.find(({ place }) => spots.get(place.slug) === index)?.what
              : signals.filter((_, own) => dots[own] === index).map(({ label }) => label).join(', '))}
            className="h-full"
            poster={<PropArt prop={{
              ...spec as Extract<SceneSpec, { kind: 'signals' }>, lit: signal && seen.length ? lit : at, shown: only, sex,
            }} system={system} looks={looks} className="h-full" />}
          />
        </div>
        {signal && chain ? (
          <div className="grid grid-cols-2 gap-6 px-4 pb-2 lg:contents">
            <Sides
              signal={signal}
              chain={chain}
              compound={compound}
              acts={acts!}
              chosen={placed?.place.slug ?? ''}
              skin={looks.length > 0}
              onSex={(own) => { setAsked(own); show(null); }}
              onEffect={(place) => show(view.place === place ? null : place)}
              onHot={setHot}
            />
          </div>
        ) : (
          <>
          <SexChoice sex={sex} onSex={setAsked} className="absolute bottom-3 left-3 z-20 lg:left-auto lg:right-44" />
          <Names
            signals={signals}
            sex={sex}
            hrefs={hrefs}
            headed={header !== null}
            onPick={pick}
            onHot={setHot}
          />
          </>
        )}
      </div>
      <SignalThreads
        ref={threads}
        board={board}
        stage={stage}
        lines={lines}
        joins={joins}
        hot={hot || (placed ? `efeito-${placed.place.slug}` : '')}
      />
      {signal && at !== null && chain ? (
        <>
          {placed || (signal.place && !seen.length) ? <span data-pin={lit ?? at} className="invisible absolute left-0 top-0 z-20 rounded-full bg-[var(--domain)] px-3 py-1 text-sm font-semibold text-background">{placed?.place.name ?? signal.label}</span> : null}
          {chain.drivers.filter(({ to }) => dots[to] !== undefined).map(({ id, to, own }) => (
            hrefs?.[own.key]
              ? <Link key={id} data-pin={dots[to]} href={hrefs[own.key]!} scroll={false} onClick={here(() => pick(to))} className="invisible absolute left-0 top-0 z-20 rounded-full bg-warning px-3 py-1 text-sm font-semibold text-warning-foreground hover:underline">{own.label}</Link>
              : <span key={id} data-pin={dots[to]} className="invisible absolute left-0 top-0 z-20 rounded-full bg-warning px-3 py-1 text-sm font-semibold text-warning-foreground">{own.label}</span>
          ))}
        </>
      ) : null}
      <div className="relative z-30 min-h-24 border-t border-border bg-background">
        {signal && chain ? (
          <Causes signal={signal} chain={chain} onHot={setHot} locale={locale} />
        ) : null}
        {signal ? (
          <Foot
            signal={signal}
            effect={effect}
            source={source}
            about={(source && names.get(source.productSlug)) ?? say('O que as fontes dizem')}
            stacks={stacksOf?.[signal.key] ?? []}
          />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-3 lg:flex-nowrap lg:pl-8 lg:pr-20">
            <div className="min-w-0 max-w-2xl lg:max-w-[30rem]">
              {system
                ? <p data-testid="system-organs" className="text-sm leading-snug">{`${systemLabels[system]}: ${atlasOrgans[sex][system].join(', ')}.`}</p>
                : rest}
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 lg:flex-1 lg:flex-nowrap lg:justify-end">
              <SystemFocus system={system} onFocus={(own) => setChoice({ at, system: own })} />
              <div className="min-w-0 max-w-md lg:max-w-xl">
                <p className="text-xs text-muted">{say('O ponto marca onde o colateral afeta o corpo.')}</p>
                <About sex={sex} skin={false} className="text-xs text-muted" />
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
export function GuideSignals({
  signals, color, className, locale = 'pt',
}: {
  signals: Signal[]; color: string; className?: string; locale?: Locale;
}) {
  const say = useSiteSay();

  const [at, setAt] = useState<number | null>(null);
  return (
    <SignalBoard
      signals={signals}
      at={at}
      color={color}
      className={className}
      locale={locale}
      onPick={setAt}
      header={null}
      rest={<p className="text-sm text-muted">{say('Toque em um nome ou em um ponto do corpo.')}</p>}
    />
  );
}

const families = [['steroid', 'Esteroides'], ['SARM', 'SARMs']] as const;

/**
 * The opening of the list: one sentence holds both choices, and the body answers. The address
 * keeps them (005/AC-029.5, 005/FR-037, 023/AC-016.1).
 */
export function ListSignals({
  title, signals, chosen, hrefs, use, kinds, stacksOf, guide, color, className, locale = 'pt',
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
  guide: string; color: string; className?: string; locale?: Locale;
}) {
  const say = useSiteSay();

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
        <Link href={guide} className="pointer-events-auto inline-flex min-h-9 shrink-0 items-center gap-2 text-sm font-semibold hover:text-[var(--domain)]">{say('Guia')}<ArrowRight className="size-4" aria-hidden /></Link>
      </div>
      <p className="text-2xl font-semibold leading-[1.35] tracking-tight sm:text-4xl sm:leading-[1.3] lg:pointer-events-auto lg:w-fit ">
          <label htmlFor={`${id}-uso`}>{say('Com')}<span className="sr-only"> {say('o que está em uso?')}</span></label>{' '}
          <select id={`${id}-uso`} aria-label={say('O que está em uso?')} value={now.use} onChange={({ target }) => go(use.hrefs[target.value], { use: target.value, chosen: '' })} className={inline}>
            <option value="">{say('qualquer composto')}</option>
            {families.map(([type, label]) => (
              <optgroup key={type} label={say(label)}>
                {use.compounds.filter((own) => own.type === type).map(({ slug, name }) => (
                  <option key={slug} value={slug}>{name}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <br />
          <label htmlFor={`${id}-colateral`}>{say('controlar')}</label>{' '}
          <select id={`${id}-colateral`} aria-label={say('Qual colateral?')} value={now.chosen} onChange={({ target }) => choose(target.value)} className={inline}>
            <option value="">{say('o quê?')}</option>
            {signals.map((own) => (
              <option key={own.key} value={own.key}>{inSentence(say(own.label), locale)}</option>
            ))}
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
      locale={locale}
      busy={now.busy}
      onPick={(index) => { if (index !== at) choose(index === null ? '' : signals[index]?.key ?? ''); }}
      rest={(
        <nav aria-label={say('Tipo de item')} className="flex flex-wrap items-baseline gap-x-5">
          {kinds.map(({
            label, count, href, on,
          }) => (
            <Link key={label} href={href} scroll={false} aria-current={on ? 'true' : undefined} className={cn('inline-flex min-h-9 items-baseline gap-1.5 text-sm hover:text-[var(--domain)]', on && 'text-[var(--domain)] underline underline-offset-4')}>
              <span className="public-display text-2xl">{count}</span>{siteLower(locale, say(label))}
            </Link>
          ))}
        </nav>
      )}
    />
  );
}
