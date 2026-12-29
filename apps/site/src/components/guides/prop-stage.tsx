'use client';

import {
  AtlasCredit, DomainStage, PropArt, type Prop, type SceneSpec,
} from '@x-nurse/ui/scenes';
import { useMemo, type ReactNode } from 'react';

/** One object to turn and zoom, or the peptides of a page for the camera to walk (005/FR-029). */
export function PropStage({
  prop, props, selected = 0, label, close = false, className, onPick, onOpen, nameOf,
  layout = 'domains', poster, controls = 'overlay',
}: {
  prop?: Prop;
  /** The figures of a page. When this is set, `prop` is the poster of the one in front. */
  props?: Prop[];
  selected?: number;
  label: string;
  close?: boolean;
  className: string;
  /** Overlay keeps the camera on the drawing. Below puts it under the stage. */
  controls?: 'overlay' | 'below';
  onPick?: (index: number | null) => void;
  onOpen?: (index: number) => void;
  nameOf?: (index: number) => string | undefined;
  /** A wall keeps every plate facing the visitor, so each name stays readable. */
  layout?: 'domains' | 'wall';
  poster?: ReactNode;
}) {
  const figures = props ?? (prop ? [prop] : []);
  const shown = figures[selected] ?? figures[0] ?? prop;
  const spec = useMemo<SceneSpec>(() => {
    if (shown?.kind === 'body' && shown.lit) {
      return { kind: 'body', color: shown.color, muscles: [shown.lit] };
    }
    if (shown?.kind === 'signals') {
      return {
        kind: 'signals', color: shown.color, places: shown.places, alone: true,
      };
    }
    if (layout === 'wall') {
      return { kind: 'wall', figures: figures.filter((figure): figure is Prop => 'color' in figure) };
    }
    return { kind: 'domains', figures };
  }, [figures, shown, layout]);
  const place = shown?.kind === 'signals' ? shown.places[0] : null;
  if (!shown) return null;
  return (
    <>
      <DomainStage
        spec={spec}
        label={label}
        selected={selected}
        close={close}
        system={place?.system ?? null}
        sex={place && !place.men ? 'women' : 'men'}
        onPick={onPick ?? (() => {})}
        onOpen={onOpen}
        nameOf={nameOf}
        controls={controls}
        className={className}
        fade={!figures.some((figure) => (
          figure.kind === 'piece' || figure.kind === 'seal' || figure.kind === 'molecule'
        ))}
        poster={poster ?? <PropArt prop={shown} className="h-[85%]" />}
      />
      {shown.kind === 'signals' || shown.kind === 'body' ? <AtlasCredit className="mt-2 px-4" /> : null}
    </>
  );
}
