'use client';

import { useUiSay } from '../../ui-locale';

import { useState } from 'react';
import { MolecularExplorer } from './molecular-explorer';
import { SequenceBeads } from './guide/sequence-beads';

export type MoleculeTab = {
  slug: string;
  name: string;
  structure: string;
  sequence: string;
  origin: string;
  calculated: boolean;
};

/** One published compound of a blend. Only the selected tab mounts the 3D scene. */
export function BlendMoleculeTabs({ tabs }: { tabs: MoleculeTab[] }) {
  const say = useUiSay();
  const [current, setCurrent] = useState(0);
  const tab = tabs[current] ?? tabs[0];
  if (!tab || tabs.length < 2) return null;
  return (
    <div data-testid="blend-molecules">
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label={say("Compostos da mistura")}>
        {tabs.map((item, index) => (
          <button
            type="button"
            role="tab"
            key={`${item.slug}-${index}`}
            id={`blend-molecule-${index}`}
            aria-selected={index === current}
            aria-controls="blend-molecule-panel"
            onClick={() => setCurrent(index)}
            className="min-h-10 rounded-xl border border-border px-3 text-xs font-medium transition hover:border-accent aria-selected:border-accent aria-selected:bg-accent/10"
          >
            {item.name}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="blend-molecule-panel" aria-labelledby={`blend-molecule-${current}`}>
        {tab.structure ? (
          <div className="guide-workspace rounded-3xl border border-primary/30 bg-card/60 p-4 sm:p-6">
            <MolecularExplorer
              name={tab.name}
              origin={tab.origin}
              structure={tab.structure}
              sequence={tab.sequence}
              calculated={tab.calculated}
            />
          </div>
        ) : null}
        {!tab.structure && tab.sequence ? (
          <div className="guide-panel mb-4">
            <h3 className="mb-3 text-sm font-semibold">{say("Sequência de aminoácidos")}</h3>
            <SequenceBeads sequence={tab.sequence} label={say("Contas da sequência")} />
            <p className="mt-4 break-words font-mono text-sm">{tab.sequence}</p>
          </div>
        ) : null}
        {!tab.structure && !tab.sequence ? (
          <p className="text-sm text-muted">{say("Este registro não traz um modelo 3D.")}</p>
        ) : null}
      </div>
    </div>
  );
}
