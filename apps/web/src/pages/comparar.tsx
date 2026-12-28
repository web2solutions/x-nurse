import { useEffect, useState } from 'react';
import {
  Badge, Card, CardContent, Label, PageHeader, Table, TBody, TD, TH, THead, TR,
} from '@x-nurse/ui';
import type { Category, InventoryItem, Product } from '@x-nurse/contracts';
import { Choice } from '../choice';
import { api } from '../api';
import { useSession } from '../session';
import { say, spoken } from '../say';

const typeLabels: Record<Product['type'], string> = spoken({
  peptide: 'Peptídeo',
  steroid: 'Esteróide',
  SARM: 'SARM',
  supplement: 'Suplemento',
  supply: 'Controle de danos',
  blend: 'Combinação',
});

const text = (value: { pt?: string; en?: string } | undefined): string => {
  const content = value?.pt ?? value?.en;
  return content && content !== '' ? content : '—';
};

const shelf = (days: number | null): string => (days === null ? '—' : `${days} dias`);

/**
 * The product comparison of 001/FR-029 (AC-029.1, T-120): the person picks two products of
 * the household catalog and sees the catalog attributes side by side, each with the mark of
 * whether it is already in their inventory. Reads the same household catalog and inventory
 * the Estoque screen reads; no new endpoint.
 */
export function ComparePage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [products, setProducts] = useState<Product[] | null | 'failed'>(null);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState(false);
  const [firstId, setFirstId] = useState('');
  const [secondId, setSecondId] = useState('');

  useEffect(() => {
    let current = true;
    Promise.all([
      api.appProducts(token),
      api.inventory(token),
      api.publicCategories(),
    ]).then(([list, stock, cats]) => {
      if (!current) return;
      setProducts(list);
      setItems(stock);
      setCategories(cats);
    }, () => {
      if (current) {
        setProducts('failed');
        setError(true);
      }
    });
    return () => { current = false; };
  }, [token]);

  const list = Array.isArray(products) ? products : [];
  const options = list.slice()
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const first = options.find((product) => product.id === firstId) ?? null;
  const second = options.find((product) => product.id === secondId) ?? null;
  const categoryName = (product: Product): string => {
    const match = categories.find((category) => category.id === product.categoryId);
    return match?.namePt ?? '—';
  };
  const inStock = (product: Product): boolean => items.some(
    (item) => item.productId === product.id || item.productName === product.name,
  );

  const rows: { key: string; label: string; value: (product: Product) => string }[] = [
    { key: 'category', label: say('Categoria'), value: categoryName },
    { key: 'type', label: say('Tipo'), value: (product) => typeLabels[product.type] },
    { key: 'mechanism', label: say('Mecanismo'), value: (product) => text(product.texts.mechanism) },
    { key: 'benefits', label: say('Benefícios'), value: (product) => text(product.texts.benefits) },
    { key: 'risks', label: say('Riscos'), value: (product) => text(product.texts.risks) },
    { key: 'dose', label: say('Dose usual'), value: (product) => product.facts.commonDose ?? '—' },
    { key: 'frequency', label: say('Frequência'), value: (product) => product.profile.doseFrequency ?? '—' },
    { key: 'route', label: say('Via'), value: (product) => product.facts.primaryRoute ?? '—' },
    {
      key: 'shelf',
      label: say('Validade após reconstituição'),
      value: (product) => shelf(product.facts.reconstitutedShelfDays),
    },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={say('Comparar produtos')}
        description={say('Escolha dois produtos do catálogo e veja as fichas lado a lado, com a marca de qual já está no seu estoque.')}
      />
      {error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          {say('Não foi possível carregar o catálogo. Tente de novo.')}
        </p>
      ) : null}
      {products !== null && products !== 'failed' && options.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-subtle" data-testid="compare-empty">
              {say('Nenhum produto publicado no catálogo ainda.')}
            </p>
          </CardContent>
        </Card>
      ) : null}
      {options.length > 0 ? (
        <Card>
          <CardContent className="space-y-4 pt-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="compare-first">{say('Primeiro produto')}</Label>
                <Choice
                  id="compare-first"
                  data-testid="compare-first"
                  value={firstId}
                  onChange={(event) => setFirstId(event.target.value)}
                >
                  <option value="">{say('Escolha um produto…')}</option>
                  {options.map((product) => (
                    <option key={product.id} value={product.id}>{product.name}</option>
                  ))}
                </Choice>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="compare-second">{say('Segundo produto')}</Label>
                <Choice
                  id="compare-second"
                  data-testid="compare-second"
                  value={secondId}
                  onChange={(event) => setSecondId(event.target.value)}
                >
                  <option value="">{say('Escolha um produto…')}</option>
                  {options.map((product) => (
                    <option key={product.id} value={product.id}>{product.name}</option>
                  ))}
                </Choice>
              </div>
            </div>
            {first !== null && second !== null && first.id === second.id ? (
              <p role="alert" className="text-sm text-danger" data-testid="compare-same">
                {say('Escolha dois produtos diferentes para comparar.')}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
      {first !== null && second !== null && first.id !== second.id ? (
        <Card>
          <CardContent className="pt-6">
            <Table data-testid="compare-table">
              <THead>
                <TR>
                  <TH className="w-40">{say('Atributo')}</TH>
                  <TH data-testid="compare-head-a">{first.name}</TH>
                  <TH data-testid="compare-head-b">{second.name}</TH>
                </TR>
              </THead>
              <TBody>
                {rows.map((row) => (
                  <TR key={row.key}>
                    <TH scope="row" className="font-normal text-subtle">{row.label}</TH>
                    <TD data-testid={`compare-${row.key}-a`}>{row.value(first)}</TD>
                    <TD data-testid={`compare-${row.key}-b`}>{row.value(second)}</TD>
                  </TR>
                ))}
                <TR>
                  <TH scope="row" className="font-normal text-subtle">{say('Seu estoque')}</TH>
                  <TD data-testid="compare-stock-a">
                    {inStock(first) ? <Badge>{say('Em seu estoque')}</Badge> : <span className="text-subtle">{say('Não está no estoque')}</span>}
                  </TD>
                  <TD data-testid="compare-stock-b">
                    {inStock(second) ? <Badge>{say('Em seu estoque')}</Badge> : <span className="text-subtle">{say('Não está no estoque')}</span>}
                  </TD>
                </TR>
              </TBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
