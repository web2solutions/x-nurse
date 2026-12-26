import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Minus, Plus } from 'lucide-react';
import type { NutritionDayView } from '@x-nurse/contracts';
import {
  Button, Card, Input, cn,
} from '@x-nurse/ui';
import { api } from '../../api';
import { formatKg, formatNumber, formatNutrient } from '../../format';
import { nutrientName } from '../../nutrients';
import { dayReference, dayText } from './amounts';
import { weightSources } from './copy';
import { useFoodShelf, type Run } from './use-nutrition';

type Act = { run: Run; busy: boolean; onFailure: (text: string | null) => void };

function Block({
  title, aside, children, testId,
}: {
  title: string; aside?: ReactNode; children: ReactNode; testId?: string;
}) {
  return (
    <Card className="p-4" data-testid={testId}>
      <section aria-label={title}>
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">{title}</h2>
          {aside}
        </div>
        {children}
      </section>
    </Card>
  );
}

/** The seven days around the open one. A day with no entry is a gap, never a zero. */
function Week({ day, onOpen }: { day: NutritionDayView; onOpen: (day: string) => void }) {
  const top = Math.max(1, ...day.week.flatMap((one) => (
    [one.calories ?? 0, one.targetCalories ?? 0]
  )));
  const logged = day.week.flatMap((one) => (one.calories === null ? [] : [one.calories]));
  const mean = logged.reduce((total, value) => total + value, 0) / logged.length;
  return (
    <Block
      title="Semana"
      aside={logged.length === 0 ? null : (
        <span className="text-xs text-muted">{`média ${formatNumber(mean, 0)} kcal em ${logged.length} ${logged.length === 1 ? 'dia' : 'dias'}`}</span>
      )}
    >
      <ol className="grid grid-cols-7 gap-1">
        {day.week.map((one) => {
          const open = one.localDay === day.localDay;
          const future = one.localDay > day.today;
          const spoken = one.calories === null ? 'sem registro' : `${formatNumber(one.calories, 0)} kcal${
            one.targetCalories === null ? '' : ` de ${formatNumber(one.targetCalories, 0)}`}`;
          return (
            <li key={one.localDay}>
              <button
                type="button"
                disabled={future}
                aria-current={open ? 'date' : undefined}
                aria-label={`${dayText(one.localDay, { weekday: 'long', day: 'numeric', month: 'long' })}: ${future ? 'ainda não chegou' : spoken}`}
                title={future ? undefined : spoken}
                data-testid={`week-${one.localDay}`}
                onClick={() => onOpen(one.localDay)}
                className={cn(
                  'flex w-full flex-col items-center gap-1 rounded-lg py-1.5 text-xs transition-colors enabled:hover:bg-elevated disabled:opacity-40',
                  open && 'bg-elevated font-semibold text-foreground',
                  !open && 'text-muted',
                )}
              >
                <span className="relative flex h-16 w-5 items-end">
                  {one.calories === null ? (
                    <span className="w-full border-b-2 border-dotted border-input" />
                  ) : (
                    <span className={cn('w-full rounded-t', open ? 'bg-primary-text' : 'bg-primary/60')} style={{ height: `${Math.max(3, (one.calories / top) * 100)}%` }} />
                  )}
                  {one.targetCalories === null ? null : (
                    <span className="absolute -inset-x-1 border-t-2 border-foreground/70" style={{ bottom: `${(one.targetCalories / top) * 100}%` }} />
                  )}
                </span>
                <span>{dayText(one.localDay, { weekday: 'narrow' })}</span>
                <span className="tabular-nums">{Number(one.localDay.slice(8))}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {day.week.some((one) => one.targetCalories !== null) ? (
        <p className="mt-2 flex items-center gap-2 text-xs text-muted">
          <span className="w-4 border-t-2 border-foreground/70" aria-hidden />
          meta do dia
        </p>
      ) : null}
    </Block>
  );
}

const litres = (millilitres: number) => `${formatNumber(millilitres, 0)} ml`;

function Water({ day, act }: { day: NutritionDayView; act: Act }) {
  const { totalMl, goalMl, lastId } = day.water;
  const [goal, setGoal] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const write = (action: Parameters<Run>[0], done?: () => void) => {
    act.run(action).then((reason) => {
      act.onFailure(reason);
      if (reason === null) {
        done?.();
      }
    }).catch(() => undefined);
  };
  const drink = (millilitres: number, done?: () => void) => write(
    async (token) => {
      await api.addWater(token, { localDay: day.localDay, millilitres });
      const { water } = await api.nutritionDay(token, day.localDay);
      return {
        text: `${litres(millilitres)} de água`,
        undo: water.lastId === null || water.lastId === lastId
          ? null : (bearer) => api.removeWater(bearer, water.lastId!),
      };
    },
    done,
  );
  /** The last record goes out, and its amount is what the total lost. */
  const spill = (id: string) => write(async (token) => {
    await api.removeWater(token, id);
    const { water } = await api.nutritionDay(token, day.localDay);
    const millilitres = totalMl - water.totalMl;
    return {
      text: 'Último registro de água removido',
      undo: millilitres < 1 || millilitres > 5000
        ? null : (bearer) => api.addWater(bearer, { localDay: day.localDay, millilitres }),
    };
  });
  const level = goalMl === null ? 0 : Math.min(1, totalMl / goalMl);
  return (
    <Block
      title="Água"
      testId="water"
      aside={(
        <button type="button" data-testid="water-goal-open" className="-my-2 py-2 text-xs font-medium text-primary-text underline-offset-2 hover:underline" onClick={() => setGoal(goal === null ? String(goalMl ?? '') : null)}>
          {goalMl === null ? 'Definir meta' : 'Mudar meta'}
        </button>
      )}
    >
      <div className="flex items-center gap-4">
        {goalMl === null ? null : (
          <svg viewBox="0 0 40 56" className="h-14 w-10 shrink-0" aria-hidden>
            <clipPath id="water-glass"><path d="M4 3h32l-4 50H8z" /></clipPath>
            <rect x="0" y={53 - 48 * level} width="40" height="50" className="fill-accent/70 transition-all motion-reduce:transition-none" clipPath="url(#water-glass)" />
            <path d="M4 3h32l-4 50H8z" className="fill-none stroke-muted" strokeWidth="2" strokeLinejoin="round" />
          </svg>
        )}
        <p data-testid="water-total" aria-live="polite" className="whitespace-nowrap">
          <span className="text-xl font-semibold tabular-nums">{litres(totalMl)}</span>
          {goalMl === null ? null : <span className="text-sm text-muted">{` de ${litres(goalMl)}`}</span>}
        </p>
        {lastId === null ? null : (
          <Button variant="ghost" size="icon" className="ml-auto" disabled={act.busy} aria-label="Remover o último registro de água" data-testid="water-undo" onClick={() => spill(lastId)}><Minus /></Button>
        )}
      </div>
      {goal === null ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {[200, 300, 500].map((size) => (
            <Button key={size} variant="secondary" className="px-3" disabled={act.busy} data-testid={`water-add-${size}`} onClick={() => drink(size)}>{`+ ${size} ml`}</Button>
          ))}
          <form
            className="flex w-full gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              drink(Number(amount), () => setAmount(''));
            }}
          >
            <Input type="number" inputMode="numeric" min="1" max="5000" step="1" required className="h-10 text-sm" aria-label="Outra quantidade de água, em ml" placeholder="Outra, em ml" value={amount} onChange={(event) => setAmount(event.target.value)} />
            <Button type="submit" variant="secondary" size="icon" className="size-10" aria-label="Adicionar água" disabled={act.busy || amount === ''}><Plus /></Button>
          </form>
        </div>
      ) : (
        <form
          className="mt-3 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            write((token) => api.setWaterGoal(token, goal.trim() === '' ? null : Number(goal)).then(() => ({
              text: 'Meta de água salva', undo: (bearer) => api.setWaterGoal(bearer, goalMl),
            })), () => setGoal(null));
          }}
        >
          <label className="block text-xs text-muted" htmlFor="water-goal">Sua meta por dia, em ml. Deixe vazio para não usar meta.</label>
          <div className="flex gap-2">
            <Input id="water-goal" type="number" inputMode="numeric" min="250" max="10000" step="1" className="h-9" data-testid="water-goal" value={goal} onChange={(event) => setGoal(event.target.value)} />
            <Button type="submit" size="sm" className="h-9" disabled={act.busy} data-testid="water-goal-save">Salvar</Button>
          </div>
        </form>
      )}
      <Link to="/alertas#refeicoes-e-agua" data-testid="reminders-link" className="mt-1 block py-2 text-xs font-medium text-primary-text underline-offset-2 hover:underline">Lembretes de água e de refeição</Link>
    </Block>
  );
}

function Weight({ day }: { day: NutritionDayView }) {
  const { weight } = day;
  return (
    <Block title="Peso" aside={<Link to="/progresso" className="-my-2 py-2 text-xs font-medium text-primary-text underline-offset-2 hover:underline">Registrar peso</Link>}>
      {weight === null ? <p className="text-sm text-muted">Sem peso até este dia. Ele entra no cálculo da meta.</p> : (
        <p data-testid="nutrition-weight">
          <span className="text-2xl font-semibold tabular-nums">{formatKg(weight.weightKg)}</span>
          <span className="block text-xs text-muted">
            {`${weight.localDay === day.localDay ? 'neste dia' : dayReference(weight.localDay, day.localDay)}, em ${weightSources[weight.source]}`}
          </span>
        </p>
      )}
    </Block>
  );
}

const first = ['fiber', 'sodium', 'potassium', 'calcium', 'iron', 'magnesium', 'vitaminC', 'vitaminD'];

/** Each total says how many of the foods had the value, so a low number is not misread. */
function Micros({ day }: { day: NutritionDayView }) {
  const [all, setAll] = useState(false);
  const amounts: Readonly<Record<string, number>> = useFoodShelf().data?.reference.amounts ?? {};
  const lines = day.nutrients.filter((line) => line.unit !== 'kcal' && !['protein', 'carbohydrate', 'fat'].includes(line.key));
  const main = first.flatMap((key) => lines.filter((line) => line.key === key));
  const shown = all ? [...main, ...lines.filter((line) => !first.includes(line.key))] : main;
  return (
    <Block title="Vitaminas e minerais">
      {lines.length === 0 ? <p className="text-sm text-muted">Aparecem quando você registrar o primeiro alimento.</p> : (
        <>
          <ul className="space-y-1.5 text-sm" data-testid="nutrition-micros">
            {shown.map((line) => (
              <li key={line.key} className="flex items-baseline justify-between gap-2">
                <span>{nutrientName(line.key)}</span>
                <span className="text-right">
                  <span className="tabular-nums">{`${formatNutrient(line.total)} ${line.unit}`}</span>
                  {amounts[line.key] === undefined ? null : (
                    <span className="block text-xs text-muted" data-testid={`micro-share-${line.key}`}>{`${formatNumber((line.total / amounts[line.key]!) * 100, 0)}% da referência do dia`}</span>
                  )}
                  {line.known === line.foods ? null : (
                    <span className="block text-xs text-muted">{`dado de ${line.known} em ${line.foods} alimentos`}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {lines.length === main.length ? null : (
            <Button variant="link" size="sm" className="mt-2 px-0" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Mostrar menos' : 'Ver todos, com aminoácidos'}</Button>
          )}
        </>
      )}
    </Block>
  );
}

/** What goes beside the plate: the week, water, weight, and micronutrients. */
export function Rail({ day, act, onOpen }: {
  day: NutritionDayView; act: Act; onOpen: (day: string) => void;
}) {
  return (
    <aside aria-label="Resumo" className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-1">
      <Week day={day} onOpen={onOpen} />
      <Water day={day} act={act} />
      <Weight day={day} />
      <Micros day={day} />
    </aside>
  );
}
