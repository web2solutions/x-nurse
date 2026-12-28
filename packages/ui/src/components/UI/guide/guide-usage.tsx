'use client';

import { useState } from 'react';
import { DoseParser } from '../../../dose-parser';
import { usePhase } from './guide-sync';
import { useUiSay } from '../../../ui-locale';

type Fact = { label: string; value: string };
type Stage = { title: string; dose: string; text: string; frequency: string; route: string };
type Goal = { objective: string; doseText: string; frequency: string };

const routeLabel = /^(via|route)$/iu;
const frequencyLabel = /^(frequ[eê]ncia|frequency)$/iu;

function scaleOf(doses: string[]): { low: number; high: number; min: number; max: number } | null {
  const values = doses.flatMap((dose) => {
    const range = DoseParser.range(dose);
    return range ? [range.min.mcg, range.max.mcg] : [];
  });
  if (!values.length) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const low = Math.log10(min * 0.7);
  const high = Math.log10(max * 1.3);
  return high > low ? { low, high, min, max } : null;
}

/** Width only when the published dose parses. A point stays a short mark, not an invented range. */
function mark(dose: string, scale: { low: number; high: number; min: number; max: number } | null): { left: number; width: number } | null {
  if (!scale) return null;
  const range = DoseParser.range(dose);
  if (!range) return null;
  const at = (mcg: number) => ((Math.log10(mcg) - scale.low) / (scale.high - scale.low)) * 100;
  const left = at(range.min.mcg);
  return { left, width: Math.max(4, at(range.max.mcg) - left) };
}

function Track({ dose, scale, tone }: {
  dose: string; scale: { low: number; high: number; min: number; max: number } | null; tone: string;
}) {
  const bar = mark(dose, scale);
  return (
    <span className="block">
      <span className="relative block h-2 rounded-full bg-border/50" aria-hidden>
        {bar ? (
          <span
            className={`absolute top-0 h-2 rounded-full ${tone}`}
            style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
          />
        ) : null}
      </span>
      {scale && scale.min !== scale.max ? (
        <span className="mt-0.5 flex justify-between font-mono text-[10px] text-subtle" aria-hidden>
          <span>{DoseParser.format(scale.min)}</span>
          <span>{DoseParser.format(scale.max)}</span>
        </span>
      ) : null}
    </span>
  );
}

/** Press a published stage or objective. The bar uses only a dose the parser read. */
export function UsageBoard({
  cards, notes, stages, objectives, phaseAt,
}: {
  cards: Fact[];
  notes: string[];
  stages: Stage[];
  objectives: Goal[];
  /** Matrix index of each stage, so the pressed step and the syringe stay on the same dose. */
  phaseAt?: number[];
}) {
  const say = useUiSay();
  const { phase, setPhase } = usePhase();
  const [goal, setGoal] = useState<number | null>(null);
  const at = (index: number) => {
    const mapped = phaseAt?.[index];
    return mapped !== undefined && mapped >= 0 ? mapped : index;
  };
  if (!cards.length && !notes.length && !stages.length && !objectives.length) return null;
  const stage = stages.findIndex((_, index) => at(index) === phase);
  const current = stage >= 0 ? stages[stage] ?? null : null;
  const route = current?.route || cards.find((card) => routeLabel.test(card.label))?.value || '';
  const frequency = current?.frequency
    || cards.find((card) => frequencyLabel.test(card.label))?.value
    || '';
  const meta = [route, frequency].filter(Boolean).join(' · ');
  const facts = cards.filter((card) => !routeLabel.test(card.label) && !frequencyLabel.test(card.label));
  const scale = scaleOf([
    ...stages.map((step) => step.dose),
    ...objectives.map((row) => row.doseText),
  ]);
  return (
    <div data-testid="usage-board">
      {stages.length ? (
        <div role="group" aria-label={say('Ajustes descritos')} className="grid gap-2 sm:grid-cols-3">
          {stages.map((step, index) => (
            <button
              key={`${step.title}-${step.dose}-${index}`}
              type="button"
              aria-pressed={at(index) === phase}
              onClick={() => setPhase(at(index))}
              className="rounded-lg border border-border px-3 py-2 text-left transition hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent/10"
            >
              <span className="block text-[11px] font-semibold uppercase text-muted">{step.title}</span>
              <span className="mt-1 block font-mono text-sm font-semibold">{step.dose}</span>
              <span className="mt-2 block"><Track dose={step.dose} scale={scale} tone="bg-accent" /></span>
            </button>
          ))}
        </div>
      ) : null}
      {current ? (
        <div className="mt-3">
          {current.dose ? <p className="font-mono text-2xl font-semibold">{current.dose}</p> : null}
          {meta ? <p className="text-sm text-muted">{meta}</p> : null}
          {current.text ? <p className="mt-1 text-sm">{current.text}</p> : null}
        </div>
      ) : meta ? <p className="text-sm text-muted">{meta}</p> : null}
      {objectives.length ? (
        <div role="group" aria-label={say('Contextos de pesquisa')} className="mt-4 space-y-1.5">
          {objectives.map((row, index) => {
            const on = goal === index;
            return (
              <button
                key={row.objective}
                type="button"
                aria-pressed={on}
                onClick={() => setGoal(on ? null : index)}
                className="grid w-full grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-1 py-1 text-left hover:bg-accent/5"
              >
                <span className={on ? 'text-sm font-semibold' : 'text-sm text-muted'}>{row.objective}</span>
                <Track dose={row.doseText} scale={scale} tone={on ? 'bg-info ring-2 ring-foreground' : 'bg-info/80'} />
                <span className="font-mono text-xs">{row.doseText}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      {facts.length ? (
        <dl className="mt-3 divide-y divide-border border-y border-border text-sm">
          {facts.map((fact) => (
            <div key={fact.label} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-3 py-1.5">
              <dt className="text-[11px] uppercase text-muted">{fact.label}</dt>
              <dd className="font-mono">{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {notes.map((note) => <p key={note} className="mt-1 text-sm text-muted">{note}</p>)}
    </div>
  );
}
