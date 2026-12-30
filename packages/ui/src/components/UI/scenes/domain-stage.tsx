'use client';

import { useUiSay } from '../../../ui-locale';

import {
  useEffect, useRef, useState, type KeyboardEvent, type ReactNode,
} from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { cn } from '../../../cn';
import type {
  BodySystem, Look, SceneSpec, Sex,
} from '../../../scene-layout';
import type StageScene from './stage-scene';

const plain: readonly Look[] = [];

type Connection = { connection?: { saveData?: boolean } };

const control = 'grid size-11 place-items-center rounded-full border border-border bg-background/75 text-foreground backdrop-blur hover:border-[var(--domain)]';

/** How many items a pick can name. */
const itemCount = (spec: SceneSpec): number => {
  if (spec.kind === 'chain') return spec.colors.length;
  if (spec.kind === 'curtain') return spec.strands.length;
  if (spec.kind === 'body') return spec.muscles.length;
  if (spec.kind === 'signals') return spec.places.length;
  if (spec.kind === 'effects') return spec.labels.length;
  if (spec.kind === 'timeline') return spec.stations.length;
  return spec.kind === 'pour' ? spec.pills.length : spec.figures.length;
};

/**
 * One public scene (005/FR-028, decision 0026). The server sends `poster`, the SVG drawing. The
 * 3D scene covers it once it is ready, and the poster stays when the visitor asks for reduced
 * motion or data saving, when WebGL is missing, or when the graphics context is lost. `spec` must
 * keep its identity between renders.
 *
 * Keyboard, with the stage focused: left and right go from item to item (or turn the scene when
 * there is nothing to pick), up and down move the camera, Enter opens, Escape steps back.
 */
export function DomainStage({
  spec, label, selected = null, shown = null, system = null, framed = false,
  close = false, fade = true, controls = 'overlay', releases = false,
  sex = 'men', looks = plain, onPick, onOpen, onPlaces, nameOf, poster, className,
}: {
  spec: SceneSpec;
  /** Gives the graphics context back when the scene is far from the screen (005/NFR-016). */
  releases?: boolean;
  /** What the scene is, for a screen reader. */
  label: string;
  selected?: number | null;
  /** The only signals of a body to show and to walk by key; null for all. Keep its identity. */
  shown?: readonly number[] | null;
  /** The system of a body in focus; `framed` when the visitor chose it, and not a signal. */
  system?: BodySystem | null;
  framed?: boolean;
  /** The camera goes close to a figure that stands alone. */
  close?: boolean;
  /** The edges of the picture fade into the page. A stage whose names sit at the edge keeps them. */
  fade?: boolean;
  /** Overlay keeps the camera on the drawing. Below puts it under the stage. */
  controls?: 'overlay' | 'below';
  /** Whose body it is, and what its skin shows; empty for the anatomical model. Keep `looks`. */
  sex?: Sex;
  looks?: readonly Look[];
  /** Null when the visitor steps back from an item. */
  onPick?: (index: number | null) => void;
  onOpen?: (index: number) => void;
  /** Where each signal of a body is in the stage, on every frame. */
  onPlaces?: (places: ([x: number, y: number] | null)[]) => void;
  /** The name shown beside the pointer. */
  nameOf?: (index: number) => string | undefined;
  poster: ReactNode;
  className?: string;
}) {
  const say = useUiSay();
  const host = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLSpanElement>(null);
  const scene = useRef<StageScene | null>(null);
  const latest = useRef({
    spec, selected, onPick, onOpen, onPlaces, nameOf, system, framed, sex, looks,
  });
  latest.current = {
    spec, selected, onPick, onOpen, onPlaces, nameOf, system, framed, sex, looks,
  };
  const [live, setLive] = useState(false);

  useEffect(() => {
    const target = host.current;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!target || (navigator as Connection).connection?.saveData) return undefined;
    let active = true;
    // Whether the visitor is near the stage, or was once when it does not release its scene.
    let here = false;
    const stop = () => {
      scene.current?.dispose();
      scene.current = null;
      setLive(false);
    };
    // The name follows the pointer on every frame, so it skips React.
    const name = (index: number | null, x: number, y: number, part?: string) => {
      if (!tag.current) return;
      const text = index === null ? part ?? '' : latest.current.nameOf?.(index) ?? '';
      tag.current.hidden = !text;
      tag.current.textContent = text;
      const left = Math.min(x + 16, target.clientWidth - tag.current.offsetWidth - 8);
      tag.current.style.transform = `translate(${left}px, ${Math.max(y - 42, 4)}px)`;
    };
    const start = async () => {
      if (still.matches || !here || scene.current) return;
      const { default: Scene } = await import('./stage-scene');
      if (!active || still.matches || !here || scene.current) return;
      let made: StageScene | null = null;
      try {
        made = new Scene(target, latest.current.spec, latest.current.selected, {
          onPick: (index) => latest.current.onPick?.(index),
          onOpen: (index) => latest.current.onOpen?.(index),
          onHover: name,
          onLost: stop,
          onPlaces: (places) => latest.current.onPlaces?.(places),
        });
        scene.current = made;
        made.focus(
          latest.current.system,
          latest.current.framed,
          latest.current.sex,
          latest.current.looks,
        );
        // A body waits for its files; the drawing stays until they are here, or for good.
        await made.ready;
        if (active && scene.current === made) setLive(true);
      } catch {
        // A scene that already left has nothing to clean, and another one may be in its place.
        if (made && scene.current !== made) return;
        // No WebGL or no files: the constructor may have added a canvas before it failed.
        stop();
        target.replaceChildren();
      }
    };
    const change = () => { if (still.matches) stop(); else start().catch(stop); };
    // A scene below the fold loads only when the visitor gets near it.
    const near = new IntersectionObserver((entries) => {
      here = entries.at(-1)?.isIntersecting ?? here;
      if (!releases && !here) return;
      if (!releases) near.disconnect();
      if (here) change();
      else stop();
    }, { rootMargin: '200px' });
    near.observe(target);
    still.addEventListener('change', change);
    return () => {
      active = false;
      near.disconnect();
      still.removeEventListener('change', change);
      stop();
    };
  }, [releases]);

  useEffect(() => { scene.current?.show(spec); }, [spec]);
  useEffect(() => { scene.current?.select(selected); }, [selected, spec, live]);
  useEffect(() => { scene.current?.approach(close); }, [close, spec, live]);
  useEffect(() => { scene.current?.mark(shown); }, [shown, spec, live]);
  useEffect(() => { scene.current?.focus(system, framed, sex, looks); }, [system, framed, sex, looks, live]);

  const count = itemCount(spec);
  const go = (by: 1 | -1) => {
    if (!onPick) {
      scene.current?.turn(by * 0.5);
      return;
    }
    if (count === 0) return;
    const walk = shown ?? Array.from({ length: count }, (_, index) => index);
    if (walk.length === 0) return;
    const from = selected === null ? -1 : walk.indexOf(selected);
    const start = from < 0 && by === -1 ? 0 : from;
    onPick(walk[(start + by + walk.length) % walk.length]!);
  };
  const keys: Record<string, () => void> = {
    ArrowRight: () => go(1),
    ArrowLeft: () => go(-1),
    ArrowUp: () => scene.current?.zoom(1.2),
    ArrowDown: () => scene.current?.zoom(1 / 1.2),
    '+': () => scene.current?.zoom(1.2),
    '=': () => scene.current?.zoom(1.2),
    '-': () => scene.current?.zoom(1 / 1.2),
    Escape: () => {
      scene.current?.reset();
      if (spec.kind !== 'domains') onPick?.(null);
    },
    ...(onPick && count > 0 ? { Home: () => onPick(shown?.[0] ?? 0), End: () => onPick(shown?.at(-1) ?? count - 1) } : {}),
    ...(onOpen && selected !== null ? { Enter: () => onOpen(selected) } : {}),
  };
  const press = (event: KeyboardEvent<HTMLDivElement>) => {
    // The zoom buttons sit inside the stage and keep their own keys.
    if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return;
    const action = keys[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  return (
    <div
      role="application"
      tabIndex={0}
      aria-label={`${label}. ${say(onOpen
        ? 'Setas escolhem e aproximam, Enter abre, Esc volta.'
        : 'Setas escolhem e aproximam, Esc volta.')}`}
      onKeyDown={press}
      className={cn(
        'relative isolate overflow-hidden rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--domain)]',
        controls === 'below' && 'flex flex-col',
        className,
      )}
      data-stage={spec.kind}
      data-live={live}
    >
      <div className={cn('relative min-h-0', controls === 'below' ? 'flex-1' : 'size-full')}>
        <div className={cn('grid size-full place-items-center transition-opacity duration-500 motion-reduce:transition-none', live && 'opacity-0')}>
          {poster}
        </div>
        <div
          ref={host}
          className={cn(
            'absolute inset-0 transition-opacity duration-500 motion-reduce:transition-none',
            '[&>canvas]:block',
            fade && [
              '[mask-composite:intersect]',
              '[mask-image:linear-gradient(#000_84%,transparent),linear-gradient(90deg,transparent,#000_10%,#000_90%,transparent)]',
            ],
            !live && 'pointer-events-none opacity-0',
          )}
        />
        <span ref={tag} hidden aria-hidden className="pointer-events-none absolute left-0 top-0 max-w-80 rounded-full border border-[var(--domain)] bg-background/90 px-3 py-1 text-sm font-semibold text-foreground" />
        {controls === 'overlay' ? (
          <div className="absolute bottom-3 right-3 flex gap-2 max-md:right-16" role="group" aria-label={say('Câmera')}>
            <button type="button" className={cn(control, 'max-[23rem]:hidden')} aria-label={say('Afastar')} onClick={() => scene.current?.zoom(1 / 1.35)}><Minus className="size-4" aria-hidden /></button>
            <button type="button" className={cn(control, 'max-[23rem]:hidden')} aria-label={say('Aproximar')} onClick={() => scene.current?.zoom(1.35)}><Plus className="size-4" aria-hidden /></button>
            <button
              type="button"
              className={control}
              aria-label={say('Voltar a câmera')}
              onClick={() => {
                scene.current?.reset();
                if (spec.kind !== 'domains') onPick?.(null);
              }}
            >
              <RotateCcw className="size-4" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>
      {controls === 'below' ? (
        <div className="flex justify-end gap-2 px-2 py-2" role="group" aria-label={say('Câmera')}>
          <button type="button" className={cn(control, 'max-[23rem]:hidden')} aria-label={say('Afastar')} onClick={() => scene.current?.zoom(1 / 1.35)}><Minus className="size-4" aria-hidden /></button>
          <button type="button" className={cn(control, 'max-[23rem]:hidden')} aria-label={say('Aproximar')} onClick={() => scene.current?.zoom(1.35)}><Plus className="size-4" aria-hidden /></button>
          <button
            type="button"
            className={control}
            aria-label={say('Voltar a câmera')}
            onClick={() => {
              scene.current?.reset();
              if (spec.kind !== 'domains') onPick?.(null);
            }}
          >
            <RotateCcw className="size-4" aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  );
}
