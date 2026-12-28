'use client';

import { useUiSay } from '../../../ui-locale';

import {
  useEffect, useRef, useState, type KeyboardEvent, type ReactNode,
} from 'react';
import { cn } from '../../../cn';
import type { PlateItem } from '../../../plate-layout';
import type PlateScene from './plate-scene';

type Connection = { connection?: { saveData?: boolean } };

/**
 * A dish in 3D over its flat drawing (decision 0050). The drawing stays when the person asks for
 * reduced motion or data saving, when WebGL is missing, or when the graphics context is lost.
 * Left and right choose a food, and Escape puts it back.
 */
export function PlateStage({
  items, label, selected = null, onPick, poster, className,
}: {
  items: readonly PlateItem[];
  /** What the plate holds, for a screen reader. */
  label: string;
  selected?: number | null;
  onPick?: (index: number | null) => void;
  poster: ReactNode;
  className?: string;
}) {
  const say = useUiSay();
  const host = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLSpanElement>(null);
  const scene = useRef<PlateScene | null>(null);
  const latest = useRef({ items, onPick });
  latest.current = { items, onPick };
  const [live, setLive] = useState(false);
  useEffect(() => {
    const target = host.current;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!target || (navigator as Connection).connection?.saveData) return undefined;
    let active = true;
    let close = false;
    const stop = () => {
      scene.current?.dispose();
      scene.current = null;
      setLive(false);
    };
    // The name follows the pointer on every frame, so it skips React.
    const name = (index: number | null, x: number, y: number) => {
      if (!tag.current) return;
      const text = index === null ? '' : latest.current.items[index]?.name ?? '';
      tag.current.hidden = text === '';
      tag.current.textContent = text;
      const left = Math.min(x + 14, target.clientWidth - tag.current.offsetWidth - 4);
      tag.current.style.transform = `translate(${left}px, ${Math.max(y - 40, 0)}px)`;
    };
    const start = async () => {
      if (still.matches || !close || scene.current) return;
      const { default: Scene } = await import('./plate-scene');
      if (!active || !close || still.matches || scene.current) return;
      try {
        scene.current = new Scene(target, latest.current.items, {
          onPick: (index) => latest.current.onPick?.(index),
          onHover: name,
          onLost: stop,
        });
        setLive(true);
      } catch {
        // No WebGL: the constructor may have added a canvas before it failed.
        target.replaceChildren();
      }
    };
    const change = () => { if (still.matches || !close) stop(); else start().catch(stop); };
    const near = new IntersectionObserver((entries) => {
      // A plate far from the screen gives its graphics context back (decision 0050).
      close = entries.at(-1)?.isIntersecting ?? close;
      change();
    }, { rootMargin: '200px' });
    near.observe(target);
    still.addEventListener('change', change);
    return () => {
      active = false;
      near.disconnect();
      still.removeEventListener('change', change);
      stop();
    };
  }, []);
  useEffect(() => { scene.current?.show(items); }, [items]);
  useEffect(() => { scene.current?.select(selected); }, [selected, items, live]);
  const press = (event: KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (event.key === "Escape" && selected !== null) {
      onPick?.(null);
    } else if (by === undefined || items.length === 0) {
      return;
    } else if (onPick === undefined) {
      scene.current?.turn(by * 0.4);
    } else {
      const from = selected ?? (by === 1 ? -1 : items.length);
      onPick((from + by + items.length) % items.length);
    }
    event.preventDefault();
  };
  return (
    <div
      role="application"
      tabIndex={0}
      aria-label={`${label}. ${onPick === undefined ? say("Setas giram o prato") : say("Setas escolhem um alimento, Esc solta")}.`}
      onKeyDown={press}
      data-testid="plate-stage"
      data-live={live}
      className={cn('relative isolate aspect-square w-full rounded-full outline-none focus-visible:ring-2 focus-visible:ring-focus', className)}
    >
      <div className={cn('size-full transition-opacity duration-300 motion-reduce:transition-none', live && 'opacity-0')}>{poster}</div>
      <div ref={host} className={cn('absolute inset-0 [&>canvas]:block', !live && 'pointer-events-none')} />
      <span ref={tag} hidden aria-hidden className="pointer-events-none absolute left-0 top-0 z-10 max-w-60 truncate rounded-full border border-border bg-background/90 px-3 py-1 text-sm font-semibold text-foreground" />
    </div>
  );
}
