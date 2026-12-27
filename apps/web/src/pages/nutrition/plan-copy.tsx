import { useState } from 'react';
import type { PlanView } from '@x-nurse/contracts';
import { Button, Dialog } from '@x-nurse/ui';
import { formatNumber } from '../../format';
import { dayText, shiftDay } from './amounts';
import {
  isOpenDay, mealCount, nextWeekPairs, type CopyPair, type PlanDay,
} from './plan-data';
import { copyDays } from './plan-write';
import { usePlan, type Run } from './use-nutrition';
import { say } from '../../say';

const named = (day: string) => dayText(day, { weekday: 'long', day: 'numeric', month: 'numeric' });

const planned = (day: PlanDay | undefined) => (day !== undefined && day.meals.length > 0);

/** The days a copy can land on: what is open in this week and in the next one. */
function Destinations({
  source, days, chosen, onChange,
}: {
  source: string;
  days: readonly PlanDay[];
  chosen: ReadonlySet<string>;
  onChange: (next: ReadonlySet<string>) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">{say('Para quais dias')}</legend>
      <ul className="mt-2 grid gap-1 sm:grid-cols-2">
        {days.filter(({ localDay }) => localDay !== source).map((day) => (
          <li key={day.localDay}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 text-sm hover:bg-elevated">
              <input
                type="checkbox"
                className="tick size-5 shrink-0"
                data-testid={`plan-copy-to-${day.localDay}`}
                checked={chosen.has(day.localDay)}
                // One request copies at most seven days.
                disabled={!chosen.has(day.localDay) && chosen.size >= 7}
                onChange={(event) => onChange(new Set(event.target.checked
                  ? [...chosen, day.localDay]
                  : [...chosen].filter((one) => one !== day.localDay)))}
              />
              <span className="py-1">
                <span className="block">{named(day.localDay)}</span>
                {planned(day) ? <span className="block text-xs text-muted">{`tem ${mealCount(day.meals.length)}`}</span> : null}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

/** Copies a day to others, or the whole week to the next one (014/AC-041.2). */
export function PlanCopy({
  view, source, run, busy, onClose,
}: {
  view: PlanView;
  /** The day to copy; null copies the week. */
  source: PlanDay | null;
  run: Run;
  busy: boolean;
  onClose: () => void;
}) {
  const next = usePlan(shiftDay(view.days[0]!.localDay, 7));
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [failure, setFailure] = useState<string | null>(null);
  // While the next week loads, the query may still hold the one on the screen.
  const after = next.isPlaceholderData ? undefined : next.data;
  const days = [...view.days, ...(after?.days ?? [])]
    .filter(({ localDay }) => isOpenDay(localDay, view.today));
  const pairs: CopyPair[] = source === null
    ? nextWeekPairs(view.days, view.today)
    : [...chosen].map((toDay) => ({ fromDay: source.localDay, toDay }));
  const replaced = pairs.map(({ toDay }) => days.find(({ localDay }) => localDay === toDay))
    .filter(planned).map((day) => named(day!.localDay));
  const count = pairs.length === 1 ? say('1 dia') : `${pairs.length} dias`;
  return (
    <Dialog
      open
      onClose={onClose}
      title={source === null ? say('Repetir na próxima semana') : `${say('Copiar ')}${named(source.localDay)}`}
      description={source === null
        ? say('Cada dia planejado vai para o mesmo dia da semana seguinte, com as mesmas refeições e gramas.')
        : `${mealCount(source.meals.length)}, ${formatNumber(source.planned.calories, 0)}${say(' kcal. As mesmas refeições e gramas.')}`}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          run((token) => copyDays(token, pairs, `${say('Plano copiado para ')}${count}`))
            .then((reason) => {
              setFailure(reason);
              if (reason === null) {
                onClose();
              }
            }).catch(() => undefined);
        }}
      >
        {source === null ? (
          <ul className="space-y-1 text-sm">
            {pairs.map(({ toDay }) => <li key={toDay}>{named(toDay)}</li>)}
          </ul>
        ) : (
          <Destinations
            source={source.localDay}
            days={days}
            chosen={chosen}
            onChange={setChosen}
          />
        )}
        {next.isError ? <p role="alert" className="text-sm text-danger">{say('Não foi possível abrir a próxima semana. Feche e tente de novo.')}</p> : null}
        {replaced.length === 0 ? null : (
          <p role="status" data-testid="plan-copy-replaces" className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
            {`${say('Substitui o que está planejado em ')}${replaced.join(', ')}.`}
          </p>
        )}
        {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
        <Button type="submit" data-testid="plan-copy-confirm" disabled={busy || pairs.length === 0 || after === undefined}>
          {pairs.length === 0 ? say('Copiar') : `${say('Copiar para ')}${count}`}
        </Button>
      </form>
    </Dialog>
  );
}
