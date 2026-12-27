'use client';

import { useEffect, useRef, useState } from 'react';
import {
  DoseParser, GuideModel, type GuideScalar, type Objective, type SyringeDraw, type Tier,
} from '../../../guide-model';
import { usePhase, usePreparation } from './guide-sync';
import { SyringeArt, syringeFor } from './syringe';
import { useUiSay } from '../../../ui-locale';

const n = GuideModel.number;

/** The published worked example (vial, water, cited amount) drawn on a syringe: replaces raw JSON. */
export function CitedSyringe({ syringe }: { syringe: Record<string, GuideScalar> }) {
  const say = useUiSay();
  const read = (key: string) => String(syringe[key] ?? '').trim();
  const units = Number(read('units').replace(',', '.'));
  const target = read('targetMcg');
  const unitLabel = read('targetUnit') || 'mcg';
  const rows = [
    [say('Frasco'), read('vial')], [say('Água'), read('ml') ? `${read('ml')} mL` : ''],
    [say('Concentração'), read('concentration')], [say('Quantidade citada'), target ? `${target} ${unitLabel}` : ''],
    [say('Marca na seringa'), Number.isFinite(units) && units > 0 ? `${n(units, 1)} ${say('unidades')}` : ''],
    [say('Doses por frasco'), read('dosesPerVial')],
  ].filter(([, value]) => value);
  if (!rows.length) return null;
  return <figure className="guide-panel" data-testid="cited-syringe">
    <figcaption className="text-sm font-semibold">{say('Exemplo de volume do registro')}</figcaption>
    <p className="mt-1 text-xs text-muted">{say('Ilustração do exemplo publicado. Não preenche a calculadora.')}</p>
    {Number.isFinite(units) && units > 0 ? <div className="mt-4"><SyringeArt units={units} capacity={syringeFor(units)} label={`${say('Seringa marcada em')} ${n(units, 1)} ${say('unidades')}`} /></div> : null}
    <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
      {rows.map(([label, value]) => <div key={label}><dt className="text-[11px] text-muted">{label}</dt><dd className="font-mono">{value}</dd></div>)}
    </dl>
  </figure>;
}

type PhaseDraw = { draw: SyringeDraw | null; days: number | null };

function midpoint(tier: Tier): number | null {
  if (!tier.dose) return null;
  return (tier.dose.min.mcg + tier.dose.max.mcg) / 2;
}

function phaseDraw(tier: Tier, mcg: number | null, vialMg: number | null, waterMl: number | null): PhaseDraw {
  if (!GuideModel.injectable(tier.route) || mcg == null || !(mcg > 0) || !vialMg || !waterMl) {
    return { draw: null, days: null };
  }
  const draw = GuideModel.draw(vialMg, waterMl, mcg);
  if (!draw) return { draw: null, days: null };
  const perDay = GuideModel.perDay(tier.frequency);
  return { draw, days: perDay ? Math.floor(draw.perVial / perDay) : null };
}

function markLabel(marks: number): string {
  return marks.toFixed(marks < 10 ? 1 : 0).replace('.', ',');
}

function oralRoute(route: string): boolean {
  return /oral/iu.test(route);
}

function formatDose(mcg: number, unit: 'mcg' | 'mg'): string {
  if (!(mcg > 0)) return '';
  if (unit === 'mg') return `${n(mcg / 1000)} mg`;
  return `${n(mcg, mcg < 10 ? 1 : 0)} mcg`;
}

/** Integer masses stay ungrouped, so 1000 mg is not read as 1 mg. */
function massLabel(mass: number): string {
  const rounded = Number(mass.toFixed(2));
  const text = Number.isInteger(rounded) ? String(rounded) : n(rounded);
  return `${text} mg`;
}

/** The overview sentence, when it names the same cadence the tier already parsed. */
function spokenFrequency(frequency: string, phrase: string): string {
  const spoken = phrase.trim();
  if (!spoken) return frequency;
  const left = GuideModel.perDay(frequency);
  const right = GuideModel.perDay(spoken);
  if (left == null || right == null || Math.abs(left - right) > 1e-9) return frequency;
  return spoken;
}

function readDose(text: string, unit: 'mcg' | 'mg'): number {
  const parsed = DoseParser.dose(text.trim());
  if (parsed) return parsed.mcg;
  const plain = Number(text.trim().replace(',', '.'));
  if (!Number.isFinite(plain) || !(plain > 0)) return Number.NaN;
  return unit === 'mg' ? plain * 1000 : plain;
}

/**
 * Each published phase at this widget's own vial, water and dose.
 * Changing them here does not touch the dosing step. An oral phase is never drawn.
 */
export function DoseMatrix({
  tiers, vialMg, vialOptions = [], phrase = '',
}: {
  tiers: Tier[];
  vialMg: number | null;
  vialOptions?: number[];
  /** Overview frequency. Used when it is the same cadence as the selected stage. */
  phrase?: string;
}) {
  const say = useUiSay();
  const { phase, setPhase } = usePhase();
  const prep = usePreparation();
  const tiersRef = useRef(tiers);
  tiersRef.current = tiers;
  const listed = vialOptions.filter((mass) => mass > 0);
  const seededVial = prep && prep.vialMg > 0 ? prep.vialMg : (vialMg && vialMg > 0 ? vialMg : (listed[0] ?? 0));
  const openingWater = prep && GuideModel.waterChoices.some((ml) => Math.abs(ml - prep.waterMl) < 1e-9)
    ? prep.waterMl
    : GuideModel.defaultWaterMl;
  const openingDose = prep && prep.doseMcg > 0 ? prep.doseMcg : 0;
  const openingUnit: 'mcg' | 'mg' = openingDose >= 1000 && openingDose % 1000 === 0 ? 'mg' : 'mcg';
  const [vial, setVial] = useState(seededVial);
  const [customVial, setCustomVial] = useState(listed.length > 0 && !listed.includes(seededVial));
  const [water, setWater] = useState(openingWater);
  const [dose, setDose] = useState(openingDose);
  const [unit, setUnit] = useState<'mcg' | 'mg'>(openingUnit);
  const [doseText, setDoseText] = useState(formatDose(openingDose, openingUnit));
  useEffect(() => {
    const list = tiersRef.current;
    if (phase < 0 || phase >= list.length) return;
    const tier = list[phase];
    if (!tier || !GuideModel.injectable(tier.route)) return;
    const mcg = midpoint(tier);
    if (!mcg) return;
    const nextUnit: 'mcg' | 'mg' = mcg >= 1000 && mcg % 1000 === 0 ? 'mg' : 'mcg';
    setDose(mcg);
    setUnit(nextUnit);
    setDoseText(formatDose(mcg, nextUnit));
  }, [phase]);
  if (!tiers.length) return null;
  const selected = Math.min(phase, tiers.length - 1);
  const doseFor = (tier: Tier, index: number) => (
    index === selected && GuideModel.injectable(tier.route) && dose > 0
      ? dose
      : midpoint(tier)
  );
  const rows = tiers.map((tier, index) => ({ tier, ...phaseDraw(tier, doseFor(tier, index), vial, water) }));
  const current = rows[selected];
  if (!current) return null;
  const computed = rows.some((row) => row.draw !== null);
  const wantsVolume = rows.some((row) => GuideModel.injectable(row.tier.route));
  const publishedWaterLive = prep?.publishedWaterMl != null
    && GuideModel.waterChoices.some((ml) => Math.abs(ml - prep.publishedWaterMl!) < 1e-9);
  const samePrep = prep != null
    && prep.publishedVialMg != null
    && publishedWaterLive
    && vial === prep.publishedVialMg
    && prep.publishedWaterMl != null
    && Math.abs(water - prep.publishedWaterMl) < 1e-9;
  const applyDose = (mcg: number, text?: string) => {
    if (!(mcg > 0)) return;
    setDose(mcg);
    setDoseText(text ?? formatDose(mcg, unit));
  };
  const pick = (index: number, tier: Tier) => {
    setPhase(index);
    const mcg = midpoint(tier);
    if (mcg && GuideModel.injectable(tier.route)) applyDose(mcg);
  };
  const display = unit === 'mg' ? dose / 1000 : dose;
  const step = display > 0 ? GuideModel.doseStep(display) : 1;
  const stepMcg = unit === 'mg' ? step * 1000 : step;
  const injectable = GuideModel.injectable(current.tier.route);
  const draw = current.draw;
  const fits = draw != null && draw.ml <= 1;
  const figureMcg = doseFor(current.tier, selected);
  const easiest = injectable && draw && !fits && vial && figureMcg
    ? GuideModel.easiestWaterMl(vial, figureMcg)
    : null;
  const showCustom = customVial || listed.length === 0 || !listed.includes(vial);
  return <div data-testid="dose-matrix">
    <div className="grid items-start gap-4 lg:grid-cols-2">
    <div className="space-y-3">
    <div role="group" aria-label={say('Frasco desta faixa')} className="flex flex-wrap gap-1.5">
      {listed.map((mass) => (
        <button key={mass} type="button" aria-pressed={!showCustom && vial === mass} className="min-h-9 rounded-lg border border-border px-2.5 text-sm font-semibold tabular-nums aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground" onClick={() => { setCustomVial(false); setVial(mass); }}>
          {massLabel(mass)}
        </button>
      ))}
      {listed.length > 0 ? <button type="button" aria-pressed={showCustom} className="min-h-9 rounded-lg border border-border px-2.5 text-sm font-semibold aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground" onClick={() => setCustomVial(true)}>{say('Outra')}</button> : null}
    </div>
    {showCustom ? (
      <label className="block text-[11px] text-muted">
        {say('Massa livre (mg)')}
        <input type="number" min={0} step="0.5" className="mt-1 block h-9 w-full rounded-lg border border-border bg-card px-2 text-sm text-foreground" value={vial || ''} onChange={(event) => { const mass = Number(event.target.value); if (mass > 0) setVial(mass); }} />
      </label>
    ) : null}
    <MatrixWater vial={vial} dose={dose} water={water} onPick={setWater} />
    <div className="flex flex-wrap items-end gap-2">
      <div className="flex overflow-hidden rounded-lg border border-border" role="group" aria-label={say('Unidade desta faixa')}>
        {(['mcg', 'mg'] as const).map((option) => (
          <button key={option} type="button" aria-pressed={unit === option} className={`min-h-10 px-3 text-sm font-semibold ${unit === option ? 'bg-primary text-primary-foreground' : ''}`} onClick={() => { setUnit(option); setDoseText(formatDose(dose, option)); }}>
            {option}
          </button>
        ))}
      </div>
      <button type="button" className="min-h-10 min-w-10 rounded-xl border border-border px-3 text-lg" aria-label={say('Diminuir dose desta faixa')} onClick={() => applyDose(Math.max(stepMcg, dose - stepMcg))}>−</button>
        <label htmlFor="faixa-dose" className="min-w-32 flex-1 text-xs text-muted">
        {say('Dose desta faixa')}
        <input
          id="faixa-dose"
          className="mt-1 block min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground"
          value={doseText}
          onChange={(event) => {
            const text = event.target.value;
            setDoseText(text);
            const mcg = readDose(text, unit);
            if (mcg > 0) setDose(mcg);
          }}
        />
      </label>
      <button type="button" className="min-h-10 min-w-10 rounded-xl border border-border px-3 text-lg" aria-label={say('Aumentar dose desta faixa')} onClick={() => applyDose(dose > 0 ? dose + stepMcg : stepMcg)}>+</button>
      <span className="pb-2 text-xs text-muted">{`${say('passo de')} ${n(step)} ${unit}`}</span>
    </div>
    <p className="text-xs text-muted">{say('O frasco, a água e a dose daqui valem só para esta faixa.')}</p>
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={say('Fase para a matriz de volume')}>
      {rows.map(({ tier }, index) => <button type="button" role="radio" key={tier.key} aria-checked={index === selected} onClick={() => pick(index, tier)}
        className="min-h-8 rounded-lg border border-border px-2.5 text-xs font-medium text-muted aria-checked:border-accent aria-checked:bg-accent/10 aria-checked:text-foreground">
        {tier.label}{tier.doseText ? <span className="ml-1 font-mono">{tier.doseText}</span> : null}{tier.community ? <span className="ml-1.5 text-[10px] text-info">{say('comunidade')}</span> : null}
      </button>)}
    </div>
    </div>
      <div>
        <p className="text-xs text-muted">{current.tier.label} · {say('quantidade citada')}</p>
        {injectable && fits && draw ? (
          <p className="mt-1 text-base leading-7">
            {say('Puxe até a marca')}
            {' '}
            <b className="font-mono text-3xl font-semibold tabular-nums">{markLabel(draw.marks)}</b>
            {` ${say('numa seringa de 1 mL.')}`}
          </p>
        ) : (
          <p className="mt-1 font-mono text-3xl font-semibold">{current.tier.doseText || '—'}</p>
        )}
        <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-3">
          {current.tier.frequency ? <div><dt className="text-[11px] text-muted">{say('Frequência')}</dt><dd>{spokenFrequency(current.tier.frequency, phrase)}</dd></div> : null}
          {current.tier.route ? <div><dt className="text-[11px] text-muted">{say('Via')}</dt><dd>{current.tier.route}</dd></div> : null}
          {current.tier.duration ? <div><dt className="text-[11px] text-muted">{say('Duração')}</dt><dd>{current.tier.duration}</dd></div> : null}
          {injectable && fits && draw ? <div><dt className="text-[11px] text-muted">{say('Volume')}</dt><dd className="font-mono">{`${n(draw.ml, 3)} mL`}</dd></div> : null}
          {injectable && fits && draw ? <div><dt className="text-[11px] text-muted">{say('Mistura')}</dt><dd className="font-mono">{`${n(draw.mgPerMl)} mg/mL`}</dd></div> : null}
          {injectable && fits && draw ? <div><dt className="text-[11px] text-muted">{say('Doses')}</dt><dd className="font-mono">{draw.perVial}</dd></div> : null}
        </dl>
        {injectable && fits && draw ? (
          <div className="mt-4">
            <SyringeArt units={draw.marks} capacity={100} label={`${say('Seringa de 1 mL marcada em')} ${markLabel(draw.marks)}`} />
          </div>
        ) : null}
        {injectable && draw && !fits ? (
          <div className="mt-4">
            <SyringeArt units={100} capacity={100} label={`${say('Não cabe numa seringa de 1 mL')}${current.tier.doseText ? `: ${current.tier.doseText}` : ''}`} />
            <p className="mt-3 text-sm leading-relaxed text-warning">
              {easiest == null
                ? say('Nenhum volume deixa esta dose legível numa seringa de 1 mL.')
                : `${say('Não cabe numa seringa de 1 mL.')} ${say('A água mais fácil é')} ${n(easiest)} mL.`}
            </p>
          </div>
        ) : null}
        {!injectable && oralRoute(current.tier.route) ? (
          <p className="mt-3 text-sm leading-relaxed">{say('Esta quantidade é da via oral e não entra na seringa.')}</p>
        ) : null}
      </div>
    </div>
      {computed ? <div className="mt-4"><ul className="grid gap-2 md:hidden" aria-label={say('Volume por fase')}>{rows.map((row, index) => {
        const cells = matrixCells(row.draw, row.days);
        return <li key={row.tier.key}>
          <button type="button" onClick={() => pick(index, row.tier)} aria-pressed={index === selected} className="grid w-full grid-cols-4 gap-2 rounded-lg border border-border p-2 text-left text-sm aria-pressed:border-accent/50 aria-pressed:bg-accent/5">
            <span className="col-span-4 font-medium">{row.tier.label}</span>
            {([[say("Marcas"), cells.marks], [say("Volume"), cells.volume], [say("Doses"), cells.doses], [say("Dura"), cells.mobileLasts]] as const).map(([name, value]) => <span key={name}><span className="block text-[11px] text-muted">{name}</span><span className="font-mono">{value === 'não cabe' ? say('não cabe') : value}</span></span>)}
          </button>
        </li>;
      })}</ul>
      <table className="hidden w-full text-left text-sm md:table">
        <caption className="mb-2 text-left text-[11px] text-muted">{say('Com')} {massLabel(vial ?? 0)} {say('em')} {n(water ?? 0)} mL{samePrep ? say(', como no preparo descrito.') : '.'}</caption>
        <thead><tr className="text-muted"><th scope="col" className="py-2 pr-3 font-medium">{say('Fase')}</th><th scope="col" className="py-2 pr-3 font-medium">{say('Marcas')}</th><th scope="col" className="py-2 pr-3 font-medium">{say('Volume')}</th><th scope="col" className="py-2 pr-3 font-medium">{say('Doses/frasco')}</th><th scope="col" className="py-2 font-medium">{say('Frasco dura')}</th></tr></thead>
        <tbody>{rows.map((row, index) => {
          const cells = matrixCells(row.draw, row.days);
          return <tr key={row.tier.key} className={`border-t border-border ${index === selected ? 'bg-accent/5' : ''}`}>
            <th scope="row" className="py-2 pr-3 font-medium">{row.tier.label}</th>
            <td className="py-2 pr-3 font-mono">{cells.marks === 'não cabe' ? say('não cabe') : cells.marks}</td>
            <td className="py-2 pr-3 font-mono">{cells.volume === 'não cabe' ? say('não cabe') : cells.volume}</td>
            <td className="py-2 pr-3 font-mono">{cells.doses === 'não cabe' ? say('não cabe') : cells.doses}</td>
            <td className="py-2 font-mono">{cells.lasts === 'não cabe' ? say('não cabe') : cells.lasts.endsWith(' dias') ? `${cells.lasts.replace(/ dias$/u, '')} ${say('dias')}` : cells.lasts}</td>
          </tr>;
        })}</tbody>
      </table></div> : wantsVolume ? <p className="text-xs text-muted">{say('O registro não traz frasco e diluente suficientes para converter as faixas em volume.')}</p> : null}
  </div>;
}

function MatrixWater({
  vial, dose, water, onPick,
}: {
  vial: number | null;
  dose: number;
  water: number;
  onPick: (ml: number) => void;
}) {
  const say = useUiSay();
  if (!vial) return null;
  const reads = dose > 0 ? GuideModel.waterReads(vial, dose) : [];
  const easiest = reads[0]?.waterMl ?? null;
  return (
    <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={say('Volume de diluente desta faixa')}>
      {GuideModel.waterChoices.map((ml) => {
        const row = reads.find((item) => Math.abs(item.waterMl - ml) < 1e-9);
        const on = Math.abs(ml - water) < 1e-9;
        const easy = easiest != null && Math.abs(ml - easiest) < 1e-9;
        const standard = Math.abs(ml - GuideModel.defaultWaterMl) < 1e-9;
        let tag = '';
        if (easy && standard) tag = say('padrão · + fácil');
        else if (easy) tag = say('+ fácil');
        else if (standard) tag = say('padrão');
        const known = dose > 0;
        const overflow = known && !row;
        const tight = known && !!row && GuideModel.hardToRead(row.draw.marks);
        const awkward = overflow || tight;
        const face = on && !awkward
          ? 'border-primary bg-primary text-primary-foreground'
          : on
            ? 'border-warning bg-warning/10 text-warning'
            : awkward
              ? 'border-border text-warning'
              : 'border-border';
        return (
          <button key={ml} type="button" aria-pressed={on} onClick={() => onPick(ml)} className={`min-h-9 rounded-lg border px-1.5 py-1 text-center text-xs font-semibold tabular-nums ${face}`}>
            {tag ? <span className="block text-[10px] uppercase tracking-wide">{tag}</span> : null}
            {`${n(ml)} mL`}
            <span className="block font-normal">{row ? `${n(row.draw.mgPerMl)} mg/mL` : say('não cabe')}</span>
          </button>
        );
      })}
    </div>
  );
}

function matrixCells(draw: PhaseDraw['draw'], days: number | null) {
  if (!draw) return { marks: '—', volume: '—', doses: '—', lasts: '—', mobileLasts: '—' };
  if (draw.ml > 1 || draw.perVial <= 0) {
    return {
      marks: 'não cabe', volume: 'não cabe', doses: 'não cabe', lasts: 'não cabe', mobileLasts: 'não cabe',
    };
  }
  const doses = String(draw.perVial);
  const lasts = days === null ? '—' : `${days} dias`;
  const mobileLasts = days === null ? '—' : `${days} d`;
  return {
    marks: markLabel(draw.marks),
    volume: `${n(draw.ml, 3)} mL`,
    doses,
    lasts,
    mobileLasts,
  };
}

/** Published ranges on one log axis: phases, objectives and the cited ceiling. */
export function DoseSpectrum({ tiers, objectives, ceiling }: { tiers: Tier[]; objectives: Objective[]; ceiling: string }) {
  const say = useUiSay();
  const { phase } = usePhase();
  const top = DoseParser.range(GuideModel.pt(ceiling).replace(/,.*$/u, ''));
  const bars = [
    ...tiers.flatMap((tier, index) => tier.dose ? [{ key: tier.key, label: tier.label, range: tier.dose, kind: 'phase' as const, index }] : []),
    ...objectives.flatMap((item, index) => item.dose ? [{ key: `o-${index}`, label: item.objective, range: item.dose, kind: 'objective' as const, index }] : []),
  ];
  if (bars.length < 2) return null;
  const values = bars.flatMap((bar) => [bar.range.min.mcg, bar.range.max.mcg]).concat(top ? [top.max.mcg] : []);
  const low = Math.log10(Math.min(...values) * 0.7);
  const high = Math.log10(Math.max(...values) * 1.3);
  const x = (mcg: number) => ((Math.log10(mcg) - low) / (high - low)) * 100;
  return <figure data-testid="dose-spectrum">
    <figcaption className="text-sm font-semibold">{say('Espectro das quantidades citadas')}</figcaption>
    <p className="mt-1 text-xs text-muted">{say('Eixo logarítmico. Cada barra vai do menor ao maior valor publicado.')}</p>
    <ul className="mt-4 space-y-2.5">
      {bars.map((bar) => {
        const left = x(bar.range.min.mcg);
        const width = Math.max(1.5, x(bar.range.max.mcg) - left);
        const on = bar.kind === 'phase' && bar.index === phase;
        return <li key={bar.key} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3 text-xs">
          <span className={`truncate ${on ? 'font-semibold text-foreground' : 'text-muted'}`} title={bar.label}>{bar.label}</span>
          <span className="relative h-6 rounded-full bg-border/50">
            <span className={`absolute top-1 h-4 rounded-full ${bar.kind === 'phase' ? 'bg-accent' : 'bg-info'} ${on ? 'ring-2 ring-foreground' : 'opacity-80'}`} style={{ left: `${left}%`, width: `${width}%` }} />
            <span className="sr-only">{bar.range.raw}</span>
          </span>
        </li>;
      })}
    </ul>
    {top ? <p className="mt-3 text-xs text-muted">{say('Maior valor citado no registro:')} <strong className="font-mono text-warning">{DoseParser.format(top.max.mcg)}</strong></p> : null}
    <div className="mt-2 flex justify-between pl-[calc(9rem+0.75rem)] font-mono text-[10px] text-subtle" aria-hidden>
      <span>{DoseParser.format(10 ** low)}</span><span>{DoseParser.format(10 ** high)}</span>
    </div>
  </figure>;
}
