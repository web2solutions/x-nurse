import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Minus, Plus } from 'lucide-react';
import { mealSlots, type DietRecipeView, type MealSlot } from '@x-nurse/contracts';
import {
  Button, Card, ToastViewport, Toasts,
} from '@x-nurse/ui';
import { api } from '../../api';
import { formatNumber } from '../../format';
import { NutritionNav, useToken } from '../nutrition-hooks';
import {
  clock, dayText, gramsAt, shiftDay, slotNow,
} from './amounts';
import { mealNames, refusals } from './copy';
import { phaseText, portionText } from './diet-text';
import { Notice } from './notice';
import { restorable } from './plan-data';
import { portions } from './recipes';
import {
  undoLog, useNutritionDay, usePlan, useRun, type Run,
} from './use-nutrition';

const step = 0.5;
const mostPortions = 10;

/** One choice among a few, all visible, that works by mouse, touch, and arrow keys. */
function Chips<Value extends string>({
  legend, name, options, value, onChange,
}: {
  legend: string;
  name: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className="cursor-pointer" data-testid={`${name}-${option.value}`}>
            <input
              type="radio"
              className="peer sr-only"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span className="block rounded-lg border border-border bg-card px-3 py-2 text-sm peer-checked:border-primary peer-checked:bg-primary peer-checked:font-medium peer-checked:text-primary-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type Portion = { foodId: string; ownFoodId: null; grams: number };

/** Puts the portion in the plan, and says first which foods it takes the place of. */
function PlanRecipe({
  today, slot, foods, run, busy, onDone, onFailure,
}: {
  today: string;
  slot: MealSlot;
  foods: Portion[];
  run: Run;
  busy: boolean;
  onDone: () => void;
  onFailure: (text: string | null) => void;
}) {
  const [localDay, setLocalDay] = useState(today);
  const plan = usePlan(localDay);
  const day = plan.data?.days.find((one) => one.localDay === localDay);
  const meal = day?.meals.find(({ mealSlot }) => mealSlot === slot);
  const closed = meal !== undefined && meal.outcome !== null;
  const days = Array.from({ length: 7 }, (_, index) => shiftDay(today, index));
  const when = localDay === today ? 'hoje' : dayText(localDay, { weekday: 'short', day: 'numeric' });
  return (
    <div className="space-y-4 border-t border-border pt-4">
      <Chips
        legend="Dia"
        name="recipe-plan-day"
        value={localDay}
        onChange={setLocalDay}
        options={days.map((value) => ({
          value, label: value === today ? 'Hoje' : dayText(value, { weekday: 'short', day: 'numeric' }),
        }))}
      />
      {plan.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>Não foi possível abrir o plano deste dia.</p>
          <Button size="sm" variant="outline" onClick={() => { plan.refetch().catch(() => undefined); }}>Tentar de novo</Button>
        </div>
      ) : null}
      {closed ? <p role="status" className="text-sm text-muted">{refusals['meal-closed']}</p> : null}
      {meal === undefined || closed ? null : (
        <p role="status" className="text-sm" data-testid="recipe-plan-replaces">
          {`${mealNames[slot]} já tem ${meal.items.map(({ foodName }) => foodName).join(', ')}. A receita entra no lugar.`}
        </p>
      )}
      <Button
        data-testid="recipe-plan-save"
        disabled={busy || day === undefined || closed}
        onClick={() => {
          run(async (token) => {
            await api.savePlannedMeal(token, { localDay, mealSlot: slot, items: foods });
            const before = restorable(meal);
            return {
              text: `${mealNames[slot]} no plano`,
              undo: before === null ? null : (bearer) => (
                api.savePlannedMeal(bearer, { localDay, mealSlot: slot, items: before })
              ),
            };
          }).then((reason) => {
            onFailure(reason);
            if (reason === null) {
              onDone();
            }
          }).catch(() => undefined);
        }}
      >
        {`Pôr em ${mealNames[slot]}, ${when}`}
      </Button>
    </div>
  );
}

/** The size, the meal, and the two actions that finish here: eat, and plan (029/FR-032). */
function RecipeActions({
  recipe, size, onSize, run, busy, onFailure,
}: {
  recipe: DietRecipeView;
  size: number;
  onSize: (size: number) => void;
  run: Run;
  busy: boolean;
  onFailure: (text: string | null) => void;
}) {
  const open = useNutritionDay(undefined);
  const [slot, setSlot] = useState<MealSlot>(slotNow);
  const [planning, setPlanning] = useState(false);
  const day = open.data;
  const gone = recipe.items.filter(({ retired }) => retired).map(({ foodName }) => foodName);
  const foods = recipe.items.map((item): Portion => ({
    foodId: item.foodId, ownFoodId: null, grams: gramsAt(recipe, item.grams, size),
  }));
  const calories = recipe.calories === null ? null : recipe.calories * size;
  const eat = () => {
    run(async (token) => {
      const entries = await api.logMeal(token, {
        localDay: day!.localDay,
        mealSlot: slot,
        eatenAt: clock(),
        items: foods.map(({ grams, ...food }) => ({ ...food, quantity: grams, unit: 'g' as const })),
      });
      return { text: `${recipe.name} em ${mealNames[slot]}`, undo: undoLog(entries) };
    }).then(onFailure).catch(() => undefined);
  };
  return (
    <Card className="space-y-5 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Menos meia porção" disabled={size <= step} onClick={() => onSize(size - step)}><Minus /></Button>
          <p className="min-w-28 text-center font-semibold tabular-nums" data-testid="recipe-portions" aria-live="polite">{portions(size)}</p>
          <Button variant="outline" size="icon" aria-label="Mais meia porção" disabled={size >= mostPortions} onClick={() => onSize(size + step)}><Plus /></Button>
        </div>
        {calories === null ? null : (
          <p className="text-2xl font-semibold tabular-nums">{`${formatNumber(calories, 0)} kcal`}</p>
        )}
        {calories === null || day === undefined ? null : (
          <p className="text-sm text-muted" data-testid="recipe-day-after">
            {`Hoje fica com ${formatNumber(day.consumed.calories + calories, 0)}${
              day.target === null ? '' : ` de ${formatNumber(day.target.calories, 0)}`} kcal`}
          </p>
        )}
      </div>
      <Chips
        legend="Refeição"
        name="recipe-slot"
        value={slot}
        onChange={setSlot}
        options={mealSlots.map((value) => ({ value, label: mealNames[value] }))}
      />
      {gone.length === 0 ? null : (
        <p className="text-sm" data-testid="recipe-gone">
          {`Saiu do catálogo: ${gone.join(', ')}. Por isso esta receita não pode ser registrada nem planejada.`}
        </p>
      )}
      {open.isError && day === undefined ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>Não foi possível abrir o seu dia.</p>
          <Button size="sm" variant="outline" onClick={() => { open.refetch().catch(() => undefined); }}>Tentar de novo</Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button data-testid="recipe-eat" disabled={busy || day === undefined || gone.length > 0} onClick={eat}>Comi isto</Button>
        <Button
          variant="outline"
          data-testid="recipe-plan-open"
          aria-expanded={planning}
          disabled={day === undefined || gone.length > 0}
          onClick={() => setPlanning(!planning)}
        >
          Pôr no plano
        </Button>
      </div>
      {planning && day !== undefined ? (
        <PlanRecipe
          today={day.today}
          slot={slot}
          foods={foods}
          run={run}
          busy={busy}
          onDone={() => setPlanning(false)}
          onFailure={onFailure}
        />
      ) : null}
    </Card>
  );
}

/** One catalog recipe: eaten or planned here, or copied into the account (020/FR-010). */
export function NutritionCatalogRecipePage() {
  const token = useToken();
  const { id = '' } = useParams();
  const toasts = useMemo(() => new Toasts(), []);
  const { run, busy } = useRun(toasts);
  const query = useQuery({
    queryKey: ['nutrition-diet-recipe', token, id],
    queryFn: () => api.nutritionDietRecipe(token, id),
  });
  const recipe = query.data;
  const [size, setSize] = useState(1);
  const [copied, setCopied] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  return (
    <div className="space-y-6 pb-20">
      <NutritionNav />
      {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
      {recipe === undefined && query.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>Não foi possível abrir a receita.</p>
          <Button size="sm" variant="outline" onClick={() => { query.refetch().catch(() => undefined); }}>Tentar de novo</Button>
        </div>
      ) : null}
      {recipe === undefined && !query.isError ? <p role="status" className="text-sm text-muted">Abrindo a receita…</p> : null}
      {recipe === undefined ? null : (
        <>
          <h1 className="text-2xl font-semibold tracking-tight" data-testid="catalog-recipe-title">{recipe.name}</h1>
          <p className="text-sm" data-testid="catalog-recipe-macros">{portionText(recipe)} por porção · rende {recipe.yieldPortions}</p>
          {phaseText(recipe.phase) === null ? null : (
            <p className="text-sm" data-testid="catalog-recipe-phase">{phaseText(recipe.phase)}</p>
          )}
          <RecipeActions
            recipe={recipe}
            size={size}
            onSize={setSize}
            run={run}
            busy={busy}
            onFailure={setFailure}
          />
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Ingredientes</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="catalog-recipe-items">
              {recipe.items.map((item) => (
                <li key={item.foodId}>
                  {`${item.foodName} · ${formatNumber(item.grams, 0)} g na receita · ${formatNumber(gramsAt(recipe, item.grams, size), 0)} g no seu prato`}
                  {item.retired ? ' · saiu do catálogo' : ''}
                </li>
              ))}
            </ul>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Preparo</h2>
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {recipe.steps.map((text) => <li key={text}>{text}</li>)}
            </ol>
          </section>
          <Button
            variant="outline"
            data-testid="catalog-recipe-copy"
            disabled={busy}
            onClick={() => {
              run(async (bearer) => {
                const saved = await api.copyDietRecipe(bearer, recipe.id);
                setCopied(true);
                return {
                  text: 'Receita copiada',
                  undo: async (key) => {
                    await api.deleteSavedMeal(key, saved.id);
                    setCopied(false);
                  },
                };
              }).then(setFailure).catch(() => undefined);
            }}
          >
            Copiar para as minhas receitas
          </Button>
          {copied ? (
            <p className="text-sm" data-testid="catalog-recipe-copied">
              A cópia está em Alimentos, na aba Receitas, e pode ser editada.
            </p>
          ) : null}
        </>
      )}
      <Notice of="recipe" />
      <ToastViewport toasts={toasts} />
    </div>
  );
}
