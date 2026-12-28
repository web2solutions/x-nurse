import {
  useEffect, useMemo, useRef, useState,
} from 'react';
import { Link, useParams } from 'react-router';
import {
  recipePageSize, type DietChoiceInput, type DietListView, type DietPageView,
  type RecipeSummaryView,
} from '@x-nurse/contracts';
import {
  Button, Card, ToastViewport, Toasts, cn,
} from '@x-nurse/ui';
import { DishPlate } from '@x-nurse/ui/dish';
import { api } from '../../api';
import { formatNumber } from '../../format';
import { NutritionNav, useToken } from '../nutrition-hooks';
import { RecipeCards } from './catalog-recipes';
import { macros } from './amounts';
import { Chips, ToggleChip } from './chips';
import { macroNames } from './copy';
import { DietQuiz } from './diet-quiz';
import {
  dietNames, menusInReview, occasionNames, weekdayNames, windowNote,
} from './diet-text';
import { dishName } from './dish-data';
import { ShareBar, ShareLegend } from './dish-numbers';
import { DishStage } from './dish-stage';
import { macrosOf, mealOfRecipe } from './meal-data';
import { DishFacts } from './meal-profile';
import { PlateGame } from './plate-game';
import { Notice } from './notice';
import { useRun, type Run } from './use-nutrition';
import { say, spoken } from '../../say';

/** On a training day, Hoje points at the active diet's pre and post recipes (020/FR-012). */
export function DietShortcut() {
  const token = useToken();
  const [view, setView] = useState<DietListView | null>(null);
  useEffect(() => {
    api.nutritionDiets(token).then(setView).catch(() => undefined);
  }, [token]);
  if (view === null || view.shortcut.length === 0) {
    return null;
  }
  return (
    <Card className="space-y-2 p-4" data-testid="diet-shortcut">
      <p className="font-medium">{say('Receitas da dieta ativa para o treino de hoje')}</p>
      <p className="text-sm text-muted">{say('Abra uma para ver, comer ou planejar.')}</p>
      <ul className="space-y-1 text-sm">
        {view.shortcut.map((recipe) => (
          <li key={recipe.id}>
            <Link className="underline" to={`/nutricao/receitas/${recipe.id}`}>{recipe.name}</Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The order in which the dishes of a menu are eaten. */
const menuOrder = ['breakfast', 'meal', 'snack', 'pre-training', 'post-training', 'dessert'];

/**
 * Saves the active diet, with the one it replaces as the way back (029/FR-005). Nothing is read
 * first: a member who leaves right after the tap keeps the choice.
 */
function chooseDiet(
  run: Run,
  before: DietChoiceInput | null,
  input: DietChoiceInput,
  load: () => void,
): Promise<string | null> {
  return run(async (token) => {
    await api.saveDietChoice(token, input);
    return {
      text: input.dietSlug === null ? say('Sem dieta ativa') : `${dietNames[input.dietSlug]}${say(' é a sua dieta ativa')}`,
      undo: before === null ? null : async (bearer) => {
        await api.saveDietChoice(bearer, before);
        load();
      },
    };
  });
}

/** Three dishes of a diet, side by side, so the diet is seen before it is read. */
function DishTrio({ dishes, className }: {
  dishes: readonly RecipeSummaryView[]; className?: string;
}) {
  const shown = ['breakfast', 'meal', 'snack']
    .flatMap((occasion) => dishes.find((dish) => dish.occasion === occasion) ?? []);
  return (
    <div className={cn('flex items-center justify-center', className)} aria-hidden>
      {shown.map((dish, index) => (
        <div
          key={dish.id}
          className={cn('relative w-[42%] shrink-0', index > 0 && '-ml-[13%]', index === 1 && 'z-10 scale-110')}
        >
          <DishPlate foods={dish.plate} />
        </div>
      ))}
    </div>
  );
}

const dayKinds = spoken({ training: 'Dia de treino', rest: 'Dia de descanso' } as const);

type DayKind = keyof typeof dayKinds;

const dayOf = (menus: DietPageView['menus'], kind: DayKind) => (
  menus.filter(({ dayKind }) => dayKind === kind)
    .sort((left, right) => menuOrder.indexOf(left.occasion) - menuOrder.indexOf(right.occasion))
);

/** The menu of one kind of day: each dish with what it supplies, and the sum of the day. */
function MenuDay({ kind, menus }: { kind: DayKind; menus: DietPageView['menus'] }) {
  const day = dayOf(menus, kind);
  if (day.length === 0) {
    return null;
  }
  const energy = day.reduce((total, { recipe }) => total + (recipe.calories ?? 0), 0);
  const whole = macrosOf(day.map(({ recipe }) => recipe));
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <h3 className="font-semibold">
          {dayKinds[kind]}
          <span className="font-normal text-muted tabular-nums">
            {` · ${formatNumber(energy, 0)}${say(' kcal no dia')}`}
            {macros.map((macro) => (whole[macro] === null ? '' : ` · ${macroNames[macro]} ${formatNumber(whole[macro], 0)} g`))}
          </span>
        </h3>
        <ShareBar dish={whole} className="h-2.5" />
      </div>
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
        {day.map((menu) => (
          <li key={menu.occasion}>
            <Link className="flex h-full gap-4 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary-text hover:bg-elevated motion-reduce:transition-none" to={`/nutricao/receitas/${menu.recipe.id}`}>
              <span className="flex w-2/5 max-w-36 shrink-0 flex-col gap-2">
                <span className="text-sm font-medium">
                  {occasionNames[menu.occasion]}
                  {menu.serveAt === null ? null : <span className="text-muted tabular-nums">{` ${menu.serveAt}`}</span>}
                </span>
                <DishPlate foods={menu.recipe.plate} className="my-auto" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                <span>
                  <span className="block font-semibold leading-snug">{dishName(menu.recipe.name).dish}</span>
                  {menu.recipe.calories === null ? null : <span className="text-lg font-bold tabular-nums">{`${formatNumber(menu.recipe.calories, 0)} kcal`}</span>}
                </span>
                <DishFacts meal={mealOfRecipe(menu.recipe)} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A day of the diet on one plate in 3D: the member goes from dish to dish (decision 0050). */
function DayPlate({ page }: { page: DietPageView }) {
  const [kind, setKind] = useState<DayKind>('training');
  const [occasion, setOccasion] = useState('meal');
  const [chosen, setChosen] = useState<string | null>(null);
  const day = dayOf(page.menus, kind);
  const menu = day.find((one) => one.occasion === occasion) ?? day[0];
  if (menu === undefined) {
    return <DishTrio className="mx-auto w-full max-w-xs sm:max-w-lg" dishes={page.recipes} />;
  }
  const { recipe } = menu;
  const food = recipe.plate.find(({ foodName }) => foodName === chosen);
  return (
    <div className="space-y-4" data-testid="diet-day-plate">
      <DishStage className="mx-auto max-w-72 sm:max-w-md" foods={recipe.plate} chosen={food?.foodName ?? null} onChoose={setChosen} />
      <div className="space-y-1 text-center" aria-live="polite">
        <Link className="text-lg font-semibold underline-offset-4 hover:underline" to={`/nutricao/receitas/${recipe.id}`}>{dishName(recipe.name).dish}</Link>
        <p className="text-sm text-muted tabular-nums">
          {food === undefined
            ? `${recipe.calories === null ? say('Energia não publicada') : `${formatNumber(recipe.calories, 0)} kcal`}${macros.map((macro) => (recipe[macro] === null ? '' : ` · ${macroNames[macro]} ${formatNumber(recipe[macro], 0)} g`)).join('')}`
            : `${food.foodName}: ${formatNumber(food.grams, 0)} g${food.digestibleCarbohydrate === null ? '' : `${say(', com ')}${formatNumber(food.digestibleCarbohydrate)}${say(' g de carboidrato sem a fibra')}`}`}
        </p>
      </div>
      <div className="flex flex-col items-center gap-3 [&_div]:justify-center [&_legend]:mx-auto">
        <Chips
          legend={say('Dia')}
          name="diet-day-kind"
          value={kind}
          onChange={setKind}
          options={(['training', 'rest'] as const).map((value) => ({ value, label: value === 'training' ? say('Treino') : say('Descanso') }))}
        />
        <Chips
          legend={say('Refeição do dia')}
          name="diet-day-occasion"
          value={menu.occasion}
          onChange={setOccasion}
          options={day.map((one) => ({ value: one.occasion, label: occasionNames[one.occasion] }))}
        />
      </div>
    </div>
  );
}

/** The ten diet pages, the active diet, and the suggestion (020/FR-001, FR-007, FR-008). */
export function NutritionDietsPage() {
  const token = useToken();
  const toasts = useMemo(() => new Toasts(), []);
  const { run, busy } = useRun(toasts);
  const [view, setView] = useState<DietListView | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const load = () => {
    api.nutritionDiets(token).then(setView).catch(() => setFailure(say('Não foi possível abrir as dietas.')));
  };
  useEffect(load, [token]);
  const settle = (reason: string | null) => {
    setFailure(reason);
    load();
  };
  return (
    <div className="space-y-6 pb-20">
      <NutritionNav />
      <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{say('O que cada dieta põe no prato')}</h1>
      {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
      {view === null ? <p role="status" className="text-sm text-muted">{say('Abrindo as dietas…')}</p> : (
        <>
          {view.suggestion === null ? null : (
            <Card className="space-y-3 border-primary-text/50 p-5" data-testid="diet-suggestion">
              <p className="text-lg font-semibold">{say('Sugestão:')} {dietNames[view.suggestion.dietSlug]}</p>
              <p className="text-sm text-muted">{view.suggestion.reason}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  data-testid="diet-suggestion-use"
                  disabled={busy}
                  onClick={() => {
                    chooseDiet(run, view.choice, {
                      dietSlug: view.suggestion!.dietSlug, fastingWindow: null,
                    }, load).then(settle).catch(() => undefined);
                  }}
                >
                  {say('Usar esta sugestão')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  data-testid="diet-suggestion-dismiss"
                  disabled={busy}
                  onClick={() => {
                    run((bearer) => api.dismissDietSuggestion(bearer).then(() => say('Sugestão dispensada')))
                      .then(settle).catch(() => undefined);
                  }}
                >
                  {say('Dispensar')}
                </Button>
              </div>
            </Card>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <p className="text-muted" data-testid="diet-active">
              {view.choice.dietSlug === null
                ? say('Nenhuma dieta ativa. O catálogo mostra todas as receitas.')
                : `${say('Dieta ativa: ')}${dietNames[view.choice.dietSlug]}${view.choice.fastingWindow ? ` · ${view.choice.fastingWindow}` : ''}`}
            </p>
          {view.choice.dietSlug === null ? null : (
            <Button
              size="sm"
              variant="outline"
              data-testid="diet-clear"
              disabled={busy}
              onClick={() => {
                chooseDiet(run, view.choice, { dietSlug: null, fastingWindow: null }, load)
                  .then(settle).catch(() => undefined);
              }}
            >
              {say('Tirar a dieta ativa')}
            </Button>
          )}
          </div>
          <ShareLegend of={say('na energia destes três pratos')} />
          <ul className="grid gap-4 md:grid-cols-2">
            {view.diets.map((diet) => {
              const active = diet.slug === view.choice.dietSlug;
              return (
                <li key={diet.slug}>
                  <Link
                    to={`/nutricao/dietas/${diet.slug}`}
                    data-testid={`diet-${diet.slug}`}
                    className={cn(
                      'group flex h-full items-center gap-4 rounded-2xl border bg-card p-4 transition-colors hover:border-primary-text hover:bg-elevated motion-reduce:transition-none sm:gap-6 sm:p-5',
                      active ? 'border-primary-text' : 'border-border',
                    )}
                  >
                    <DishTrio dishes={diet.dishes} className="w-36 shrink-0 sm:w-52" />
                    <div className="min-w-0 space-y-1.5">
                      <h2 className="text-lg font-semibold">{diet.name}</h2>
                      {active ? <p className="text-sm font-medium text-success">{say('É a sua dieta ativa')}</p> : null}
                      <p className="text-sm leading-relaxed text-muted">{diet.summary}</p>
                      <ShareBar dish={macrosOf(diet.dishes)} className="mt-3 h-2.5" />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <Notice of={'diets'} />
      <ToastViewport toasts={toasts} />
    </div>
  );
}

/** One diet page, its recipes, and the training and rest menus (020/FR-002, FR-006). */
export function NutritionDietPage() {
  const token = useToken();
  const { slug = '' } = useParams();
  const toasts = useMemo(() => new Toasts(), []);
  const { run, busy } = useRun(toasts);
  const [page, setPage] = useState<DietPageView | null>(null);
  const [drawn, setDrawn] = useState(recipePageSize);
  const [windowChoice, setWindowChoice] = useState<'16/8' | '5/2'>('16/8');
  const [lowDays, setLowDays] = useState<number[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [active, setActive] = useState(false);
  const choiceEdited = useRef(false);
  const stored = useRef<DietChoiceInput | null>(null);
  const load = () => {
    api.nutritionDiet(token, slug).then(setPage).catch(() => setFailure(say('Não foi possível abrir esta dieta.')));
    api.nutritionDiets(token).then((view) => {
      stored.current = view.choice;
      setActive(view.choice.dietSlug === slug);
      if (choiceEdited.current) {
        return;
      }
      if (view.choice.fastingWindow === '16/8' || view.choice.fastingWindow === '5/2') {
        setWindowChoice(view.choice.fastingWindow);
      }
      setLowDays(view.choice.fastingLowDays);
    }).catch(() => undefined);
  };
  useEffect(load, [token, slug]);
  return (
    <div className="space-y-10 pb-20">
      <NutritionNav />
      {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
      {page === null ? <p role="status" className="text-sm text-muted">{say('Abrindo a dieta…')}</p> : (
        <>
          <div className="grid items-center gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="min-w-0 lg:order-last"><DayPlate key={page.slug} page={page} /></div>
            <div className="space-y-5">
              <h1 className="text-4xl font-bold tracking-tight sm:text-5xl" data-testid="diet-title">{page.name}</h1>
              <p className="max-w-prose text-lg leading-relaxed text-muted">{page.summary}</p>
              {active ? <p className="font-medium text-success" data-testid="diet-is-active">{say('É a sua dieta ativa')}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button
              data-testid="diet-activate"
              size="lg"
              disabled={busy || (active && page.slug !== 'jejum-intermitente')}
              onClick={() => {
                chooseDiet(run, stored.current, {
                  dietSlug: page.slug,
                  fastingWindow: page.slug === 'jejum-intermitente' ? windowChoice : null,
                  fastingLowDays: page.slug === 'jejum-intermitente' && windowChoice === '5/2'
                    ? lowDays
                    : [],
                }, load).then((reason) => {
                  setFailure(reason);
                  if (reason === null) {
                    choiceEdited.current = false;
                    load();
                  }
                }).catch(() => undefined);
              }}
            >
              {active && page.slug === 'jejum-intermitente' ? say('Salvar mudança') : say('Usar esta dieta')}
            </Button>
            {page.slug === 'jejum-intermitente' ? (
              <label className="flex items-center gap-2 text-sm">
                {say('Janela')}
                <select
                  data-testid="diet-window"
                  className="rounded-lg border border-border bg-card px-2 py-1"
                  value={windowChoice}
                  onChange={(event) => {
                    choiceEdited.current = true;
                    setWindowChoice(event.target.value as '16/8' | '5/2');
                  }}
                >
                  <option value="16/8">16/8</option>
                  <option value="5/2">5:2</option>
                </select>
              </label>
            ) : null}
          </div>
          {page.slug === 'jejum-intermitente' && windowChoice === '5/2' ? (
            <fieldset className="space-y-2 text-sm" data-testid="diet-low-days">
              <legend>
                {say('Escolha dois dias de menor energia na semana.')}
              </legend>
              <div className="flex flex-wrap gap-3">
                {weekdayNames.slice(1).map((name, index) => {
                  const day = index + 1;
                  return (
                    <ToggleChip
                      key={name}
                      label={name}
                      checked={lowDays.includes(day)}
                      onChange={() => {
                        choiceEdited.current = true;
                        setLowDays((current) => {
                          if (current.includes(day)) {
                            return current.filter((item) => item !== day);
                          }
                          return current.length >= 2
                            ? current
                            : [...current, day].sort((left, right) => left - right);
                        });
                      }}
                    />
                  );
                })}
              </div>
            </fieldset>
          ) : null}
            </div>
          </div>
          <section className="space-y-4">
            <h2 className="text-xl font-semibold">{say('Um dia nesta dieta')}</h2>
            {page.slug === 'jejum-intermitente' ? (
              <p className="text-sm text-muted" data-testid="diet-window-note">
                {windowNote(windowChoice, lowDays)}
              </p>
            ) : null}
            {page.slug === 'atkins' ? (
              <p className="text-sm text-muted" data-testid="diet-atkins-phases">
                {say('Atkins tem quatro fases. Cada receita do catálogo guarda a fase, e esta página nomeia a fase guardada.')}
              </p>
            ) : null}
            {page.lowEnergyToday ? (
              <p className="text-sm text-muted" data-testid="diet-low-energy-today">
                {say('Hoje é um dia marcado de menor energia. O cardápio do dia de alimentação não vale hoje. O diário continua aberto.')}
              </p>
            ) : null}
            {menusInReview(page) === null ? null : (
              <p className="text-sm text-muted" data-testid="diet-menus-in-review">
                {menusInReview(page)}
              </p>
            )}
            <div className="space-y-6" data-testid="diet-menus">
              {page.lowEnergyToday ? null : (
                <>
                  <MenuDay kind="training" menus={page.menus} />
                  <MenuDay kind="rest" menus={page.menus} />
                </>
              )}
            </div>
          </section>
          {page.tray === null ? null : <PlateGame key={`game-${page.slug}`} page={page} tray={page.tray} />}
          <DietQuiz key={`quiz-${page.slug}`} page={page} />
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">
              {say('Pratos')}
              <span className="font-normal text-muted">
                {' · '}
                <span data-testid="diet-recipe-count">{`${page.recipes.length} receitas`}</span>
              </span>
            </h2>
            <RecipeCards
              recipes={page.recipes.slice(0, drawn)}
              total={page.recipes.length}
              onMore={() => setDrawn(drawn + recipePageSize)}
            />
          </section>
        </>
      )}
      <Notice of={'diet'} />
      <ToastViewport toasts={toasts} />
    </div>
  );
}
