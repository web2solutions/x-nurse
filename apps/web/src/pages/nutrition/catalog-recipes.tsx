import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { dietSlugs, recipePageSize, type RecipeSummaryView } from '@x-nurse/contracts';
import { Button, Card, Input } from '@x-nurse/ui';
import { api } from '../../api';
import { useToken } from '../nutrition-hooks';
import {
  dietNames, occasionNames, phaseText, portionText,
} from './diet-text';
import type { Run } from './use-nutrition';

type DietSlug = (typeof dietSlugs)[number];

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
    <div className="space-y-4">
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
                <p className="text-sm">{portionText(recipe)} por porção</p>
                {phaseText(recipe.phase) === null ? null : (
                  <p className="text-sm text-muted">{phaseText(recipe.phase)}</p>
                )}
              </Card>
            </Link>
          </li>
        ))}
      </ul>
      {recipes.length >= total ? null : (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" data-testid="recipes-more" disabled={busy} onClick={onMore}>Ver mais receitas</Button>
          <p role="status" className="text-sm text-muted">{`Mostrando ${recipes.length} de ${total}`}</p>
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
        <p>Não foi possível abrir as dietas das suas receitas.</p>
        <Button size="sm" variant="outline" onClick={() => { stored.refetch().catch(() => undefined); }}>Tentar de novo</Button>
      </div>
    );
  }
  if (stored.data === undefined) {
    return <p role="status" className="text-sm text-muted">Abrindo as dietas das suas receitas…</p>;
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
        onFailure(`A etiqueta ${dietNames[slug]} não foi salva e voltou ao que era. Tente de novo.`);
      }
    });
  };
  return (
    <ul className="space-y-2" data-testid="own-recipe-tags">
      {meals.map((meal) => (
        <li key={meal.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span>{meal.name}</span>
          <fieldset className="flex flex-wrap gap-2" data-testid={`recipe-tag-${meal.id}`}>
            <legend className="sr-only">Dietas de {meal.name}</legend>
            {Object.entries(dietNames).map(([slug, name]) => (
              <label key={slug} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={(tags[meal.id] ?? []).includes(slug)}
                  onChange={() => toggle(meal.id, slug)}
                />
                {name}
              </label>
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
    <section className="space-y-3" data-testid="catalog-recipes" aria-busy={list.isPlaceholderData}>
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
      {list.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>Não foi possível abrir as receitas do catálogo.</p>
          <Button size="sm" variant="outline" onClick={() => { list.refetch().catch(() => undefined); }}>Tentar de novo</Button>
        </div>
      ) : null}
      {list.data === undefined ? null : (
        <>
          <p className="text-sm text-muted" data-testid="catalog-recipe-count">{total} receitas do catálogo</p>
          <RecipeCards
            recipes={recipes}
            total={total}
            busy={list.isFetchingNextPage || list.isPlaceholderData}
            onMore={() => { list.fetchNextPage().catch(() => undefined); }}
          />
        </>
      )}
    </section>
  );
}
