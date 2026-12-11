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
import { useOfficeSession } from '../session';
import { PairsDrawer } from './comparison-pairs';

/** The Portuguese message for a refused category call. */
export function categoryFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: 'Seu papel só lê as categorias.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    validation_failed: 'Revise o identificador (letras minúsculas, números e hífens), os dois nomes e a cor.',
    slug_taken: 'Já existe uma categoria com este identificador.',
    category_in_use: 'Esta categoria está em uso. Mova os itens para outra antes de excluir.',
    not_found: 'Categoria não encontrada. Atualize a lista.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

const kinds: { id: CategoryKindValue; label: string }[] = [
  { id: 'product', label: 'Produtos' },
  { id: 'guide', label: 'Guia' },
];

type Draft = { id: string | null; slug: string; nameEn: string; namePt: string; color: string };

const blank: Draft = {
  id: null, slug: '', nameEn: '', namePt: '', color: '#4265f9',
};

/** A slug from a Portuguese name: no accents, lower case, words joined by hyphens. */
export function slugOf(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 120);
}

/**
 * Product and guide categories (003/FR-027, AC-027.1). Editors create and rename them in both
 * languages, give product categories a color, and delete only a category nothing uses.
 */
export function CategoriesPage() {
  const { session } = useOfficeSession();
  const writer = session?.roles.some((role) => role === 'super admin' || role === 'catalog editor') ?? false;
  const [kind, setKind] = useState<CategoryKindValue>('product');
  const [rows, setRows] = useState<ContentCategoryView[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<ContentCategoryView | null>(null);
  const [pairing, setPairing] = useState<ContentCategoryView | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    setRows(null);
    try {
      setRows(await api.adminContentCategories(session.token, kind));
    } catch (failure) {
      setRows([]);
      setNotice(categoryFailure(failure));
    }
  }, [session, kind]);

  useEffect(() => { void load(); }, [load]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || !draft) {
      return;
    }
    setBusy(true);
    try {
      await api.adminSaveContentCategory(session.token, kind, draft.id, {
        slug: draft.slug,
        nameEn: draft.nameEn,
        namePt: draft.namePt,
        color: kind === 'product' ? draft.color : null,
      });
      setNotice(draft.id === null ? `Categoria “${draft.namePt}” criada.` : `Categoria “${draft.namePt}” salva.`);
      setDraft(null);
      await load();
    } catch (failure) {
      setFormError(categoryFailure(failure));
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
      setNotice(`Categoria “${removing.namePt}” excluída.`);
      await load();
    } catch (failure) {
      setNotice(categoryFailure(failure));
    } finally {
      setRemoving(null);
      setBusy(false);
    }
  };

  const unit = kind === 'product' ? ['produto', 'produtos'] : ['artigo', 'artigos'];
  const columns: Column<ContentCategoryView>[] = [
    {
      key: 'name',
      header: 'Nome',
      sortValue: (row) => row.namePt,
      cell: (row) => (
        <span className="flex min-w-0 items-center gap-2">
          {row.color ? <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: row.color }} /> : null}
          <span className="min-w-0">
            <span className="block truncate font-medium">{row.namePt}</span>
            <span className="block truncate text-[11px] text-subtle" lang="en">{row.nameEn}</span>
          </span>
        </span>
      ),
    },
    {
      key: 'slug',
      header: 'Identificador',
      hideBelow: 'md',
      sortValue: (row) => row.slug,
      cell: (row) => <span className="font-mono text-xs text-muted">{row.slug}</span>,
    },
    {
      key: 'usage',
      header: 'Em uso',
      sortValue: (row) => row.usage,
      cell: (row) => <span className="tabular-nums text-muted">{`${row.usage} ${row.usage === 1 ? unit[0] : unit[1]}`}</span>,
    },
    {
      key: 'actions',
      header: 'Ações',
      cell: (row) => (writer ? (
        <span className="flex gap-1">
          {kind === 'product' ? (
            <Button variant="ghost" size="sm" onClick={(event) => { event.stopPropagation(); setPairing(row); }}>
              Pares
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            onClick={(event) => {
              event.stopPropagation();
              setFormError(null);
              setDraft({
                id: row.id, slug: row.slug, nameEn: row.nameEn, namePt: row.namePt, color: row.color ?? '#4265f9',
              });
            }}
          >
            Editar
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={row.usage > 0}
            title={row.usage > 0 ? 'Em uso: mova os itens para outra categoria antes de excluir.' : undefined}
            onClick={(event) => { event.stopPropagation(); setRemoving(row); }}
          >
            Excluir
          </Button>
        </span>
      ) : (
        <span className="flex items-center gap-2">
          {kind === 'product' ? (
            <Button variant="ghost" size="sm" onClick={() => setPairing(row)}>Pares</Button>
          ) : null}
          <span className="text-xs text-subtle">Somente leitura</span>
        </span>
      )),
    },
  ];

  const shown = rows === null ? 'Carregando…' : `${rows.length} ${rows.length === 1 ? 'categoria' : 'categorias'}`;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Categorias"
        description={shown}
        actions={writer ? (
          <Button onClick={() => { setFormError(null); setDraft(blank); }}>Nova categoria</Button>
        ) : undefined}
      />
      {notice ? <p role="status" className="rounded-lg border border-border bg-card p-3 text-sm" data-testid="categories-notice">{notice}</p> : null}
      <Tabs label="Tipo de categoria" tabs={kinds} value={kind} onChange={(next) => { setNotice(null); setKind(next); }} />
      <DataTable
        caption={kind === 'product' ? 'Categorias de produtos' : 'Categorias do guia'}
        columns={columns}
        rows={rows ?? []}
        rowKey={(row) => row.id}
        rowTestId={(row) => `category-row-${row.slug}`}
        testId="categories-table"
        empty={{
          icon: <Tags />,
          title: 'Nenhuma categoria',
          description: rows === null ? 'Carregando…' : 'Crie a primeira com “Nova categoria”.',
        }}
      />
      <Dialog
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id ? 'Editar categoria' : 'Nova categoria'}
        description={kind === 'product' ? 'Categoria de produtos do catálogo.' : 'Categoria dos artigos do guia.'}
      >
        {draft ? (
          <form onSubmit={(event) => { void save(event); }} className="space-y-4">
            {formError ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{formError}</p> : null}
            <Field label="Nome em português">{(id) => (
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
            <Field label="Nome em inglês">{(id) => (
              <Input id={id} lang="en" required maxLength={120} value={draft.nameEn} onChange={(event) => setDraft({ ...draft, nameEn: event.target.value })} />
            )}
            </Field>
            <Field label="Identificador" hint="Aparece no endereço da página. Letras minúsculas, números e hífens.">{(id) => (
              <Input id={id} required maxLength={120} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={draft.slug} onChange={(event) => setDraft({ ...draft, slug: event.target.value })} />
            )}
            </Field>
            {kind === 'product' ? (
              <Field label="Cor">{(id) => (
                <Input id={id} type="color" className="h-10 w-20 p-1" value={draft.color} onChange={(event) => setDraft({ ...draft, color: event.target.value })} />
              )}
              </Field>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>Cancelar</Button>
              <Button type="submit" disabled={busy}>Salvar categoria</Button>
            </div>
          </form>
        ) : null}
      </Dialog>
      <PairsDrawer category={pairing} writer={writer} onClose={() => setPairing(null)} />
      <TypeToConfirmDialog
        open={removing !== null}
        title="Excluir esta categoria?"
        description="Nenhum item usa esta categoria. A exclusão não pode ser desfeita."
        target={removing?.namePt ?? ''}
        confirmLabel="Excluir categoria"
        busy={busy}
        onConfirm={() => { void remove(); }}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}
