import {
  useEffect, useMemo, useRef, useState,
} from 'react';
import { Link, useParams } from 'react-router';
import {
  recipePageSize, type DietChoiceInput, type DietListView, type DietPageView,
} from '@x-nurse/contracts';
import {
  Button, Card, ToastViewport, Toasts,
} from '@x-nurse/ui';
import { api } from '../../api';
import { NutritionNav, useToken } from '../nutrition-hooks';
import { RecipeCards } from './catalog-recipes';
import {
  dietNames, menusInReview, occasionNames, weekdayNames, windowNote,
} from './diet-text';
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
      <h1 className="text-2xl font-semibold tracking-tight">Dietas</h1>
      {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
      {view === null ? <p role="status" className="text-sm text-muted">Abrindo as dietas…</p> : (
        <>
          {view.suggestion === null ? null : (
            <Card className="space-y-3 p-4" data-testid="diet-suggestion">
              <p className="font-medium">Sugestão: {dietNames[view.suggestion.dietSlug]}</p>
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
          <p className="text-sm text-muted" data-testid="diet-active">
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
          <ul className="grid gap-3 md:grid-cols-2">
            {view.diets.map((diet) => (
              <li key={diet.slug}>
                <Link to={`/nutricao/dietas/${diet.slug}`} data-testid={`diet-${diet.slug}`}>
                  <Card className="h-full space-y-2 p-4">
                    <h2 className="font-semibold">{diet.name}</h2>
                    <p className="text-sm text-muted">{diet.summary}</p>
                  </Card>
                </Link>
              </li>
            ))}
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
  const choiceEdited = useRef(false);
  const stored = useRef<DietChoiceInput | null>(null);
  const load = () => {
    api.nutritionDiet(token, slug).then(setPage).catch(() => setFailure('Não foi possível abrir esta dieta.'));
    api.nutritionDiets(token).then((view) => {
      stored.current = view.choice;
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
    <div className="space-y-6 pb-20">
      <NutritionNav />
      {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
      {page === null ? <p role="status" className="text-sm text-muted">Abrindo a dieta…</p> : (
        <>
          <h1 className="text-2xl font-semibold tracking-tight" data-testid="diet-title">{page.name}</h1>
          <p className="text-sm text-muted">{page.summary}</p>
          <div className="space-y-3 text-sm leading-6" data-testid="diet-body">
            {page.body.split('\n\n').map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              data-testid="diet-activate"
              disabled={busy}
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
              Usar esta dieta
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
                  const checked = lowDays.includes(day);
                  return (
                    <label key={name} className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={checked}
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
                      {name}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ) : null}
          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Cardápios</h2>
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
            <ul className="grid gap-2 md:grid-cols-2" data-testid="diet-menus">
              {(page.lowEnergyToday ? [] : page.menus).map((menu) => (
                <li key={`${menu.dayKind}-${menu.occasion}`} className="rounded-lg border border-border p-3 text-sm">
                  <span className="font-medium">{menu.dayKind === 'training' ? 'Dia de treino' : 'Dia de descanso'}</span>
                  {' · '}
                  {occasionNames[menu.occasion]}
                  {menu.serveAt === null ? null : ` · ${menu.serveAt}`}
                  {' · '}
                  <Link className="underline" to={`/nutricao/receitas/${menu.recipe.id}`}>{menu.recipe.name}</Link>
                </li>
              ))}
            </ul>
          </section>
          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Receitas</h2>
            <p className="text-sm text-muted" data-testid="diet-recipe-count">{page.recipes.length} receitas</p>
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
