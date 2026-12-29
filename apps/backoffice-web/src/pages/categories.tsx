import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import { Tags } from 'lucide-react';
import {
  Button, DataTable, Dialog, Field, Input, PageHeader, Tabs, TypeToConfirmDialog, type Column,
} from '@x-nurse/ui';
import {
  ApiFailure, type CategoryKindValue, type ContentCategoryView,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage } from '../language';
import { useOfficeSession } from '../session';
import { PairsDrawer } from './comparison-pairs';
import { DeskSkeleton } from '../load-state';

type Translate = (pt: string, en: string) => string;

/** The message for a refused category call, in the interface language. */
export function categoryFailure(failure: unknown, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: t('Seu papel só lê as categorias.', 'Your role only reads the categories.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    validation_failed: t('Revise o identificador (letras minúsculas, números e hífens), os dois nomes e a cor.', 'Review the identifier (lowercase letters, numbers, and hyphens), both names, and the color.'),
    slug_taken: t('Já existe uma categoria com este identificador.', 'A category with this identifier already exists.'),
    category_in_use: t('Esta categoria está em uso. Mova os itens para outra antes de excluir.', 'This category is in use. Move the items to another before deleting it.'),
    not_found: t('Categoria não encontrada. Atualize a lista.', 'Category not found. Refresh the list.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}

/** A slug from a Portuguese name: no accents, lower case, words joined by hyphens. */
export function slugOf(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 120);
}

type Draft = { id: string | null; slug: string; nameEn: string; namePt: string; color: string };

const blank: Draft = {
  id: null, slug: '', nameEn: '', namePt: '', color: '#4265f9',
};

/**
 * Product and guide categories (003/FR-027, AC-027.1). Editors create and rename them in both
 * languages, give product categories a color, and delete only a category nothing uses.
 */
export function CategoriesPage() {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const writer = session?.roles.some((role) => role === 'super admin' || role === 'catalog editor') ?? false;
  const [kind, setKind] = useState<CategoryKindValue>('product');
  const [rows, setRows] = useState<ContentCategoryView[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<ContentCategoryView | null>(null);
  const [pairing, setPairing] = useState<ContentCategoryView | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const kinds: { id: CategoryKindValue; label: string }[] = [
    { id: 'product', label: t('Produtos', 'Products') },
    { id: 'guide', label: t('Guia', 'Guide') },
  ];

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    setRows(null);
    try {
      setRows(await api.adminContentCategories(session.token, kind));
    } catch (failure) {
      setRows([]);
      setNotice(categoryFailure(failure, t));
    }
  }, [session, kind, t]);

  useEffect(() => { void load(); }, [load]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || !draft) {
      return;
    }
    if (!await confirmWrite(t('Salvar categoria?', 'Save category?'), t(draft.namePt, draft.nameEn))) return;
    setBusy(true);
    try {
      await api.adminSaveContentCategory(session.token, kind, draft.id, {
        slug: draft.slug,
        nameEn: draft.nameEn,
        namePt: draft.namePt,
        color: kind === 'product' ? draft.color : null,
      });
      setNotice(draft.id === null
        ? t(`Categoria “${draft.namePt}” criada.`, `Category “${draft.namePt}” created.`)
        : t(`Categoria “${draft.namePt}” salva.`, `Category “${draft.namePt}” saved.`));
      setDraft(null);
      await load();
    } catch (failure) {
      setFormError(categoryFailure(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!session || !removing) {
      return;
    }
    setBusy(true);
    try {
      await api.adminDeleteContentCategory(session.token, kind, removing.id);
      setNotice(t(`Categoria “${removing.namePt}” excluída.`, `Category “${removing.namePt}” deleted.`));
      await load();
    } catch (failure) {
      setNotice(categoryFailure(failure, t));
    } finally {
      setRemoving(null);
      setBusy(false);
    }
  };

  const unit = kind === 'product'
    ? [t('produto', 'product'), t('produtos', 'products')]
    : [t('artigo', 'article'), t('artigos', 'articles')];
  const columns: Column<ContentCategoryView>[] = [
    {
      key: 'name',
      header: t('Nome', 'Name'),
      sortValue: (row) => row.namePt,
      cell: (row) => (
        <span className="flex min-w-0 items-center gap-2">
          {row.color ? <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: row.color }} /> : null}
          <span className="min-w-0">
            <span className="block font-medium">{row.namePt}</span>
            <span className="block text-[11px] text-subtle" lang="en">{row.nameEn}</span>
          </span>
        </span>
      ),
    },
    {
      key: 'slug',
      header: t('Identificador', 'Identifier'),
      sortValue: (row) => row.slug,
      cell: (row) => <span className="font-mono text-xs text-muted">{row.slug}</span>,
    },
    {
      key: 'usage',
      header: t('Em uso', 'In use'),
      sortValue: (row) => row.usage,
      cell: (row) => <span className="tabular-nums text-muted">{`${row.usage} ${row.usage === 1 ? unit[0] : unit[1]}`}</span>,
    },
    {
      key: 'actions',
      header: t('Ações', 'Actions'),
      cell: (row) => (writer ? (
        <span className="flex gap-1">
          {kind === 'product' ? (
            <Button
              variant="ghost"
              size="sm"
              aria-label={t(`Pares de ${row.namePt}`, `Pairs of ${row.namePt}`)}
              onClick={(event) => { event.stopPropagation(); setPairing(row); }}
            >
              {t('Pares', 'Pairs')}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            aria-label={t(`Editar ${row.namePt}`, `Edit ${row.namePt}`)}
            onClick={(event) => {
              event.stopPropagation();
              setFormError(null);
              setDraft({
                id: row.id, slug: row.slug, nameEn: row.nameEn, namePt: row.namePt, color: row.color ?? '#4265f9',
              });
            }}
          >
            {t('Editar', 'Edit')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={row.usage > 0}
            aria-label={t(`Excluir ${row.namePt}`, `Delete ${row.namePt}`)}
            title={row.usage > 0 ? t('Em uso: mova os itens para outra categoria antes de excluir.', 'In use: move the items to another category before deleting it.') : undefined}
            onClick={(event) => { event.stopPropagation(); setRemoving(row); }}
          >
            {t('Excluir', 'Delete')}
          </Button>
        </span>
      ) : (
        <span className="flex items-center gap-2">
          {kind === 'product' ? (
            <Button
              variant="ghost"
              size="sm"
              aria-label={t(`Pares de ${row.namePt}`, `Pairs of ${row.namePt}`)}
              onClick={() => setPairing(row)}
            >
              {t('Pares', 'Pairs')}
            </Button>
          ) : null}
          <span className="text-xs text-subtle">{t('Somente leitura', 'Read only')}</span>
        </span>
      )),
    },
  ];

  const shown = rows === null
    ? t('Carregando categorias', 'Loading categories')
    : t(`${rows.length} ${rows.length === 1 ? 'categoria' : 'categorias'}`, `${rows.length} ${rows.length === 1 ? 'category' : 'categories'}`);

  return (
    <div className="space-y-4">
      {writeDialog}
      <PageHeader
        title={t('Categorias', 'Categories')}
        description={shown}
        actions={writer ? (
          <Button onClick={() => { setFormError(null); setDraft(blank); }}>{t('Nova categoria', 'New category')}</Button>
        ) : undefined}
      />
      {notice ? <p role="status" className="rounded-lg border border-border bg-card p-3 text-sm" data-testid="categories-notice">{notice}</p> : null}
      <Tabs label={t('Tipo de categoria', 'Category type')} tabs={kinds} value={kind} onChange={(next) => { setNotice(null); setKind(next); }} />
      {rows === null ? <DeskSkeleton label={t('Carregando categorias', 'Loading categories')} /> : null}
      {rows === null ? null : <DataTable
        caption={kind === 'product' ? t('Categorias de produtos', 'Product categories') : t('Categorias do guia', 'Guide categories')}
        columns={columns}
        rows={rows ?? []}
        rowKey={(row) => row.id}
        rowTestId={(row) => `category-row-${row.slug}`}
        testId="categories-table"
        empty={{
          icon: <Tags />,
          title: t('Nenhuma categoria', 'No category'),
          description: t('Crie a primeira com “Nova categoria”.', 'Create the first one with “New category”.'),
        }}
      />}
      <Dialog
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id ? t('Editar categoria', 'Edit category') : t('Nova categoria', 'New category')}
        description={kind === 'product' ? t('Categoria de produtos do catálogo.', 'Product category of the catalog.') : t('Categoria dos artigos do guia.', 'Category of the guide articles.')}
      >
        {draft ? (
          <form onSubmit={(event) => { void save(event); }} className="space-y-4">
            {formError ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{formError}</p> : null}
            <Field label={t('Nome em português', 'Portuguese name')}>{(id) => (
              <Input
                id={id}
                required
                maxLength={120}
                value={draft.namePt}
                onChange={(event) => setDraft({
                  ...draft,
                  namePt: event.target.value,
                  slug: draft.id === null ? slugOf(event.target.value) : draft.slug,
                })}
              />
            )}
            </Field>
            <Field label={t('Nome em inglês', 'English name')}>{(id) => (
              <Input id={id} lang="en" required maxLength={120} value={draft.nameEn} onChange={(event) => setDraft({ ...draft, nameEn: event.target.value })} />
            )}
            </Field>
            <Field label={t('Identificador', 'Identifier')} hint={t('Aparece no endereço da página. Letras minúsculas, números e hífens.', 'Shows in the page address. Lowercase letters, numbers, and hyphens.')}>{(id) => (
              <Input id={id} required maxLength={120} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={draft.slug} onChange={(event) => setDraft({ ...draft, slug: event.target.value })} />
            )}
            </Field>
            {kind === 'product' ? (
              <Field label={t('Cor', 'Color')}>{(id) => (
                <Input id={id} type="color" className="h-10 w-20 p-1" value={draft.color} onChange={(event) => setDraft({ ...draft, color: event.target.value })} />
              )}
              </Field>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>{t('Cancelar', 'Cancel')}</Button>
              <Button type="submit" disabled={busy}>{t('Salvar categoria', 'Save category')}</Button>
            </div>
          </form>
        ) : null}
      </Dialog>
      <PairsDrawer category={pairing} writer={writer} onClose={() => setPairing(null)} />
      <TypeToConfirmDialog
        open={removing !== null}
        title={t('Excluir esta categoria?', 'Delete this category?')}
        description={t('Nenhum item usa esta categoria. A exclusão não pode ser desfeita.', 'No item uses this category. The deletion cannot be undone.')}
        target={removing?.namePt ?? ''}
        confirmLabel={t('Excluir categoria', 'Delete category')}
        busy={busy}
        onConfirm={() => { void remove(); }}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}
