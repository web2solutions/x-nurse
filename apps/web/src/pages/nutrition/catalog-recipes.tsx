import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { dietSlugs, recipePageSize, type RecipeSummaryView } from '@x-nurse/contracts';
import { Button, Input, cn } from '@x-nurse/ui';
import { DishPlate } from '@x-nurse/ui/dish';
import { api } from '../../api';
import { formatNumber } from '../../format';
import { useToken } from '../nutrition-hooks';
import { Chips, ToggleChip } from './chips';
import { dietNames, occasionNames, phaseText } from './diet-text';
import { groupDishes, waysInto, type DishGroup } from './dish-data';
import { ShareLegend } from './dish-numbers';
import { mealOfRecipe } from './meal-data';
import { DishFacts } from './meal-profile';
import type { Run } from './use-nutrition';
import { say } from '../../say';

type DietSlug = (typeof dietSlugs)[number];

const cardFace = 'flex h-full flex-col rounded-2xl border border-border bg-card p-3 sm:p-4';
const cardLink = 'transition-colors hover:border-primary-text hover:bg-elevated motion-reduce:transition-none';

function DishFace({ group }: { group: DishGroup }) {
  const { shown } = group;
  const energies = group.recipes.flatMap(({ calories }) => calories ?? []);
  const [least, most] = [Math.min(...energies), Math.max(...energies)];
  return (
    <>
      <DishPlate foods={shown.plate} className="mx-auto max-w-48" />
      <h3 className="mt-3 font-semibold leading-snug text-balance">{group.dish}</h3>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2 tabular-nums">
        {energies.length === 0 ? <span className="text-sm text-muted">{say('Energia não publicada')}</span> : (
          <span className="text-lg font-bold">
            {`${least === most ? '' : `${formatNumber(least, 0)} a `}${formatNumber(most, 0)} kcal`}
          </span>
        )}
      </p>
      <div className="mt-2"><DishFacts meal={mealOfRecipe(shown)} /></div>
    </>
  );
}

/** A dish once, with a way into each of its recipes. */
function DishCard({ group }: { group: DishGroup }) {
  const ways = waysInto(group, Object.keys(occasionNames));
  const [only] = ways;
  if (ways.length === 1 && only !== undefined) {
    return (
      <Link to={`/nutricao/receitas/${only.id}`} data-testid={`catalog-recipe-${only.id}`} className={cn(cardFace, cardLink)}>
        <DishFace group={group} />
        <span className="mt-3 text-sm text-muted">
          {occasionNames[only.occasion]}
          {phaseText(only.phase) === null ? null : ` · ${phaseText(only.phase)}`}
        </span>
      </Link>
    );
  }
  return (
    <div className={cardFace}>
      <DishFace group={group} />
      {phaseText(group.shown.phase) === null ? null : (
        <p className="mt-2 text-xs text-muted">{phaseText(group.shown.phase)}</p>
      )}
      <ul className="-mx-1 mt-3 border-t border-border pt-2 text-sm">
        {ways.map((recipe) => (
          <li key={recipe.id}>
            <Link
              to={`/nutricao/receitas/${recipe.id}`}
              data-testid={`catalog-recipe-${recipe.id}`}
              className="flex min-h-9 items-center justify-between gap-2 rounded-lg px-2 hover:bg-elevated"
            >
              <span className="font-medium text-primary-text">{occasionNames[recipe.occasion]}</span>
              {recipe.calories === null ? null : (
                <span className="text-muted tabular-nums">{`${formatNumber(recipe.calories, 0)} kcal`}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The recipes drawn so far, and the way to ask for more (029/AC-031.1). */
export function RecipeCards({
  recipes, total, busy = false, onMore,
}: {
  recipes: readonly RecipeSummaryView[];
  total: number;
  busy?: boolean;
  onMore: () => void;
}) {
  return (
    <div className="space-y-5">
      <ShareLegend />
      <ul className="grid gap-3 min-[360px]:grid-cols-2 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
        {groupDishes(recipes).map((group) => <li key={group.key}><DishCard group={group} /></li>)}
      </ul>
      {recipes.length >= total ? null : (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" data-testid="recipes-more" disabled={busy} onClick={onMore}>{say('Ver mais receitas')}</Button>
          <p role="status" className="text-sm text-muted" data-testid="recipes-drawn">{`${say('Mostrando ')}${recipes.length} de ${total} receitas`}</p>
        </div>
      )}
    </div>
  );
}

const flipped = (diets: readonly string[], slug: string): string[] => (
  diets.includes(slug) ? diets.filter((one) => one !== slug) : [...diets, slug]
);

const isDietSlug = (slug: string): slug is DietSlug => (
  (dietSlugs as readonly string[]).includes(slug)
);

/** Tags one or more diets on a recipe the member already saved (020/FR-011). */
export function OwnRecipeTags({ meals, run, onFailure }: {
  meals: readonly { id: string; name: string }[];
  run: Run;
  onFailure: (text: string | null) => void;
}) {
  const token = useToken();
  const stored = useQuery({
    queryKey: ['nutrition-diet-tags', token],
    queryFn: () => api.dietTags(token),
    gcTime: 0,
  });
  const [tags, setTags] = useState<Record<string, readonly string[]>>({});
  /** What the server has. Each save starts from it, one at a time, so none erases another. */
  const saved = useRef<Record<string, readonly string[]>>({});
  const queue = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (stored.data !== undefined) {
      saved.current = Object.fromEntries(stored.data.meals.map(({ id, diets }) => [id, diets]));
      setTags(saved.current);
    }
  }, [stored.data]);
  if (meals.length === 0) {
    return null;
  }
  if (stored.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
        <p>{say('Não foi possível abrir as dietas das suas receitas.')}</p>
        <Button size="sm" variant="outline" onClick={() => { stored.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
      </div>
    );
  }
  if (stored.data === undefined) {
    return <p role="status" className="text-sm text-muted">{say('Abrindo as dietas das suas receitas…')}</p>;
  }
  const flip = (id: string, slug: string) => setTags((now) => ({
    ...now, [id]: flipped(now[id] ?? [], slug),
  }));
  const toggle = (id: string, slug: string) => {
    flip(id, slug);
    queue.current = queue.current.then(async () => {
      const diets = flipped(saved.current[id] ?? [], slug);
      const reason = await run((bearer) => (
        api.saveDietTags(bearer, id, { diets: diets.filter(isDietSlug) })
      ));
      if (reason === null) {
        saved.current = { ...saved.current, [id]: diets };
        onFailure(null);
      } else {
        flip(id, slug);
        onFailure(`${say('A etiqueta ')}${dietNames[slug]}${say(' não foi salva e voltou ao que era. Tente de novo.')}`);
      }
    });
  };
  return (
    <ul className="space-y-4" data-testid="own-recipe-tags">
      {meals.map((meal) => (
        <li key={meal.id} className="space-y-2 text-sm">
          <p className="font-medium">{`${meal.name}${say(' serve para')}`}</p>
          <fieldset className="flex flex-wrap gap-2" data-testid={`recipe-tag-${meal.id}`}>
            <legend className="sr-only">{say('Dietas de')} {meal.name}</legend>
            {Object.entries(dietNames).map(([slug, name]) => (
              <ToggleChip
                key={slug}
                label={name}
                checked={(tags[meal.id] ?? []).includes(slug)}
                onChange={() => toggle(meal.id, slug)}
              />
            ))}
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
  useEffect(() => { setDiet(activeDiet ?? ''); }, [activeDiet]);
  const list = useInfiniteQuery({
    queryKey: ['nutrition-diet-recipes', token, diet, occasion, q],
    queryFn: ({ pageParam }) => api.nutritionDietRecipes(token, {
      diet, occasion, q, limit: recipePageSize, ...(pageParam === null ? {} : { after: pageParam }),
    }),
    initialPageParam: null as string | null,
    getNextPageParam: ({ next }) => next,
    placeholderData: keepPreviousData,
  });
  const recipes = list.data?.pages.flatMap((page) => page.recipes) ?? [];
  const total = list.data?.pages.at(-1)?.total ?? 0;
  return (
    <section className="space-y-5" data-testid="catalog-recipes" aria-busy={list.isPlaceholderData}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h2 className="text-xl font-semibold">{say('Pratos do catálogo')}</h2>
          <p className="text-sm text-muted" data-testid="catalog-recipe-count" role="status">
            {list.data === undefined ? say('Abrindo as receitas…') : `${total}${say(' receitas do catálogo')}`}
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Input
            aria-label={say('Buscar receita')}
            data-testid="recipe-filter-search"
            placeholder={say('Buscar receita')}
            className="min-w-0 flex-1 sm:w-60"
            value={q}
            onChange={(event) => setQ(event.target.value)}
          />
          <select
            aria-label={say('Filtrar por dieta')}
            data-testid="recipe-filter-diet"
            className="rounded-lg border border-border bg-card px-3 py-2 text-sm"
            value={diet}
            onChange={(event) => setDiet(event.target.value)}
          >
            <option value="">{say('Todas as dietas')}</option>
            {Object.entries(dietNames).map(([slug, name]) => (
              <option key={slug} value={slug}>{name}</option>
            ))}
          </select>
        </div>
      </div>
      <Chips
        quiet
        legend={say('Filtrar por ocasião')}
        name="recipe-occasion"
        value={occasion}
        onChange={setOccasion}
        options={[
          { value: '', label: say('Tudo') },
          ...Object.entries(occasionNames).map(([value, label]) => ({ value, label })),
        ]}
      />
      {list.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>{say('Não foi possível abrir as receitas do catálogo.')}</p>
          <Button size="sm" variant="outline" onClick={() => { list.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
        </div>
      ) : null}
      {list.data === undefined ? null : (
        <RecipeCards
          recipes={recipes}
          total={total}
          busy={list.isFetchingNextPage || list.isPlaceholderData}
          onMore={() => { list.fetchNextPage().catch(() => undefined); }}
        />
      )}
    </section>
  );
}
