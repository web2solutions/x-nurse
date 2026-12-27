'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import {
  foodHref, foodParams, plateHref, type FoodQuery,
} from '../../lib/food-list';
import { suggestFoods, type FoodSuggestion } from '../../lib/food-suggestions';

/**
 * The search of the food list (023/FR-002). It suggests foods while the visitor types. A chosen
 * food goes to the plate; the typed text alone narrows the list. Without JavaScript it is a form.
 */
export function FoodSearch({ query, foods }: { query: FoodQuery; foods: FoodSuggestion[] }) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState(query.q);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // Another address can change the search; the field follows it.
  const [followed, setFollowed] = useState(query.q);
  if (followed !== query.q) {
    setFollowed(query.q);
    setText(query.q);
  }
  const shown = open ? suggestFoods(foods, text) : [];
  const visible = open && text.trim() !== '';
  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  /** A chosen food goes on the plate. The list and its filters stay as they are. */
  const choose = ({ id: food }: FoodSuggestion) => {
    close();
    setText(query.q);
    router.push(plateHref(query, food), { scroll: false });
  };
  const move = (by: number) => {
    setOpen(true);
    if (shown.length > 0) {
      setActive((current) => (
        current < 0 && by < 0 ? shown.length - 1 : (current + by + shown.length) % shown.length
      ));
    }
  };
  return (
    <form
      role="search"
      action="/alimentos"
      className="flex min-w-0 flex-1 gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const chosen = visible ? shown[active] : undefined;
        if (chosen) {
          choose(chosen);
        } else {
          close();
          router.push(foodHref(query, { q: text.trim() }), { scroll: false });
        }
      }}
    >
      {foodParams({ ...query, q: '' }).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          type="search"
          name="q"
          role="combobox"
          autoComplete="off"
          aria-label="Buscar alimento"
          aria-autocomplete="list"
          aria-expanded={visible}
          aria-controls={`${id}list`}
          aria-activedescendant={visible && active >= 0 ? `${id}${active}` : undefined}
          value={text}
          placeholder="Buscar alimento: frango…"
          className="h-11 w-full rounded-full border border-border bg-background/60 pl-11 pr-4 text-base hover:border-[var(--domain)] placeholder:text-muted"
          onChange={({ target }) => {
            setText(target.value);
            setActive(-1);
            setOpen(true);
          }}
          onBlur={close}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              move(event.key === 'ArrowDown' ? 1 : -1);
            } else if (event.key === 'Escape' && visible) {
              event.preventDefault();
              close();
            }
          }}
        />
        {visible ? (
          <ul id={`${id}list`} role="listbox" aria-label="Alimentos sugeridos" className="absolute inset-x-0 top-full z-50 mt-2 rounded-2xl border border-border bg-elevated p-1.5 shadow-2xl">
            {shown.map((food, index) => (
              <li
                key={food.id}
                id={`${id}${index}`}
                role="option"
                aria-selected={index === active}
                className={cn('flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 text-sm', index === active && 'bg-elevated')}
                onMouseEnter={() => setActive(index)}
                // The field keeps the focus, so the list is still there when the press ends.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(food)}
              >
                <span className="truncate font-semibold">{food.name}</span>
                <span className="shrink-0 text-xs text-muted">{food.group}</span>
              </li>
            ))}
            {shown.length === 0 ? <li role="option" aria-selected={false} aria-disabled className="px-3 py-3 text-sm text-muted">Nenhum alimento com esse nome.</li> : null}
          </ul>
        ) : null}
      </div>
    </form>
  );
}
