import { useMemo, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Minus, Plus } from 'lucide-react';
import { mealSlots, type DietRecipeView, type MealSlot } from '@x-nurse/contracts';
import {
  Button, ToastViewport, Toasts, cn,
} from '@x-nurse/ui';
import { api } from '../../api';
import { formatNumber } from '../../format';
import { NutritionNav, useToken } from '../nutrition-hooks';
import {
  clock, gramsAt, slotNow,
} from './amounts';
import { Chips } from './chips';
import { mealNames } from './copy';
import {
  dietNames, occasionNames, phaseText, portionText,
} from './diet-text';
import { dishName } from './dish-data';
import { DayMacros } from './dish-numbers';
import { FoodDrawing } from './dish-plate';
import { DishStage } from './dish-stage';
import { mealOfRecipe } from './meal-data';
import { MealProfile } from './meal-profile';
import { Notice } from './notice';
import { AvoidedNotice } from './picker';
import { PlanPortion } from './plan-portion';
import { portions } from './recipes';
import {
  undoLog, useNutritionDay, useRun, type Run,
} from './use-nutrition';

const step = 0.5;
const mostPortions = 10;

/** The dish, its size, and what it does to the day; then eat it, or plan it (029/FR-032). */
function RecipeHero({
  recipe, run, busy, size, onSize, chosen, onChoose, onFailure,
}: {
  recipe: DietRecipeView;
  run: Run;
  busy: boolean;
  size: number;
  onSize: (size: number) => void;
  /** The food that is up on the plate. */
  chosen: string | null;
  onChoose: (foodName: string | null) => void;
  onFailure: (text: string | null) => void;
}) {
  const open = useNutritionDay(undefined);
  const [slot, setSlot] = useState<MealSlot>(slotNow);
  const [planning, setPlanning] = useState(false);
  const day = open.data;
  const gone = recipe.items.filter(({ retired }) => retired).map(({ foodName }) => foodName);
  const foods = recipe.items.map((item) => ({
    foodId: item.foodId, ownFoodId: null, grams: gramsAt(recipe, item.grams, size),
  }));
  const calories = recipe.calories === null ? null : recipe.calories * size;
  const target = day?.target ?? null;
  const { dish, variant } = dishName(recipe.name);
  const eat = () => {
    run(async (token) => {
      const entries = await api.logMeal(token, {
        localDay: day!.localDay,
        mealSlot: slot,
        eatenAt: clock(),
        items: foods.map(({ grams, ...food }) => ({ ...food, quantity: grams, unit: 'g' as const })),
      });
      return { text: `${dish} em ${mealNames[slot]}`, undo: undoLog(entries) };
    }).then(onFailure).catch(() => undefined);
  };
  return (
    <>
      <div className="grid items-center gap-x-8 gap-y-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-x-12">
        <div className="space-y-4">
          <DishStage
            className="mx-auto max-w-64 sm:max-w-md"
            chosen={chosen}
            onChoose={onChoose}
            foods={recipe.plate}
            portions={size}
            ring={target === null || calories === null ? undefined : {
              eaten: day!.consumed.calories / target.calories, adds: calories / target.calories,
            }}
          />
          <div className="mx-auto flex max-w-md items-center gap-3">
            <Button variant="outline" size="icon" aria-label="Menos meia porção" disabled={size <= step} onClick={() => onSize(size - step)}><Minus /></Button>
            <input
              type="range"
              aria-label="Tamanho do prato"
              aria-valuetext={portions(size)}
              className="size-slider h-11 min-w-0 flex-1 cursor-pointer"
              style={{ '--filled': `${((size - step) / (mostPortions - step)) * 100}%` } as CSSProperties}
              data-testid="recipe-size"
              min={step}
              max={mostPortions}
              step={step}
              value={size}
              onChange={(event) => onSize(Number(event.target.value))}
            />
            <Button variant="outline" size="icon" aria-label="Mais meia porção" disabled={size >= mostPortions} onClick={() => onSize(size + step)}><Plus /></Button>
          </div>
        </div>
        <div className="space-y-6">
          <div className="space-y-2">
            <p className="text-sm text-muted">
              {occasionNames[recipe.occasion]}
              {recipe.diets.map((slug) => (
                <span key={slug}>
                  {' · '}
                  <Link className="text-primary-text underline-offset-4 hover:underline" to={`/nutricao/dietas/${slug}`}>{dietNames[slug]}</Link>
                </span>
              ))}
            </p>
            <h1 className="text-3xl font-bold leading-tight tracking-tight text-balance sm:text-4xl" data-testid="catalog-recipe-title">
              {dish}
              {variant === null ? null : <span className="text-lg font-normal tracking-normal text-muted sm:text-xl">{`, ${variant}`}</span>}
            </h1>
            {phaseText(recipe.phase) === null ? null : (
              <p className="text-sm text-muted" data-testid="catalog-recipe-phase">{phaseText(recipe.phase)}</p>
            )}
          </div>
          <div>
            <p className="flex flex-wrap items-baseline gap-x-3">
              <span className="text-5xl font-bold tracking-tight tabular-nums">{calories === null ? '—' : formatNumber(calories, 0)}</span>
              <span className="text-lg text-muted">
                {'kcal em '}
                <span className="font-semibold text-foreground" data-testid="recipe-portions" aria-live="polite">{portions(size)}</span>
              </span>
            </p>
            {calories === null || day === undefined ? null : (
              <p className="mt-1 text-sm text-muted" data-testid="recipe-day-after">
                {`Se comer, hoje vai a ${formatNumber(day.consumed.calories + calories, 0)}${
                  target === null ? '' : ` de ${formatNumber(target.calories, 0)}`} kcal`}
              </p>
            )}
          </div>
          {day === undefined ? null : (
            <DayMacros
              dish={recipe}
              portions={size}
              consumed={day.consumed}
              target={target}
            />
          )}
          <Chips
            legend="Refeição"
            name="recipe-slot"
            value={slot}
            onChange={setSlot}
            options={mealSlots.map((value) => ({ value, label: mealNames[value] }))}
          />
          <AvoidedNotice
            foods={recipe.items.map(({ foodId, foodName }) => ({
              foodId, ownFoodId: null, name: foodName,
            }))}
          />
          {gone.length === 0 ? null : (
            <p className="rounded-xl border border-warning/50 p-3 text-sm" data-testid="recipe-gone">
              {`Saiu do catálogo: ${gone.join(', ')}. Por isso esta receita não pode ser registrada nem planejada.`}
            </p>
          )}
          {open.isError && day === undefined ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
              <p>Não foi possível abrir o seu dia.</p>
              <Button size="sm" variant="outline" onClick={() => { open.refetch().catch(() => undefined); }}>Tentar de novo</Button>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Button className="h-12 text-base" data-testid="recipe-eat" disabled={busy || day === undefined || gone.length > 0} onClick={eat}>Comi isto</Button>
            <Button
              variant="outline"
              className="h-12 text-base"
              data-testid="recipe-plan-open"
              aria-expanded={planning}
              disabled={day === undefined || gone.length > 0}
              onClick={() => setPlanning(!planning)}
            >
              Pôr no plano
            </Button>
          </div>
        </div>
      </div>
      {planning && day !== undefined ? (
        <PlanPortion
          plate={recipe.plate}
          today={day.today}
          slot={slot}
          foods={foods}
          dish={{ recipeId: recipe.id, savedMealId: null, scale: size }}
          run={run}
          busy={busy}
          onDone={() => setPlanning(false)}
          onFailure={onFailure}
        />
      ) : null}
    </>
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
  const [chosen, setChosen] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const copy = (source: DietRecipeView) => {
    run(async (bearer) => {
      const saved = await api.copyDietRecipe(bearer, source.id);
      setCopied(true);
      return {
        text: 'Receita copiada',
        undo: async (key) => {
          await api.deleteSavedMeal(key, saved.id);
          setCopied(false);
        },
      };
    }).then(setFailure).catch(() => undefined);
  };
  return (
    <div className="space-y-10 pb-20">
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
          <RecipeHero
            recipe={recipe}
            size={size}
            onSize={setSize}
            chosen={chosen}
            onChoose={setChosen}
            run={run}
            busy={busy}
            onFailure={setFailure}
          />
          <section className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-xl font-semibold">No seu prato</h2>
              <p className="text-sm text-muted" data-testid="catalog-recipe-macros">{`${portionText(recipe)} por porção · a receita rende ${recipe.yieldPortions}`}</p>
            </div>
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4" data-testid="catalog-recipe-items">
              {recipe.items.map((item, index) => (
                <li key={item.foodId}>
                  <button
                    type="button"
                    aria-pressed={chosen === item.foodName}
                    className={cn(
                      'flex size-full flex-col gap-3 rounded-2xl border bg-card p-4 text-left transition-colors hover:border-primary-text motion-reduce:transition-none sm:flex-row sm:items-center',
                      chosen === item.foodName ? 'border-primary-text bg-elevated' : 'border-border',
                    )}
                    onClick={() => setChosen(chosen === item.foodName ? null : item.foodName)}
                  >
                  <FoodDrawing
                    className="size-16 shrink-0"
                    food={recipe.plate[index] ?? { foodName: item.foodName, category: null }}
                  />
                  <div className="min-w-0">
                    <p className="text-xl font-semibold tabular-nums">{`${formatNumber(gramsAt(recipe, item.grams, size), 0)} g`}</p>
                    <p className="text-sm">{item.foodName}</p>
                    {item.retired || recipe.yieldPortions > 1 ? (
                      <p className="text-xs text-muted">
                        {item.retired ? 'saiu do catálogo' : `${formatNumber(item.grams, 0)} g na receita toda`}
                      </p>
                    ) : null}
                  </div>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-3xl border border-border bg-card p-5 sm:p-8">
            <MealProfile meal={mealOfRecipe(recipe, size)} />
          </section>
          <section className="space-y-4">
            <h2 className="text-xl font-semibold">Preparo</h2>
            <ol className="grid gap-x-8 gap-y-5 md:grid-cols-3">
              {recipe.steps.map(({ text, minutes }, index) => (
                <li key={text} className="flex gap-4 md:flex-col md:gap-2">
                  <span aria-hidden className="text-4xl font-bold leading-none text-primary-text tabular-nums">{index + 1}</span>
                  <div className="space-y-1">
                    <p className="leading-relaxed">{text}</p>
                    {minutes === null ? null : (
                      <p className="text-sm text-muted">{`${formatNumber(minutes, 0)} min`}</p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>
          <div className="flex flex-wrap items-center gap-4 border-t border-border pt-6">
            <Button variant="outline" data-testid="catalog-recipe-copy" disabled={busy} onClick={() => copy(recipe)}>
              Copiar para as minhas receitas
            </Button>
            {copied ? (
              <p className="text-sm" data-testid="catalog-recipe-copied">
                A cópia está em Alimentos, na aba Receitas, e pode ser editada.
              </p>
            ) : null}
          </div>
        </>
      )}
      <Notice of="recipe" />
      <ToastViewport toasts={toasts} />
    </div>
  );
}
