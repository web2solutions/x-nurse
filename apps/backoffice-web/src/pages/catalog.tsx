import {
  type FormEvent, useCallback, useEffect, useMemo, useState,
} from 'react';
import { Link } from 'react-router';
import { PackageOpen, Plus, Search } from 'lucide-react';
import {
  Badge, Button, DataTable, Field, FilterBar, FilterField, Input, PageHeader, Panel, Select,
  StatusBadge, buttonVariants, type Column,
} from '@x-nurse/ui';
import {
  ApiFailure, type Category, type Lifecycle, type Product, type ProductType,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';

export const productStatus = {
  published: ['success', 'Publicado'],
  draft: ['warning', 'Rascunho'],
  archived: ['secondary', 'Arquivado'],
} as const;

const statusTone = { published: 'success', draft: 'warning', archived: 'neutral' } as const;

/** Catalog writes belong to the super admin and the catalog editor; support only reads (§6.1). */
export function canWriteCatalog(roles: readonly string[]): boolean {
  return roles.includes('super admin') || roles.includes('catalog editor');
}

export const typeNames: Record<ProductType, string> = {
  peptide: 'Peptídeo',
  steroid: 'Esteroide',
  SARM: 'SARM',
  supplement: 'Suplemento',
  supply: 'Insumo',
};

/** The Portuguese message for a refused catalog call. */
export function catalogFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: 'Seu papel não permite esta ação no catálogo.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    slug_taken: 'Este slug já está em uso.',
    category_missing: 'Escolha uma categoria existente.',
    validation_failed: 'Revise os campos destacados.',
    not_found: 'Item não encontrado.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

function NewCategory({ onCreated, count }: { onCreated: () => void; count: number }) {
  const { session } = useOfficeSession();
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError(null);
    try {
      await api.adminCreateCategory(session!.token, {
        slug: String(data.get('slug') ?? ''),
        namePt: String(data.get('namePt') ?? ''),
        nameEn: String(data.get('nameEn') ?? ''),
        color: null,
      });
      form.reset();
      onCreated();
    } catch (failure) {
      setError(catalogFailure(failure));
    }
  };
  return (
    <Panel title="Nova categoria" description={`${count} categorias no catálogo. O nome aparece no site em português e em inglês.`}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <Field label="Nome da categoria (PT)">{(id) => <Input id={id} name="namePt" required maxLength={120} />}</Field>
        <Field label="Nome da categoria (EN)">{(id) => <Input id={id} name="nameEn" required maxLength={120} />}</Field>
        <Field label="Slug da categoria">{(id) => <Input id={id} name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="font-mono" />}</Field>
        <Button type="submit" variant="secondary"><Plus /> Criar categoria</Button>
      </form>
      {error ? <p role="alert" className="mt-3 text-sm text-danger">{error}</p> : null}
    </Panel>
  );
}

/** The product catalog (003/FR-006): filters, a paged sortable table, and the editors' actions. */
export function CatalogPage() {
  const { session } = useOfficeSession();
  const writer = canWriteCatalog(session?.roles ?? []);
  const [type, setType] = useState<ProductType | ''>('');
  const [lifecycle, setLifecycle] = useState<Lifecycle | ''>('');
  const [text, setText] = useState('');
  const [products, setProducts] = useState<Product[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      const filter = { ...(type ? { type } : {}), ...(lifecycle ? { lifecycle } : {}) };
      const [list, known] = await Promise.all([
        api.adminProducts(session.token, filter),
        api.adminCategories(session.token),
      ]);
      setProducts(list);
      setCategories(known);
      setError(null);
    } catch (failure) {
      setError(catalogFailure(failure));
    }
  }, [session, type, lifecycle]);

  useEffect(() => { void load(); }, [load]);

  const categoryName = useCallback((id: string | null) => (
    id ? categories.find((category) => category.id === id)?.namePt ?? '—' : 'Não consta no guia'
  ), [categories]);

  const needle = text.trim().toLocaleLowerCase('pt-BR');
  const rows = useMemo(() => (products ?? []).filter((product) => (
    needle === '' || product.name.toLocaleLowerCase('pt-BR').includes(needle) || product.slug.includes(needle)
  )), [products, needle]);

  const columns = useMemo<Column<Product>[]>(() => [
    {
      key: 'name',
      header: 'Produto',
      sortValue: (product) => product.name,
      cell: (product) => (
        <span className="block min-w-0">
          <Link to={`/catalogo/${product.id}`} className="font-medium hover:text-primary-text focus-visible:outline-2 focus-visible:outline-focus">{product.name}</Link>
          <span className="block font-mono text-[11px] text-subtle">{`/${product.slug}`}</span>
        </span>
      ),
    },
    {
      key: 'type', header: 'Tipo', sortValue: (product) => typeNames[product.type], cell: (product) => typeNames[product.type],
    },
    {
      key: 'category',
      header: 'Categoria',
      hideBelow: 'lg',
      className: 'max-w-64 truncate text-muted',
      sortValue: (product) => categoryName(product.categoryId),
      cell: (product) => categoryName(product.categoryId),
    },
    {
      key: 'evidence',
      header: 'Evidência',
      hideBelow: 'xl',
      sortValue: (product) => product.facts.evidenceGrade,
      cell: (product) => (product.facts.evidenceGrade ? <Badge variant="outline">{product.facts.evidenceGrade}</Badge> : <span className="text-subtle">—</span>),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (product) => product.lifecycle,
      cell: (product) => (
        <StatusBadge tone={statusTone[product.lifecycle]}>
          {productStatus[product.lifecycle][1]}
        </StatusBadge>
      ),
    },
    {
      key: 'updated',
      header: 'Atualizado',
      hideBelow: 'md',
      sortValue: (product) => new Date(product.updatedAt),
      cell: (product) => <span className="tabular-nums text-muted">{new Date(product.updatedAt).toLocaleDateString('pt-BR')}</span>,
    },
  ], [categoryName]);

  const counts = useMemo(() => {
    const all = products ?? [];
    return {
      draft: all.filter((product) => product.lifecycle === 'draft').length,
      published: all.filter((product) => product.lifecycle === 'published').length,
    };
  }, [products]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Catálogo"
        description={products ? `${rows.length} produtos neste filtro` : 'Carregando…'}
        actions={writer ? <Link to="/catalogo/novo" className={buttonVariants()}><Plus /> Novo produto</Link> : null}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      <FilterBar label="Filtros do catálogo">
        <FilterField label="Buscar por nome ou slug" grow>
          {(id) => (
            <span className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
              <Input id={id} type="search" className="h-9 pl-9" value={text} onChange={(event) => setText(event.target.value)} placeholder="ex.: bpc-157" />
            </span>
          )}
        </FilterField>
        <FilterField label="Tipo">
          {(id) => (
            <Select id={id} className="h-9" value={type} onChange={(event) => setType(event.target.value as ProductType | '')}>
              <option value="">Todos os tipos</option>
              {Object.entries(typeNames).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          )}
        </FilterField>
        <FilterField label="Status">
          {(id) => (
            <Select id={id} className="h-9" value={lifecycle} onChange={(event) => setLifecycle(event.target.value as Lifecycle | '')}>
              <option value="">Todos os status</option>
              {Object.entries(productStatus).map(([value, [, label]]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          )}
        </FilterField>
        {products ? (
          <p className="ml-auto self-center text-xs text-muted" data-testid="catalog-counts">
            {`${counts.published} publicados · ${counts.draft} rascunhos`}
          </p>
        ) : null}
      </FilterBar>
      <DataTable
        caption="Produtos do catálogo"
        columns={columns}
        rows={rows}
        rowKey={(product) => product.id}
        pageSize={25}
        testId="catalog-table"
        empty={{
          icon: <PackageOpen />,
          title: products ? 'Nenhum produto' : 'Carregando…',
          description: products ? 'Nenhum produto neste filtro. Ajuste os filtros ou crie um produto.' : undefined,
          action: products && writer ? <Link to="/catalogo/novo" className={buttonVariants({ variant: 'outline' })}><Plus /> Novo produto</Link> : undefined,
        }}
      />
      {writer ? <NewCategory count={categories.length} onCreated={() => { void load(); }} /> : null}
    </div>
  );
}
