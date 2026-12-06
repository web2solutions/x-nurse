'use client';

import { useState } from 'react';
import { Field, Input, cn } from '@x-nurse/ui';

/** U-100 syringe math: vial mass, diluent volume, and dose give concentration and units. */
export function ReconstitutionCalc({ vialMg = 10, compact = false }: { vialMg?: number; compact?: boolean }) {
  const [vial, setVial] = useState(vialMg);
  const [water, setWater] = useState(2);
  const [dose, setDose] = useState(250);
  const mgPerMl = water > 0 ? vial / water : 0;
  const units = mgPerMl > 0 ? (dose / 1000 / mgPerMl) * 100 : 0;
  const doses = dose > 0 ? Math.floor((vial * 1000) / dose) : 0;
  const fill = Math.min(100, units);
  return (
    <div className="space-y-4">
      <div className={compact ? 'grid grid-cols-3 gap-2' : 'grid gap-4 sm:grid-cols-3'}>
        <Field label="Frasco (mg)">{(id) => <Input id={id} type="number" min={0} step="0.5" value={vial} onChange={(e) => setVial(Number(e.target.value))} />}</Field>
        <Field label="Água (ml)">{(id) => <Input id={id} type="number" min={0} step="0.5" value={water} onChange={(e) => setWater(Number(e.target.value))} />}</Field>
        <Field label="Dose (mcg)">{(id) => <Input id={id} type="number" min={0} step="10" value={dose} onChange={(e) => setDose(Number(e.target.value))} />}</Field>
      </div>
      <div className="rounded-lg border border-border bg-surface p-4" aria-live="polite">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted">Puxar na seringa U-100</span>
          <span className="font-mono text-3xl font-semibold text-primary tabular-nums">{units.toFixed(1)} <span className="text-base text-muted">UI</span></span>
        </div>
        <div className={cn('relative mt-4 rounded border border-input bg-background', compact ? 'h-7' : 'h-10 sm:h-8')} aria-hidden>
          <div className="absolute inset-y-0 left-0 rounded-l bg-primary/30" style={{ width: `${fill}%` }} />
          <div className="absolute inset-0 flex justify-between px-px">
            {Array.from({ length: 11 }, (_, i) => <span key={i} className={i % 5 === 0 ? 'h-full w-px bg-muted' : 'h-1/2 w-px bg-muted/70'} />)}
          </div>
        </div>
        <div className={cn('mt-1 flex justify-between font-mono text-muted', compact ? 'text-[10px]' : 'text-xs sm:text-[10px]')} aria-hidden><span>0</span><span>50</span><span>100</span></div>
        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
          <div><dt className="text-xs text-muted">Concentração</dt><dd className="font-mono tabular-nums">{mgPerMl.toFixed(2)} mg/ml</dd></div>
          <div><dt className="text-xs text-muted">Doses por frasco</dt><dd className="font-mono tabular-nums">{doses}</dd></div>
        </dl>
      </div>
    </div>
  );
}
