import { useState } from 'react';
import { Pencil } from 'lucide-react';
import type { ShelfFood } from '@x-nurse/contracts';
import {
  Button, Dialog, Field, Input,
} from '@x-nurse/ui';
import { formatNumber } from '../../format';
import { nutrientIn } from './amounts';
import { barcodeOf } from './barcode';
import { CodeCamera } from './code-camera';
import { barcodeCopy, labelDay, refusals } from './copy';
import { FoodThumb } from './food-thumb';
import { useFoodShelf } from './use-nutrition';
import { say } from '../../say';

/**
 * Finds the own food of a barcode (021/FR-002). A known code shows the food, its portion, and the
 * day of its label; a new one goes on to the form with the code and nothing else.
 */
export function CodeReader({
  action, onFood, onEdit, onNew, onClose,
}: {
  action: string;
  onFood: (food: ShelfFood) => void;
  onEdit: (food: ShelfFood) => void;
  onNew: (code: string) => void;
  onClose: () => void;
}) {
  const shelf = useFoodShelf();
  const [text, setText] = useState('');
  const [refused, setRefused] = useState(false);
  const [found, setFound] = useState<ShelfFood | null>(null);

  const look = (typed: string) => {
    const code = barcodeOf(typed);
    if (code === null || shelf.data === undefined) {
      setRefused(code === null);
      return;
    }
    const food = shelf.data.ownFoods.find(({ label }) => label?.barcode === code);
    if (food === undefined) {
      onNew(code);
    } else {
      setFound(food);
    }
  };
  const reader = () => {
    if (shelf.isError) {
      return (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>{say('Não foi possível abrir os seus alimentos.')}</p>
          <Button size="sm" variant="outline" onClick={() => { shelf.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
        </div>
      );
    }
    if (shelf.data === undefined) {
      return <p role="status" className="text-sm text-muted">{say('Abrindo os seus alimentos…')}</p>;
    }
    return (
      <div className="space-y-4">
        <CodeCamera onCode={look} />
        <form
          className="space-y-2"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            look(text);
          }}
        >
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Field label={say('Código de barras')} hint={barcodeCopy.digits}>
                {(id) => (
                  <Input
                    id={id}
                    data-autofocus
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={20}
                    aria-invalid={refused || undefined}
                    data-testid="barcode-text"
                    value={text}
                    onChange={(event) => {
                      setText(event.target.value);
                      setRefused(false);
                    }}
                  />
                )}
              </Field>
            </div>
            <Button type="submit" data-testid="barcode-find" disabled={text.trim() === ''}>{say('Buscar')}</Button>
          </div>
          {refused ? <p role="alert" className="text-sm text-danger">{refusals['barcode-invalid']}</p> : null}
        </form>
      </div>
    );
  };

  return (
    <Dialog key="barcode" open onClose={onClose} title={say('Ler código de barras')}>
      {found === null ? reader() : (
        <div className="space-y-4" data-testid="barcode-found">
          <div className="flex items-start gap-3">
            <FoodThumb name={found.name} category={found.category} className="size-12" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="text-base font-semibold">{found.name}</p>
              {found.brand === null ? null : <p className="text-muted">{found.brand}</p>}
              <p>{`${say('Porção de ')}${formatNumber(found.serving!.grams, found.serving!.grams % 1 === 0 ? 0 : 1)}${say(' g · ')}${formatNumber(nutrientIn(found, 'calories', found.serving!.grams), 0)} kcal`}</p>
              <p className="text-muted">{labelDay(found.label!.savedAt)}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button data-autofocus data-testid="barcode-use" onClick={() => onFood(found)}>{action}</Button>
            <Button variant="outline" onClick={() => onEdit(found)}>
              <Pencil />
              {say('O rótulo mudou')}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
