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
  ApiFailure, productTypes, type Category, type Lifecycle, type Product, type ProductType,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage, type OfficeLanguage } from '../language';
import { useOfficeSession } from '../session';

export const productStatusTones = {
  published: 'success',
  draft: 'warning',
  archived: 'neutral',
} as const;

type Translate = (pt: string, en: string) => string;

/** The status label of a product in the interface language. */
export function productStatusLabel(lifecycle: Lifecycle, t: Translate): string {
  const labels: Record<Lifecycle, [string, string]> = {
    published: ['Publicado', 'Published'],
    draft: ['Rascunho', 'Draft'],
    archived: ['Arquivado', 'Archived'],
  };
  const [pt, en] = labels[lifecycle];
  return t(pt, en);
}

/** Catalog writes belong to the super admin and the catalog editor; support only reads (§6.1). */
export function canWriteCatalog(roles: readonly string[]): boolean {
  return roles.includes('super admin') || roles.includes('catalog editor');
}

/** The product type name in the interface language. */
export function typeName(type: ProductType, language: OfficeLanguage): string {
  const names: Record<ProductType, Record<OfficeLanguage, string>> = {
    peptide: { pt: 'Peptídeo', en: 'Peptide' },
    steroid: { pt: 'Esteroide', en: 'Steroid' },
    SARM: { pt: 'SARM', en: 'SARM' },
    supplement: { pt: 'Suplemento', en: 'Supplement' },
    supply: { pt: 'Insumo', en: 'Supply' },
    blend: { pt: 'Blend', en: 'Blend' },
  };
  return names[type][language];
}

/** The message for a refused catalog call, in the interface language. */
export function catalogFailure(failure: unknown, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: t('Seu papel não permite esta ação no catálogo.', 'Your role does not allow this action in the catalog.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    slug_taken: t('Este slug já está em uso.', 'This slug is already in use.'),
    category_missing: t('Escolha uma categoria existente.', 'Choose an existing category.'),
    validation_failed: t('Revise os campos destacados.', 'Review the highlighted fields.'),
    not_found: t('Item não encontrado.', 'Item not found.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}

function NewCategory({ onCreated, count }: { onCreated: () => void; count: number }) {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (!await confirmWrite(t('Criar categoria?', 'Create category?'), String(data.get(t('namePt', 'nameEn')) ?? ''))) return;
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
      setError(catalogFailure(failure, t));
    }
  };
  return (
    <Panel title={t('Nova categoria', 'New category')} description={t(`${count} categorias no catálogo. O nome aparece no site em português e em inglês.`, `${count} categories in the catalog. The name shows on the site in Portuguese and in English.`)}>
      {writeDialog}
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <Field label={t('Nome da categoria (PT)', 'Category name (PT)')}>{(id) => <Input id={id} name="namePt" required maxLength={120} />}</Field>
        <Field label={t('Nome da categoria (EN)', 'Category name (EN)')}>{(id) => <Input id={id} name="nameEn" required maxLength={120} />}</Field>
        <Field label={t('Slug da categoria', 'Category slug')}>{(id) => <Input id={id} name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="font-mono" />}</Field>
        <Button type="submit" variant="secondary"><Plus /> {t('Criar categoria', 'Create category')}</Button>
      </form>
      {error ? <p role="alert" className="mt-3 text-sm text-danger">{error}</p> : null}
    </Panel>
  );
}

/**
 * The review queue of group-created compounded products (decision 0019 item 17; XNU-174).
 * The catalog editor sees each new group product with its composition and decides to make it
 * public or keep it private; the decision records who reviewed it and when. A public product
 * still reaches the site only after it is published, like any other product.
 */
export function GroupProductReview({ onChanged }: { onChanged: () => void }) {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [pending, setPending] = useState<Product[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      setPending(await api.adminGroupProducts(session.token));
      setError(null);
    } catch (failure) {
      setError(catalogFailure(failure, t));
    }
  }, [session, t]);

  useEffect(() => { void load(); }, [load]);

  const decide = async (product: Product, visibility: 'public' | 'group') => {
    if (!session) {
      return;
    }
    const action = visibility === 'public'
      ? t('Aprovar para o catálogo público?', 'Approve for the public catalog?')
      : t('Manter no grupo?', 'Keep in group?');
    if (!await confirmWrite(action, product.name)) return;
    setBusy(product.id);
    setError(null);
    try {
      await api.reviewGroupProduct(session.token, product.id, visibility);
      await load();
      onChanged();
    } catch (failure) {
      setError(catalogFailure(failure, t));
    } finally {
      setBusy(null);
    }
  };

  if (pending === null || pending.length === 0) {
    return error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null;
  }
  return (
    <Panel
      testId="group-product-review"
      title={t('Produtos de grupos para revisar', 'Group products to review')}
      description={t(
        'Produtos manipulados criados por grupos. Por padrão só o grupo vê; tornar público não publica — o produto entra no catálogo público só depois de publicado.',
        'Compounded products created by groups. Only the group sees them by default; making one public does not publish it — it reaches the public catalog only after a publish.',
      )}
    >
      {writeDialog}
      {error ? <p role="alert" className="mt-3 text-sm text-danger">{error}</p> : null}
      <ul className="space-y-3">
        {pending.map((product) => (
          <li key={product.id} data-testid="review-row" className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{product.name}</span>
              <span className="block text-sm text-muted" data-testid="review-composition">
                {product.components.map((component) => `${component.name} ${component.quantity} ${component.unit}`).join(' · ')}
              </span>
            </span>
            <Button
              size="sm"
              data-testid="review-approve"
              disabled={busy === product.id}
              onClick={() => { void decide(product, 'public'); }}
            >
              {t('Tornar público', 'Make public')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              data-testid="review-keep-private"
              disabled={busy === product.id}
              onClick={() => { void decide(product, 'group'); }}
            >
              {t('Manter privado', 'Keep private')}
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** The product catalog (003/FR-006): filters, a paged sortable table, and the editors' actions. */
export function CatalogPage() {
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
  const writer = canWriteCatalog(session?.roles ?? []);
  const [type, setType] = useState<ProductType | ''>('');
  const [categoryId, setCategoryId] = useState('');
  const [lifecycle, setLifecycle] = useState<Lifecycle | ''>('');
  const [text, setText] = useState('');
  const [products, setProducts] = useState<Product[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [importRuns, setImportRuns] = useState<Awaited<ReturnType<typeof api.adminImportRuns>>>([]);
  const [openIssues, setOpenIssues] = useState<
  Awaited<ReturnType<typeof api.adminProvenanceIssues>>
  >([]);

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
      if (canWriteCatalog(session.roles)) {
        setImportRuns(await api.adminImportRuns(session.token));
        setOpenIssues(await api.adminProvenanceIssues(session.token));
      }
      setError(null);
    } catch (failure) {
      setError(catalogFailure(failure, t));
    }
  }, [session, type, lifecycle, t]);

  useEffect(() => { void load(); }, [load]);

  const categoryName = useCallback((id: string | null) => {
    if (!id) return t('Não consta no guia', 'Not in the guide');
    const match = categories.find((category) => category.id === id);
    return match ? t(match.namePt, match.nameEn) : '—';
  }, [categories, t]);

  const needle = text.trim().toLocaleLowerCase('pt-BR');
  const rows = useMemo(() => (products ?? []).filter((product) => (
    (categoryId === '' || product.categoryId === categoryId)
    && (needle === '' || product.name.toLocaleLowerCase('pt-BR').includes(needle) || product.slug.includes(needle))
  )), [products, categoryId, needle]);

  const columns = useMemo<Column<Product>[]>(() => [
    {
      key: 'name',
      header: t('Produto', 'Product'),
      sortValue: (product) => product.name,
      cell: (product) => (
        <span className="block min-w-0">
          <Link to={`/catalogo/${product.id}`} className="font-medium hover:text-primary-text focus-visible:outline-2 focus-visible:outline-focus">{product.name}</Link>
          <span className="block font-mono text-[11px] text-subtle">{`/${product.slug}`}</span>
        </span>
      ),
    },
    {
      key: 'type', header: t('Tipo', 'Type'), sortValue: (product) => typeName(product.type, language), cell: (product) => typeName(product.type, language),
    },
    {
      key: 'category',
      header: t('Categoria', 'Category'),
      hideBelow: 'lg',
      className: 'max-w-64 truncate text-muted',
      sortValue: (product) => categoryName(product.categoryId),
      cell: (product) => categoryName(product.categoryId),
    },
    {
      key: 'evidence',
      header: t('Evidência', 'Evidence'),
      hideBelow: 'xl',
      sortValue: (product) => product.facts.evidenceGrade,
      cell: (product) => (product.facts.evidenceGrade ? <Badge variant="outline">{product.facts.evidenceGrade}</Badge> : <span className="text-subtle">—</span>),
    },
    {
      key: 'status',
      header: t('Status', 'Status'),
      sortValue: (product) => product.lifecycle,
      cell: (product) => (
        <StatusBadge tone={productStatusTones[product.lifecycle]}>
          {productStatusLabel(product.lifecycle, t)}
        </StatusBadge>
      ),
    },
    {
      key: 'updated',
      header: t('Atualizado', 'Updated'),
      hideBelow: 'md',
      sortValue: (product) => new Date(product.updatedAt),
      cell: (product) => <span className="tabular-nums text-muted">{new Date(product.updatedAt).toLocaleDateString(language === 'en' ? 'en-US' : 'pt-BR')}</span>,
    },
  ], [categoryName, language, t]);

  const counts = useMemo(() => ({
    draft: rows.filter((product) => product.lifecycle === 'draft').length,
    published: rows.filter((product) => product.lifecycle === 'published').length,
  }), [rows]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Catálogo', 'Catalog')}
        description={products ? t(`${rows.length} produtos neste filtro`, `${rows.length} products in this filter`) : t('Carregando…', 'Loading…')}
        actions={writer ? <Link to="/catalogo/novo" className={buttonVariants()}><Plus /> {t('Novo produto', 'New product')}</Link> : null}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {writer ? <GroupProductReview onChanged={() => { void load(); }} /> : null}
      {writer ? (
        <Panel title={t('Importações', 'Import runs')} description={t('Cada execução do snapshot, com as contagens.', 'Each snapshot run, with its counts.')}>
          <ul className="space-y-2 text-sm" data-testid="import-runs">
            {importRuns.length === 0 ? (
              <li>{t('Nenhuma importação registrada.', 'No import run recorded.')}</li>
            ) : importRuns.map((run) => (
              <li key={run.id}>
                {new Date(run.startedAt).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR')}
                {' · '}
                {{ running: t('Em execução', 'Running'), succeeded: t('Concluída', 'Succeeded'), failed: t('Falhou', 'Failed') }[run.status]}
                {' · '}
                {t(
                  `${run.createdCount} criados, ${run.updatedCount} atualizados, ${run.skippedCount} pulados, ${run.failedCount} falhos`,
                  `${run.createdCount} created, ${run.updatedCount} updated, ${run.skippedCount} skipped, ${run.failedCount} failed`,
                )}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      {writer ? (
        <Panel
          title={t('Conflitos, lacunas e pares incertos', 'Conflicts, gaps, and uncertain pairs')}
          description={t(
            'A lista junta cada conflito, lacuna e par de identidade ainda aberto.',
            'The list collects every open conflict, gap, and uncertain identity pair.',
          )}
        >
          <ul className="space-y-2 text-sm" data-testid="catalog-open-issues">
            {openIssues.length === 0 ? (
              <li>{t('Nenhum conflito, lacuna ou par incerto aberto.', 'No open conflict, gap, or uncertain pair.')}</li>
            ) : openIssues.map((issue) => (
              <li key={`${issue.kind}-${issue.slug ?? ''}-${issue.field ?? ''}-${issue.leftSlug ?? ''}-${issue.rightSlug ?? ''}`}>
                {issue.kind === 'identity'
                  ? t(
                    `Par incerto: ${issue.leftSlug} e ${issue.rightSlug}`,
                    `Uncertain pair: ${issue.leftSlug} and ${issue.rightSlug}`,
                  )
                  : (
                    <Link to={`/catalogo/${issue.productId}`} className="hover:text-primary-text">
                      {issue.kind === 'gap'
                        ? t(`Lacuna em ${issue.field} · ${issue.name}`, `Gap on ${issue.field} · ${issue.name}`)
                        : t(`Conflito em ${issue.field} · ${issue.name}`, `Conflict on ${issue.field} · ${issue.name}`)}
                    </Link>
                  )}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      <FilterBar label={t('Filtros do catálogo', 'Catalog filters')}>
        <FilterField label={t('Buscar por nome ou slug', 'Search by name or slug')} grow>
          {(id) => (
            <span className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
              <Input id={id} type="search" className="h-9 pl-9" value={text} onChange={(event) => setText(event.target.value)} placeholder={t('ex.: bpc-157', 'e.g. bpc-157')} />
            </span>
          )}
        </FilterField>
        <FilterField label={t('Tipo', 'Type')}>
          {(id) => (
            <Select id={id} className="h-9" value={type} onChange={(event) => setType(event.target.value as ProductType | '')}>
              <option value="">{t('Todos os tipos', 'All types')}</option>
              {productTypes.map((value) => (
                <option key={value} value={value}>{typeName(value, language)}</option>
              ))}
            </Select>
          )}
        </FilterField>
        <FilterField label={t('Status', 'Status')}>
          {(id) => (
            <Select id={id} className="h-9" value={lifecycle} onChange={(event) => setLifecycle(event.target.value as Lifecycle | '')}>
              <option value="">{t('Todos os status', 'All statuses')}</option>
              {(['published', 'draft', 'archived'] as Lifecycle[]).map((value) => (
                <option key={value} value={value}>{productStatusLabel(value, t)}</option>
              ))}
            </Select>
          )}
        </FilterField>
        <FilterField label={t('Filtrar por categoria', 'Filter by category')}>
          {(id) => (
            <Select id={id} className="h-9" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">{t('Todas as categorias', 'All categories')}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {t(category.namePt, category.nameEn)}
                </option>
              ))}
            </Select>
          )}
        </FilterField>
        {products ? (
          <p className="ml-auto self-center text-xs text-muted" data-testid="catalog-counts">
            {t(`${counts.published} publicados · ${counts.draft} rascunhos`, `${counts.published} published · ${counts.draft} drafts`)}
          </p>
        ) : null}
      </FilterBar>
      <DataTable
        caption={t('Produtos do catálogo', 'Catalog products')}
        columns={columns}
        rows={rows}
        rowKey={(product) => product.id}
        pageSize={25}
        testId="catalog-table"
        empty={{
          icon: <PackageOpen />,
          title: products ? t('Nenhum produto', 'No product') : t('Carregando…', 'Loading…'),
          description: products ? t('Nenhum produto neste filtro. Ajuste os filtros ou crie um produto.', 'No product in this filter. Adjust the filters or create a product.') : undefined,
          action: products && writer ? <Link to="/catalogo/novo" className={buttonVariants({ variant: 'outline' })}><Plus /> {t('Novo produto', 'New product')}</Link> : undefined,
        }}
      />
      {writer ? <NewCategory count={categories.length} onCreated={() => { void load(); }} /> : null}
    </div>
  );
}
