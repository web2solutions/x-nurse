'use client';

import {
  DomainStage, PropArt, type Prop, type SceneSpec,
} from '@x-nurse/ui/scenes';
import { useMemo } from 'react';

/** One object to turn and zoom, for the hero of an item page (005/FR-030). */
export function PropStage({ prop, label, className }: {
  prop: Prop; label: string; className: string;
}) {
  const spec = useMemo<SceneSpec>(() => (prop.kind === 'body' && prop.lit
    ? { kind: 'body', color: prop.color, muscles: [prop.lit] }
    : { kind: 'domains', figures: [prop] }), [prop]);
  return (
    <DomainStage
      spec={spec}
      label={label}
      selected={0}
      onPick={() => {}}
      className={className}
      poster={<PropArt prop={prop} className="h-[85%]" />}
    />
  );
}
