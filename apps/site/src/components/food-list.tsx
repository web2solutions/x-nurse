'use client';

import { ArrowUpRight, Search } from 'lucide-react';
import { Badge, EmptyState, buttonVariants } from '@x-nurse/ui';
import type { PublicFoodSummary } from '@x-nurse/contracts';
import { PropArt } from '@x-nurse/ui/scenes';
import type { Locale } from '@x-nurse/i18n';
import Link from './page-link';
import { useAddress } from '../lib/address';
import { useSiteLocale } from './site-locale-provider';
import type { DietNote } from './guides/diet-info';
import { DietMarks, GlycemicValue, NamesakeNotice } from './food-marks';
import { siteLower, siteNumber, siteSay } from '../lib/site-say';
import SiteLocale from '../lib/site-locale';
import { initialOf } from '../lib/catalog-query';
import {
  activeFoodFilters, clearFoodFilters, foodHref, foodNameGap, foodOptions,
  foodOtherName, foodTitle, narrowFoods, readFoodQuery, searchFoods,
  chosenFood, moreHref, shownFoods,
} from '../lib/food-list';
import { domainGuides } from '../lib/domain-guides';
import {
  bestRank, energyShares, macroNames, proteinPer100Kcal, foodMeasure, type FoodRank,
} from '../lib/food-reading';
import { boardFoods, plateProp } from '../lib/food-scenes';
import { OpeningFrame } from './guides/guide-frame';
import { MacroBars } from './guides/macro-bars';
import { ActiveFoodFilters, FoodListBar } from './guides/food-list-bar';
import { foodSuggestions } from '../lib/food-suggestions';
import { fold } from '../lib/search';
import { FoodBoard } from './guides/food-board';
import { FoodControls } from './guides/food-controls';

const portionNote = 'Dieta pelo tipo de alimento. A porção também conta.';

const tableMacros = [['calories', 'kcal'], ['protein', 'Proteína (g)'], ['carbohydrate', 'Carboidrato (g)'], ['fat', 'Gordura (g)']] as const;

const letterId = (letter: string) => `letra-${letter === '#' ? 'num' : letter}`;

/** What the four published values say about a food: each line is computed from them. */
function FoodReading({ food, rank, locale }: {
  food: PublicFoodSummary; rank: FoodRank | null; locale: Locale;
}) {
  if (!food.macros) return null;
  const shares = energyShares(food.macros);
  const density = proteinPer100Kcal(food.macros);
  return (
    <>
      <MacroBars macros={food.macros} shares={shares} locale={locale} />
      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
        {density === null ? null : (
          <div>
            <dt className="text-xs text-muted">{siteSay(locale, 'Proteína em 100 kcal')}</dt>
            <dd className="font-semibold" data-testid="food-density">{siteNumber(locale, density, 1)} g</dd>
          </div>
        )}
        {rank ? (
          <div>
            <dt className="text-xs text-muted">{siteSay(locale, 'Em')} {siteLower(locale, siteSay(locale, food.category))}</dt>
            <dd className="font-semibold" data-testid="food-rank">{rank.place}{siteSay(locale, 'º de')} {rank.of} {siteSay(locale, 'em')} {siteLower(locale, siteSay(locale, macroNames[rank.macro]))}</dd>
          </div>
        ) : null}
      </dl>
    </>
  );
}

function FoodCard({
  food, rank, diet, locale,
}: { food: PublicFoodSummary; rank: FoodRank | null; diet: string; locale: Locale }) {
  const title = foodTitle(food, locale);
  const other = foodOtherName(food, locale);
  const gap = foodNameGap(food);
  return (
    <article data-design="food-card" className="public-surface-hover group relative flex flex-col rounded-2xl border border-border bg-card p-5 transition-colors hover:bg-elevated/40">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted">{siteSay(locale, food.category)}</p>
          <h3 className="public-display mt-1 text-lg font-semibold tracking-tight group-hover:text-primary">
            <Link href={SiteLocale.publicPath(locale, `/alimentos/${encodeURIComponent(food.id)}`)} className="after:absolute after:inset-0 after:rounded-2xl">{title}</Link>
          </h3>
          {food.duplicateName ? <NamesakeNotice locale={locale} /> : null}
          {other ? <p className="mt-1 text-sm text-muted">{other}</p> : null}
          {food.scientificName ? <p className="mt-1 text-sm italic text-muted">{food.scientificName}</p> : null}
        </div>
        <ArrowUpRight className="size-4 shrink-0 text-muted group-hover:text-primary" aria-hidden />
      </div>
      {food.macros ? (
        <div className="mt-2 flex items-end justify-between gap-4">
          <p className="leading-none">
            <span className="public-display text-4xl" data-macro="calories">{siteNumber(locale, food.macros.calories, 1)}</span>
            <span className="ml-1.5 text-sm text-muted">{siteSay(locale, 'kcal em 100 g')}</span>
          </p>
          <PropArt prop={plateProp(food.macros, domainGuides.food.color)} className="-mt-4 h-20 shrink-0" />
        </div>
      ) : null}
      <FoodReading food={food} rank={rank} locale={locale} />
      <GlycemicValue food={food} locale={locale} />
      <DietMarks diets={food.diets} first={diet} limit={3} locale={locale} />
      {gap ? <Badge variant="warning" className="mt-3 w-fit">{siteSay(locale, 'nome em')} {siteSay(locale, gap)} {siteSay(locale, 'em falta')}</Badge> : null}
    </article>
  );
}

function FoodTable({ list, locale }: { list: PublicFoodSummary[]; locale: Locale }) {
  const firstOf = new Map<string, string>();
  list.forEach((food) => {
    const letter = initialOf(foodTitle(food, locale));
    if (!firstOf.has(letter)) firstOf.set(letter, food.id);
  });
  return (
    <div>
      {firstOf.size > 1 ? (
        <nav aria-label={siteSay(locale, 'Índice de A a Z')} className="mb-3 flex flex-wrap gap-1">
          {[...firstOf.keys()].map((letter) => (
            <a key={letter} href={`#${letterId(letter)}`} className="grid size-8 place-items-center rounded-md border border-border font-mono text-xs text-muted hover:bg-elevated hover:text-foreground">{letter}</a>
          ))}
        </nav>
      ) : null}
      <div className="min-w-0 rounded-2xl border border-border">
        <table className="w-full table-fixed text-left text-sm [overflow-wrap:anywhere] max-xl:block">
          <caption className="sr-only">{siteSay(locale, 'Alimentos publicados neste recorte, com valores para 100 g')}</caption>
          <thead className="bg-surface text-xs uppercase tracking-wider text-muted max-xl:sr-only">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">{siteSay(locale, 'Nome')}</th>
              <th scope="col" className="px-4 py-3 font-medium">{siteSay(locale, 'Outro nome')}</th>
              <th scope="col" className="px-4 py-3 font-medium">{siteSay(locale, 'Categoria')}</th>
              {tableMacros.map(([key, label]) => <th key={key} scope="col" className="px-4 py-3 text-right font-medium">{siteSay(locale, label)}</th>)}
            </tr>
          </thead>
          <tbody className="max-xl:block">
            {list.map((food) => {
              const letter = initialOf(foodTitle(food, locale));
              const anchor = firstOf.get(letter) === food.id ? letterId(letter) : undefined;
              const gap = foodNameGap(food);
              return (
                <tr key={food.id} id={anchor} className="scroll-mt-32 border-t border-border hover:bg-elevated/40 max-xl:grid max-xl:grid-cols-2">
                  <th scope="row" className="px-4 py-3 font-medium max-xl:col-span-2">
                    <Link href={SiteLocale.publicPath(locale, `/alimentos/${encodeURIComponent(food.id)}`)} className="hover:text-primary">{foodTitle(food, locale)}</Link>
                    {food.duplicateName ? <NamesakeNotice locale={locale} /> : null}
                    <GlycemicValue food={food} locale={locale} />
                    {gap ? <span className="mt-1 block text-xs font-normal text-muted">{siteSay(locale, 'nome em')} {siteSay(locale, gap)} {siteSay(locale, 'em falta')}</span> : null}
                  </th>
                  <td className="px-4 py-3 text-muted">
                    <span aria-hidden className="block text-xs xl:hidden">{siteSay(locale, 'Outro nome')}</span>
                    {foodOtherName(food, locale) ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-muted">
                    <span aria-hidden className="block text-xs xl:hidden">{siteSay(locale, 'Categoria')}</span>
                    {siteSay(locale, food.category)}
                  </td>
                  {tableMacros.map(([key, label]) => (
                    <td key={key} className="px-4 py-3 font-mono xl:text-right">
                      <span aria-hidden className="block font-sans text-xs text-muted xl:hidden">{siteSay(locale, label)}</span>
                      {food.macros ? siteNumber(locale, food.macros[key], 1) : '—'}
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

/** The public food bank: the opening narrows and ranks it, and each card opens a food. */
export function FoodList({
  bank, notes, notesFailed, selection,
}: {
  selection?: Record<string, string>; bank: PublicFoodSummary[];
  notes: DietNote[]; notesFailed: boolean;
}) {
  const locale = useSiteLocale();
  const params = useAddress(selection);
  const query = readFoodQuery(params);
  const matched = searchFoods(bank, query.q);
  const list = narrowFoods(matched, query, locale);
  const { groups, diets, glycemic } = foodOptions(bank, matched, query);
  const filters = activeFoodFilters(query).map((filter) => ({
    ...filter,
    href: SiteLocale.publicHref(locale, filter.href),
  }));
  const clear = clearFoodFilters(query);
  const noun = list.length === 1 ? 'alimento' : 'alimentos';
  const served = boardFoods(list, locale);
  const onPlate = chosenFood(params);
  const wanted = bank.find(({ id }) => id === onPlate)
    ?? list.find((food) => fold(foodTitle(food, locale)) === fold(query.q));
  const searched = wanted ? boardFoods([wanted], locale)[0] ?? null : null;
  const shown = list.slice(0, shownFoods(params));
  const publicClear = (() => {
    const [path, search] = clear.split('?');
    const prefixed = SiteLocale.publicPath(locale, path ?? '/alimentos');
    return search ? `${prefixed}?${search}` : prefixed;
  })();
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 lg:px-8" data-design="public-nutrition">
      <p className="sr-only" data-testid="guide-kicker">{siteSay(locale, 'Guia de alimentos')}</p>
      <OpeningFrame kind="food" title={siteSay(locale, noun)} total={list.length} about={siteSay(locale, 'Filtre, ordene e escolha um alimento para ver tudo o que há em 100 g dele.')} guide={bank.some(({ macros }) => macros)} overlap={false} locale={locale}>
        <FoodControls
          query={query}
          foods={foodSuggestions(bank, locale)}
          groups={groups}
          diets={diets}
          notes={notes}
          notesFailed={notesFailed}
        />
        <ActiveFoodFilters filters={filters} clear={publicClear} />
        <FoodBoard
          foods={served}
          measure={foodMeasure(query.ordem)}
          cut={foodHref(query, { vista: 'grade' })}
          searched={searched}
          query={query}
          micronutrients={{}}
          color={domainGuides.food.color}
        />
      </OpeningFrame>
      <section aria-label={siteSay(locale, 'Resultados')} className="mt-4 grid min-w-0 gap-4">
        <FoodListBar
          query={query}
          choices={[
            {
              name: 'glicemia' as const,
              label: 'Índice glicêmico',
              options: glycemic.map((option) => ({
                ...option,
                href: SiteLocale.publicHref(locale, option.href),
              })),
            },
          ].filter(({ options }) => options.length > 0)}
        />
        {query.dieta ? <p className="text-sm text-muted">{siteSay(locale, portionNote)}</p> : null}
        {list.length === 0 ? (
          <EmptyState
            icon={<Search />}
            title={siteSay(locale, 'Nada encontrado')}
            description={siteSay(locale, 'Nenhum alimento combina com todos estes filtros. Remova um deles ou limpe tudo.')}
            action={<Link href={publicClear} className={buttonVariants({ variant: 'outline' })}>{siteSay(locale, 'Limpar tudo')}</Link>}
          />
        ) : null}
        {list.length > 0 && query.vista === 'tabela' ? <FoodTable list={shown} locale={locale} /> : null}
        {list.length > 0 && query.vista === 'grade' ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map((food) => (
              <FoodCard
                key={food.id}
                food={food}
                rank={bestRank(food, list)}
                diet={query.dieta}
                locale={locale}
              />
            ))}
          </div>
        ) : null}
        {shown.length < list.length ? (
          <p className="grid justify-items-center gap-2 text-sm text-muted">
            {`${shown.length} ${siteSay(locale, 'de')} ${list.length} ${siteSay(locale, 'alimentos')}`}
            <Link href={SiteLocale.publicPath(locale, moreHref(query, shown.length).split('?')[0]!) + (moreHref(query, shown.length).includes('?') ? `?${moreHref(query, shown.length).split('?')[1]}` : '')} className={buttonVariants({ variant: 'outline' })}>{siteSay(locale, 'Mostrar mais')}</Link>
          </p>
        ) : null}
      </section>
    </main>
  );
}
