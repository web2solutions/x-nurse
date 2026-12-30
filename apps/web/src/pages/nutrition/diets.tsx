import {
  useEffect, useMemo, useRef, useState,
} from 'react';
import { Link, useParams } from 'react-router';
import {
  recipePageSize, type DietChoiceInput, type DietDayView, type DietListView, type DietPageView,
  type RecipeSummaryView,
} from '@x-nurse/contracts';
import {
  Button, Card, Dialog, ToastViewport, Toasts, activeNow, cn,
} from '@x-nurse/ui';
import { DishPlate } from '@x-nurse/ui/dish';
import { api } from '../../api';
import { formatNumber } from '../../format';
import { NutritionNav, useToken } from '../nutrition-hooks';
import { RecipeCards } from './catalog-recipes';
import { macros } from './amounts';
import { Chips, ToggleChip } from './chips';
import { macroNames } from './copy';
import { DietStrip } from './diet-strip';
import { DietUnderstand } from './diet-understand';
import {
  dietNames, hourText, mealHours, menusInReview, occasionNames, weekdayNames, windowNote,
} from './diet-text';
import { dishName } from './dish-data';
import { ShareBar, ShareLegend } from './dish-numbers';
import { DishStage } from './dish-stage';
import { FastingClock } from './fasting-clock';
import { macrosOf, mealOfRecipe } from './meal-data';
import { DishFacts } from './meal-profile';
import { PlateGame } from './plate-game';
import { Notice } from './notice';
import { partOf, Shell, useAddress } from './shell';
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

const scaledPlate = (
  recipe: RecipeSummaryView,
  scaled: DietDayView['dishes'][number] | undefined,
) => (scaled === undefined ? recipe.plate : recipe.plate.map((food) => {
  const next = scaled.foods.find((one) => one.foodName === food.foodName);
  return next === undefined ? food : { ...food, grams: next.grams };
}));

/** The menu of one kind of day: each dish with what it supplies, and the sum of the day. */
function MenuDay({
  kind, menus, scaled, times,
}: {
  kind: DayKind;
  menus: DietPageView['menus'];
  scaled: DietDayView | null;
  times: ReadonlyMap<string, number>;
}) {
  const day = dayOf(menus, kind);
  if (day.length === 0) {
    return null;
  }
  const energy = scaled !== null && scaled.totals.calories !== null
    ? scaled.totals.calories
    : day.reduce((total, { recipe }) => total + (recipe.calories ?? 0), 0);
  const whole = scaled !== null
    ? macrosOf(day.map(({ occasion, recipe }) => {
      const dish = scaled.dishes.find((one) => one.occasion === occasion);
      return dish === undefined ? recipe : {
        ...recipe,
        calories: dish.calories,
        protein: dish.protein,
        carbohydrate: dish.carbohydrate,
        fat: dish.fat,
      };
    }))
    : macrosOf(day.map(({ recipe }) => recipe));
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
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {day.map((menu) => {
          const dish = scaled?.dishes.find((one) => one.occasion === menu.occasion);
          const calories = dish?.calories ?? menu.recipe.calories;
          const hour = times.get(menu.occasion);
          return (
            <li key={menu.occasion}>
              <Link className="flex h-full flex-col gap-3 rounded-2xl border border-border bg-card p-3 transition-colors hover:border-primary-text hover:bg-elevated motion-reduce:transition-none sm:p-4" to={`/nutricao/receitas/${menu.recipe.id}`}>
                <span className="text-sm font-medium">
                  {occasionNames[menu.occasion]}
                  {hour === undefined ? null : <span className="text-muted tabular-nums">{` ${hourText(hour)}`}</span>}
                </span>
                <DishPlate foods={scaledPlate(menu.recipe, dish)} className="mx-auto max-w-28" />
                <span className="block font-semibold leading-snug">{dishName(menu.recipe.name).dish}</span>
                {calories === null ? null : <span className="text-lg font-bold tabular-nums">{`${formatNumber(calories, 0)} kcal`}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A day of the diet on one plate in 3D: the member goes from dish to dish (decision 0050). */
function DayPlate({
  page, scaled, kind, onKind,
}: {
  page: DietPageView;
  scaled: DietDayView | null;
  kind: DayKind;
  onKind: (kind: DayKind) => void;
}) {
  const [occasion, setOccasion] = useState('meal');
  const [chosen, setChosen] = useState<string | null>(null);
  const day = dayOf(page.menus, kind);
  const menu = day.find((one) => one.occasion === occasion) ?? day[0];
  if (menu === undefined) {
    return <DishTrio className="mx-auto w-full max-w-xs sm:max-w-lg" dishes={page.recipes} />;
  }
  const { recipe } = menu;
  const dish = scaled?.dishes.find((one) => one.occasion === menu.occasion);
  const plate = scaledPlate(recipe, dish);
  const food = plate.find(({ foodName }) => foodName === chosen);
  const calories = dish?.calories ?? recipe.calories;
  return (
    <div className="space-y-4" data-testid="diet-day-plate">
      <DishStage className="mx-auto max-w-72 sm:max-w-md" foods={plate} chosen={food?.foodName ?? null} onChoose={setChosen} />
      <div className="space-y-1 text-center" aria-live="polite">
        <Link className="text-lg font-semibold underline-offset-4 hover:underline" to={`/nutricao/receitas/${recipe.id}`}>{dishName(recipe.name).dish}</Link>
        <p className="text-sm text-muted tabular-nums">
          {food === undefined
            ? `${calories === null ? say('Energia não publicada') : `${formatNumber(calories, 0)} kcal`}${macros.map((macro) => {
              const value = dish?.[macro] ?? recipe[macro];
              return value === null ? '' : ` · ${macroNames[macro]} ${formatNumber(value, 0)} g`;
            }).join('')}`
            : `${food.foodName}: ${formatNumber(food.grams, 0)} g${food.digestibleCarbohydrate === null ? '' : `, ${say('com')} ${formatNumber(food.digestibleCarbohydrate)} ${say('g de carboidrato sem a fibra')}`}`}
        </p>
        {food === undefined ? null : (
          <ul className="text-sm text-muted">
            {plate.map((one) => (
              <li key={one.foodName}>{`${one.foodName}: ${formatNumber(one.grams, 0)} g`}</li>
            ))}
          </ul>
        )}
      </div>
      {food === undefined ? null : (
        <DishFacts meal={mealOfRecipe({ ...recipe, plate, calories })} />
      )}
      <div className="flex flex-col items-center gap-3 [&_div]:justify-center [&_legend]:mx-auto">
        <Chips
          legend={say('Dia')}
          name="diet-day-kind"
          value={kind}
          onChange={onKind}
          options={(['training', 'rest'] as const).map((value) => ({ value, label: value === 'training' ? say('Treino') : say('Descanso') }))}
        />
        <Chips
          legend={say('Refeição do dia')}
          name="diet-day-occasion"
          value={menu.occasion}
          onChange={setOccasion}
          options={day.map((one) => (
            { value: one.occasion, label: occasionNames[one.occasion] }
          ))}
        />
      </div>
    </div>
  );
}

/** The ten diet pages, the active diet, and the suggestion (020/FR-001, FR-007, FR-008). */
export function NutritionDietsPage() {
  const token = useToken();
  const toasts = useMemo(() => new Toasts(activeNow), []);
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

const dietParts = ['dia', 'prato', 'texto', 'receitas'] as const;
type DietPart = (typeof dietParts)[number];

/** One diet page as a shell: the strip stays, and each tab holds one part (029/FR-040, FR-071). */
export function NutritionDietPage() {
  const token = useToken();
  const { slug = '' } = useParams();
  const { params, live, setParams } = useAddress();
  const toasts = useMemo(() => new Toasts(activeNow), []);
  const { run, busy } = useRun(toasts);
  const [page, setPage] = useState<DietPageView | null>(null);
  const [scaled, setScaled] = useState<DietDayView | null>(null);
  const [todayDay, setTodayDay] = useState<DietDayView | null>(null);
  const [drawn, setDrawn] = useState(recipePageSize);
  const [windowChoice, setWindowChoice] = useState<'16/8' | '5/2'>('16/8');
  const [windowStart, setWindowStart] = useState(12);
  const [lowDays, setLowDays] = useState<number[]>([]);
  const [kind, setKind] = useState<DayKind>('training');
  const [failure, setFailure] = useState<string | null>(null);
  const [active, setActive] = useState(false);
  const [fillAsk, setFillAsk] = useState<{ stay: number } | null>(null);
  const choiceEdited = useRef(false);
  const stored = useRef<DietChoiceInput | null>(null);
  const kindReady = useRef(false);
  const load = () => {
    api.nutritionDiet(token, slug).then(setPage).catch(() => setFailure(say('Não foi possível abrir esta dieta.')));
    api.nutritionDiets(token).then((view) => {
      stored.current = view.choice;
      setActive(view.choice.dietSlug === slug);
      if (!kindReady.current) {
        kindReady.current = true;
        setKind(view.trainingToday ? 'training' : 'rest');
      }
      if (choiceEdited.current) {
        return;
      }
      if (view.choice.fastingWindow === '16/8' || view.choice.fastingWindow === '5/2') {
        setWindowChoice(view.choice.fastingWindow);
      }
      setLowDays(view.choice.fastingLowDays);
      setWindowStart(view.choice.windowStart);
    }).catch(() => undefined);
    api.nutritionDietDay(token, slug).then(setTodayDay).catch(() => setTodayDay(null));
  };
  useEffect(load, [token, slug]);
  useEffect(() => {
    // The answer for the other kind of day may come later, and it is not of this day.
    let current = true;
    api.nutritionDietDay(token, slug, { kind }).then((day) => {
      if (current) {
        setScaled(day);
      }
    }).catch(() => {
      if (current) {
        setScaled(null);
      }
    });
    return () => { current = false; };
  }, [token, slug, kind]);
  const times = mealHours(page?.menus ?? [], windowStart);
  const ofKind = scaled?.kind === kind ? scaled : null;
  const tabs = [
    { id: 'dia', label: say('Dia') },
    ...(page?.tray === null || page === null ? [] : [{ id: 'prato', label: say('Monte o prato') }]),
    { id: 'texto', label: say('Entenda a dieta') },
    { id: 'receitas', label: say('Pratos') },
  ];
  const asked = params.get('parte');
  const part: DietPart = partOf(
    asked === 'prato' && (page === null || page.tray === null) ? null : asked,
    dietParts,
    'dia',
  );
  const openPart = (id: string) => {
    const next = live();
    if (id === 'dia') {
      next.delete('parte');
    } else {
      next.set('parte', id);
    }
    if (id !== 'prato') {
      next.delete('jogo');
    }
    setParams(next, { replace: true });
  };
  const activate = () => {
    if (page === null) {
      return;
    }
    chooseDiet(run, stored.current, {
      dietSlug: page.slug,
      fastingWindow: page.slug === 'jejum-intermitente' ? windowChoice : null,
      fastingLowDays: page.slug === 'jejum-intermitente' && windowChoice === '5/2'
        ? lowDays
        : [],
      windowStart,
    }, load).then(async (reason) => {
      setFailure(reason);
      if (reason === null) {
        choiceEdited.current = false;
        load();
        const week = await api.nutritionPlan(token);
        const belonging = new Set(page.recipes.map((recipe) => recipe.id));
        const stay = week.days.flatMap((day) => day.meals).filter((meal) => (
          meal.dish?.recipeId === null || meal.dish?.recipeId === undefined
            || !belonging.has(meal.dish.recipeId)
        )).length;
        setFillAsk({ stay });
      }
    }).catch(() => undefined);
  };
  return (
    <div className="space-y-6 pb-20">
      <NutritionNav />
      {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
      {page === null ? (
        <div className="space-y-3">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{say('Dieta')}</h1>
          {failure === null ? <p role="status" className="text-sm text-muted">{say('Abrindo a dieta…')}</p> : (
            <Button
              variant="outline"
              onClick={() => {
                setFailure(null);
                load();
              }}
            >
              {say('Tentar de novo')}
            </Button>
          )}
        </div>
      ) : (
        <Shell
          label={say('Dieta')}
          tabs={tabs}
          value={part}
          onChange={openPart}
          strip={(
            <>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl" data-testid="diet-title">{page.name}</h1>
              <p className="max-w-prose text-muted">{page.summary}</p>
              {active ? <p className="font-medium text-success" data-testid="diet-is-active">{say('É a sua dieta ativa')}</p> : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  data-testid="diet-activate"
                  size="lg"
                  disabled={busy || (active && page.slug !== 'jejum-intermitente')}
                  onClick={activate}
                >
                  {active && page.slug === 'jejum-intermitente' ? say('Salvar mudança') : say('Usar esta dieta')}
                </Button>
              </div>
              {page.slug === 'jejum-intermitente' ? (
                <div className="flex flex-wrap items-center gap-x-10 gap-y-4" data-testid="diet-window">
                  <Chips
                    legend={say('Janela')}
                    name="diet-window"
                    value={windowChoice}
                    onChange={(next) => {
                      choiceEdited.current = true;
                      setWindowChoice(next);
                    }}
                    options={[{ value: '16/8', label: '16/8' }, { value: '5/2', label: '5:2' }]}
                  />
                  {windowChoice === '16/8' ? (
                    <FastingClock
                      start={windowStart}
                      meals={dayOf(page.menus, kind).flatMap(({ occasion }) => {
                        const hour = times.get(occasion);
                        return hour === undefined ? [] : [{ name: occasion, hour }];
                      })}
                      onStart={(next) => {
                        choiceEdited.current = true;
                        setWindowStart(next);
                      }}
                    />
                  ) : null}
                </div>
              ) : null}
              {page.slug === 'jejum-intermitente' && windowChoice === '5/2' ? (
                <fieldset className="space-y-2 text-sm" data-testid="diet-low-days">
                  <legend>{say('Escolha dois dias de menor energia na semana.')}</legend>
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
              {todayDay === null ? null : <DietStrip day={todayDay} />}
              {page.slug === 'jejum-intermitente' ? (
                <p className="text-sm text-muted" data-testid="diet-window-note">
                  {windowNote(windowChoice, lowDays, windowStart)}
                </p>
              ) : null}
            </>
          )}
        >
          {part === 'dia' ? (
            <section className="space-y-4">
              <h2 className="text-xl font-semibold">{say('Um dia nesta dieta')}</h2>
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
              <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
                <DayPlate key={`${page.slug}-${kind}`} page={page} scaled={ofKind} kind={kind} onKind={setKind} />
                <div className="space-y-6" data-testid="diet-menus">
                  {page.lowEnergyToday ? null : (
                    <MenuDay kind={kind} menus={page.menus} scaled={ofKind} times={times} />
                  )}
                </div>
              </div>
            </section>
          ) : null}
          {page.tray === null ? null : (
            <div hidden={part !== 'prato'} className={part === 'prato' ? undefined : 'hidden'}>
              <PlateGame
                key={`game-${page.slug}`}
                page={page}
                tray={page.tray}
                jogo={params.get('jogo')}
                onJogo={(jogo) => {
                  const next = live();
                  next.set('parte', 'prato');
                  if (jogo === 'prato') {
                    next.delete('jogo');
                  } else {
                    next.set('jogo', jogo);
                  }
                  setParams(next, { replace: true });
                }}
                onLogged={load}
              />
            </div>
          )}
          {part === 'texto' ? <DietUnderstand key={`understand-${page.slug}`} page={page} /> : null}
          {part === 'receitas' ? (
            <section className="space-y-3">
              <h2 className="text-xl font-semibold">
                {say('Pratos')}
                <span className="font-normal text-muted">
                  {' · '}
                  <span data-testid="diet-recipe-count">{`${page.recipes.length} ${say('receitas')}`}</span>
                </span>
              </h2>
              <RecipeCards
                recipes={page.recipes.slice(0, drawn)}
                total={page.recipes.length}
                onMore={() => setDrawn(drawn + recipePageSize)}
              />
            </section>
          ) : null}
        </Shell>
      )}
      {fillAsk === null ? null : (
        <Dialog
          open
          onClose={() => setFillAsk(null)}
          title={say('Preencher os espaços livres?')}
          description={fillAsk.stay === 0
            ? say('A semana ainda não tem refeição planejada. O diário não muda.')
            : `${fillAsk.stay === 1 ? say('1 refeição planejada fica') : `${fillAsk.stay} ${say('refeições planejadas ficam')}`} ${say('como')} ${fillAsk.stay === 1 ? say('está') : say('estão')}. ${say('O diário não muda.')}`}
        >
          <div className="flex flex-wrap gap-2" data-testid="diet-fill-ask">
            <Button
              data-testid="diet-fill-week"
              disabled={busy}
              onClick={() => {
                run(async (bearer) => {
                  const { today } = await api.nutritionDay(bearer);
                  const { fillId, filled } = await api.fillPlan(bearer, today);
                  return {
                    text: filled.length === 1 ? '1 refeição preenchida' : `${filled.length} refeições preenchidas`,
                    undo: filled.length === 0 ? null : async (key) => {
                      await api.undoPlanFill(key, fillId);
                    },
                  };
                }).then((reason) => {
                  setFailure(reason);
                  setFillAsk(null);
                }).catch(() => undefined);
              }}
            >
              {say('Preencher o que falta')}
            </Button>
            <Button variant="outline" data-testid="diet-fill-skip" onClick={() => setFillAsk(null)}>
              {say('Agora não')}
            </Button>
          </div>
        </Dialog>
      )}
      <Notice of={'diet'} />
      <ToastViewport toasts={toasts} />
    </div>
  );
}
