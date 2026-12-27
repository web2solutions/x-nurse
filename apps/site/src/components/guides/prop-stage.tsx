'use client';

import {
  AtlasCredit, DomainStage, PropArt, type Prop, type SceneSpec,
} from '@x-nurse/ui/scenes';
import { useMemo } from 'react';

/** One object to turn and zoom, for the hero of an item page (005/FR-030). */
export function PropStage({
  prop, label, close = false, className,
}: {
  prop: Prop; label: string; close?: boolean; className: string;
}) {
  const spec = useMemo<SceneSpec>(() => {
    if (prop.kind === 'body' && prop.lit) return { kind: 'body', color: prop.color, muscles: [prop.lit] };
    if (prop.kind === 'signals') {
      return {
        kind: 'signals', color: prop.color, places: prop.places, alone: true,
      };
    }
    return { kind: 'domains', figures: [prop] };
  }, [prop]);
  const place = prop.kind === 'signals' ? prop.places[0] : null;
  return (
    <>
      <DomainStage
        spec={spec}
        label={label}
        selected={0}
        close={close}
        system={place?.system ?? null}
        sex={place && !place.men ? 'women' : 'men'}
        onPick={() => {}}
        className={className}
        poster={<PropArt prop={prop} className="h-[85%]" />}
      />
      {prop.kind === 'signals' || prop.kind === 'body' ? <AtlasCredit className="mt-2 px-4" /> : null}
    </>
  );
}
