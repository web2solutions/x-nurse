'use client';

import { useEffect, useRef, useState } from 'react';
import { Field, Input, cn } from '@x-nurse/ui';
import {
  DoseParser, GuideModel, usePreparation, type PreparationState,
} from '@x-nurse/ui/guide';
import { SyringeArt } from '@x-nurse/ui/syringe';
import { useSiteNumber, useSiteSay } from './site-locale-provider';
import { CalculationDiagram } from './UI/calculation-diagram';
import { startingWater } from '../lib/vial-options';

const choice = 'min-h-11 rounded-xl border border-border px-3 text-left text-sm aria-pressed:border-primary aria-pressed:bg-primary/10';

function finite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function usable(raw: string): 'empty' | 'zero' | 'ok' | 'precision' {
  const trimmed = raw.trim();
  if (!trimmed) return 'empty';
  const value = Number(trimmed.replace(',', '.'));
  if (value === 0) return /^0+(?:[.,]0+)?$/u.test(trimmed) ? 'zero' : 'precision';
  // A positive value this small underflows the syringe draw into a fake zero.
  if (!Number.isFinite(value) || value < 1e-6 || value >= 1e12) return 'precision';
  return 'ok';
}

function readDisplay(text: string, unit: 'mcg' | 'mg', listed: number[]): number {
  const trimmed = text.trim();
  const known = listed.find((amount) => DoseParser.format(amount) === trimmed);
  if (known != null) return known;
  const parsed = DoseParser.dose(trimmed);
  if (parsed) return parsed.mcg;
  if (unit === 'mcg' && /^\d{1,3}(?:\.\d{3})+$/u.test(trimmed)) {
    return Number(trimmed.replaceAll('.', ''));
  }
  const plain = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(plain) || !(plain > 0)) return Number.NaN;
  return unit === 'mg' ? plain * 1000 : plain;
}

function formatForUnit(mcg: number, unit: 'mcg' | 'mg'): string {
  if (!(mcg > 0)) return '';
  if (unit === 'mg') return `${GuideModel.number(mcg / 1000)} mg`;
  return `${GuideModel.number(mcg, mcg < 10 ? 1 : 0)} mcg`;
}

function markText(marks: number): string {
  return marks.toFixed(marks < 10 ? 1 : 0).replace('.', ',');
}

/** Integer masses stay ungrouped, so 1000 mg is not read as 1 mg. */
function massFace(mass: number): string {
  const whole = Math.round(mass);
  const text = Math.abs(mass - whole) < 1e-9 ? String(whole) : GuideModel.number(mass);
  return `${text} mg`;
}

function ZoomRuler({ marks }: { marks: number }) {
  const span = marks <= 10 ? 10 : 20;
  const pct = Math.min(100, (marks / span) * 100);
  const ticks = Array.from({ length: span + 1 }, (_, index) => index);
  return (
    <div className="mt-3 rounded-xl border border-border bg-card px-3 pb-2 pt-3">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
        {`Zoom nas primeiras ${span} marcas`}
      </p>
      <div className="relative h-8 overflow-hidden rounded-md border border-border bg-background">
        <div className="absolute inset-y-0 left-0 bg-primary/80" style={{ width: `${pct}%` }} />
      </div>
      <div className="relative mt-1 h-5">
        {ticks.map((tick) => (
          <span key={tick} className="absolute top-0 -translate-x-1/2" style={{ left: `${(tick / span) * 100}%` }}>
            <span className="mx-auto block h-2 w-px bg-foreground/40" />
            <span className="block text-[0.7rem] tabular-nums text-muted">{tick}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function WaterBars({
  water, reads, sheet, onPick,
}: {
  water: number;
  reads: { waterMl: number; draw: { marks: number; mgPerMl: number } }[];
  sheet: number | null;
  onPick: (ml: number) => void;
}) {
  const say = useSiteSay();
  const number = useSiteNumber();

  if (!reads.length) {
    return <p className="text-sm leading-relaxed">{say('Nenhum volume deixa esta dose legível numa seringa de 1 mL.')}</p>;
  }
  const peak = reads[0]?.draw.marks ?? 1;
  const easiest = reads[0]?.waterMl ?? null;
  return (
    <div>
      <p className="mb-2 text-sm font-semibold">{say('Água bacteriostática')}</p>
      <p className="mb-3 text-xs leading-5 text-muted">
        {say('O frasco de água comporta até 3 mL; 2 mL é o padrão.\n        Mais água facilita medir doses pequenas; a dose não muda.')}
      </p>
      <div className="grid grid-cols-3 gap-1.5 lg:grid-cols-6" role="group" aria-label={say('Volume de diluente')}>
        {reads.map((row) => {
          const on = Math.abs(row.waterMl - water) < 1e-9;
          const hard = GuideModel.hardToRead(row.draw.marks);
          const standard = Math.abs(row.waterMl - GuideModel.defaultWaterMl) < 1e-9;
          const easiestHere = easiest != null && Math.abs(row.waterMl - easiest) < 1e-9;
          const onSheet = sheet != null && Math.abs(row.waterMl - sheet) < 1e-9;
          let tag = '';
          if (easiestHere && standard) tag = say('padrão · + fácil');
          else if (easiestHere) tag = say('+ fácil');
          else if (standard) tag = say('padrão');
          else if (onSheet) tag = 'ficha';
          let bar = 'bg-info/40';
          if (hard) bar = 'bg-warning';
          else if (on) bar = 'bg-primary';
          return (
            <button
              key={row.waterMl}
              type="button"
              className={cn('flex min-w-0 flex-col rounded-xl border p-1.5 text-center', on ? 'border-primary bg-primary/10' : 'border-transparent')}
              aria-pressed={on}
              onClick={() => onPick(row.waterMl)}
            >
              <span className="h-4 truncate text-[0.65rem] font-semibold uppercase tracking-wide text-primary">{tag}</span>
              <span className="relative flex h-16 items-end justify-center rounded-md bg-background">
                <span
                  className={cn('w-3/5 rounded-t-md', bar)}
                  style={{ height: `${Math.max(8, (row.draw.marks / peak) * 100)}%` }}
                />
                <span className="absolute inset-x-0 top-1 text-[0.7rem] font-semibold tabular-nums">{markText(row.draw.marks)}</span>
              </span>
              <span className="mt-1 text-sm font-semibold tabular-nums">{number(row.waterMl, 1)} mL</span>
              <span className="text-[0.7rem] tabular-nums text-muted">
                {`${number(row.draw.mgPerMl, 1)} mg/mL`}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-muted">{say('Número no topo = marcas por dose. Barra vermelha: difícil de ler.')}</p>
    </div>
  );
}

function FreeCalc({ initial }: { initial: { vialMg: number; waterMl: number; doseMcg: number } }) {
  const say = useSiteSay();

  const [vialText, setVialText] = useState(String(initial.vialMg));
  const [waterText, setWaterText] = useState(String(initial.waterMl));
  const [doseText, setDoseText] = useState(String(initial.doseMcg));
  const kinds = [usable(vialText), usable(waterText), usable(doseText)];
  const vial = Number(vialText.replace(',', '.'));
  const water = Number(waterText.replace(',', '.'));
  const dose = Number(doseText.replace(',', '.'));
  const drawn = kinds.every((kind) => kind === 'ok') ? GuideModel.draw(vial, water, dose) : null;
  const precise = drawn != null
    && [drawn.mgPerMl, drawn.ml, drawn.marks].every((value) => value >= 1e-6 && value < 1e12)
    && Number.isFinite(drawn.perVial);
  const status = kinds.some((kind) => kind === 'precision') || (kinds.every((kind) => kind === 'ok') && !precise)
    ? say('Estes valores passam da precisão do cálculo.')
    : say('Informe a massa do frasco, o diluente e a dose, todos maiores que zero.');
  const reads = precise ? GuideModel.waterReads(vial, dose) : [];
  return (
    <div className="grid items-start gap-5 md:grid-cols-2">
      <div className="min-w-0 space-y-4">
        <div className="grid grid-cols-1 gap-2">
          <Field label={say('Frasco (mg)')}>{(id) => <Input id={id} type="text" inputMode="decimal" value={vialText} onChange={(event) => setVialText(event.target.value)} />}</Field>
          <Field label={say('Água (ml)')}>{(id) => <Input id={id} type="text" inputMode="decimal" value={waterText} onChange={(event) => setWaterText(event.target.value)} />}</Field>
          <Field label={say('Dose (mcg)')}>{(id) => <Input id={id} type="text" inputMode="decimal" value={doseText} onChange={(event) => setDoseText(event.target.value)} />}</Field>
        </div>
        {precise ? (
          <WaterBars
            water={water}
            reads={reads}
            sheet={null}
            onPick={(ml) => setWaterText(String(ml))}
          />
        ) : null}
      </div>
      {precise && drawn ? (
        <div className="min-w-0 space-y-4" data-testid="dose-planner">
          <CalculationDiagram mass={vial} water={water} concentration={drawn.mgPerMl} />
          {drawn.marks <= 100 ? (
            <p className="text-base leading-7">
              {say('Puxe até a marca')}
              {' '}
              <b className="text-2xl tabular-nums text-primary">{drawn.marks.toFixed(1)}</b>
              {say(' numa seringa de 1 mL.')}
            </p>
          ) : (
            <p className="text-base leading-7">{say('Não cabe numa seringa de 1 mL.')}</p>
          )}
          <SyringeArt
            units={Math.min(drawn.marks, 100)}
            capacity={100}
            label={drawn.marks <= 100
              ? `${say('Seringa de 100 unidades marcada em')} ${drawn.marks.toFixed(1)} ${say('unidades')}`
              : say('Não cabe numa seringa de 1 mL.')}
          />
          <details className="rounded-xl bg-surface px-3 py-3 text-sm">
            <summary className="cursor-pointer text-primary-text">{say('Entender o cálculo')}</summary>
            <p className="mt-3 leading-relaxed text-muted">
              {`${vial} mg ÷ ${water} mL = ${drawn.mgPerMl.toFixed(2)} mg/mL. ${say('A quantidade de')} ${dose} mcg ${say('equivale a')} ${drawn.ml.toFixed(3)} mL, ${say('ou')} ${drawn.marks.toFixed(1)} ${say('unidades')}.`}
            </p>
          </details>
        </div>
      ) : <p role="status" className="rounded-xl border border-warning/40 bg-warning/5 p-4 text-sm text-warning">{status}</p>}
    </div>
  );
}

function Planner({
  presets,
  prep,
  defaultWaterMl,
  defaultDoseMcg,
  doseOptions,
  initial,
}: {
  presets: number[];
  prep: PreparationState | null;
  defaultWaterMl: number | null;
  defaultDoseMcg: number | null;
  doseOptions: number[];
  initial: { vialMg: number; waterMl: number; doseMcg: number } | null;
}) {
  const say = useSiteSay();

  const listed = [...new Set(doseOptions.filter(finite))].sort((left, right) => left - right);
  const live = prep != null && prep.vialMg > 0;
  const openingDose = live
    ? prep.doseMcg
    : (defaultDoseMcg ?? initial?.doseMcg ?? listed[0] ?? Number.NaN);
  const openingUnit: 'mcg' | 'mg' = openingDose >= 1000 && openingDose % 1000 === 0 ? 'mg' : 'mcg';
  const [localVial, setLocalVial] = useState(presets[0] ?? initial?.vialMg ?? Number.NaN);
  const [localWater, setLocalWater] = useState(startingWater(defaultWaterMl ?? initial?.waterMl));
  const [localDose, setLocalDose] = useState(openingDose);
  const [editingFree, setEditingFree] = useState(false);
  const [freeMass, setFreeMass] = useState(Number.NaN);
  const [unit, setUnit] = useState<'mcg' | 'mg'>(openingUnit);
  const [doseText, setDoseText] = useState(finite(openingDose) ? formatForUnit(openingDose, openingUnit) : '');
  const [capacity, setCapacity] = useState<30 | 50 | 100>(100);
  const [linkNote, setLinkNote] = useState('');
  const pushed = useRef(openingDose);
  const vial = live ? prep.vialMg : localVial;
  const water = live ? prep.waterMl : localWater;
  const dose = live ? prep.doseMcg : localDose;
  const writeVial = (value: number) => {
    if (live && prep) prep.setVialMg(value);
    setLocalVial(value);
  };
  const writeWater = (value: number) => {
    if (live && prep) prep.setWaterMl(value);
    setLocalWater(value);
  };
  const writeDose = (mcg: number, text?: string) => {
    pushed.current = mcg;
    if (live && prep) prep.setDoseMcg(mcg);
    setLocalDose(mcg);
    setDoseText(text ?? formatForUnit(mcg, unit));
  };
  useEffect(() => {
    if (!live || !prep || pushed.current === prep.doseMcg) return;
    pushed.current = prep.doseMcg;
    setLocalDose(prep.doseMcg);
    setDoseText(formatForUnit(prep.doseMcg, unit));
  }, [live, prep, unit]);
  useEffect(() => {
    const match = window.location.hash.match(/^#calculo=(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/u);
    if (!match) return;
    const hashedVial = Number(match[1]);
    const known = presets.find((mass) => mass === hashedVial);
    if (known == null) {
      setEditingFree(true);
      setFreeMass(hashedVial);
    } else setEditingFree(false);
    writeVial(hashedVial);
    writeWater(Number(match[2]));
    writeDose(Number(match[3]));
    document.getElementById('calculo')?.scrollIntoView({ block: 'start' });
  }, [presets.join(',')]);
  const reads = finite(vial) && finite(dose) ? GuideModel.waterReads(vial, dose) : [];
  const drawn = finite(vial) && finite(water) && finite(dose)
    ? GuideModel.draw(vial, water, dose)
    : null;
  const sheet = prep?.publishedWaterMl ?? null;
  const sheetListed = sheet != null && GuideModel.waterChoices.some(
    (ml) => Math.abs(ml - sheet) < 1e-9,
  );
  const display = unit === 'mg' ? dose / 1000 : dose;
  const step = finite(display) ? GuideModel.doseStep(display) : 1;
  const stepMcg = unit === 'mg' ? step * 1000 : step;
  const hi = listed.length ? Math.max(...listed) : null;
  const lo = listed.length ? Math.min(...listed) : null;
  let sizeMl = 1;
  if (capacity === 30) sizeMl = 0.3;
  else if (capacity === 50) sizeMl = 0.5;
  const showFree = editingFree || presets.length === 0 || !presets.includes(vial);
  const mixture = finite(vial) && finite(water) ? vial / water : null;
  return (
    <div className="grid items-start gap-5 md:grid-cols-2" data-testid="dose-planner">
      <div className="min-w-0 space-y-5">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">{say('Frasco')}</legend>
          <div className="flex flex-wrap gap-2" role="group" aria-label={say('Massa do frasco')}>
            {presets.map((mass) => (
              <button key={mass} type="button" className={choice} aria-pressed={!showFree && vial === mass} onClick={() => { setEditingFree(false); writeVial(mass); }}>
                {massFace(mass)}
              </button>
            ))}
            {presets.length > 0 ? <button type="button" className={choice} aria-pressed={showFree} onClick={() => setEditingFree(true)}>{say('Outra')}</button> : null}
          </div>
          {showFree ? (
            <div className="mt-3 max-w-xs">
              <Field label={say('Massa livre (mg)')}>{(id) => (
                <Input id={id} type="number" min={0} step="0.5" value={Number.isFinite(freeMass) ? freeMass : ''} onChange={(event) => {
                  const mass = event.target.value === '' ? Number.NaN : Number(event.target.value);
                  setFreeMass(mass);
                  if (finite(mass)) writeVial(mass);
                }} />
              )}</Field>
            </div>
          ) : null}
        </fieldset>
        <WaterBars
          water={water}
          reads={reads}
          sheet={sheetListed ? sheet : null}
          onPick={writeWater}
        />
        <div>
          <div className="mb-2 flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">{say('Dose')}</p>
              <p className="text-xs leading-5 text-muted">{say('Escolha uma fase da ficha, ajuste com − e +, ou digite o valor.')}</p>
            </div>
            <div className="flex shrink-0 overflow-hidden rounded-lg border border-border" role="group" aria-label={say('Unidade')}>
              {(['mcg', 'mg'] as const).map((option) => (
                <button key={option} type="button" aria-pressed={unit === option} className={cn('px-2.5 py-1 text-xs font-semibold', unit === option ? 'bg-primary text-primary-foreground' : '')} onClick={() => { setUnit(option); setDoseText(formatForUnit(dose, option)); }}>
                  {option}
                </button>
              ))}
            </div>
          </div>
          {listed.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {listed.map((amount) => (
                <button key={amount} type="button" className="min-h-10 rounded-full border border-border px-3 text-sm font-semibold tabular-nums aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground" aria-pressed={Math.abs(amount - dose) < 1e-6} onClick={() => writeDose(amount)}>
                  {DoseParser.format(amount)}
                </button>
              ))}
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" className="flex h-10 w-10 items-center justify-center rounded-lg border border-border" aria-label={say('Diminuir dose')} onClick={() => writeDose(Math.max(stepMcg, Number((dose - stepMcg).toFixed(4))))}>−</button>
            <div className="flex h-10 min-w-[8rem] items-center justify-center rounded-lg border border-border px-4 font-semibold tabular-nums" aria-live="polite">{formatForUnit(dose, unit)}</div>
            <button type="button" className="flex h-10 w-10 items-center justify-center rounded-lg border border-border" aria-label={say('Aumentar dose')} onClick={() => writeDose(Number((dose + stepMcg).toFixed(4)))}>+</button>
            <span className="text-xs text-muted">{`passo de ${GuideModel.number(step)} ${unit}`}</span>
          </div>
          <div className="mt-3 max-w-xs">
            <Field label={say('Dose')} hint={say('Escolha uma faixa publicada ou digite outro valor.')}>
              {(id) => (
                <Input
                  id={id}
                  className="w-full"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-label={say('Dose sugerida no ciclo ou valor livre')}
                  value={doseText}
                  onChange={(event) => {
                    const text = event.target.value;
                    setDoseText(text);
                    const mcg = readDisplay(text, unit, listed);
                    if (finite(mcg)) writeDose(mcg, text);
                  }}
                />
              )}
            </Field>
          </div>
          {listed.length > 1 && lo != null && hi != null ? (
            <div className="mt-4">
              <input
                type="range"
                className="w-full accent-primary"
                aria-label={say('Dose')}
                min={Math.max(GuideModel.doseStep(lo), lo / 2)}
                max={hi * 1.25}
                step={GuideModel.doseStep(lo)}
                value={Math.min(hi * 1.25, Math.max(lo / 2, dose))}
                onChange={(event) => writeDose(Number(event.target.value))}
              />
              {dose > hi + 1e-9 ? <p className="mt-1 text-xs font-semibold text-warning">{say('Acima da maior dose das fases da ficha.')}</p> : null}
            </div>
          ) : null}
        </div>
      </div>
      <div className="min-w-0 space-y-4">
        {mixture != null ? (
          <CalculationDiagram mass={vial} water={water} concentration={mixture} />
        ) : null}
        {drawn ? (
          <>
            {drawn.marks <= capacity ? (
              <p className="text-base leading-7">
                {say('Puxe até a marca')}
                {' '}
                <b className="text-2xl tabular-nums text-primary">{markText(drawn.marks)}</b>
                {` ${say('numa seringa de')} ${String(sizeMl).replace('.', ',')} mL.`}
              </p>
            ) : (
              <p className="text-base leading-7">
                {`${say('Não cabe numa seringa de')} ${String(sizeMl).replace('.', ',')} mL.`}
              </p>
            )}
            <dl className="grid grid-cols-3 overflow-hidden rounded-xl border border-border text-sm">
              <div className="px-3 py-2.5"><dt className="text-xs uppercase text-muted">{say('Volume')}</dt><dd className="mt-0.5 text-xl font-semibold tabular-nums">{`${GuideModel.number(drawn.ml, 3)} mL`}</dd></div>
              <div className="border-l border-border px-3 py-2.5"><dt className="text-xs uppercase text-muted">{say('Mistura')}</dt><dd className="mt-0.5 text-xl font-semibold tabular-nums">{`${GuideModel.number(drawn.mgPerMl)} mg/mL`}</dd></div>
              <div className="border-l border-border px-3 py-2.5"><dt className="text-xs uppercase text-muted">{say('Doses')}</dt><dd className="mt-0.5 text-xl font-semibold tabular-nums">{drawn.perVial}</dd></div>
            </dl>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted">{say('100 marcas = 1 mL')}</span>
              <div className="flex overflow-hidden rounded-lg border border-border" role="group" aria-label={say('Seringa')}>
                {([30, 50, 100] as const).map((option) => {
                  let label = '1 mL';
                  if (option === 30) label = say('0,3 mL');
                  else if (option === 50) label = say('0,5 mL');
                  return (
                    <button key={option} type="button" aria-pressed={capacity === option} className={cn('px-2.5 py-1 text-xs font-semibold', capacity === option ? 'bg-primary text-primary-foreground' : '', drawn.marks > option && 'opacity-40')} onClick={() => setCapacity(option)}>
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
            <SyringeArt
              units={Math.min(drawn.marks, capacity)}
              capacity={capacity}
              label={drawn.marks <= capacity
                ? `${say('Seringa de')} ${String(sizeMl).replace('.', ',')} mL ${say('marcada em')} ${markText(drawn.marks)} ${say('marcas')}`
                : `${say('Não cabe numa seringa de')} ${String(sizeMl).replace('.', ',')} mL.`}
            />
            {drawn.marks <= capacity / 5 ? <ZoomRuler marks={drawn.marks} /> : null}
            <button type="button" className="min-h-9 rounded-lg border border-border px-3 text-xs" onClick={async () => {
              const href = `${window.location.href.split('#')[0]}#calculo=${vial}-${water}-${dose}`;
              try {
                await navigator.clipboard.writeText(href);
                setLinkNote(say('Link do cálculo copiado. Os valores ficam só no endereço.'));
              } catch { setLinkNote(href); }
            }}>{say('Copiar link deste cálculo')}</button>
            {linkNote ? <p role="status" className="break-all text-xs text-muted">{linkNote}</p> : null}
            <details className="rounded-xl bg-surface px-3 py-3 text-sm">
              <summary className="cursor-pointer text-primary-text">{say('Entender o cálculo')}</summary>
              <p className="mt-3 leading-relaxed text-muted">
                {`${vial} mg ÷ ${water} mL = ${drawn.mgPerMl.toFixed(2)} mg/mL. ${say('A quantidade de')} ${dose} mcg ${say('equivale a')} ${drawn.ml.toFixed(3)} mL. ${say('Na escala U-100, 1 mL corresponde a 100 marcas.')}`}
              </p>
            </details>
          </>
        ) : (
          <p role="status" className="text-sm leading-relaxed text-muted">{say('Escolha a água e a dose para ver o volume.')}</p>
        )}
      </div>
    </div>
  );
}

/** U-100 syringe math. A listed vial starts selected; any other mass stays editable. */
export function ReconstitutionCalc({
  initial = { vialMg: 10, waterMl: 2, doseMcg: 250 },
  vialOptions = [],
  defaultWaterMl = null,
  defaultDoseMcg = null,
  doseOptions = [],
  compact = false,
}: {
  initial?: { vialMg: number; waterMl: number; doseMcg: number } | null;
  vialOptions?: number[];
  defaultWaterMl?: number | null;
  defaultDoseMcg?: number | null;
  doseOptions?: number[];
  compact?: boolean;
}) {
  const prep = usePreparation();
  const presets = vialOptions.filter(finite);
  const guided = !compact && (presets.length > 0 || (prep != null && prep.vialMg > 0));
  if (!guided) {
    return <FreeCalc initial={initial ?? { vialMg: 10, waterMl: 2, doseMcg: 250 }} />;
  }
  return (
    <Planner
      presets={presets}
      prep={prep}
      defaultWaterMl={defaultWaterMl}
      defaultDoseMcg={defaultDoseMcg}
      doseOptions={doseOptions}
      initial={initial}
    />
  );
}
