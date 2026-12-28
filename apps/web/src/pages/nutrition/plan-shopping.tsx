import { useState } from 'react';
import { ShoppingBasket } from 'lucide-react';
import { Card, cn } from '@x-nurse/ui';
import { api } from '../../api';
import { planCopy } from './copy';
import { FoodThumb } from './food-thumb';
import { massText, shoppingGroups, type ShoppingLine } from './plan-data';
import type { Run } from './use-nutrition';
import { say } from '../../say';

/** What to buy for the week, by food group, with what is already in the basket (014/FR-044). */
export function Shopping({
  lines, week, run, onFailure,
}: {
  lines: readonly ShoppingLine[];
  /** Any day of the week on the screen. */
  week: string;
  run: Run;
  onFailure: (text: string | null) => void;
}) {
  // A tick shows at once and the server confirms it; a refused one goes back.
  const [moving, setMoving] = useState<ReadonlyMap<string, boolean>>(new Map());
  const ticked = (line: ShoppingLine) => moving.get(line.key) ?? line.ticked;
  const tick = ({ key, foodName }: ShoppingLine, on: boolean) => {
    setMoving((now) => new Map(now).set(key, on));
    run(async (token) => {
      await api.tickShopping(token, { localDay: week, key, ticked: on });
      return {
        text: `${foodName} ${on ? say('na cesta') : say('fora da cesta')}`,
        undo: (bearer) => api.tickShopping(bearer, { localDay: week, key, ticked: !on }),
      };
    })
      .then(onFailure)
      .catch(() => undefined)
      .finally(() => setMoving((now) => new Map([...now].filter(([one]) => one !== key))));
  };
  return (
    <Card className="p-4 sm:p-5" data-testid="plan-shopping">
      <section aria-label={say('Lista de compras')} className="space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold">{say('Lista de compras')}</h2>
          {lines.length === 0 ? null : (
            <p className="text-sm tabular-nums text-muted" data-testid="shopping-count">{`${lines.filter(ticked).length} de ${lines.length}`}</p>
          )}
        </div>
        {lines.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted">
            <ShoppingBasket className="size-6 text-primary" aria-hidden />
            <p>
              {say('Nada para comprar de hoje até o fim da semana.')}
              {say(' Ponha um prato num dia e os alimentos aparecem aqui, já somados.')}
            </p>
          </div>
        ) : (
          <div className="gap-8 space-y-4 md:columns-2 xl:columns-3">
          {shoppingGroups(lines).map((group) => (
          <div key={group.name} className="break-inside-avoid">
            <h3 className="text-xs font-medium text-muted">{group.name}</h3>
            <ul>
              {group.lines.map((line) => (
                <li key={line.key}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-1 text-sm hover:bg-elevated" data-testid={`shopping-${line.key}`}>
                    <input
                      type="checkbox"
                      className="tick size-5 shrink-0"
                      checked={ticked(line)}
                      onChange={(event) => tick(line, event.target.checked)}
                    />
                    <FoodThumb name={line.foodName} category={group.name} className="size-8 bg-transparent" />
                    <span className={cn('min-w-0 flex-1', ticked(line) && 'text-muted line-through')}>{line.foodName}</span>
                    <span className="tabular-nums text-muted">{massText(line.grams)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
          ))}
          </div>
        )}
        {lines.length === 0 ? null : <p className="text-xs text-muted">{planCopy.shopping}</p>}
      </section>
    </Card>
  );
}
