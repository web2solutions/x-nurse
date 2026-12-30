import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { mealSlots, type DietRecipeView, type MealSlot } from '@x-nurse/contracts';
import {
  Button, ToastViewport, Toasts, activeNow, cn,
} from '@x-nurse/ui';
import { FoodDrawing } from '@x-nurse/ui/dish';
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
import { DishStage } from './dish-stage';
import { mealOfRecipe } from './meal-data';
import { MealProfile } from './meal-profile';
import { Notice } from './notice';
import { partOf, Shell } from './shell';
import { AvoidedNotice } from './picker';
import { PlanPortion } from './plan-portion';
import { portions } from './recipes';
import { SizeSlider } from './size-slider';
import {
  undoLog, useNutritionDay, useRun, type Run,
} from './use-nutrition';
import { say } from '../../say';

const step = 0.5;
const mostPortions = 10;

/** Logs the dish at the size shown, from the strip or from any step (029/FR-032). */
function useEatRecipe(
  recipe: DietRecipeView,
  size: number,
  slot: MealSlot,
  run: Run,
  onFailure: (text: string | null) => void,
) {
  const day = useNutritionDay(undefined).data;
  const foods = recipe.items.map((item) => ({
    foodId: item.foodId, ownFoodId: null, grams: gramsAt(recipe, item.grams, size),
  }));
  const { dish } = dishName(recipe.name);
  const eat = () => {
    run(async (token) => {
      const entries = await api.logMeal(token, {
        localDay: day!.localDay,
        mealSlot: slot,
        eatenAt: clock(),
        items: foods.map(({ grams, ...food }) => ({ ...food, quantity: grams, unit: 'g' as const })),
      });
      return { text: `${dish} ${say('em')} ${mealNames[slot]}`, undo: undoLog(entries) };
    }).then(onFailure).catch(() => undefined);
  };
  return { eat, foods, ready: day !== undefined && !recipe.items.some(({ retired }) => retired) };
}

/** One step at a time, with its duration; the dish can be eaten from any of them. */
function RecipeSteps({
  recipe, size, slot, run, busy, onFailure,
}: {
  recipe: DietRecipeView;
  size: number;
  slot: MealSlot;
  run: Run;
  busy: boolean;
  onFailure: (text: string | null) => void;
}) {
  const [at, setAt] = useState(0);
  const { eat, ready } = useEatRecipe(recipe, size, slot, run, onFailure);
  const now = recipe.steps[at];
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">{say('Preparo')}</h2>
      {now === undefined ? (
        <p className="text-sm text-muted">{say('Esta receita não tem passo.')}</p>
      ) : (
        <div className="space-y-5 rounded-3xl border border-border bg-card p-5 sm:p-8" data-testid="recipe-step">
          <div className="flex items-center gap-3">
            <p className="shrink-0 text-sm text-muted">{`${say('Passo')} ${at + 1} ${say('de')} ${recipe.steps.length}`}</p>
            <span className="flex flex-1 gap-1" aria-hidden>
              {recipe.steps.map(({ text }, index) => (
                <span key={text} className={cn('h-1.5 flex-1 rounded-full', index <= at ? 'bg-primary' : 'bg-elevated')} />
              ))}
            </span>
          </div>
          <div className="flex gap-5" aria-live="polite">
            <span aria-hidden className="text-5xl font-bold leading-none text-primary-text tabular-nums sm:text-7xl">{at + 1}</span>
            <div className="space-y-2">
              <p className="max-w-prose text-lg leading-relaxed sm:text-xl">{now.text}</p>
              {now.minutes === null ? null : (
                <p className="text-sm text-muted">{`${formatNumber(now.minutes, 0)} min`}</p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" data-testid="recipe-step-prev" disabled={at === 0} onClick={() => setAt(at - 1)}>{say('Anterior')}</Button>
            <Button variant={at === recipe.steps.length - 1 ? 'outline' : 'default'} data-testid="recipe-step-next" disabled={at >= recipe.steps.length - 1} onClick={() => setAt(at + 1)}>{say('Próximo')}</Button>
            <Button variant={at === recipe.steps.length - 1 ? 'default' : 'outline'} className="ml-auto" data-testid="recipe-step-eat" disabled={busy || !ready} onClick={eat}>{say('Comi isto')}</Button>
          </div>
        </div>
      )}
    </section>
  );
}

/** The dish, its size, and what it does to the day; then eat it, or plan it (029/FR-032). */
function RecipeHero({
  recipe, run, busy, size, onSize, slot, onSlot, chosen, onChoose, onFailure,
}: {
  recipe: DietRecipeView;
  slot: MealSlot;
  onSlot: (slot: MealSlot) => void;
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
  const { eat, foods, ready } = useEatRecipe(recipe, size, slot, run, onFailure);
  const [planning, setPlanning] = useState(false);
  const day = open.data;
  const gone = recipe.items.filter(({ retired }) => retired).map(({ foodName }) => foodName);
  const calories = recipe.calories === null ? null : recipe.calories * size;
  const target = day?.target ?? null;
  const { dish, variant } = dishName(recipe.name);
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
          <SizeSlider
            size={size}
            least={step}
            most={mostPortions}
            step={step}
            text={portions(size)}
            stepName={say('meia porção')}
            testId="recipe-size"
            onSize={onSize}
          />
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
                {say('kcal em ')}
                <span className="font-semibold text-foreground" data-testid="recipe-portions" aria-live="polite">{portions(size)}</span>
              </span>
            </p>
            {calories === null || day === undefined ? null : (
              <p className="mt-1 text-sm text-muted" data-testid="recipe-day-after">
                {`${say('Se comer, hoje vai a ')}${formatNumber(day.consumed.calories + calories, 0)}${target === null ? '' : ` ${say('de')} ${formatNumber(target.calories, 0)}`} kcal`}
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
            legend={say('Refeição')}
            name="recipe-slot"
            value={slot}
            onChange={onSlot}
            options={mealSlots.map((value) => ({ value, label: mealNames[value] }))}
          />
          <AvoidedNotice
            foods={recipe.items.map(({ foodId, foodName }) => ({
              foodId, ownFoodId: null, name: foodName,
            }))}
          />
          {gone.length === 0 ? null : (
            <p className="rounded-xl border border-warning/50 p-3 text-sm" data-testid="recipe-gone">
              {`${say('Saiu do catálogo: ')}${gone.join(', ')}${say('. Por isso esta receita não pode ser registrada nem planejada.')}`}
            </p>
          )}
          {open.isError && day === undefined ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
              <p>{say('Não foi possível abrir o seu dia.')}</p>
              <Button size="sm" variant="outline" onClick={() => { open.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Button className="h-12 text-base" data-testid="recipe-eat" disabled={busy || !ready} onClick={eat}>{say('Comi isto')}</Button>
            <Button
              variant="outline"
              className="h-12 text-base"
              data-testid="recipe-plan-open"
              aria-expanded={planning}
              disabled={day === undefined || gone.length > 0}
              onClick={() => setPlanning(!planning)}
            >
              {say('Pôr no plano')}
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
  const toasts = useMemo(() => new Toasts(activeNow), []);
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
  const [params, setParams] = useSearchParams();
  const [slot, setSlot] = useState<MealSlot>(slotNow);
  const recipeParts = ['alimentos', 'nutricao', 'preparo'] as const;
  const part = partOf(params.get('parte'), recipeParts, 'alimentos');
  const copy = (source: DietRecipeView) => {
    run(async (bearer) => {
      const saved = await api.copyDietRecipe(bearer, source.id);
      setCopied(true);
      return {
        text: say('Receita copiada'),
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
          <p>{say('Não foi possível abrir a receita.')}</p>
          <Button size="sm" variant="outline" onClick={() => { query.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
        </div>
      ) : null}
      {recipe === undefined && !query.isError ? <p role="status" className="text-sm text-muted">{say('Abrindo a receita…')}</p> : null}
      {recipe === undefined ? null : (
        <Shell
          label={say('Receita')}
          tabs={[
            { id: 'alimentos', label: say('Alimentos') },
            { id: 'nutricao', label: say('Nutrição') },
            { id: 'preparo', label: say('Preparo') },
          ]}
          value={part}
          onChange={(next) => setParams(next === 'alimentos' ? {} : { parte: next }, { replace: true })}
          strip={(
            <RecipeHero
              recipe={recipe}
              size={size}
              onSize={setSize}
              slot={slot}
              onSlot={setSlot}
              chosen={chosen}
              onChoose={setChosen}
              run={run}
              busy={busy}
              onFailure={setFailure}
            />
          )}
        >
          {part === 'alimentos' ? (
            <section className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-xl font-semibold">{say('No seu prato')}</h2>
                <p className="text-sm text-muted" data-testid="catalog-recipe-macros">{`${portionText(recipe)} ${say('por porção · a receita rende')} ${recipe.yieldPortions}`}</p>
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
                          {item.retired ? say('saiu do catálogo') : `${formatNumber(item.grams, 0)} ${say('g na receita toda')}`}
                        </p>
                      ) : null}
                    </div>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {part === 'nutricao' ? (
            <section className="rounded-3xl border border-border bg-card p-5 sm:p-8">
              <MealProfile meal={mealOfRecipe(recipe, size)} />
            </section>
          ) : null}
          {part === 'preparo' ? (
            <RecipeSteps
              recipe={recipe}
              size={size}
              slot={slot}
              run={run}
              busy={busy}
              onFailure={setFailure}
            />
          ) : null}
          <div className="flex flex-wrap items-center gap-4 border-t border-border pt-6">
            <Button variant="outline" data-testid="catalog-recipe-copy" disabled={busy} onClick={() => copy(recipe)}>
              {say('Copiar para as minhas receitas')}
            </Button>
            {copied ? (
              <p className="text-sm" data-testid="catalog-recipe-copied">
                {say('A cópia está em Cozinha, na parte Receitas, e pode ser editada.')}
              </p>
            ) : null}
          </div>
        </Shell>
      )}
      <Notice of={'recipe'} />
      <ToastViewport toasts={toasts} />
    </div>
  );
}
