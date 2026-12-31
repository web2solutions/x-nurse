import {
  useDeferredValue, useEffect, useMemo, useState,
} from 'react';
import {
  ChevronLeft, ChevronRight, Plus, ScanBarcode, Scale, Search,
} from 'lucide-react';
import { useSearchParams } from 'react-router';
import type { ShelfFood } from '@x-nurse/contracts';
import {
  Button, Dialog, Input, Tabs, ToastViewport, Toasts, activeNow,
} from '@x-nurse/ui';
import { api } from '../../api';
import { NutritionNav, useToken } from '../nutrition-hooks';
import { keyOf, measuresOf } from './amounts';
import { CatalogRecipes, OwnRecipeTags } from './catalog-recipes';
import { CodeReader } from './code-reader';
import { foodsCopy, noFood } from './copy';
import { FoodCompare } from './food-compare';
import { FoodSheet } from './food-sheet';
import { Kitchen, KitchenLine } from './kitchen';
import { Notice } from './notice';
import { OwnFoodForm } from './own-food-form';
import { CategoryGrid, FoodRow } from './picker';
import {
  NoRecipes, RecipeEditor, RecipeList, type SavedMeal,
} from './recipes';
import { useFoodSearch, useFoodShelf, useRun } from './use-nutrition';
import { markFavorite } from './saved-meals';
import { partOf } from './shell';
import { say, spokenTree } from '../../say';

const parts = spokenTree([
  { id: 'casa', label: 'Em casa' },
  { id: 'catalogo', label: 'Catálogo' },
  { id: 'receitas', label: 'Receitas' },
  { id: 'meus', label: 'Meus' },
  { id: 'favoritos', label: 'Favoritos' },
  { id: 'evitar', label: 'Evitar' },
] as const);

type Part = (typeof parts)[number]['id'];

const partIds = parts.map(({ id }) => id);

const maximumCompared = 4;

type Open =
  | { view: 'sheet'; food: ShelfFood }
  | { view: 'own'; food: ShelfFood | null; code?: string }
  | { view: 'scan' }
  | { view: 'recipe'; meal: SavedMeal | null }
  | { view: 'compare' };

/** The catalog and everything the member keeps about foods (014/FR-045 to FR-047). */
export function NutritionFoodsPage() {
  const token = useToken();
  const [activeDiet, setActiveDiet] = useState<string | null>(null);
  const shelf = useFoodShelf();
  useEffect(() => {
    api.nutritionDiets(token)
      .then((view) => setActiveDiet(view.choice.dietSlug))
      .catch(() => undefined);
  }, [token]);
  const toasts = useMemo(() => new Toasts(activeNow), []);
  const { run, busy } = useRun(toasts);
  const [params, setParams] = useSearchParams();
  const part = partOf<Part>(params.get('parte'), partIds, 'casa');
  const setPart = (id: string) => setParams(id === 'casa' ? {} : { parte: id }, { replace: true });
  const [recipePart, setRecipePart] = useState<'suas' | 'catalogo'>('suas');
  const [text, setText] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [compared, setCompared] = useState<readonly ShelfFood[]>([]);
  const [open, setOpen] = useState<Open | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const query = useDeferredValue(text.trim());
  const { search, results } = useFoodSearch(shelf.data, query, category);
  const favorites = new Set(shelf.data?.favorites.map(keyOf));
  const avoided = new Set(shelf.data?.avoided.map(keyOf));
  const inCompare = new Set(compared.map(keyOf));
  const close = () => setOpen(null);
  const toggle = (food: ShelfFood) => setCompared(inCompare.has(keyOf(food))
    ? compared.filter((one) => keyOf(one) !== keyOf(food))
    : [...compared, food].slice(0, maximumCompared));

  const list = (foods: readonly ShelfFood[]) => (
    <ul className="grid gap-x-6 md:grid-cols-2">
      {foods.map((food) => {
        const key = keyOf(food);
        return (
          <FoodRow
            key={key}
            food={food}
            favorite={favorites.has(key)}
            avoided={avoided.has(key)}
            icon={<ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />}
            onAdd={() => setOpen({ view: 'sheet', food })}
            onFavorite={() => {
              run((access) => markFavorite(access, food, !favorites.has(key)))
                .then(setFailure).catch(() => undefined);
            }}
          >
            <Button
              variant={inCompare.has(key) ? 'secondary' : 'ghost'}
              size="icon"
              aria-pressed={inCompare.has(key)}
              aria-label={`${say('Comparar ')}${food.name}`}
              data-testid={`food-compare-${key}`}
              disabled={!inCompare.has(key) && compared.length === maximumCompared}
              onClick={() => toggle(food)}
            >
              <Scale />
            </Button>
          </FoodRow>
        );
      })}
    </ul>
  );
  const empty = (message: string) => (
    <p className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">{message}</p>
  );
  const searching = query !== '' || category !== null;

  const catalog = (
    <div className="space-y-4">
      <div className="relative max-w-xl">
        <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted" aria-hidden />
        <Input type="search" className="pl-9" aria-label={say('Buscar alimento')} placeholder={say('Buscar alimento')} autoComplete="off" data-testid="foods-search" value={text} onChange={(event) => setText(event.target.value)} />
      </div>
      {category === null ? null : (
        <Button variant="secondary" size="sm" onClick={() => setCategory(null)}>
          <ChevronLeft />
          {category}
        </Button>
      )}
      {searching ? null : <KitchenLine activeDiet={activeDiet} onOpen={() => setPart('casa')} />}
      {searching ? null : <CategoryGrid wide onChoose={setCategory} />}
      {searching && search.isPending ? <p role="status" className="text-sm text-muted">{say('Buscando alimentos…')}</p> : null}
      {search.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
          <p>{say('Não foi possível buscar alimentos.')}</p>
          <Button size="sm" variant="outline" onClick={() => { search.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
        </div>
      ) : null}
      {search.isSuccess && searching && results.length === 0
        ? empty(noFood(query, category)) : null}
      {searching ? list(results) : null}
    </div>
  );
  const kept = (foods: readonly ShelfFood[] | undefined, message: string) => (
    foods === undefined || foods.length === 0 ? empty(message) : list(foods)
  );

  const dialog = () => {
    if (open === null) {
      return null;
    }
    switch (open.view) {
      case 'sheet': {
        const { food } = open;
        return (
          <Dialog key="sheet" side open onClose={close} title={food.name} {...(food.brand === null ? {} : { description: food.brand })}>
            <FoodSheet
              food={food}
              measures={measuresOf(shelf.data, food)}
              favorite={favorites.has(keyOf(food))}
              avoided={avoided.has(keyOf(food))}
              run={run}
              busy={busy}
              onEdit={() => setOpen({ view: 'own', food })}
            />
          </Dialog>
        );
      }
      case 'own':
        return (
          <Dialog key="own" side open onClose={close} title={open.food === null ? say('Criar meu alimento') : say('Editar meu alimento')} description={say('Copie os valores do rótulo. Só você vê este alimento.')}>
            <OwnFoodForm food={open.food} code={open.code} run={run} busy={busy} onDone={close} />
          </Dialog>
        );
      case 'scan':
        return (
          <CodeReader
            action={say('Ver alimento')}
            onFood={(food) => setOpen({ view: 'sheet', food })}
            onEdit={(food) => setOpen({ view: 'own', food })}
            onNew={(code) => setOpen({ view: 'own', food: null, code })}
            onClose={close}
          />
        );
      case 'recipe':
        return (
          <Dialog key="recipe" side open onClose={close} title={open.meal === null ? say('Criar receita') : `${say('Editar ')}${open.meal.name}`}>
            <RecipeEditor
              meal={open.meal}
              shelf={shelf.data}
              run={run}
              busy={busy}
              onDone={close}
            />
          </Dialog>
        );
      default:
        return (
          <Dialog key="compare" side open onClose={close} title={say('Comparar alimentos')}>
            <FoodCompare
              foods={compared}
              shelf={shelf.data}
              onRemove={(food) => {
                toggle(food);
                if (compared.length <= 2) {
                  close();
                }
              }}
            />
          </Dialog>
        );
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <NutritionNav />
      <header className="flex flex-wrap items-center gap-2 max-sm:[&_button]:px-2.5 sm:gap-3">
        <h1 className="w-full text-2xl font-bold tracking-tight sm:w-auto sm:flex-1 sm:text-3xl">{say('Cozinha')}</h1>
        <Button variant="outline" data-testid="barcode-open" onClick={() => setOpen({ view: 'scan' })}>
          <ScanBarcode className="max-sm:hidden" />
          {say('Ler código')}
        </Button>
        <Button variant="outline" data-testid="own-food-new" onClick={() => setOpen({ view: 'own', food: null })}>
          <Plus />
          {say('Meu alimento')}
        </Button>
        <Button data-testid="recipe-new" onClick={() => setOpen({ view: 'recipe', meal: null })}>
          <Plus />
          {say('Receita')}
        </Button>
      </header>
      <Tabs tabs={[...parts]} value={part} onChange={setPart} label={say('Cozinha')} />
      {failure === null ? null : <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{failure}</p>}
      {shelf.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
          <p>{say('Não foi possível abrir o que você guardou.')}</p>
          <Button size="sm" variant="outline" onClick={() => { shelf.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
        </div>
      ) : null}
      {part === 'casa' ? (
        <Kitchen
          activeDiet={activeDiet}
          shelf={shelf.data}
          toasts={toasts}
          onFailure={setFailure}
          onOpenMeal={(id) => setOpen({
            view: 'recipe', meal: shelf.data?.savedMeals.find((meal) => meal.id === id) ?? null,
          })}
        />
      ) : null}
      {part === 'catalogo' ? catalog : null}
      {part === 'favoritos' ? kept(shelf.data?.favorites, say('Toque na estrela de um alimento para guardá-lo aqui.')) : null}
      {part === 'meus' ? kept(shelf.data?.ownFoods, say('Cadastre pelo rótulo o que você usa sempre.')) : null}
      {part === 'evitar' ? (
        <>
          <p className="text-sm text-muted" data-testid="allergen-notice">{foodsCopy.allergens}</p>
          {kept(shelf.data?.avoided, say('Abra um alimento e toque em Evitar. Ele aparece sinalizado quando você for registrar.'))}
        </>
      ) : null}
      {part === 'receitas' ? (
        <>
          <Tabs
            tabs={[{ id: 'suas', label: say('Suas') }, { id: 'catalogo', label: say('Catálogo') }]}
            value={recipePart}
            onChange={(id) => setRecipePart(partOf(id, ['suas', 'catalogo'] as const, 'suas'))}
            label={say('Receitas')}
          />
          {recipePart === 'suas' && !shelf.data?.savedMeals.length
            ? <NoRecipes onNew={() => setOpen({ view: 'recipe', meal: null })} /> : null}
          {recipePart === 'suas' ? (
            <>
              {shelf.data?.savedMeals.length ? <h2 className="text-xl font-semibold">{say('Suas receitas')}</h2> : null}
              <RecipeList
                meals={shelf.data?.savedMeals ?? []}
                run={run}
                busy={busy}
                onEdit={(meal) => setOpen({ view: 'recipe', meal })}
                onFailure={setFailure}
              />
              <OwnRecipeTags
                meals={shelf.data?.savedMeals ?? []}
                run={run}
                onFailure={setFailure}
              />
            </>
          ) : (
            <CatalogRecipes activeDiet={activeDiet} />
          )}
        </>
      ) : null}
      {compared.length === 0 ? null : (
        <div className="fixed inset-x-4 bottom-20 z-30 mx-auto flex max-w-xl flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-2xl lg:bottom-6" data-testid="compare-tray">
          <p className="min-w-0 flex-1 truncate text-sm" aria-live="polite">{compared.map(({ name }) => name).join(' · ')}</p>
          <Button variant="ghost" size="sm" onClick={() => setCompared([])}>{say('Limpar')}</Button>
          <Button size="sm" data-testid="compare-open" disabled={compared.length < 2} onClick={() => setOpen({ view: 'compare' })}>{compared.length < 2 ? say('Escolha mais um') : `${say('Comparar ')}${compared.length}`}</Button>
        </div>
      )}
      <Notice of={'foods'} />
      {dialog()}
      <ToastViewport toasts={toasts} />
    </div>
  );
}
