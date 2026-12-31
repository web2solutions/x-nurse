'use client';

import { AtlasCredit } from '@x-nurse/ui/scenes';
import { localText, type Category, type Product } from '../../lib/catalog';
import type { CatalogQuery } from '../../lib/catalog-query';
import { useSiteLocale, useSiteSay } from '../site-locale-provider';
import SiteLocale from '../../lib/site-locale';
import {
  hiddenFilters, peptideOptions, peptideRow, peptideSuggestions,
} from '../../lib/peptide-list';
import { FilterTags } from './filter-tags';
import { OpeningFrame } from './guide-frame';
import { PeptideBoard } from './peptide-board';
import { PeptideControls } from './peptide-controls';

/** The opening of the peptide list: the purpose, the peptides that serve it, and one in front. */
export function PeptideOpening({
  products, list, categories, query, asked = '',
}: {
  products: Product[];
  /** The peptides of the address, in its order. */
  list: Product[];
  categories: Category[];
  query: CatalogQuery;
  /** The order the address asked for. An empty value means the purpose order. */
  asked?: string;
}) {
  const locale = useSiteLocale();
  const say = useSiteSay();
  const source = {
    products,
    categories,
    summaryOf: (product: Product) => localText(product.texts, 'summary', locale),
    asked,
    locale,
  };
  const named = products.find(({ slug }) => slug === query.item);
  const filters = hiddenFilters(source, query);
  const controls = (compact: boolean) => <>
    <PeptideControls compact={compact} query={query} asked={asked}
      peptides={peptideSuggestions(products, categories, locale)} {...peptideOptions(source, query)} />
    {filters.length ? <FilterTags
      filters={filters.map((filter) => ({ ...filter,
        href: SiteLocale.publicHref(locale, filter.href) }))}
      clear={SiteLocale.publicPath(locale, '/peptideos')} /> : null}
  </>;
  return (
    <>
      <OpeningFrame
      kind="peptide"
      locale={locale}
      title={say(list.length === 1 ? 'peptídeo' : 'peptídeos')}
      total={list.length}
      about={say('Escolha o objetivo. A lista mostra os peptídeos que servem a ele.')}
      overlap={false}
    >
      <PeptideBoard
        filtersDesktop={controls(false)}
        filtersPhone={controls(true)}
        rows={list.map((product) => peptideRow(product, categories, locale))}
        query={query}
        asked={asked}
        searched={named ? peptideRow(named, categories, locale) : null}
      />
      </OpeningFrame>
      <details className="mt-3 text-xs text-muted" data-human-credits>
        <summary className="w-fit cursor-pointer">{locale === 'en' ? 'Credits' : 'Créditos'}</summary>
        <AtlasCredit className="mt-2 max-w-3xl" />
      </details>
    </>
  );
}
