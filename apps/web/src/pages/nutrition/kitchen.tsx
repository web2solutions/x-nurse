import { useState } from 'react';
import { ChefHat, ChevronRight } from 'lucide-react';
import type { FoodShelfView } from '@x-nurse/contracts';
import { Button, type Toasts } from '@x-nurse/ui';
import { dietNames } from './diet-text';
import { kitchenAnswer, shelfTitle, shelvesOf } from './kitchen-data';
import { KitchenDishCard } from './kitchen-dish';
import { KitchenPantry } from './kitchen-pantry';
import { useHomeFoods, useKitchen } from './use-kitchen';
import { say } from '../../say';

/** One line on the catalog that says what can be cooked now, and opens the kitchen. */
export function KitchenLine({ activeDiet, onOpen }: {
  activeDiet: string | null; onOpen: () => void;
}) {
  const { data } = useKitchen(activeDiet);
  const ready = data?.pages[0]?.ready ?? 0;
  return (
    <button
      type="button"
      data-testid="kitchen-line"
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-primary-text hover:bg-elevated motion-reduce:transition-none"
    >
      <ChefHat className="size-6 shrink-0 text-accent" aria-hidden />
      <span className="flex-1 font-medium">
        {ready === 0
          ? say('Diga o que tem em casa e veja o que dá para cozinhar')
          : `${kitchenAnswer(1, ready, undefined)} ${say('com o que tem em casa')}`}
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
    </button>
  );
}

const Refused = ({ text, onRetry }: { text: string; onRetry: () => void }) => (
  <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
    <p>{text}</p>
    <Button size="sm" variant="outline" onClick={onRetry}>{say('Tentar de novo')}</Button>
  </div>
);

/** What is at home, and the dishes from the nearest to the farthest (029/FR-030). */
export function Kitchen({
  activeDiet, shelf, toasts, onFailure, onOpenMeal,
}: {
  activeDiet: string | null;
  shelf: FoodShelfView | undefined;
  toasts: Toasts;
  onFailure: (text: string | null) => void;
  onOpenMeal: (id: string) => void;
}) {
  const [everyDiet, setEveryDiet] = useState(false);
  const diet = everyDiet ? null : activeDiet;
  const { stored, foods, mark } = useHomeFoods(toasts, onFailure);
  const list = useKitchen(diet);
  const dishes = list.data?.pages.flatMap((page) => page.dishes) ?? [];
  const first = list.data?.pages[0];
  if (stored.isError) {
    return <Refused text={say('Não foi possível abrir a sua despensa.')} onRetry={() => { stored.refetch().catch(() => undefined); }} />;
  }
  if (stored.data === undefined) {
    return <p role="status" className="text-sm text-muted">{say('Abrindo a sua despensa…')}</p>;
  }
  return (
    <div className="space-y-6" data-testid="kitchen">
      <div className="space-y-1">
        <h2 role="status" className="text-2xl font-bold tracking-tight text-balance" data-testid="kitchen-answer">
          {kitchenAnswer(foods.length, first?.ready ?? 0, dishes[0])}
        </h2>
        <p className="text-muted">{say('Toque no que você tem. Os pratos mais perto de sair vêm primeiro.')}</p>
      </div>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[21rem_minmax(0,1fr)] lg:items-start">
        <KitchenPantry home={stored.data} foods={foods} shelf={shelf} onMark={mark} />
        <section aria-label={say('Pratos')} className="min-w-0 space-y-6" aria-busy={list.isFetching} data-testid="kitchen-dishes">
          {activeDiet === null ? null : (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <p className="text-muted">
                {everyDiet ? say('Pratos de todas as dietas.') : `${say('Pratos da sua dieta')}: ${dietNames[activeDiet]}.`}
              </p>
              <Button size="sm" variant="outline" data-testid="kitchen-diet" onClick={() => setEveryDiet(!everyDiet)}>
                {everyDiet ? `${say('Só')} ${dietNames[activeDiet]}` : say('Ver todas as dietas')}
              </Button>
            </div>
          )}
          {list.isError ? (
            <Refused text={say('Não foi possível abrir os pratos.')} onRetry={() => { list.refetch().catch(() => undefined); }} />
          ) : null}
          {list.data === undefined && !list.isError ? <p role="status" className="text-sm text-muted">{say('Procurando pratos…')}</p> : null}
          {first?.total === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">{say('Nenhum prato serve aqui. Um prato com alimento que você evita não aparece.')}</p>
          ) : null}
          {shelvesOf(dishes).map((group) => (
            <div key={group.missing} className="space-y-3">
              <h3 className="font-semibold">{shelfTitle(group.missing)}</h3>
              <ul className="grid gap-3 md:grid-cols-2">
                {group.dishes.map((dish) => (
                  <KitchenDishCard
                    key={dish.key}
                    dish={dish}
                    onMark={(food) => mark(food, true)}
                    onOpenMeal={onOpenMeal}
                  />
                ))}
              </ul>
            </div>
          ))}
          {!list.hasNextPage ? null : (
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="outline" data-testid="kitchen-more" disabled={list.isFetching} onClick={() => { list.fetchNextPage().catch(() => undefined); }}>{say('Ver mais pratos')}</Button>
              <p role="status" className="text-sm text-muted">{`${say('Mostrando')} ${dishes.length} ${say('de')} ${first?.total ?? 0} ${say('pratos')}`}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
