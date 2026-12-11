import {
  type FormEvent, type ReactNode, useCallback, useEffect, useState,
} from 'react';
import { BookOpen, Newspaper, ScrollText } from 'lucide-react';
import {
  Button, ConfirmDialog, DataTable, DetailDrawer, Field, Input, PageHeader, Select, StatusBadge,
  Textarea, type Column,
} from '@x-nurse/ui';
import {
  ApiFailure, type EditorialEntryView, type EditorialFieldValues, type EditorialKindValue,
  type PublicationView,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';

type Control = 'text' | 'long' | 'date' | 'datetime' | 'url' | 'category' | 'products' | 'terms';
type FieldSpec = { name: string; label: string; input: Control; lang?: 'pt' | 'en'; hint?: string };

type KindSpec = {
  title: string;
  singular: string;
  newLabel: string;
  icon: ReactNode;
  titleField: string;
  fields: FieldSpec[];
};

/** The form of each kind (003/FR-010, FR-025, FR-026). Every text has a PT and an EN field. */
export const editorialKinds: Record<EditorialKindValue, KindSpec> = {
  term: {
    title: 'Glossário',
    singular: 'termo',
    newLabel: 'Novo termo',
    icon: <BookOpen />,
    titleField: 'termPt',
    fields: [
      { name: 'categoryId', label: 'Categoria do guia', input: 'category' },
      {
        name: 'termPt', label: 'Termo (PT)', input: 'text', lang: 'pt',
      },
      {
        name: 'termEn', label: 'Termo (EN)', input: 'text', lang: 'en',
      },
      {
        name: 'definitionPt', label: 'Definição (PT)', input: 'long', lang: 'pt',
      },
      {
        name: 'definitionEn', label: 'Definição (EN)', input: 'long', lang: 'en',
      },
    ],
  },
  article: {
    title: 'Artigos do guia',
    singular: 'artigo',
    newLabel: 'Novo artigo',
    icon: <ScrollText />,
    titleField: 'titlePt',
    fields: [
      { name: 'categoryId', label: 'Categoria do guia', input: 'category' },
      { name: 'articleDate', label: 'Data de publicação', input: 'date' },
      {
        name: 'titlePt', label: 'Título (PT)', input: 'text', lang: 'pt',
      },
      {
        name: 'titleEn', label: 'Título (EN)', input: 'text', lang: 'en',
      },
      {
        name: 'summaryPt', label: 'Resumo (PT)', input: 'long', lang: 'pt',
      },
      {
        name: 'summaryEn', label: 'Resumo (EN)', input: 'long', lang: 'en',
      },
      {
        name: 'bodyPt', label: 'Texto (PT)', input: 'long', lang: 'pt',
      },
      {
        name: 'bodyEn', label: 'Texto (EN)', input: 'long', lang: 'en',
      },
      { name: 'relatedProducts', label: 'Produtos relacionados', input: 'products' },
      { name: 'relatedTerms', label: 'Termos relacionados', input: 'terms' },
    ],
  },
  news: {
    title: 'Notícias',
    singular: 'notícia',
    newLabel: 'Nova notícia',
    icon: <Newspaper />,
    titleField: 'titlePt',
    fields: [
      { name: 'newsDate', label: 'Data da notícia', input: 'date' },
      { name: 'source', label: 'Fonte', input: 'text' },
      {
        name: 'destination', label: 'Link de destino', input: 'url', hint: 'Endereço https da notícia original.',
      },
      {
        name: 'scheduledAt', label: 'Publicar a partir de', input: 'datetime', hint: 'Vazio publica na hora.',
      },
      {
        name: 'titlePt', label: 'Título (PT)', input: 'text', lang: 'pt',
      },
      {
        name: 'titleEn', label: 'Título (EN)', input: 'text', lang: 'en',
      },
      {
        name: 'summaryPt', label: 'Resumo (PT)', input: 'long', lang: 'pt',
      },
      {
        name: 'summaryEn', label: 'Resumo (EN)', input: 'long', lang: 'en',
      },
    ],
  },
};

type Tone = 'success' | 'warning' | 'neutral' | 'info';
const stateLabel: Record<EditorialEntryView['state'], [Tone, string]> = {
  draft: ['warning', 'Rascunho'],
  published: ['success', 'Publicado'],
  archived: ['neutral', 'Fora do ar'],
};

/** The Portuguese message for a refused editorial call; missing fields are named. */
export function editorialFailure(failure: unknown, kind: EditorialKindValue): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  if (code === 'translation_missing' && failure instanceof ApiFailure) {
    const labels = failure.fields.map((name) => (
      editorialKinds[kind].fields.find((field) => field.name === name)?.label ?? name
    ));
    return `Não publicado. Falta preencher: ${labels.join(', ')}.`;
  }
  const messages: Record<string, string> = {
    role_denied: 'Seu papel só lê este conteúdo.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    validation_failed: 'Revise o identificador e os campos destacados (link com https, datas válidas).',
    slug_taken: 'Já existe outro item com este identificador.',
    not_found: 'Item não encontrado. Atualize a lista.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

function when(value: string | null): string {
  return value === null ? '—'
    : new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** datetime-local works in local time; the API keeps UTC ISO. */
const toLocal = (iso: string | null) => {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromLocal = (local: string) => (local === '' ? null : new Date(local).toISOString());

const slugOf = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/gu, '').toLowerCase()
  .replace(/[^a-z0-9]+/gu, '-')
  .replace(/^-+|-+$/gu, '')
  .slice(0, 120);

type Option = { id: string; label: string };

function confirmCopy(asking: 'publish' | 'withdraw' | { restore: number } | null) {
  if (asking === 'publish') {
    return {
      title: 'Publicar no site?',
      description: 'O rascunho atual vira uma nova versão pública, em português e inglês.',
      label: 'Publicar',
    };
  }
  if (asking === 'withdraw') {
    return {
      title: 'Retirar do ar?',
      description: 'O item deixa de aparecer no site e no app. O histórico continua guardado.',
      label: 'Retirar do ar',
    };
  }
  return {
    title: 'Restaurar esta versão?',
    description: 'Os valores dessa versão substituem o rascunho. O site não muda até você publicar.',
    label: 'Restaurar',
  };
}
type Editing = { id: string | null; slug: string; fields: EditorialFieldValues };
type Asking = 'publish' | 'withdraw' | { restore: number } | null;

/**
 * One editor for glossary terms, guide articles, and news (003/FR-009, FR-010, FR-025,
 * FR-026). The working copy is saved as a draft; publishing names the missing texts; the
 * history restores any version into the working copy without changing what the public sees.
 */
export function EditorialPage({ kind }: { kind: EditorialKindValue }) {
  const spec = editorialKinds[kind];
  const { session } = useOfficeSession();
  const writer = session?.roles.some((role) => role === 'super admin' || role === 'catalog editor') ?? false;
  const [rows, setRows] = useState<EditorialEntryView[] | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [current, setCurrent] = useState<EditorialEntryView | null>(null);
  const [history, setHistory] = useState<PublicationView[]>([]);
  const [categories, setCategories] = useState<Option[]>([]);
  const [products, setProducts] = useState<Option[]>([]);
  const [terms, setTerms] = useState<Option[]>([]);
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<'pt' | 'en' | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      setRows(await api.adminEditorial(session.token, kind));
    } catch (failure) {
      setRows([]);
      setNotice(editorialFailure(failure, kind));
    }
  }, [session, kind]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!session) {
      return;
    }
    const needs = new Set(spec.fields.map((field) => field.input));
    if (needs.has('category')) {
      void api.adminContentCategories(session.token, 'guide').then((list) => setCategories(
        list.map((entry) => ({ id: entry.id, label: entry.namePt })),
      ), () => setCategories([]));
    }
    if (needs.has('products')) {
      void api.adminProducts(session.token).then((list) => setProducts(
        list.map((entry) => ({ id: entry.id, label: entry.name })),
      ), () => setProducts([]));
    }
    if (needs.has('terms')) {
      void api.adminEditorial(session.token, 'term').then((list) => setTerms(
        list.map((entry) => ({ id: entry.id, label: String(entry.fields.termPt ?? entry.slug) })),
      ), () => setTerms([]));
    }
  }, [session, spec]);

  const open = async (entry: EditorialEntryView | null) => {
    setNotice(null);
    setProblem(null);
    setPreview(null);
    setCurrent(entry);
    setHistory([]);
    setEditing(entry
      ? { id: entry.id, slug: entry.slug, fields: { ...entry.fields } }
      : { id: null, slug: '', fields: {} });
    if (entry && session) {
      try {
        setHistory(await api.adminEditorialHistory(session.token, kind, entry.id));
      } catch {
        setHistory([]);
      }
    }
  };

  const keep = async (entry: EditorialEntryView) => {
    setCurrent(entry);
    setEditing({ id: entry.id, slug: entry.slug, fields: { ...entry.fields } });
    if (session) {
      setHistory(await api.adminEditorialHistory(session.token, kind, entry.id));
    }
    await load();
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || !editing) {
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const entry = await api.adminSaveEditorial(session.token, kind, editing.id, {
        slug: editing.slug, fields: editing.fields,
      });
      await keep(entry);
      setNotice('Rascunho salvo. O site só muda quando você publicar.');
    } catch (failure) {
      setProblem(editorialFailure(failure, kind));
    } finally {
      setBusy(false);
    }
  };

  const act = async () => {
    if (!session || !current || asking === null) {
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const entry = await api.adminEditorialAction(session.token, kind, current.id, asking);
      await keep(entry);
      if (asking === 'publish') {
        setNotice(`Publicado como versão ${entry.version}.`);
      } else if (asking === 'withdraw') {
        setNotice('Retirado do ar. O histórico continua guardado.');
      } else {
        setNotice(`Versão ${asking.restore} copiada para o rascunho. Publique para levá-la ao site.`);
      }
    } catch (failure) {
      setProblem(editorialFailure(failure, kind));
    } finally {
      setAsking(null);
      setBusy(false);
    }
  };

  const set = (name: string, value: string | string[] | null) => {
    if (!editing) return;
    const fields = { ...editing.fields, [name]: value };
    const slug = editing.id === null && name === spec.titleField && typeof value === 'string'
      ? slugOf(value) : editing.slug;
    setEditing({ ...editing, slug, fields });
  };

  const text = (name: string) => {
    const value = editing?.fields[name];
    return typeof value === 'string' ? value : '';
  };
  const list = (name: string) => {
    const value = editing?.fields[name];
    return Array.isArray(value) ? value : [];
  };

  const control = (field: FieldSpec, id: string) => {
    const common = { id, disabled: !writer, lang: field.lang };
    switch (field.input) {
      case 'long':
        return <Textarea {...common} rows={field.name.startsWith('body') ? 8 : 3} value={text(field.name)} onChange={(event) => set(field.name, event.target.value)} />;
      case 'date':
        return <Input {...common} type="date" value={text(field.name)} onChange={(event) => set(field.name, event.target.value || null)} />;
      case 'datetime':
        return <Input {...common} type="datetime-local" value={toLocal(text(field.name) || null)} onChange={(event) => set(field.name, fromLocal(event.target.value))} />;
      case 'url':
        return <Input {...common} type="url" placeholder="https://" value={text(field.name)} onChange={(event) => set(field.name, event.target.value)} />;
      case 'category':
        return (
          <Select
            {...common}
            value={text(field.name)}
            onChange={(event) => set(field.name, event.target.value || null)}
          >
            <option value="">Sem categoria</option>
            {categories.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </Select>
        );
      case 'products':
      case 'terms': {
        const options = field.input === 'products' ? products : terms;
        return (
          <Select
            {...common}
            multiple
            className="min-h-28"
            value={list(field.name)}
            onChange={(event) => set(
              field.name,
              [...event.target.selectedOptions].map((option) => option.value),
            )}
          >
            {options.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </Select>
        );
      }
      default:
        return (
          <Input
            {...common}
            value={text(field.name)}
            onChange={(event) => set(field.name, event.target.value)}
          />
        );
    }
  };

  const columns: Column<EditorialEntryView>[] = [
    {
      key: 'title',
      header: 'Título',
      sortValue: (row) => String(row.fields[spec.titleField] ?? row.slug),
      cell: (row) => (
        <span className="min-w-0">
          <span className="block truncate font-medium">{String(row.fields[spec.titleField] ?? '') || row.slug}</span>
          <span className="block truncate font-mono text-[11px] text-subtle">{row.slug}</span>
        </span>
      ),
    },
    {
      key: 'state',
      header: 'Situação',
      sortValue: (row) => row.state,
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-1">
          <StatusBadge tone={stateLabel[row.state][0]}>{stateLabel[row.state][1]}</StatusBadge>
          {row.changed ? <StatusBadge tone="info">Alterações não publicadas</StatusBadge> : null}
          {row.origin === 'import' ? <StatusBadge tone="neutral">Importado</StatusBadge> : null}
        </span>
      ),
    },
    {
      key: 'version',
      header: 'Versão',
      hideBelow: 'md',
      sortValue: (row) => row.version,
      cell: (row) => <span className="tabular-nums text-muted">{row.version === 0 ? '—' : `v${row.version}`}</span>,
    },
    {
      key: 'updated',
      header: 'Alterado em',
      hideBelow: 'lg',
      sortValue: (row) => row.updatedAt,
      cell: (row) => <span className="tabular-nums text-muted">{when(row.updatedAt)}</span>,
    },
  ];

  const shown = rows === null ? 'Carregando…' : `${rows.length} ${rows.length === 1 ? 'item' : 'itens'}`;
  const previewFields = spec.fields.filter((field) => field.lang === preview);

  return (
    <div className="space-y-4">
      <PageHeader
        title={spec.title}
        description={shown}
        actions={writer
          ? <Button onClick={() => { void open(null); }}>{spec.newLabel}</Button>
          : undefined}
      />
      {notice && editing === null ? <p role="status" className="rounded-lg border border-border bg-card p-3 text-sm">{notice}</p> : null}
      <DataTable
        caption={spec.title}
        columns={columns}
        rows={rows ?? []}
        rowKey={(row) => row.id}
        rowTestId={(row) => `editorial-row-${row.slug}`}
        onRowSelect={(row) => { void open(row); }}
        selectedKey={current?.id ?? null}
        testId="editorial-table"
        empty={{
          icon: spec.icon,
          title: `Nenhum ${spec.singular}`,
          description: rows === null ? 'Carregando…' : `Crie o primeiro com “${spec.newLabel}”.`,
        }}
      />
      <DetailDrawer
        open={editing !== null}
        onClose={() => { setEditing(null); setCurrent(null); }}
        title={current ? String(current.fields[spec.titleField] ?? '') || current.slug : spec.newLabel}
        subtitle={current ? `${stateLabel[current.state][1]} · ${current.version === 0 ? 'nunca publicado' : `versão ${current.version}`}` : undefined}
        testId="editorial-editor"
      >
        {editing ? (
          <div className="space-y-6">
            {notice ? <p role="status" data-testid="editorial-notice" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm">{notice}</p> : null}
            {problem ? <p role="alert" data-testid="editorial-problem" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{problem}</p> : null}
            <form onSubmit={(event) => { void save(event); }} className="space-y-4">
              <Field label="Identificador" hint="Aparece no endereço da página. Letras minúsculas, números e hífens.">
                {(id) => <Input id={id} required disabled={!writer} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={editing.slug} onChange={(event) => setEditing({ ...editing, slug: event.target.value })} />}
              </Field>
              {spec.fields.map((field) => (
                <Field key={field.name} label={field.label} hint={field.hint}>
                  {(id) => control(field, id)}
                </Field>
              ))}
              {writer ? (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="submit" variant="secondary" disabled={busy}>Salvar rascunho</Button>
                </div>
              ) : null}
            </form>
            {current ? (
              <>
                <section aria-labelledby="editorial-preview" className="space-y-2">
                  <h3 id="editorial-preview" className="text-sm font-semibold">Prévia do rascunho</h3>
                  <div className="flex gap-2">
                    <Button variant={preview === 'pt' ? 'default' : 'ghost'} aria-pressed={preview === 'pt'} size="sm" onClick={() => setPreview(preview === 'pt' ? null : 'pt')}>Português</Button>
                    <Button variant={preview === 'en' ? 'default' : 'ghost'} aria-pressed={preview === 'en'} size="sm" onClick={() => setPreview(preview === 'en' ? null : 'en')}>English</Button>
                  </div>
                  {preview ? (
                    <article lang={preview} data-testid="editorial-preview-panel" className="space-y-2 rounded-lg border border-border p-3 text-sm">
                      {previewFields.map((field) => (
                        <p key={field.name} className={field.input === 'text' ? 'font-semibold' : 'whitespace-pre-wrap'}>
                          {text(field.name) || <span className="text-danger">{`Falta: ${field.label}`}</span>}
                        </p>
                      ))}
                    </article>
                  ) : null}
                </section>
                {writer ? (
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={busy} onClick={() => setAsking('publish')}>Publicar</Button>
                    {current.state === 'published' ? (
                      <Button variant="ghost" disabled={busy} onClick={() => setAsking('withdraw')}>Retirar do ar</Button>
                    ) : null}
                  </div>
                ) : null}
                <section aria-labelledby="editorial-history" className="space-y-2">
                  <h3 id="editorial-history" className="text-sm font-semibold">Histórico de publicações</h3>
                  {history.length === 0 ? <p className="text-sm text-muted">Ainda não publicado.</p> : (
                    <ol className="space-y-2" data-testid="editorial-history-list">
                      {history.map((publication) => (
                        <li key={publication.version} className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
                          <span>
                            <span className="font-medium">{`Versão ${publication.version}`}</span>
                            <span className="block text-[11px] text-subtle">{`${when(publication.publishedAt)} · ${publication.publishedByEmail ?? 'Operador removido'}`}</span>
                          </span>
                          {writer ? (
                            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setAsking({ restore: publication.version })}>
                              {`Restaurar v${publication.version}`}
                            </Button>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </>
            ) : null}
          </div>
        ) : null}
      </DetailDrawer>
      <ConfirmDialog
        open={asking !== null}
        title={confirmCopy(asking).title}
        description={confirmCopy(asking).description}
        confirmLabel={confirmCopy(asking).label}
        busy={busy}
        onConfirm={() => { void act(); }}
        onCancel={() => setAsking(null)}
      />
    </div>
  );
}
