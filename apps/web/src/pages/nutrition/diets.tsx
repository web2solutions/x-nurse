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
import { api } from '../../api';
import { formatNumber } from '../../format';
import { NutritionNav, useToken } from '../nutrition-hooks';
import { RecipeCards } from './catalog-recipes';
import { ToggleChip } from './chips';
import {
  dietNames, menusInReview, occasionNames, weekdayNames, windowNote,
} from './diet-text';
import { dishName } from './dish-data';
import { DishPlate } from './dish-plate';
import { Notice } from './notice';
import { useRun, type Run } from './use-nutrition';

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
      <p className="font-medium">Receitas da dieta ativa para o treino de hoje</p>
      <p className="text-sm text-muted">Abra uma para ver, comer ou planejar.</p>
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
      text: input.dietSlug === null ? 'Sem dieta ativa' : `${dietNames[input.dietSlug]} é a sua dieta ativa`,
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

/** The menu of one kind of day, as the plates of that day in order. */
function MenuDay({ kind, menus }: {
  kind: 'training' | 'rest'; menus: DietPageView['menus'];
}) {
  const day = menus.filter(({ dayKind }) => dayKind === kind)
    .sort((left, right) => menuOrder.indexOf(left.occasion) - menuOrder.indexOf(right.occasion));
  if (day.length === 0) {
    return null;
  }
  const energy = day.reduce((total, { recipe }) => total + (recipe.calories ?? 0), 0);
  return (
    <div className="space-y-3">
      <h3 className="font-semibold">
        {kind === 'training' ? 'Dia de treino' : 'Dia de descanso'}
        <span className="font-normal text-muted tabular-nums">{` · ${formatNumber(energy, 0)} kcal no dia`}</span>
      </h3>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {day.map((menu) => (
          <li key={menu.occasion}>
            <Link className="flex h-full flex-col rounded-2xl border border-border bg-card p-3 transition-colors hover:border-primary-text hover:bg-elevated motion-reduce:transition-none" to={`/nutricao/receitas/${menu.recipe.id}`}>
              <span className="flex items-baseline justify-between gap-2 text-sm font-medium">
                {occasionNames[menu.occasion]}
                {menu.serveAt === null ? null : <span className="text-muted tabular-nums">{menu.serveAt}</span>}
              </span>
              <DishPlate foods={menu.recipe.plate} className="mx-auto my-2 max-w-36" />
              <span className="text-sm leading-snug">{dishName(menu.recipe.name).dish}</span>
              {menu.recipe.calories === null ? null : <span className="mt-auto pt-1 text-xs text-muted tabular-nums">{`${formatNumber(menu.recipe.calories, 0)} kcal`}</span>}
            </Link>
          </li>
        ))}
      </ul>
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
    api.nutritionDiets(token).then(setView).catch(() => setFailure('Não foi possível abrir as dietas.'));
  };
  useEffect(load, [token]);
  const settle = (reason: string | null) => {
    setFailure(reason);
    load();
  };
  return (
    <div className="space-y-6 pb-20">
      <NutritionNav />
      <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">O que cada dieta põe no prato</h1>
      {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
      {view === null ? <p role="status" className="text-sm text-muted">Abrindo as dietas…</p> : (
        <>
          {view.suggestion === null ? null : (
            <Card className="space-y-3 border-primary-text/50 p-5" data-testid="diet-suggestion">
              <p className="text-lg font-semibold">Sugestão: {dietNames[view.suggestion.dietSlug]}</p>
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
                  Usar esta sugestão
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  data-testid="diet-suggestion-dismiss"
                  disabled={busy}
                  onClick={() => {
                    run((bearer) => api.dismissDietSuggestion(bearer).then(() => 'Sugestão dispensada'))
                      .then(settle).catch(() => undefined);
                  }}
                >
                  Dispensar
                </Button>
              </div>
            </Card>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <p className="text-muted" data-testid="diet-active">
              {view.choice.dietSlug === null
                ? 'Nenhuma dieta ativa. O catálogo mostra todas as receitas.'
                : `Dieta ativa: ${dietNames[view.choice.dietSlug]}${view.choice.fastingWindow ? ` · ${view.choice.fastingWindow}` : ''}`}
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
              Tirar a dieta ativa
            </Button>
          )}
          </div>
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
                      {active ? <p className="text-sm font-medium text-success">É a sua dieta ativa</p> : null}
                      <p className="text-sm leading-relaxed text-muted">{diet.summary}</p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <Notice of="diets" />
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
    api.nutritionDiet(token, slug).then(setPage).catch(() => setFailure('Não foi possível abrir esta dieta.'));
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
      {page === null ? <p role="status" className="text-sm text-muted">Abrindo a dieta…</p> : (
        <>
          <div className="grid items-center gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <DishTrio
              className="mx-auto w-full max-w-xs sm:max-w-lg lg:order-last"
              dishes={page.recipes}
            />
            <div className="space-y-5">
              <h1 className="text-4xl font-bold tracking-tight sm:text-5xl" data-testid="diet-title">{page.name}</h1>
              <p className="max-w-prose text-lg leading-relaxed text-muted">{page.summary}</p>
              {active ? <p className="font-medium text-success" data-testid="diet-is-active">É a sua dieta ativa</p> : null}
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
              {active && page.slug === 'jejum-intermitente' ? 'Salvar mudança' : 'Usar esta dieta'}
            </Button>
            {page.slug === 'jejum-intermitente' ? (
              <label className="flex items-center gap-2 text-sm">
                Janela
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
                Escolha dois dias de menor energia na semana.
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
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">O que se sabe</h2>
            <div className="gap-x-10 leading-relaxed md:columns-2" data-testid="diet-body">
              {page.body.split('\n\n').map((paragraph) => <p key={paragraph} className="mb-4 break-inside-avoid">{paragraph}</p>)}
            </div>
          </section>
          <section className="space-y-4">
            <h2 className="text-xl font-semibold">Um dia nesta dieta</h2>
            {page.slug === 'jejum-intermitente' ? (
              <p className="text-sm text-muted" data-testid="diet-window-note">
                {windowNote(windowChoice, lowDays)}
              </p>
            ) : null}
            {page.slug === 'atkins' ? (
              <p className="text-sm text-muted" data-testid="diet-atkins-phases">
                Atkins tem quatro fases. Cada receita do catálogo guarda a fase,
                e esta página nomeia a fase guardada.
              </p>
            ) : null}
            {page.lowEnergyToday ? (
              <p className="text-sm text-muted" data-testid="diet-low-energy-today">
                Hoje é um dia marcado de menor energia.
                O cardápio do dia de alimentação não vale hoje.
                O diário continua aberto.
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
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">
              Pratos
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
      <Notice of="diet" />
      <ToastViewport toasts={toasts} />
    </div>
  );
}
