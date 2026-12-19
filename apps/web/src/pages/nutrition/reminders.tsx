import {
  useEffect, useRef, useState, type FormEvent,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { mealSlots, waterIntervals, type RemindersView } from '@x-nurse/contracts';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Field,
} from '@x-nurse/ui';
import { Choice } from '../../choice';
import { TimeField } from '../../fields';
import { api } from '../../api';
import { useToken } from '../training-hooks';
import { genericFailure, mealNames, routineCopy } from './copy';

const anchor = 'refeicoes-e-agua';

const everyText = (minutes: number): string => {
  const rest = minutes % 60;
  const hours = `${Math.floor(minutes / 60)} h`;
  return rest === 0 ? hours : `${hours} ${rest}`;
};

/** What the screen checks before sending, so the message names the field. */
function problemOf({ meals, water }: RemindersView): string | null {
  if (meals.enabled && mealSlots.every((slot) => meals.times[slot] === null)) {
    return 'Escolha o horário de pelo menos uma refeição.';
  }
  return water.start >= water.end || water.start === ''
    ? 'O fim da água precisa ser depois do início, no mesmo dia.'
    : null;
}

function RemindersForm({ saved }: { saved: RemindersView }) {
  const token = useToken();
  const client = useQueryClient();
  const [draft, setDraft] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { meals, water } = draft;
  const changed = (next: RemindersView) => {
    setNotice(null);
    setDraft(next);
  };
  const setMeals = (patch: Partial<RemindersView['meals']>) => (
    changed({ ...draft, meals: { ...meals, ...patch } })
  );
  const setWater = (patch: Partial<RemindersView['water']>) => (
    changed({ ...draft, water: { ...water, ...patch } })
  );
  const save = (event: FormEvent) => {
    event.preventDefault();
    const reason = problemOf(draft);
    setProblem(reason);
    setNotice(null);
    if (reason !== null) return;
    setBusy(true);
    api.saveNutritionReminders(token, draft).then((stored) => {
      client.setQueryData(['nutrition-reminders', token], stored);
      setNotice(stored.meals.enabled || stored.water.enabled ? 'Lembretes salvos.' : 'Lembretes desligados.');
    }, () => setProblem(genericFailure)).finally(() => setBusy(false));
  };
  return (
    <form onSubmit={save} className="space-y-6" noValidate>
      <fieldset className="space-y-3">
        <legend className="sr-only">Refeições</legend>
        <label className="flex w-fit cursor-pointer items-center gap-3 text-sm font-medium">
          <input type="checkbox" className="size-4 accent-primary" data-testid="reminders-meals" checked={meals.enabled} onChange={(event) => setMeals({ enabled: event.target.checked })} />
          Lembrar das refeições
        </label>
        {meals.enabled ? (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {mealSlots.map((slot) => (
                <Field key={slot} label={mealNames[slot]}>
                  {(id) => (
                    <TimeField id={id} data-testid={`reminder-${slot}`} value={meals.times[slot] ?? ''} onChange={(event) => setMeals({ times: { ...meals.times, [slot]: event.target.value === '' ? null : event.target.value } })} />
                  )}
                </Field>
              ))}
            </div>
            <p className="text-xs text-muted">{`Sem horário, sem aviso. ${routineCopy.mealRule}`}</p>
          </>
        ) : null}
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="sr-only">Água</legend>
        <label className="flex w-fit cursor-pointer items-center gap-3 text-sm font-medium">
          <input type="checkbox" className="size-4 accent-primary" data-testid="reminders-water" checked={water.enabled} onChange={(event) => setWater({ enabled: event.target.checked })} />
          Lembrar da água
        </label>
        {water.enabled ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Das">
              {(id) => <TimeField id={id} required data-testid="reminder-water-start" value={water.start} onChange={(event) => setWater({ start: event.target.value })} />}
            </Field>
            <Field label="Até">
              {(id) => <TimeField id={id} required data-testid="reminder-water-end" value={water.end} onChange={(event) => setWater({ end: event.target.value })} />}
            </Field>
            <Field label="A cada">
              {(id) => (
                <Choice id={id} data-testid="reminder-water-every" value={water.everyMinutes} onChange={(event) => setWater({ everyMinutes: Number(event.target.value) as typeof water.everyMinutes })}>
                  {waterIntervals.map((every) => (
                    <option key={every} value={every}>{everyText(every)}</option>
                  ))}
                </Choice>
              )}
            </Field>
          </div>
        ) : null}
      </fieldset>
      {problem === null ? null : <p role="alert" className="text-sm text-danger">{problem}</p>}
      {notice === null ? null : <p role="status" data-testid="reminders-notice" className="text-sm text-success">{notice}</p>}
      <Button type="submit" disabled={busy} data-testid="reminders-save">{busy ? 'Salvando…' : 'Salvar lembretes'}</Button>
    </form>
  );
}

/** Meal and water reminders, off until the member turns them on (014/FR-061). */
export function NutritionRemindersCard({ settled }: {
  /** True once the cards above are on the page, so the anchor lands where the card stays. */
  settled: boolean;
}) {
  const token = useToken();
  const place = useRef<HTMLDivElement>(null);
  const query = useQuery({
    queryKey: ['nutrition-reminders', token],
    queryFn: () => api.nutritionReminders(token),
  });
  const ready = query.data !== undefined;
  useEffect(() => {
    // The router does not follow an anchor.
    if (ready && settled && window.location.hash === `#${anchor}`) {
      place.current?.scrollIntoView({ block: 'start' });
    }
  }, [ready, settled]);
  return (
    <div ref={place} id={anchor} className="scroll-mt-20">
      <Card>
        <CardHeader>
          <CardTitle>Refeições e água</CardTitle>
          <p className="text-sm text-muted">{routineCopy.reminders}</p>
        </CardHeader>
        <CardContent>
          {query.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
              <p>Não foi possível ler os lembretes.</p>
              <Button size="sm" variant="outline" onClick={() => { query.refetch().catch(() => undefined); }}>Tentar de novo</Button>
            </div>
          ) : null}
          {query.isPending ? <p className="text-sm text-muted">Abrindo os lembretes…</p> : null}
          {ready ? <RemindersForm saved={query.data} /> : null}
        </CardContent>
      </Card>
    </div>
  );
}
