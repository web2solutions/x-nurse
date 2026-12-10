'use client';

import { useState } from 'react';
import { residueInfo, residueLegend, sequenceTokens, type ResidueClass } from '../../../residues';

/** Published sequence as beads coloured by side-chain class, with a readable inspector. */
export function SequenceBeads({ sequence, label = 'Sequência de aminoácidos' }: { sequence: string; label?: string }) {
  const tokens = sequenceTokens(sequence);
  const [selected, setSelected] = useState<number | null>(null);
  if (!tokens.length) return null;
  const residues = tokens.map(residueInfo);
  const present = [...new Set(residues.map((residue) => residue.kind))] as ResidueClass[];
  const current = selected === null ? null : residues[selected];
  return <section aria-label={label} className="min-w-0" data-testid="sequence-beads">
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`${label}: ${tokens.length} posições`}>
      {residues.map((residue, index) => <button type="button" key={`${index}-${residue.code}`} aria-pressed={selected === index}
        onClick={() => setSelected(selected === index ? null : index)}
        aria-label={`Posição ${index + 1}: ${residue.name}, ${residueLegend[residue.kind].label.toLowerCase()}`}
        className="relative flex size-11 shrink-0 items-center justify-center rounded-full border-2 font-mono text-[11px] font-semibold text-foreground transition hover:scale-110 aria-pressed:scale-110 aria-pressed:ring-2 aria-pressed:ring-foreground motion-reduce:transition-none motion-reduce:hover:scale-100"
        style={{ borderColor: residueLegend[residue.kind].color, background: `${residueLegend[residue.kind].color}22` }}>
        {residue.code.length > 4 ? `${residue.code.slice(0, 3)}…` : residue.code}
        <span className="absolute -bottom-4 text-[9px] font-normal text-subtle" aria-hidden>{index + 1}</span>
      </button>)}
    </div>
    <p className="mt-6 min-h-5 text-xs text-muted" aria-live="polite">{current ? `${current.name} na posição ${(selected ?? 0) + 1} · ${residueLegend[current.kind].label}` : 'Toque em uma posição para ver o aminoácido.'}</p>
    <ul className="mt-3 flex flex-wrap gap-3 text-[11px] text-muted" aria-label="Legenda das cores">
      {present.map((kind) => <li key={kind} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: residueLegend[kind].color }} aria-hidden />{residueLegend[kind].label}</li>)}
    </ul>
  </section>;
}
