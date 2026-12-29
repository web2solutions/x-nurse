import {
  type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState,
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
import { useConfirmWrite } from '../confirm-write';
import { useLanguage, type OfficeLanguage } from '../language';
import { useOfficeSession } from '../session';
import { DeskSkeleton, LoadBar, PanelSkeleton } from '../load-state';
import { RecommendationForm } from './recommendation-form';

type Translate = (pt: string, en: string) => string;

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
export function editorialKinds(kind: EditorialKindValue, t: Translate): KindSpec {
  const forms: Record<EditorialKindValue, KindSpec> = {
    term: {
      title: t('Glossário', 'Glossary'),
      singular: t('termo', 'term'),
      newLabel: t('Novo termo', 'New term'),
      icon: <BookOpen />,
      titleField: 'termPt',
      fields: [
        { name: 'categoryId', label: t('Categoria do guia', 'Guide category'), input: 'category' },
        {
          name: 'termPt', label: t('Termo (PT)', 'Term (PT)'), input: 'text', lang: 'pt',
        },
        {
          name: 'termEn', label: t('Termo (EN)', 'Term (EN)'), input: 'text', lang: 'en',
        },
        {
          name: 'definitionPt', label: t('Definição (PT)', 'Definition (PT)'), input: 'long', lang: 'pt',
        },
        {
          name: 'definitionEn', label: t('Definição (EN)', 'Definition (EN)'), input: 'long', lang: 'en',
        },
      ],
    },
    article: {
      title: t('Artigos do guia', 'Guide articles'),
      singular: t('artigo', 'article'),
      newLabel: t('Novo artigo', 'New article'),
      icon: <ScrollText />,
      titleField: 'titlePt',
      fields: [
        { name: 'categoryId', label: t('Categoria do guia', 'Guide category'), input: 'category' },
        { name: 'articleDate', label: t('Data de publicação', 'Publication date'), input: 'date' },
        {
          name: 'titlePt', label: t('Título (PT)', 'Title (PT)'), input: 'text', lang: 'pt',
        },
        {
          name: 'titleEn', label: t('Título (EN)', 'Title (EN)'), input: 'text', lang: 'en',
        },
        {
          name: 'summaryPt', label: t('Resumo (PT)', 'Summary (PT)'), input: 'long', lang: 'pt',
        },
        {
          name: 'summaryEn', label: t('Resumo (EN)', 'Summary (EN)'), input: 'long', lang: 'en',
        },
        {
          name: 'bodyPt', label: t('Texto (PT)', 'Body (PT)'), input: 'long', lang: 'pt',
        },
        {
          name: 'bodyEn', label: t('Texto (EN)', 'Body (EN)'), input: 'long', lang: 'en',
        },
        { name: 'relatedProducts', label: t('Produtos relacionados', 'Related products'), input: 'products' },
        { name: 'relatedTerms', label: t('Termos relacionados', 'Related terms'), input: 'terms' },
      ],
    },
    news: {
      title: t('Notícias', 'News'),
      singular: t('notícia', 'news item'),
      newLabel: t('Nova notícia', 'News item'),
      icon: <Newspaper />,
      titleField: 'titlePt',
      fields: [
        { name: 'newsDate', label: t('Data da notícia', 'News date'), input: 'date' },
        { name: 'source', label: t('Fonte', 'Source'), input: 'text' },
        {
          name: 'destination', label: t('Link de destino', 'Destination link'), input: 'url', hint: t('Endereço https da notícia original.', 'https address of the original news.'),
        },
        {
          name: 'scheduledAt', label: t('Publicar a partir de', 'Publish from'), input: 'datetime', hint: t('Vazio publica na hora.', 'Empty publishes immediately.'),
        },
        {
          name: 'titlePt', label: t('Título (PT)', 'Title (PT)'), input: 'text', lang: 'pt',
        },
        {
          name: 'titleEn', label: t('Título (EN)', 'Title (EN)'), input: 'text', lang: 'en',
        },
        {
          name: 'summaryPt', label: t('Resumo (PT)', 'Summary (PT)'), input: 'long', lang: 'pt',
        },
        {
          name: 'summaryEn', label: t('Resumo (EN)', 'Summary (EN)'), input: 'long', lang: 'en',
        },
      ],
    },
  };
  return forms[kind];
}

type Tone = 'success' | 'warning' | 'neutral' | 'info';
function stateLabel(state: EditorialEntryView['state'], t: Translate): [Tone, string] {
  if (state === 'draft') {
    return ['warning', t('Rascunho', 'Draft')];
  }
  if (state === 'scheduled') {
    return ['info', t('Agendado', 'Scheduled')];
  }
  if (state === 'published') {
    return ['success', t('Publicado', 'Published')];
  }
  return state === 'withdrawn'
    ? ['neutral', t('Retirado do ar', 'Withdrawn')]
    : ['neutral', t('Fora do ar', 'Taken down')];
}

/**
 * The message for a refused editorial call, in the interface language; missing fields are
 * named.
 */
export function editorialFailure(failure: unknown, kind: EditorialKindValue, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  if (code === 'translation_missing' && failure instanceof ApiFailure) {
    const labels = failure.fields.map((name) => (
      name === 'recommendation.publication'
        ? t('publicação da recomendação', 'recommendation publication')
        : editorialKinds(kind, t).fields.find((field) => field.name === name)?.label ?? name
    ));
    return t(`Não publicado. Falta preencher: ${labels.join(', ')}.`, `Not published. Missing: ${labels.join(', ')}.`);
  }
  const messages: Record<string, string> = {
    role_denied: t('Seu papel só lê este conteúdo.', 'Your role only reads this content.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    validation_failed: t('Revise o identificador e os campos destacados (link com https, datas válidas).', 'Review the identifier and the highlighted fields (https link, valid dates).'),
    slug_taken: t('Já existe outro item com este identificador.', 'Another item with this identifier already exists.'),
    not_found: t('Item não encontrado. Atualize a lista.', 'Item not found. Refresh the list.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}

function when(value: string | null, language: OfficeLanguage): string {
  if (value === null) return language === 'en' ? 'No stored date' : 'Sem data gravada';
  return new Date(value).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR', { dateStyle: 'short', timeStyle: 'short' });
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

function confirmCopy(asking: 'publish' | 'withdraw' | { restore: number } | null, t: Translate) {
  if (asking === 'publish') {
    return {
      title: t('Publicar no site?', 'Publish to the site?'),
      description: t('O rascunho atual vira uma nova versão pública, em português e inglês.', 'The current draft becomes a new public version, in Portuguese and English.'),
      label: t('Publicar', 'Publish'),
    };
  }
  if (asking === 'withdraw') {
    return {
      title: t('Retirar do ar?', 'Take it down?'),
      description: t('O item deixa de aparecer no site e no app. O histórico continua guardado.', 'The item stops showing on the site and in the app. The history stays saved.'),
      label: t('Retirar do ar', 'Take down'),
    };
  }
  return {
    title: t('Restaurar esta versão?', 'Restore this version?'),
    description: t('Os valores dessa versão substituem o rascunho. O site não muda até você publicar.', 'The values of this version replace the draft. The site does not change until you publish.'),
    label: t('Restaurar', 'Restore'),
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
  const { language, t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  // A new object on every render would repeat the requests of the option lists without end.
  const spec = useMemo(() => editorialKinds(kind, t), [kind, t]);
  const { session } = useOfficeSession();
  const writer = session?.roles.some((role) => role === 'super admin' || role === 'catalog editor') ?? false;
  const [rows, setRows] = useState<EditorialEntryView[] | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [current, setCurrent] = useState<EditorialEntryView | null>(null);
  const [history, setHistory] = useState<PublicationView[] | null>(null);
  const [historyReading, setHistoryReading] = useState(false);
  const [categories, setCategories] = useState<Option[]>([]);
  const [products, setProducts] = useState<Option[]>([]);
  const [terms, setTerms] = useState<Option[]>([]);
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<'pt' | 'en' | null>(null);
  const [sitePending, setSitePending] = useState(false);
  const [recommendationRevision, setRecommendationRevision] = useState(0);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      setRows(await api.adminEditorial(session.token, kind));
    } catch (failure) {
      setRows([]);
      setNotice(editorialFailure(failure, kind, t));
    }
  }, [session, kind, t]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!session) {
      return;
    }
    const needs = new Set(spec.fields.map((field) => field.input));
    if (needs.has('category')) {
      void api.adminContentCategories(session.token, 'guide').then((list) => setCategories(
        list.map((entry) => ({ id: entry.id, label: t(entry.namePt, entry.nameEn) })),
      ), () => setCategories([]));
    }
    if (needs.has('products')) {
      void api.adminProducts(session.token).then((list) => setProducts(
        list.map((entry) => ({ id: entry.id, label: entry.name })),
      ), () => setProducts([]));
    }
    if (needs.has('terms')) {
      void api.adminEditorial(session.token, 'term').then((list) => setTerms(
        list.map((entry) => ({ id: entry.id, label: String(entry.fields[t('termPt', 'termEn')] || entry.fields.termPt || entry.slug) })),
      ), () => setTerms([]));
    }
  }, [session, spec, t]);

  const open = async (entry: EditorialEntryView | null) => {
    setNotice(null);
    setProblem(null);
    setPreview(null);
    setCurrent(entry);
    setHistory(entry ? null : []);
    setHistoryReading(Boolean(entry));
    setEditing(entry
      ? { id: entry.id, slug: entry.slug, fields: { ...entry.fields } }
      : { id: null, slug: '', fields: {} });
    if (entry && session) {
      try {
        setHistory(await api.adminEditorialHistory(session.token, kind, entry.id));
      } catch {
        setProblem(t('Não foi possível ler o histórico. Tente de novo.', 'Could not read the history. Try again.'));
      } finally {
        setHistoryReading(false);
      }
    }
  };

  const keep = async (entry: EditorialEntryView) => {
    setCurrent(entry);
    setEditing({ id: entry.id, slug: entry.slug, fields: { ...entry.fields } });
    if (session) {
      setHistoryReading(true);
      try {
        setHistory(await api.adminEditorialHistory(session.token, kind, entry.id));
      } catch {
        setProblem(t('Não foi possível ler o histórico. Tente de novo.', 'Could not read the history. Try again.'));
      } finally {
        setHistoryReading(false);
      }
    }
    await load();
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || !editing) {
      return;
    }
    if (!await confirmWrite(t('Salvar rascunho?', 'Save draft?'), String(editing.fields[spec.titleField] || editing.slug))) return;
    setBusy(true);
    setProblem(null);
    try {
      const entry = await api.adminSaveEditorial(session.token, kind, editing.id, {
        slug: editing.slug, fields: editing.fields,
      });
      await keep(entry);
      setNotice(t('Rascunho salvo. O site só muda quando você publicar.', 'Draft saved. The site only changes when you publish.'));
    } catch (failure) {
      setProblem(editorialFailure(failure, kind, t));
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
      setRecommendationRevision((currentRevision) => currentRevision + 1);
      // 002/FR-024, 003/FR-029: without the site's confirmation the write stays and the
      // screen reads the update as pending until a retry succeeds.
      if (entry.siteRefresh === 'pending') {
        setSitePending(true);
        setNotice(null);
      } else {
        setSitePending(false);
        if (asking === 'publish') {
          setNotice(t(`Publicado como versão ${entry.version}.`, `Published as version ${entry.version}.`));
        } else if (asking === 'withdraw') {
          setNotice(t('Retirado do ar. O histórico continua guardado.', 'Taken down. The history stays saved.'));
        } else {
          setNotice(t(`Versão ${asking.restore} copiada para o rascunho. Publique para levá-la ao site.`, `Version ${asking.restore} copied to the draft. Publish to push it to the site.`));
        }
      }
    } catch (failure) {
      setProblem(editorialFailure(failure, kind, t));
    } finally {
      setAsking(null);
      setBusy(false);
    }
  };

  // The pending notice polls the queue read; success shows as soon as a retry clears the scope.
  useEffect(() => {
    if (!sitePending || !session) {
      return undefined;
    }
    const scope = `editorial:${kind}`;
    const timer = window.setInterval(() => {
      void api.adminSiteRefresh(session.token).then((status) => {
        if (!status.scopes.includes(scope)) {
          setSitePending(false);
          setNotice(t('Site atualizado. A alteração está no ar.', 'Site updated. The change is live.'));
        }
      }, () => undefined);
    }, 2_000);
    return () => window.clearInterval(timer);
  }, [sitePending, session, kind, t]);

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
            <option value="">{t('Sem categoria', 'No category')}</option>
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
      header: t('Título', 'Title'),
      sortValue: (row) => String(row.fields[spec.titleField] ?? row.slug),
      cell: (row) => (
        <span className="min-w-0">
          <span className="block font-medium">{String(row.fields[spec.titleField] ?? '') || row.slug}</span>
          <span className="block font-mono text-[11px] text-subtle">{row.slug}</span>
        </span>
      ),
    },
    {
      key: 'state',
      header: t('Situação', 'State'),
      sortValue: (row) => row.state,
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-1">
          <StatusBadge tone={stateLabel(row.state, t)[0]}>
            {stateLabel(row.state, t)[1]}
          </StatusBadge>
          {row.changed ? <StatusBadge tone="info">{t('Alterações não publicadas', 'Unpublished changes')}</StatusBadge> : null}
          {row.origin === 'import' ? <StatusBadge tone="neutral">{t('Importado', 'Imported')}</StatusBadge> : null}
        </span>
      ),
    },
    {
      key: 'version',
      header: t('Versão', 'Version'),
      sortValue: (row) => row.version,
      cell: (row) => <span className="tabular-nums text-muted">{row.version === 0 ? 'Sem versão publicada' : `v${row.version}`}</span>,
    },
    {
      key: 'updated',
      header: t('Alterado em', 'Changed at'),
      sortValue: (row) => row.updatedAt,
      cell: (row) => <span className="tabular-nums text-muted">{when(row.updatedAt, language)}</span>,
    },
  ];

  const shown = rows === null ? t('Carregando a publicação', 'Loading publication')
    : `${rows.length} ${rows.length === 1 ? t('item', 'item') : t('itens', 'items')}`;
  const previewFields = spec.fields.filter((field) => field.lang === preview);

  return (
    <div className="space-y-4">
      {writeDialog}
      <PageHeader
        title={spec.title}
        description={shown}
        actions={writer
          ? <Button onClick={() => { void open(null); }}>{spec.newLabel}</Button>
          : undefined}
      />
      {notice && editing === null ? <p role="status" className="rounded-lg border border-border bg-card p-3 text-sm">{notice}</p> : null}
      {rows === null ? <DeskSkeleton label={t('Carregando a publicação', 'Loading publication')} /> : null}
      {rows === null ? null : <DataTable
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
          title: t(`Nenhum ${spec.singular}`, `No ${spec.singular}`),
          description: t(`Crie o primeiro com “${spec.newLabel}”.`, `Create the first one with “${spec.newLabel}”.`),
        }}
      />}
      <DetailDrawer
        open={editing !== null}
        onClose={() => { setEditing(null); setCurrent(null); }}
        title={current ? String(current.fields[spec.titleField] ?? '') || current.slug : spec.newLabel}
        subtitle={current
          ? `${stateLabel(current.state, t)[1]} · ${current.version === 0
            ? t('nunca publicado', 'never published')
            : t(`versão ${current.version}`, `version ${current.version}`)}`
          : undefined}
        testId="editorial-editor"
      >
        {editing ? (
          <div className="space-y-6">
            {notice ? <p role="status" data-testid="editorial-notice" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm">{notice}</p> : null}
            {sitePending ? (
              <p role="alert" data-testid="site-refresh-pending" className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
                {t(
                  'Atualização do site pendente: a tela avisa quando a próxima tentativa confirmar.',
                  'Site update pending: the screen announces when the next attempt confirms.',
                )}
              </p>
            ) : null}
            {problem ? <p role="alert" data-testid="editorial-problem" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{problem}</p> : null}
            <form onSubmit={(event) => { void save(event); }} className="space-y-4">
              <Field label={t('Identificador', 'Identifier')} hint={t('Aparece no endereço da página. Letras minúsculas, números e hífens.', 'Shows in the page address. Lowercase letters, numbers, and hyphens.')}>
                {(id) => <Input id={id} required disabled={!writer} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={editing.slug} onChange={(event) => setEditing({ ...editing, slug: event.target.value })} />}
              </Field>
              {spec.fields.map((field) => (
                <Field key={field.name} label={field.label} hint={field.hint}>
                  {(id) => control(field, id)}
                </Field>
              ))}
              {writer ? (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={busy}
                    aria-label={current
                      ? t(
                        `Salvar rascunho de ${String(current.fields[spec.titleField] ?? '') || current.slug}`,
                        `Save draft of ${String(current.fields[spec.titleField] ?? '') || current.slug}`,
                      )
                      : undefined}
                  >
                    {t('Salvar rascunho', 'Save draft')}
                  </Button>
                </div>
              ) : null}
            </form>
            {current && kind === 'article' ? (
              <RecommendationForm
                owner={{ kind: 'article', id: current.id, name: current.slug }}
                revision={recommendationRevision}
              />
            ) : null}
            {current ? (
              <>
                <section aria-labelledby="editorial-preview" className="space-y-2">
                  <h3 id="editorial-preview" className="text-sm font-semibold">{t('Prévia do rascunho', 'Draft preview')}</h3>
                  <div className="flex gap-2">
                    <Button variant={preview === 'pt' ? 'default' : 'ghost'} aria-pressed={preview === 'pt'} size="sm" onClick={() => setPreview(preview === 'pt' ? null : 'pt')}>Português</Button>
                    <Button variant={preview === 'en' ? 'default' : 'ghost'} aria-pressed={preview === 'en'} size="sm" onClick={() => setPreview(preview === 'en' ? null : 'en')}>English</Button>
                  </div>
                  {preview ? (
                    <article lang={preview} data-testid="editorial-preview-panel" className="space-y-2 rounded-lg border border-border p-3 text-sm">
                      {previewFields.map((field) => (
                        <p key={field.name} className={field.input === 'text' ? 'font-semibold' : 'whitespace-pre-wrap'}>
                          {text(field.name) || <span className="text-danger">{t(`Falta: ${field.label}`, `Missing: ${field.label}`)}</span>}
                        </p>
                      ))}
                    </article>
                  ) : null}
                </section>
                {writer ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={busy}
                      aria-label={t(
                        `Publicar ${String(current.fields[spec.titleField] ?? '') || current.slug}`,
                        `Publish ${String(current.fields[spec.titleField] ?? '') || current.slug}`,
                      )}
                      onClick={() => setAsking('publish')}
                    >
                      {t('Publicar', 'Publish')}
                    </Button>
                    {current.state === 'published' || current.state === 'scheduled' ? (
                      <Button
                        variant="ghost"
                        disabled={busy}
                        aria-label={t(
                          `Retirar do ar ${String(current.fields[spec.titleField] ?? '') || current.slug}`,
                          `Take down ${String(current.fields[spec.titleField] ?? '') || current.slug}`,
                        )}
                        onClick={() => setAsking('withdraw')}
                      >
                        {t('Retirar do ar', 'Take down')}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                <section aria-labelledby="editorial-history" className="space-y-2">
                  <h3 id="editorial-history" className="text-sm font-semibold">{t('Histórico de publicações', 'Publication history')}</h3>
                  {history === null && historyReading ? (
                    <div data-testid="editorial-history-skeleton">
                      <PanelSkeleton label={t('Carregando o histórico', 'Loading the history')} />
                    </div>
                  ) : null}
                  {history !== null && historyReading ? <LoadBar label={t('Carregando o histórico', 'Loading the history')} /> : null}
                  {history !== null && history.length === 0 ? <p className="text-sm text-muted">{t('Ainda não publicado.', 'Not published yet.')}</p> : null}
                  {history !== null && history.length > 0 ? (
                    <ol className="space-y-2" data-testid="editorial-history-list">
                      {history.map((publication) => (
                        <li key={publication.version} className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
                          <span>
                            <span className="font-medium">{t(`Versão ${publication.version}`, `Version ${publication.version}`)}</span>
                            <span className="block text-[11px] text-subtle">{`${when(publication.publishedAt, language)} · ${publication.publishedByEmail ?? t('Operador removido', 'Removed operator')}`}</span>
                          </span>
                          {writer ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={busy}
                              aria-label={t(
                                `Restaurar v${publication.version}`,
                                `Restore v${publication.version}`,
                              )}
                              onClick={() => setAsking({ restore: publication.version })}
                            >
                              {t('Restaurar', 'Restore')}
                            </Button>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  ) : null}
                </section>
              </>
            ) : null}
          </div>
        ) : null}
      </DetailDrawer>
      <ConfirmDialog
        open={asking !== null}
        title={confirmCopy(asking, t).title}
        description={`${current?.slug ?? ''} · ${confirmCopy(asking, t).description}`}
        confirmLabel={confirmCopy(asking, t).label}
        busy={busy}
        onConfirm={() => { void act(); }}
        onCancel={() => setAsking(null)}
      />
    </div>
  );
}
