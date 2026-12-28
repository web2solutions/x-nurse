'use client';

import { useState } from 'react';
import { GuideModel, usePreparation } from '@x-nurse/ui/guide';
import { useSiteSay } from './site-locale-provider';
import { CalculationDiagram } from './UI/calculation-diagram';

const choice = 'min-h-9 rounded-lg border border-border px-2.5 text-sm font-semibold tabular-nums aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground';

/** Integer masses stay ungrouped, so 1000 mg is not read as 1 mg. */
function vialFace(mass: number): string {
  const whole = Math.round(mass);
  const text = Math.abs(mass - whole) < 1e-9 ? String(whole) : GuideModel.number(mass);
  return `${text} mg`;
}

/** Live vial and water for the guide. The dosing step follows; the range widget does not. */
export function HeroPrep({ vials }: { vials: number[] }) {
  const say = useSiteSay();

  const prep = usePreparation();
  const [free, setFree] = useState(false);
  if (!prep || !(prep.vialMg > 0)) return null;
  const listed = vials.filter((mass) => mass > 0);
  const showFree = free || listed.length === 0 || !listed.includes(prep.vialMg);
  const water = GuideModel.waterChoices.some((ml) => Math.abs(ml - prep.waterMl) < 1e-9)
    ? prep.waterMl
    : GuideModel.defaultWaterMl;
  const easiest = prep.doseMcg > 0 ? GuideModel.easiestWaterMl(prep.vialMg, prep.doseMcg) : null;
  const cited = prep.publishedWaterMl;
  const citedLive = cited != null && GuideModel.waterChoices.some(
    (ml) => Math.abs(ml - cited) < 1e-9,
  );
  const mixture = prep.vialMg / water;
  return (
    <div className="grid items-stretch gap-3 sm:grid-cols-2">
      <div className="min-w-0 space-y-3">
      <div role="group" aria-label={say('Massa do frasco')} className="flex flex-wrap gap-1.5">
        {listed.map((mass) => (
          <button key={mass} type="button" className={choice} aria-pressed={!showFree && prep.vialMg === mass} onClick={() => { setFree(false); prep.setVialMg(mass); }}>
            {vialFace(mass)}
          </button>
        ))}
        {listed.length > 0 ? <button type="button" className={choice} aria-pressed={showFree} onClick={() => setFree(true)}>{say('Outra')}</button> : null}
      </div>
      {showFree ? (
        <label className="block text-[11px] text-muted">
          {say('Massa livre (mg)')}
          <input
            type="number"
            min={0}
            step="0.5"
            className="mt-1 block h-9 w-full rounded-lg border border-border bg-card px-2 text-sm text-foreground"
            value={prep.vialMg}
            onChange={(event) => {
              const mass = Number(event.target.value);
              if (mass > 0) prep.setVialMg(mass);
            }}
          />
        </label>
      ) : null}
      <div role="group" aria-label={say('Volume de diluente')} className="grid grid-cols-3 gap-1.5">
        {GuideModel.waterChoices.map((ml) => {
          const on = Math.abs(ml - water) < 1e-9;
          const easy = easiest != null && Math.abs(ml - easiest) < 1e-9;
          const standard = Math.abs(ml - GuideModel.defaultWaterMl) < 1e-9;
          let tag = '';
          if (easy && standard) tag = say('padrão · + fácil');
          else if (easy) tag = say('+ fácil');
          else if (standard) tag = say('padrão');
          const perMl = prep.vialMg / ml;
          return (
            <button key={ml} type="button" className={`${choice} px-1.5 py-1 text-xs`} aria-pressed={on} onClick={() => prep.setWaterMl(ml)}>
              {tag ? <span className="block text-[10px] font-semibold uppercase tracking-wide">{tag}</span> : null}
              {`${GuideModel.number(ml)} mL`}
              <span className="block font-normal text-current/80">{`${GuideModel.number(perMl)} mg/mL`}</span>
            </button>
          );
        })}
      </div>
      {cited != null && !citedLive ? (
        <p className="text-xs text-muted">{`${say('O texto cita')} ${GuideModel.number(cited)} mL. ${say('A conta usa até 3 mL.')}`}</p>
      ) : null}
      </div>
      <CalculationDiagram flow="row" mass={prep.vialMg} water={water} concentration={mixture} />
    </div>
  );
}
