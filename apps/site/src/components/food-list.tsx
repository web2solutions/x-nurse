'use client';

import type { PublicFoodSummary } from '@x-nurse/contracts';
import {
  ArrowDownAZ, ArrowUpRight, LayoutGrid, Search, Table2,
} from 'lucide-react';
import {
  Badge, EmptyState, buttonVariants, cn,
} from '@x-nurse/ui';
import { PropArt } from '@x-nurse/ui/scenes';
import { useAddress } from '../lib/address';
import { initialOf } from '../lib/catalog-query';
import { domainGuides } from '../lib/domain-guides';
import {
  dietLabel, foodHref, foodNameGap, foodOtherName, foodShortcut, foodSorts, foodTitle,
  glycemicCutoff, narrowFoods, readFoodQuery, searchFoods, type FoodQuery, type FoodSort,
} from '../lib/food-list';
import {
  bestRank, energyShares, macroNames, proteinPer100Kcal, rankings, type FoodRank,
} from '../lib/food-reading';
import { plateFoods, plateProp } from '../lib/food-scenes';
import { DietMark, GlycemicValue, NamesakeNotice } from './food-marks';
import { FoodBoard } from './guides/food-board';
import { FoodChoiceControl } from './guides/food-controls';
import { FoodStrip } from './guides/food-strip';
import { OpeningFrame } from './guides/guide-frame';
import { MacroBars } from './guides/macro-facts';
import { ListSearch } from './list-search';
import Link from './page-link';

const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

const chip = (active: boolean) => cn(
  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors',
  active ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted hover:bg-elevated',
);

const aside = 'public-surface h-fit min-w-0 space-y-6 p-4';

const tableMacros = [['calories', 'kcal'], ['protein', 'Proteína (g)'], ['carbohydrate', 'Carboidrato (g)'], ['fat', 'Gordura (g)']] as const;

const letterId = (letter: string) => `letra-${letter === '#' ? 'num' : letter}`;

/** What the four published values say about a food: each line is computed from them. */
function FoodReading({ food, rank }: { food: PublicFoodSummary; rank: FoodRank | null }) {
  if (!food.macros) return null;
  const shares = energyShares(food.macros);
  const density = proteinPer100Kcal(food.macros);
  return (
    <>
      <MacroBars macros={food.macros} shares={shares} />
      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
        {density === null ? null : (
          <div>
            <dt className="text-xs text-muted">Proteína em 100 kcal</dt>
            <dd className="font-semibold" data-testid="food-density">{decimal.format(density)} g</dd>
          </div>
        )}
        {rank ? (
          <div>
            <dt className="text-xs text-muted">Em {food.category.toLocaleLowerCase('pt-BR')}</dt>
            <dd className="font-semibold" data-testid="food-rank">{rank.place}º de {rank.of} em {macroNames[rank.macro].toLocaleLowerCase('pt-BR')}</dd>
          </div>
        ) : null}
      </dl>
    </>
  );
}

function FoodCard({ food, rank }: { food: PublicFoodSummary; rank: FoodRank | null }) {
  const title = foodTitle(food);
  const other = foodOtherName(food);
  const gap = foodNameGap(food);
  return (
    <Link href={`/alimentos/${encodeURIComponent(food.id)}`} data-design="food-card" className="public-surface-hover group flex flex-col rounded-2xl border border-border bg-card p-5 transition-colors hover:bg-elevated/40">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted">{food.category}</p>
          <h3 className="public-display mt-1 text-lg font-semibold tracking-tight group-hover:text-primary">{title}</h3>
          {food.duplicateName ? <NamesakeNotice /> : null}
          {other ? <p className="mt-1 text-sm text-muted">{other}</p> : null}
          {food.scientificName ? <p className="mt-1 text-sm italic text-muted">{food.scientificName}</p> : null}
        </div>
        <ArrowUpRight className="size-4 shrink-0 text-muted group-hover:text-primary" aria-hidden />
      </div>
      {food.macros ? (
        <div className="mt-2 flex items-end justify-between gap-4">
          <p className="leading-none">
            <span className="public-display text-4xl" data-macro="calories">{decimal.format(food.macros.calories)}</span>
            <span className="ml-1.5 text-sm text-muted">kcal em 100 g</span>
          </p>
          <PropArt prop={plateProp(food.macros, domainGuides.food.color)} className="-mt-4 h-20 shrink-0" />
        </div>
      ) : null}
      <FoodReading food={food} rank={rank} />
      <GlycemicValue food={food} />
      {food.diets.length === 0 ? null : (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Dietas com este alimento">
          {food.diets.slice(0, 3).map((diet) => (
            <li key={diet}>
              <DietMark slug={diet} />
            </li>
          ))}
          {food.diets.length > 3 ? (
            <li>
              <details>
                <summary className="cursor-pointer text-xs text-primary">Ver dietas</summary>
                <ul className="mt-1 flex flex-wrap gap-1.5">
                  {food.diets.slice(3).map((diet) => (
                    <li key={diet}>
                      <DietMark slug={diet} />
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ) : null}
        </ul>
      )}
      {gap ? <Badge variant="warning" className="mt-3 w-fit">nome em {gap} em falta</Badge> : null}
    </Link>
  );
}

function FoodTable({ list }: { list: PublicFoodSummary[] }) {
  const firstOf = new Map<string, string>();
  list.forEach((food) => {
    const letter = initialOf(foodTitle(food));
    if (!firstOf.has(letter)) firstOf.set(letter, food.id);
  });
  return (
    <div>
      {firstOf.size > 1 ? (
        <nav aria-label="Índice de A a Z" className="mb-3 flex flex-wrap gap-1">
          {[...firstOf.keys()].map((letter) => (
            <a key={letter} href={`#${letterId(letter)}`} className="grid size-8 place-items-center rounded-md border border-border font-mono text-xs text-muted hover:bg-elevated hover:text-foreground">{letter}</a>
          ))}
        </nav>
      ) : null}
      <div className="min-w-0 rounded-2xl border border-border">
        <table className="w-full table-fixed text-left text-sm [overflow-wrap:anywhere] max-xl:block">
          <caption className="sr-only">Alimentos publicados neste recorte, com valores para 100 g</caption>
          <thead className="bg-surface text-xs uppercase tracking-wider text-muted max-xl:sr-only">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Nome</th>
              <th scope="col" className="px-4 py-3 font-medium">Outro nome</th>
              <th scope="col" className="px-4 py-3 font-medium">Categoria</th>
              {tableMacros.map(([key, label]) => <th key={key} scope="col" className="px-4 py-3 text-right font-medium">{label}</th>)}
            </tr>
          </thead>
          <tbody className="max-xl:block">
            {list.map((food) => {
              const letter = initialOf(foodTitle(food));
              const anchor = firstOf.get(letter) === food.id ? letterId(letter) : undefined;
              const gap = foodNameGap(food);
              return (
                <tr key={food.id} id={anchor} className="scroll-mt-32 border-t border-border hover:bg-elevated/40 max-xl:grid max-xl:grid-cols-2">
                  <th scope="row" className="px-4 py-3 font-medium max-xl:col-span-2">
                    <Link href={`/alimentos/${encodeURIComponent(food.id)}`} className="hover:text-primary">{foodTitle(food)}</Link>
                    {food.duplicateName ? <NamesakeNotice /> : null}
                    <GlycemicValue food={food} />
                    {gap ? <span className="mt-1 block text-xs font-normal text-muted">nome em {gap} em falta</span> : null}
                  </th>
                  <td className="px-4 py-3 text-muted">
                    <span aria-hidden className="block text-xs xl:hidden">Outro nome</span>
                    {foodOtherName(food) ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-muted">
                    <span aria-hidden className="block text-xs xl:hidden">Categoria</span>
                    {food.category}
                  </td>
                  {tableMacros.map(([key, label]) => (
                    <td key={key} className="px-4 py-3 font-mono xl:text-right">
                      <span aria-hidden className="block font-sans text-xs text-muted xl:hidden">{label}</span>
                      {food.macros ? decimal.format(food.macros[key]) : '—'}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The public food bank. Each card opens the guide of that food. */
export function FoodList({ bank }: { bank: PublicFoodSummary[] }) {
  const query = readFoodQuery(useAddress());
  const list = narrowFoods(searchFoods(bank, query.q), query);
  const counts = new Map<string, number>();
  bank.forEach((food) => counts.set(food.category, (counts.get(food.category) ?? 0) + 1));
  const categories = [...counts.entries()].sort((left, right) => left[0].localeCompare(right[0], 'pt'));
  const dietCounts = new Map<string, number>();
  bank.forEach((food) => food.diets.forEach((diet) => {
    dietCounts.set(diet, (dietCounts.get(diet) ?? 0) + 1);
  }));
  const diets = [...dietCounts.entries()].sort((left, right) => left[0].localeCompare(right[0], 'pt'));
  const glycemicReady = glycemicCutoff !== null && bank.some((food) => food.glycemicIndex !== null);
  const to = (change: Partial<FoodQuery>) => foodHref(query, change);
  const filtered = Boolean(query.q || query.categoria || query.dieta || query.glicemia);
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 lg:px-8" data-design="public-nutrition">
      <p className="sr-only" data-testid="guide-kicker">Guia de alimentos</p>
      <OpeningFrame kind="food" title="alimentos" total={list.length} guide={bank.some(({ macros }) => macros)} overlap={false}>
        <FoodBoard
          key={`${query.q}|${query.categoria}|${query.dieta}|${query.glicemia}`}
          rankings={rankings(plateFoods(list))}
          color={domainGuides.food.color}
          compact
        />
        <FoodStrip
          key={`strip|${query.q}|${query.categoria}|${query.dieta}|${query.glicemia}`}
          items={list.map((food) => ({
            id: food.id,
            label: foodShortcut(food),
            href: `/alimentos/${encodeURIComponent(food.id)}`,
          }))}
        />
        <div className="grid gap-4 px-4 pb-4 sm:grid-cols-2 sm:px-8">
          <FoodChoiceControl
            label="Grupo"
            chosen={query.categoria}
            choices={[
              { id: '', label: 'Todos', href: to({ categoria: '' }) },
              ...categories.map(([name, count]) => ({
                id: name, label: name, href: to({ categoria: name }), count,
              })),
            ]}
          />
          <FoodChoiceControl
            label="Dieta"
            chosen={query.dieta}
            choices={[
              { id: '', label: 'Todas', href: to({ dieta: '' }) },
              ...diets.map(([name, count]) => ({
                id: name, label: dietLabel(name), href: to({ dieta: name }), count,
              })),
            ]}
          />
        </div>
      </OpeningFrame>
      <div className="mt-8 grid gap-8">
        <aside aria-label="Filtros" className={aside}>
          <ListSearch
            id="alimento-q"
            label="Buscar pelo nome"
            placeholder="Nome ou apelido"
            query={query.q}
            hrefOf={(q) => to({ q })}
          />
          {glycemicReady ? (
            <nav aria-label="Índice glicêmico" className="flex flex-wrap gap-1.5">
              <Link href={to({ glicemia: '' })} className={chip(!query.glicemia)}>Todos</Link>
              <Link href={to({ glicemia: 'baixo' })} className={chip(query.glicemia === 'baixo')}>Baixo índice glicêmico</Link>
              <Link href={to({ glicemia: 'alto' })} className={chip(query.glicemia === 'alto')}>Alto índice glicêmico</Link>
            </nav>
          ) : null}
          {filtered ? <Link href={to({
            q: '', categoria: '', dieta: '', glicemia: '',
          })} className="block text-xs text-primary hover:underline">Limpar todos os filtros</Link> : null}
        </aside>
        <section aria-label="Resultados" className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">{list.length} {list.length === 1 ? 'item' : 'itens'}</p>
            <div className="flex flex-wrap items-center gap-3">
              <nav aria-label="Ordenar por" className="flex flex-wrap items-center gap-1.5">
                <ArrowDownAZ className="size-4 text-muted" aria-hidden />
                {(Object.keys(foodSorts) as FoodSort[]).map((key) => (
                  <Link key={key} href={to({ ordem: key })} className={chip(query.ordem === key)} aria-current={query.ordem === key ? 'true' : undefined}>{foodSorts[key]}</Link>
                ))}
              </nav>
              <nav aria-label="Modo de exibição" className="flex gap-1">
                <Link href={to({ vista: 'grade' })} className={chip(query.vista === 'grade')} aria-current={query.vista === 'grade' ? 'true' : undefined}><LayoutGrid className="size-3.5" aria-hidden />Grade</Link>
                <Link href={to({ vista: 'tabela' })} className={chip(query.vista === 'tabela')} aria-current={query.vista === 'tabela' ? 'true' : undefined}><Table2 className="size-3.5" aria-hidden />Tabela</Link>
              </nav>
            </div>
          </div>
          {list.length === 0 ? (
            <EmptyState
              icon={<Search />}
              title="Nada encontrado"
              description="Nenhum alimento combina com essa busca nesta categoria."
              action={<Link href={to({ q: '', categoria: '' })} className={buttonVariants({ variant: 'outline' })}>Limpar filtros</Link>}
            />
          ) : null}
          {list.length > 0 && query.vista === 'tabela' ? <FoodTable list={list} /> : null}
          {list.length > 0 && query.vista === 'grade' ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((food) => (
                <FoodCard key={food.id} food={food} rank={bestRank(food, list)} />
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
