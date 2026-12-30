'use client';

import {
  useEffect, useRef, useState, type CSSProperties,
} from 'react';
import { Pause, Play } from 'lucide-react';
import { cn } from '../../../cn';
import { useUiSay } from '../../../ui-locale';
import {
  benchActs, type BenchAct, type BenchAnchor, type BenchSpec, type Spot,
} from '../../../bench-layout';
import type BenchScene from './bench-scene';
import softwareDrawing from './software-drawing';

type Connection = { connection?: { saveData?: boolean } };

/** One published record beside an object of the scene (005/FR-051). */
export type BenchLabel = {
  act: BenchAct; anchor: BenchAnchor; name: string; fact: string; href: string;
};

/** The pictures of the scene at rest, and where each labeled object is in them. */
export type BenchStills = {
  pictures: Record<BenchAct, Record<'dark' | 'light', string>>;
  spots: Partial<Record<BenchAnchor, Spot>>;
};

const place = ([x, y]: Spot) => ({ '--x': x.toFixed(4), '--y': y.toFixed(4) }) as CSSProperties;

/** The page comes first: the program of the scene waits for it to load and rest (NFR-015). */
function whenIdle(run: () => void): () => void {
  let handle = 0;
  const later = typeof window.requestIdleCallback === 'function';
  const rest = () => {
    handle = later ? window.requestIdleCallback(run, { timeout: 2_000 }) : window.setTimeout(run, 400);
  };
  if (document.readyState === 'complete') rest();
  else window.addEventListener('load', rest, { once: true });
  return () => {
    window.removeEventListener('load', rest);
    if (later) window.cancelIdleCallback(handle);
    else window.clearTimeout(handle);
  };
}

/**
 * The scene of the home page over its own still (decision 0085). The still stays with reduced
 * motion, data saving, no WebGL, no graphics card, or a lost context, and it follows the same
 * choice. The canvas leaves when the scene is out of view.
 */
export function BenchStage({
  spec, act, labels, stills, className,
}: {
  spec: BenchSpec;
  act: BenchAct;
  labels: readonly BenchLabel[];
  stills: BenchStills;
  className?: string;
}) {
  const say = useUiSay();
  const host = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const scene = useRef<BenchScene | null>(null);
  const [live, setLive] = useState(false);
  const [idles, setIdles] = useState(true);
  const latest = useRef({ spec, act, idles });
  latest.current = { spec, act, idles };

  useEffect(() => {
    const target = host.current;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!target || (navigator as Connection).connection?.saveData) return undefined;
    let active = true;
    let seen = false;
    let failed = false;
    let cancel = () => {};
    const stop = () => {
      cancel();
      scene.current?.dispose();
      scene.current = null;
      setLive(false);
    };
    const fail = () => {
      failed = true;
      stop();
    };
    // The labels follow their objects on every picture, so they skip React.
    const follow = (spots: ReadonlyMap<BenchAnchor, Spot>) => spots.forEach((spot, anchor) => {
      const node = list.current?.querySelector<HTMLElement>(`[data-bench-label="${anchor}"]`);
      node?.style.setProperty('--x', spot[0].toFixed(4));
      node?.style.setProperty('--y', spot[1].toFixed(4));
    });
    const start = async () => {
      if (softwareDrawing()) {
        failed = true;
        return;
      }
      const { default: Scene } = await import('./bench-scene');
      if (!active || !seen || still.matches || scene.current) return;
      try {
        scene.current = new Scene(target, latest.current.spec, latest.current.act, {
          onSpots: follow, onLost: fail,
        });
        scene.current.idle(latest.current.idles);
        setLive(true);
      } catch {
        // No WebGL: the constructor may have added a canvas before it failed.
        fail();
        target.replaceChildren();
      }
    };
    const change = () => {
      if (still.matches || !seen) stop();
      else if (!failed && !scene.current) {
        cancel();
        cancel = whenIdle(() => { start().catch(fail); });
      }
    };
    const view = new IntersectionObserver((entries) => {
      seen = entries.at(-1)?.isIntersecting ?? seen;
      change();
    });
    view.observe(target);
    still.addEventListener('change', change);
    const theme = new MutationObserver(() => scene.current?.paint());
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode', 'data-palette'] });
    return () => {
      active = false;
      view.disconnect();
      theme.disconnect();
      still.removeEventListener('change', change);
      stop();
    };
  }, []);

  useEffect(() => { scene.current?.choose(act); }, [act, live]);
  useEffect(() => { scene.current?.idle(idles); }, [idles, live]);

  return (
    <div data-bench={act} data-live={live} className={cn('relative isolate touch-pan-y', className)}>
      <div className="relative aspect-[5/4] w-full lg:absolute lg:inset-0 lg:aspect-auto lg:h-full">
        {benchActs.flatMap((one) => (['dark', 'light'] as const).map((mode) => (
          <img
            key={`${one}-${mode}`}
            src={stills.pictures[one][mode]}
            alt=""
            width={1000}
            height={800}
            // The dark one is the default page, so its first picture never waits for the layout. A
            // hidden lazy picture is not fetched, which spares the other five.
            loading={one === 'eat' && mode === 'dark' ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={one === 'eat' ? 'high' : 'low'}
            data-still={one}
            className={cn(
              'absolute inset-0 size-full object-contain transition-opacity duration-300 motion-reduce:transition-none',
              mode === 'dark' ? '[[data-mode=light]_&]:hidden' : 'hidden [[data-mode=light]_&]:block',
              one !== act && '!hidden',
              live && 'opacity-0',
            )}
          />
        )))}
        <div
          ref={host}
          className={cn(
            'absolute inset-0 transition-opacity duration-300 motion-reduce:transition-none [&>canvas]:block',
            '[mask-image:linear-gradient(90deg,transparent,#000_7%,#000_96%,transparent)]',
            !live && 'pointer-events-none opacity-0',
          )}
        />
      </div>
      <ul
        ref={list}
        className="relative -mt-8 flex flex-wrap justify-center gap-2 px-4 lg:pointer-events-none lg:mt-0 lg:absolute lg:inset-0 lg:block lg:p-0 lg:[container-type:size]"
      >
        {labels.map(({
          act: own, anchor, name, fact, href,
        }) => (
          <li
            key={anchor}
            data-bench-label={anchor}
            hidden={own !== act}
            style={place(stills.spots[anchor] ?? [0.5, 0.5])}
            className="min-w-0 lg:absolute lg:left-[calc(50%+(var(--x)-0.5)*min(100cqw,125cqh))] lg:top-[calc(50%+(var(--y)-0.5)*min(100cqh,80cqw))] lg:max-w-64 lg:-translate-x-1/2 lg:-translate-y-full"
          >
            <a href={href} className="pointer-events-auto block rounded-lg border border-border bg-background/85 px-3 py-1.5 text-xs leading-snug hover:border-[var(--act)]">
              <span className="block truncate text-sm font-semibold text-[var(--act)]">{name}</span>
              <span className="block truncate text-foreground/85">{fact}</span>
            </a>
          </li>
        ))}
      </ul>
      {live ? (
        <button
          type="button"
          aria-pressed={!idles}
          aria-label={say('Pausar movimento')}
          onClick={() => setIdles((on) => !on)}
          className="absolute right-3 top-3 grid size-11 place-items-center rounded-full border border-border bg-background/75 text-muted hover:border-[var(--act)] hover:text-foreground lg:right-6"
        >
          {idles ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
        </button>
      ) : null}
    </div>
  );
}
