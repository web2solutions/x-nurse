import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiFailure, dietSlugs } from '@x-nurse/contracts';
import type {
  DietListView, DietPageView, DietRecipeView, RecipeSummaryView,
} from '@x-nurse/contracts';
import {
  Button, Card, Disclaimer, Input,
} from '@x-nurse/ui';
import { api } from '../../api';
import { formatNumber } from '../../format';
import { NutritionNav, nutritionNotice, useToken } from '../nutrition-hooks';

const occasionNames: Record<string, string> = {
  breakfast: 'Desjejum',
  meal: 'Refeição',
  snack: 'Lanche',
  dessert: 'Sobremesa',
  'pre-training': 'Pré-treino',
  'post-training': 'Pós-treino',
};

const dietNames: Record<string, string> = {
  cetogenica: 'Cetogênica',
  'low-carb': 'Low carb',
  mediterranea: 'Mediterrânea',
  'jejum-intermitente': 'Jejum intermitente',
  paleo: 'Paleo',
  vegana: 'Vegana',
  iifym: 'IIFYM',
  detox: 'Detox',
  dash: 'DASH',
  atkins: 'Atkins',
};

const weekdayNames = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

function macros(recipe: RecipeSummaryView): string {
  const parts = [
    recipe.calories === null ? null : `${formatNumber(recipe.calories, 0)} kcal`,
    recipe.protein === null ? null : `P ${formatNumber(recipe.protein, 0)} g`,
    recipe.carbohydrate === null ? null : `C ${formatNumber(recipe.carbohydrate, 0)} g`,
    recipe.fat === null ? null : `G ${formatNumber(recipe.fat, 0)} g`,
  ].filter((part) => part !== null);
  return parts.length === 0 ? 'Nutrientes da porção não publicados' : parts.join(' · ');
}

function phaseText(phase: number | null): string | null {
  return phase === null ? null : `Fase ${phase} de Atkins`;
}

function windowNote(windowChoice: '16/8' | '5/2', lowDays: number[]): string {
  if (windowChoice === '16/8') {
    return 'No 16/8 as refeições ficam entre 12:00 e 20:00. O diário não trava fora dessa janela.';
  }
  if (lowDays.length < 2) {
    return 'No 5:2, até marcar os dois dias de menor energia, o cardápio é o do dia de alimentação. O diário não trava.';
  }
  const names = lowDays.map((day) => weekdayNames[day]).join(' e ');
  return `No 5:2 os dias de menor energia marcados são ${names}. Nesses dias o cardápio do dia de alimentação não é servido. O produto não inventa outro menu.`;
}

/** Names the menu days the API held back, so an empty list has its reason (029/FR-042). */
function menusInReview(page: DietPageView): string | null {
  if (page.lowEnergyToday) {
    return null;
  }
  const served = new Set(page.menus.map((menu) => menu.dayKind));
  if (served.size === 2) {
    return null;
  }
  const subject = served.size === 0
    ? 'Os cardápios desta dieta estão em revisão'
    : `O cardápio do dia de ${served.has('training') ? 'descanso' : 'treino'} está em revisão`;
  return `${subject}: ainda sem energia confirmada para um dia inteiro. As receitas continuam abaixo.`;
}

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
      <p className="text-sm text-muted">Sugestão de prescrição. Ainda não foi aceita.</p>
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

/** The ten diet pages, the active diet, and the suggestion (020/FR-001, FR-007, FR-008). */
export function NutritionDietsPage() {
  const token = useToken();
  const [view, setView] = useState<DietListView | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const load = () => {
    api.nutritionDiets(token).then(setView).catch(() => setFailure('Não foi possível abrir as dietas.'));
  };
  useEffect(load, [token]);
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
                  onClick={() => {
                    api.saveDietChoice(token, {
                      dietSlug: view.suggestion!.dietSlug, fastingWindow: null,
                    })
                      .then(load).catch(() => setFailure('Não foi possível guardar a dieta.'));
                  }}
                >
                  Usar esta sugestão
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  data-testid="diet-suggestion-dismiss"
                  onClick={() => {
                    api.dismissDietSuggestion(token).then(load).catch(() => setFailure('Não foi possível dispensar.'));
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
              onClick={() => {
                api.saveDietChoice(token, { dietSlug: null, fastingWindow: null })
                  .then(load).catch(() => setFailure('Não foi possível limpar a dieta.'));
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
      <Disclaimer>{`${nutritionNotice.label}. ${nutritionNotice.notice}`}</Disclaimer>
    </div>
  );
}

export function RecipeCards({ recipes }: { recipes: readonly RecipeSummaryView[] }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {recipes.map((recipe) => (
        <li key={recipe.id}>
          <Link to={`/nutricao/receitas/${recipe.id}`} data-testid={`catalog-recipe-${recipe.id}`}>
            <Card className="h-full space-y-1 p-4">
              <h3 className="font-semibold">{recipe.name}</h3>
              <p className="text-sm text-muted">
                {occasionNames[recipe.occasion]}
                {' · rende '}
                {recipe.yieldPortions}
              </p>
              <p className="text-sm">{macros(recipe)} por porção</p>
              {phaseText(recipe.phase) === null ? null : (
                <p className="text-sm text-muted">{phaseText(recipe.phase)}</p>
              )}
            </Card>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** One diet page, its recipes, and the training and rest menus (020/FR-002, FR-006). */
export function NutritionDietPage() {
  const token = useToken();
  const { slug = '' } = useParams();
  const [page, setPage] = useState<DietPageView | null>(null);
  const [windowChoice, setWindowChoice] = useState<'16/8' | '5/2'>('16/8');
  const [lowDays, setLowDays] = useState<number[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const choiceEdited = useRef(false);
  const load = () => {
    api.nutritionDiet(token, slug).then(setPage).catch(() => setFailure('Não foi possível abrir esta dieta.'));
    api.nutritionDiets(token).then((view) => {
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
              onClick={() => {
                api.saveDietChoice(token, {
                  dietSlug: page.slug,
                  fastingWindow: page.slug === 'jejum-intermitente' ? windowChoice : null,
                  fastingLowDays: page.slug === 'jejum-intermitente' && windowChoice === '5/2'
                    ? lowDays
                    : [],
                }).then(() => {
                  choiceEdited.current = false;
                  load();
                }).catch(() => setFailure('Não foi possível guardar a dieta.'));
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
                Dois dias de menor energia. Até marcar, o cardápio é o do dia de alimentação.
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
                Today is a marked lower-energy day.
                The eating-day menu does not apply today.
                The diary stays open.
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
            <RecipeCards recipes={page.recipes} />
          </section>
        </>
      )}
      <Disclaimer>{`${nutritionNotice.label}. ${nutritionNotice.notice}`}</Disclaimer>
    </div>
  );
}

/** One catalog recipe, with copy into the account (020/FR-010). */
export function NutritionCatalogRecipePage() {
  const token = useToken();
  const { id = '' } = useParams();
  const [recipe, setRecipe] = useState<DietRecipeView | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    api.nutritionDietRecipe(token, id).then(setRecipe).catch(() => setFailure('Não foi possível abrir a receita.'));
  }, [token, id]);
  return (
    <div className="space-y-6 pb-20">
      <NutritionNav />
      {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
      {recipe === null ? <p role="status" className="text-sm text-muted">Abrindo a receita…</p> : (
        <>
          <h1 className="text-2xl font-semibold tracking-tight" data-testid="catalog-recipe-title">{recipe.name}</h1>
          <p className="text-sm" data-testid="catalog-recipe-macros">{macros(recipe)} por porção · rende {recipe.yieldPortions}</p>
          {phaseText(recipe.phase) === null ? null : (
            <p className="text-sm" data-testid="catalog-recipe-phase">{phaseText(recipe.phase)}</p>
          )}
          <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="catalog-recipe-items">
            {recipe.items.map((item) => (
              <li key={item.foodId}>
                {item.foodName} · {formatNumber(item.grams, 0)} g
                {item.retired ? ' · saiu do catálogo' : ''}
              </li>
            ))}
          </ul>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {recipe.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
          <Button
            data-testid="catalog-recipe-copy"
            onClick={() => {
              api.copyDietRecipe(token, recipe.id)
                .then((saved) => setCopied(saved.id))
                .catch((error: unknown) => {
                  if (error instanceof ApiFailure && error.code === 'retired_ingredient') {
                    setFailure(`Não foi possível copiar. ${error.fields[0] ?? 'Um alimento'} saiu do catálogo.`);
                    return;
                  }
                  setFailure('Não foi possível copiar a receita.');
                });
            }}
          >
            Usar esta receita
          </Button>
          {copied === null ? null : (
            <p className="text-sm" data-testid="catalog-recipe-copied">
              Receita copiada. Ela está em Alimentos, na aba Receitas,
              e pode ser registrada por porção.
            </p>
          )}
        </>
      )}
      <Disclaimer>{`${nutritionNotice.label}. ${nutritionNotice.notice}`}</Disclaimer>
    </div>
  );
}

/** Tags one or more diets on a recipe the member already saved (020/FR-011). */
export function OwnRecipeTags({ meals }: { meals: readonly { id: string; name: string }[] }) {
  const token = useToken();
  const [tags, setTags] = useState<Record<string, string[]>>({});
  useEffect(() => {
    api.dietTags(token).then((view) => {
      setTags(Object.fromEntries(view.meals.map((meal) => [meal.id, meal.diets])));
    }).catch(() => undefined);
  }, [token]);
  if (meals.length === 0) {
    return null;
  }
  return (
    <ul className="space-y-2" data-testid="own-recipe-tags">
      {meals.map((meal) => (
        <li key={meal.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span>{meal.name}</span>
          <fieldset className="flex flex-wrap gap-2" data-testid={`recipe-tag-${meal.id}`}>
            <legend className="sr-only">Dietas de {meal.name}</legend>
            {Object.entries(dietNames).map(([slug, name]) => {
              const chosen = tags[meal.id] ?? [];
              const checked = chosen.includes(slug);
              return (
                <label key={slug} className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => {
                      const diets = checked
                        ? chosen.filter((item) => item !== slug)
                        : [...chosen, slug];
                      api.saveDietTags(token, meal.id, {
                        diets: diets.filter((item): item is (typeof dietSlugs)[number] => (
                          (dietSlugs as readonly string[]).includes(item)
                        )),
                      })
                        .then(() => setTags((current) => ({ ...current, [meal.id]: diets })))
                        .catch(() => undefined);
                    }}
                  />
                  {name}
                </label>
              );
            })}
          </fieldset>
        </li>
      ))}
    </ul>
  );
}

/** Catalog recipes beside the member's own, with diet, occasion, and search (020/FR-009). */
export function CatalogRecipes({ activeDiet }: { activeDiet: string | null }) {
  const token = useToken();
  const [diet, setDiet] = useState(activeDiet ?? '');
  const [occasion, setOccasion] = useState('');
  const [q, setQ] = useState('');
  const [recipes, setRecipes] = useState<RecipeSummaryView[]>([]);
  useEffect(() => { setDiet(activeDiet ?? ''); }, [activeDiet]);
  useEffect(() => {
    let current = true;
    api.nutritionDietRecipes(token, {
      diet: diet || undefined,
      occasion: occasion || undefined,
      q: q || undefined,
    }).then((view) => {
      if (current) setRecipes(view.recipes);
    }).catch(() => {
      if (current) setRecipes([]);
    });
    return () => { current = false; };
  }, [token, diet, occasion, q]);
  return (
    <section className="space-y-3" data-testid="catalog-recipes">
      <h2 className="text-lg font-semibold">Catálogo</h2>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Filtrar por dieta"
          data-testid="recipe-filter-diet"
          className="rounded-lg border border-border bg-card px-2 py-2 text-sm"
          value={diet}
          onChange={(event) => setDiet(event.target.value)}
        >
          <option value="">Todas as dietas</option>
          {Object.entries(dietNames).map(([slug, name]) => (
            <option key={slug} value={slug}>{name}</option>
          ))}
        </select>
        <select
          aria-label="Filtrar por ocasião"
          data-testid="recipe-filter-occasion"
          className="rounded-lg border border-border bg-card px-2 py-2 text-sm"
          value={occasion}
          onChange={(event) => setOccasion(event.target.value)}
        >
          <option value="">Todas as ocasiões</option>
          {Object.entries(occasionNames).map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
        <Input
          aria-label="Buscar receita"
          data-testid="recipe-filter-search"
          placeholder="Buscar receita"
          value={q}
          onChange={(event) => setQ(event.target.value)}
        />
      </div>
      <p className="text-sm text-muted" data-testid="catalog-recipe-count">{recipes.length} receitas do catálogo</p>
      <RecipeCards recipes={recipes} />
    </section>
  );
}
