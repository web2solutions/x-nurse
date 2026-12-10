'use client';

import { useEffect, useState } from 'react';
import { Field, Input, cn } from '@x-nurse/ui';
import { SyringeArt, syringeFor } from '@x-nurse/ui/syringe';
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
  const [capacity, setCapacity] = useState<'auto' | 30 | 50 | 100>('auto');
  const [shared, setShared] = useState('');
  useEffect(() => {
    // Shared results live in the URL fragment, which browsers never send to the server.
    const match = window.location.hash.match(/^#calculo=(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/u);
    if (compact || !match) return;
    setVial(Number(match[1])); setWater(Number(match[2])); setDose(Number(match[3]));
    document.getElementById('calculo')?.scrollIntoView({ block: 'start' });
  }, [compact]);
  const inputsValid = [vial, water, dose].every((value) => Number.isFinite(value) && value > 0);
  const mgPerMl = inputsValid ? vial / water : 0;
  const volumeMl = mgPerMl > 0 ? dose / 1000 / mgPerMl : 0;
  const units = volumeMl * 100;
  const doses = dose > 0 ? Math.floor((vial * 1000) / dose) : 0;
  const valid = inputsValid
    && [mgPerMl, volumeMl, units].every((value) => Number.isFinite(value) && value > 0)
    && Number.isFinite(doses);
  const fill = Math.max(0, Math.min(100, units));
  const syringe = capacity === 'auto' ? syringeFor(units) : capacity;
  const scenarios = [0.25, 0.5, 1, 2, 4]
    .map((factor) => ({ factor, dose: dose * factor, units: units * factor }));
  return (
    <div className="space-y-4">
      <div className={compact ? 'grid grid-cols-3 gap-2' : 'grid gap-4 sm:grid-cols-3'}>
        <Field label="Frasco (mg)">{(id) => <Input id={id} type="number" min={0} step="0.5" value={Number.isFinite(vial) ? vial : ''} onChange={(e) => setVial(e.target.value === '' ? Number.NaN : Number(e.target.value))} />}</Field>
        <Field label="Água (ml)">{(id) => <><Input id={id} type="number" min={0} step="0.5" value={Number.isFinite(water) ? water : ''} onChange={(e) => setWater(e.target.value === '' ? Number.NaN : Number(e.target.value))} />{!compact ? <input type="range" aria-label="Ajustar água com o controle deslizante" min={0.5} max={5} step={0.1} value={Math.min(5, Math.max(0.5, Number.isFinite(water) ? water : 0.5))} onChange={(e) => setWater(Number(e.target.value))} className="mt-2 w-full accent-[var(--color-primary)]" /> : null}</>}</Field>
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
{compact ? <>
        <div className={cn('relative mt-4 rounded border border-input bg-background', compact ? 'h-7' : 'h-10 sm:h-8')} aria-hidden>
          <div className="absolute inset-y-0 left-0 rounded-l bg-primary/30" style={{ width: `${fill}%` }} />
          <div className="absolute inset-0 flex justify-between px-px">
            {Array.from({ length: 11 }, (_, i) => <span key={i} className={i % 5 === 0 ? 'h-full w-px bg-muted' : 'h-1/2 w-px bg-muted/70'} />)}
          </div>
        </div>
        <div className={cn('mt-1 flex justify-between font-mono text-muted', compact ? 'text-[10px]' : 'text-xs sm:text-[10px]')} aria-hidden><span>0</span><span>50</span><span>100</span></div>
        </> : <div className="mt-4">
          <SyringeArt units={units} capacity={syringe} label={`Seringa de ${syringe} unidades marcada em ${units.toFixed(1)} unidades`} />
          <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="Escala da seringa">
            {(['auto', 30, 50, 100] as const).map((option) => <button key={option} type="button" aria-pressed={capacity === option} onClick={() => setCapacity(option)} className="min-h-9 rounded-lg border border-border px-3 text-xs aria-pressed:border-primary aria-pressed:bg-primary/10">{option === 'auto' ? `Automática (${syringeFor(units)} U)` : `${option} U`}</button>)}
          </div>
        </div>}
        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
          <div><dt className="text-xs text-muted">Concentração</dt><dd className="font-mono tabular-nums">{mgPerMl.toFixed(2)} mg/ml</dd></div>
          <div><dt className="text-xs text-muted">Doses por frasco</dt><dd className="font-mono tabular-nums">{doses}</dd></div>
        </dl>
        {units > (compact ? 100 : syringe) ? <p className="mt-3 text-sm text-warning">O volume calculado ultrapassa a escala de {compact ? 100 : syringe} U mostrada no desenho.</p> : null}
        {!compact ? <div className="mt-4 border-t border-border pt-3">
          <p className="mb-2 text-xs text-muted">Se a quantidade mudar</p>
          <ul className="space-y-1 text-xs" aria-label="Cenários de quantidade">
            {scenarios.map((row) => <li key={row.factor} className={cn('flex flex-wrap justify-between gap-x-3 border-t border-border py-1.5 font-mono', row.factor === 1 && 'text-primary')}>
              <span>{row.factor}×</span>
              <span>{row.dose >= 1000 ? `${(row.dose / 1000).toFixed(2)} mg` : `${Math.round(row.dose)} mcg`}</span>
              <span>{row.units.toFixed(1)} U</span>
            </li>)}
          </ul>
          <button type="button" className="mt-3 min-h-9 rounded-lg border border-border px-3 text-xs hover:border-primary" onClick={async () => {
            const link = `${window.location.href.split('#')[0]}#calculo=${vial}-${water}-${dose}`;
            try { await navigator.clipboard.writeText(link); setShared('Link do cálculo copiado. Os valores ficam só no endereço.'); } catch { setShared(link); }
          }}>Copiar link deste cálculo</button>
          {shared ? <p role="status" className="mt-2 break-all text-xs text-muted">{shared}</p> : null}
        </div> : null}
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
