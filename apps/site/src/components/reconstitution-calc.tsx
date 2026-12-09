'use client';

import { useState } from 'react';
import { Field, Input, cn } from '@x-nurse/ui';
import { CalculationDiagram } from './UI/calculation-diagram';

/** U-100 syringe math. A null example leaves the fields empty. */
export function ReconstitutionCalc({
  initial = { vialMg: 10, waterMl: 2, doseMcg: 250 },
  compact = false,
}: {
  initial?: { vialMg: number; waterMl: number; doseMcg: number } | null;
  compact?: boolean;
}) {
  const [vial, setVial] = useState(initial?.vialMg ?? Number.NaN);
  const [water, setWater] = useState(initial?.waterMl ?? Number.NaN);
  const [dose, setDose] = useState(initial?.doseMcg ?? Number.NaN);
  const inputsValid = [vial, water, dose].every((value) => Number.isFinite(value) && value > 0);
  const mgPerMl = inputsValid ? vial / water : 0;
  const volumeMl = mgPerMl > 0 ? dose / 1000 / mgPerMl : 0;
  const units = volumeMl * 100;
  const doses = dose > 0 ? Math.floor((vial * 1000) / dose) : 0;
  const valid = inputsValid
    && [mgPerMl, volumeMl, units].every((value) => Number.isFinite(value) && value > 0)
    && Number.isFinite(doses);
  const fill = Math.max(0, Math.min(100, units));
  return (
    <div className="space-y-4">
      <div className={compact ? 'grid grid-cols-3 gap-2' : 'grid gap-4 sm:grid-cols-3'}>
        <Field label="Frasco (mg)">{(id) => <Input id={id} type="number" min={0} step="0.5" value={Number.isFinite(vial) ? vial : ''} onChange={(e) => setVial(e.target.value === '' ? Number.NaN : Number(e.target.value))} />}</Field>
        <Field label="Água (ml)">{(id) => <Input id={id} type="number" min={0} step="0.5" value={Number.isFinite(water) ? water : ''} onChange={(e) => setWater(e.target.value === '' ? Number.NaN : Number(e.target.value))} />}</Field>
        <Field label="Dose (mcg)">{(id) => <Input id={id} type="number" min={0} step="10" value={Number.isFinite(dose) ? dose : ''} onChange={(e) => setDose(e.target.value === '' ? Number.NaN : Number(e.target.value))} />}</Field>
      </div>
      {!compact && valid ? (
        <CalculationDiagram mass={vial} water={water} concentration={mgPerMl} />
      ) : null}
      {valid ? <div className="rounded-lg border border-border bg-surface p-4" aria-live="polite">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted">Volume na escala U-100</span>
          <span className="font-mono text-3xl font-semibold text-primary tabular-nums">{units.toFixed(1)} <span className="text-base text-muted">U</span></span>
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
        {units > 100 ? <p className="mt-3 text-sm text-warning">O volume calculado ultrapassa a escala de 100 U mostrada no desenho.</p> : null}
        <details className="mt-4 border-t border-border pt-3 text-sm">
          <summary className="cursor-pointer text-primary">Entender o cálculo</summary>
          <p className="mt-3 leading-relaxed text-muted">{vial} mg ÷ {water} mL = {mgPerMl.toFixed(2)} mg/mL. A quantidade de {dose} mcg equivale a {volumeMl.toFixed(3)} mL. Na escala U-100, 1 mL corresponde a 100 unidades de volume; essas unidades não são unidades internacionais (UI).</p>
        </details>
      </div> : (
        <p role="status" className="rounded-xl border border-warning/40 bg-warning/5 p-4 text-sm text-warning">
          {inputsValid
            ? 'Os valores excedem a precisão do cálculo. Revise a massa, a água e a dose.'
            : 'Preencha frasco, água e dose com valores maiores que zero para ver o cálculo.'}
        </p>
      )}
    </div>
  );
}
