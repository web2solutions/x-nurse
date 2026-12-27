import { localText, type Category, type Product } from '../../lib/catalog';
import type { CatalogQuery } from '../../lib/catalog-query';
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
  const source = {
    products,
    categories,
    summaryOf: (product: Product) => localText(product.texts, 'summary'),
    asked,
  };
  const named = products.find(({ slug }) => slug === query.item);
  const filters = hiddenFilters(source, query);
  return (
    <OpeningFrame
      kind="peptide"
      title={list.length === 1 ? 'peptídeo' : 'peptídeos'}
      total={list.length}
      about="Escolha o objetivo. A lista mostra os peptídeos que servem a ele."
      overlap={false}
    >
      <PeptideControls
        query={query}
        asked={asked}
        peptides={peptideSuggestions(products, categories)}
        {...peptideOptions(source, query)}
      />
      {filters.length ? <FilterTags filters={filters} clear="/peptideos" /> : null}
      <PeptideBoard
        rows={list.map((product) => peptideRow(product, categories))}
        query={query}
        asked={asked}
        searched={named ? peptideRow(named, categories) : null}
      />
    </OpeningFrame>
  );
}
