'use client';

import {
  createContext, useContext, useEffect, useMemo, useState,
  type Dispatch, type ReactNode, type SetStateAction,
} from 'react';
import { BodyTimelinePlayback } from '@x-nurse/ui/scenes';
import type { PublicBodyTimeline } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { useSiteLocale } from '../site-locale-provider';

type Transport = {
  compound: string; selected: string; positions: Record<string, number>;
  playing: boolean; age: number;
};
const initial: Transport = {
  compound: '', selected: '', positions: {}, playing: false, age: 0,
};
const EvolutionContext = createContext<{
  state: Transport; setState: Dispatch<SetStateAction<Transport>>;
} | null>(null);

/** Both responsive compositions share one transport; only the visible one advances its clock. */
export function PeptideEvolutionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(initial);
  const value = useMemo(() => ({ state, setState }), [state]);
  return <EvolutionContext.Provider value={value}>{children}</EvolutionContext.Provider>;
}

export function usePeptideEvolution(
  compound: string,
  document: PublicBodyTimeline | undefined,
  compact: boolean,
) {
  const shared = useContext(EvolutionContext);
  const [own, setOwn] = useState(initial);
  const { state, setState } = shared ?? { state: own, setState: setOwn };
  const playback = useMemo(
    () => new BodyTimelinePlayback(compound, document ?? null),
    [compound, document],
  );
  const same = state.compound === compound;
  const selected = playback.channel(same ? state.selected : '') ?? playback.channels[0] ?? null;
  const positions = same ? state.positions : {};
  const position = selected ? positions[selected.id] ?? 0 : 0;
  const last = selected ? selected.frames.length - 1 : 0;
  const playing = same && state.playing && selected !== null;
  const [reduced, setReduced] = useState(false);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const width = window.matchMedia('(min-width: 48rem)');
    const follow = () => {
      setReduced(motion.matches);
      setVisible(compact !== width.matches);
      if (motion.matches) setState((before) => ({ ...before, playing: false }));
    };
    follow();
    motion.addEventListener('change', follow);
    width.addEventListener('change', follow);
    return () => {
      motion.removeEventListener('change', follow);
      width.removeEventListener('change', follow);
    };
  }, [compact, setState]);
  useEffect(() => {
    if (!playing || !selected || reduced || !visible) return undefined;
    const { id } = selected;
    let previous = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = Math.min(0.15, (now - previous) / 1000);
      previous = now;
      if (window.document.hidden) return;
      setState((before) => {
        if (before.compound !== compound || before.selected !== id) return before;
        const next = Math.min(last, (before.positions[id] ?? 0) + elapsed / 2.4);
        return { ...before, positions: { ...before.positions, [id]: next }, playing: next < last };
      });
    }, 50);
    return () => window.clearInterval(timer);
  }, [compound, last, playing, reduced, selected, setState, visible]);
  const seek = (next: number) => {
    if (!selected) return;
    setState((before) => ({
      ...before,
      compound,
      selected: selected.id,
      positions: {
        ...(before.compound === compound ? before.positions : {}),
        [selected.id]: Math.max(0, Math.min(last, next)),
      },
      playing: false,
    }));
  };
  const select = (id: string) => {
    if (!playback.channel(id)) return;
    setState((before) => ({
      ...before,
      compound,
      selected: id,
      positions: {
        ...(before.compound === compound ? before.positions : {}),
        [id]: before.compound === compound ? before.positions[id] ?? 0 : 0,
      },
      playing: false,
    }));
  };
  const toggle = () => {
    if (!selected || reduced) return;
    setState((before) => ({
      ...before,
      compound,
      selected: selected.id,
      positions: {
        ...(before.compound === compound ? before.positions : {}),
        [selected.id]: position >= last ? 0 : position,
      },
      playing: !playing,
    }));
  };
  const scene = useMemo(
    () => ({
      ...playback.resolve(selected
        ? { ...positions, [selected.id]: position } : {}),
      focus: selected?.id ?? '',
    }),
    [playback, positions, position, selected],
  );
  return {
    playback,
    selected,
    position,
    last,
    scene,
    playing,
    reduced,
    seek,
    select,
    toggle,
    station: selected ? playback.station(selected.id, position) : null,
    age: state.age,
    setAge: (age: number) => setState((before) => ({ ...before, age })),
    sources: selected
      ? document?.sources.filter((item) => selected.sourceIds.includes(item.id)) ?? [] : [],
  };
}

type Evolution = ReturnType<typeof usePeptideEvolution>;
const control = 'min-h-9 rounded-full border border-border px-3 text-xs hover:border-[var(--domain)] disabled:opacity-40';

export function PeptideEvolution({ evolution }: { evolution: Evolution }) {
  const locale = useSiteLocale();
  const en = locale === 'en';
  const { selected, station } = evolution;
  if (!selected || !station) return null;
  const playLabel = evolution.playing ? 'Pausar evolução' : 'Ver evolução';
  const englishPlayLabel = evolution.playing ? 'Pause evolution' : 'Play evolution';
  return (
    <section className="grid min-w-0 gap-3" aria-label={en ? 'Effect evolution' : 'Evolução do efeito'} data-evolution>
      <div className="flex flex-wrap gap-1" role="group" aria-label={en ? 'Body effects' : 'Efeitos no corpo'}>
        {evolution.playback.channels.map((item) => <button
          type="button" key={item.id} aria-pressed={item.id === selected.id}
          className={cn(control, item.id === selected.id && 'border-[var(--domain)]')}
          onClick={() => evolution.select(item.id)}
        >{item.label[locale]}</button>)}
      </div>
      <div className="grid gap-1" data-evolution-station>
        <p className="text-xs font-semibold text-[var(--domain)]">{station.label[locale]}</p>
        <p className="text-sm leading-snug">{station.text[locale]}</p>
        <p className="text-xs leading-snug text-muted">{selected.context[locale]}</p>
      </div>
      <label className="grid gap-1 text-xs text-muted">
        {en ? 'Illustrated stages' : 'Etapas ilustrativas'}
        <input type="range" min={0} max={evolution.last} step={0.01}
          value={evolution.position} aria-label={en ? 'Effect stage' : 'Etapa do efeito'}
          aria-valuetext={station.label[locale]}
          onChange={(event) => evolution.seek(Number(event.target.value))}
          className="h-8 w-full accent-[var(--domain)]"
        />
      </label>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={control} disabled={evolution.position === 0}
          aria-label={en ? 'Previous stage' : 'Etapa anterior'}
          onClick={() => evolution.seek(Math.max(0, Math.ceil(evolution.position) - 1))}>←</button>
        <button type="button" className={control} disabled={evolution.reduced}
          aria-pressed={evolution.playing} onClick={evolution.toggle}>
          {en ? englishPlayLabel : playLabel}
        </button>
        <button type="button" className={control} disabled={evolution.position >= evolution.last}
          aria-label={en ? 'Next stage' : 'Próxima etapa'}
          onClick={() => evolution.seek(
            Math.min(evolution.last, Math.floor(evolution.position) + 1),
          )}>→</button>
      </div>
      <ol className="grid gap-1" aria-label={en ? 'Effect timeline' : 'Linha do tempo do efeito'}>
        {selected.frames.map((item, index) => <li key={`${selected.id}-${index}`}>
          <button type="button"
            className="min-h-8 text-left text-xs text-muted hover:text-foreground"
            aria-current={Math.round(evolution.position) === index ? 'step' : undefined}
            onClick={() => evolution.seek(index)}>{item.label[locale]}</button>
        </li>)}
      </ol>
      <details className="min-w-0 text-xs" data-evolution-sources>
        <summary className="w-fit cursor-pointer py-2 font-semibold">
          {en ? 'Published study' : 'Estudo publicado'}
        </summary>
        <ol className="grid gap-3 pt-2">
          {evolution.sources.map((source) => <li key={source.id} className="grid gap-1">
            <a href={source.url} className="w-fit font-semibold underline underline-offset-4">
              {source.title}
            </a>
            <p className="text-muted">{source.route}</p>
            <p className="text-muted">{source.population}</p>
            <p className="text-muted">{source.context[locale]}</p>
          </li>)}
        </ol>
      </details>
    </section>
  );
}
