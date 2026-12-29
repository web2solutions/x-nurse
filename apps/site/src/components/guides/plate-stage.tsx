'use client';

import { useMemo, useState, type DragEvent } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { DomainStage, PropArt, type SceneSpec } from '@x-nurse/ui/scenes';
import Link from '../page-link';
import { useSiteSay } from '../site-locale-provider';
import {
  labelled, plateFull, plateProp, plateTotal, type PlateFood,
} from '../../lib/food-scenes';
import { guideStage } from './guide-stage';
import { MacroFacts } from './macro-facts';

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const SHELF = 12;

/** Put foods on the plate: each one adds its published 100 g (005/FR-028). */
export function PlateStage({ foods, starters, color }: {
  foods: PlateFood[];
  /** The foods on the shelf before a search; the first three open on the plate. */
  starters: string[];
  color: string;
}) {
  const say = useSiteSay();

  const [ids, setIds] = useState<string[]>(() => starters.slice(0, 3));
  const [term, setTerm] = useState('');
  const [over, setOver] = useState(false);
  const byId = useMemo(() => new Map(foods.map((food) => [food.id, food])), [foods]);
  const onPlate = ids.flatMap((id) => byId.get(id) ?? []);
  const total = plateTotal(onPlate);
  const plate = labelled(plateProp(total, color, plateFull(total)), total);
  const key = JSON.stringify(plate);
  const spec = useMemo<SceneSpec>(() => ({ kind: 'domains', figures: [JSON.parse(key)] }), [key]);
  const shelf = (term.trim()
    ? foods.filter(({ name }) => fold(name).includes(fold(term.trim())))
    : starters.flatMap((id) => byId.get(id) ?? [])
  ).slice(0, SHELF);
  const add = (id: string) => {
    if (byId.has(id)) setIds((own) => (own.includes(id) ? own : [...own, id]));
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    add(event.dataTransfer.getData('text/plain'));
  };
  return (
    <div data-testid="plate-stage" data-foods={onPlate.length} className="mx-auto mt-4 grid max-w-7xl items-center gap-6 px-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:px-8">
      <div
        onDragOver={(event) => { event.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={cn('rounded-[2rem] border-2 border-dashed transition-colors', over ? 'border-[var(--domain)]' : 'border-transparent')}
        data-testid="plate"
      >
        <DomainStage
          spec={spec}
          label={`${say('Prato com')} ${onPlate.length} ${say('alimentos em 3D')}`}
          selected={0}
          onPick={() => {}}
          className={guideStage}
          poster={<PropArt prop={plate} className="h-[85%]" />}
        />
        <div className="min-h-16" aria-live="polite"><MacroFacts macros={total} /></div>
      </div>
      <div>
        <label className="relative block">
          <span className="sr-only">{say('Buscar alimento')}</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder={`${say('Buscar em')} ${foods.length} ${say('alimentos')}`} className="h-12 w-full rounded-full border border-input bg-surface pl-12 pr-4 placeholder:text-muted" />
        </label>
        <ul className="mt-4 flex flex-wrap gap-2" aria-label={say('Alimentos')}>
          {shelf.map((food) => (
            <li key={food.id}>
              <button
                type="button"
                draggable
                onDragStart={(event) => event.dataTransfer.setData('text/plain', food.id)}
                onClick={() => add(food.id)}
                disabled={ids.includes(food.id)}
                className="inline-flex min-h-11 cursor-grab items-center gap-2 rounded-xl border border-border bg-card px-3 text-left text-sm font-semibold hover:border-[var(--domain)] disabled:cursor-default disabled:opacity-40"
              >
                <Plus className="size-4 shrink-0 text-[var(--domain)]" aria-hidden />{food.name}
              </button>
            </li>
          ))}
          {shelf.length === 0 ? <li className="py-3 text-muted">{say('Tente outro nome.')}</li> : null}
        </ul>
        <p className="mt-6 text-xs uppercase tracking-wider text-muted">{say('No prato, 100 g de cada')}</p>
        <ul className="mt-2 divide-y divide-border border-y border-border" aria-label={say('No prato')}>
          {onPlate.map((food) => (
            <li key={food.id} className="flex min-h-12 items-center justify-between gap-3">
              <Link href={food.href} className="min-w-0 truncate font-semibold hover:text-[var(--domain)]">{food.name}</Link>
              <button type="button" aria-label={`${say('Tirar')} ${food.name}`} onClick={() => setIds((own) => own.filter((id) => id !== food.id))} className="grid size-11 shrink-0 place-items-center text-muted hover:text-foreground"><X className="size-4" aria-hidden /></button>
            </li>
          ))}
          {onPlate.length === 0 ? <li className="flex min-h-12 items-center text-muted">{say('Toque ou arraste um alimento.')}</li> : null}
        </ul>
      </div>
    </div>
  );
}
