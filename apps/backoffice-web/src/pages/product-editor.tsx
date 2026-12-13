import {
  type FormEvent, useEffect, useRef, useState,
} from 'react';
import {
  Link, useBlocker, useNavigate, useParams,
} from 'react-router';
import {
  Archive, ArrowLeft, Save, Send,
} from 'lucide-react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, ConfirmDialog, Dialog, Field, Input,
  PageHeader, Select, Textarea,
} from '@x-nurse/ui';
import {
  ApiFailure, productTypes, type Category, type Product, type ProductInput, type ProductType,
  type PublishedProduct,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useLanguage } from '../language';
import { useOfficeSession } from '../session';
import {
  canWriteCatalog, catalogFailure, productStatusLabel, typeName,
} from './catalog';

type Translate = (pt: string, en: string) => string;

const badgeVariant: Record<Product['lifecycle'], 'success' | 'warning' | 'secondary'> = {
  published: 'success',
  draft: 'warning',
  archived: 'secondary',
};

type FactFieldName = Exclude<keyof Product['facts'], 'needsRefrigeration'>;

function factFields(t: Translate): readonly (readonly [FactFieldName, string])[] {
  return [
    ['regulatoryStatus', t('Situação regulatória', 'Regulatory status')],
    ['halfLife', t('Meia-vida', 'Half-life')],
    ['vialSize', t('Apresentação', 'Presentation')],
    ['commonDose', t('Dose usual', 'Usual dose')],
    ['primaryRoute', t('Via principal', 'Primary route')],
    ['storageTemperature', t('Armazenamento', 'Storage')],
  ] as const;
}

function shelfFields(t: Translate): readonly (readonly [FactFieldName, string])[] {
  return [
    ['sealedShelfDays', t('Validade lacrado (dias)', 'Sealed shelf life (days)')],
    ['reconstitutedShelfDays', t('Validade reconstituído (dias)', 'Reconstituted shelf life (days)')],
  ] as const;
}

function textFields(t: Translate): readonly (readonly ['summary' | 'description', 'pt' | 'en', string])[] {
  return [
    ['summary', 'pt', t('Resumo (PT)', 'Summary (PT)')],
    ['summary', 'en', t('Resumo (EN)', 'Summary (EN)')],
    ['description', 'pt', t('Descrição (PT)', 'Description (PT)')],
    ['description', 'en', t('Descrição (EN)', 'Description (EN)')],
  ] as const;
}

function missingNames(field: string, t: Translate): string {
  const names: Record<string, [string, string]> = {
    'summary.pt': ['resumo em português', 'the Portuguese summary'],
    'summary.en': ['resumo em inglês', 'the English summary'],
    'description.pt': ['descrição em português', 'the Portuguese description'],
    'description.en': ['descrição em inglês', 'the English description'],
  };
  const [pt, en] = names[field] ?? [field, field];
  return t(pt, en);
}

function read(form: HTMLFormElement): ProductInput {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? '').trim();
  const nullable = (name: string) => text(name) || null;
  const grade = (name: string) => (nullable(name) as 'A' | 'B' | 'C' | 'D' | null);
  const days = (name: string) => (text(name) === '' ? null : Number(text(name)));
  return {
    slug: text('slug'),
    name: text('name'),
    type: text('type') as ProductType,
    categoryId: text('categoryId'),
    facts: {
      evidenceGrade: grade('evidenceGrade'),
      safetyGrade: grade('safetyGrade'),
      regulatoryStatus: nullable('regulatoryStatus'),
      halfLife: nullable('halfLife'),
      vialSize: nullable('vialSize'),
      commonDose: nullable('commonDose'),
      primaryRoute: nullable('primaryRoute'),
      storageTemperature: nullable('storageTemperature'),
      needsRefrigeration: data.get('needsRefrigeration') === 'on',
      sealedShelfDays: days('sealedShelfDays'),
      reconstitutedShelfDays: days('reconstitutedShelfDays'),
    },
    texts: {
      summary: { pt: text('summary.pt'), en: text('summary.en') },
      description: { pt: text('description.pt'), en: text('description.en') },
    },
  };
}

/** Field-specific line under a control the API refused, so the banner never lies. */
function fieldError(
  name: string,
  invalid: string[],
  code: string | null,
  t: Translate,
): string | undefined {
  const hit = invalid.some((field) => field === name || field.endsWith(`.${name}`));
  if (!hit) {
    return undefined;
  }
  if (name === 'slug' && code === 'slug_taken') {
    return t('Este slug já está em uso.', 'This slug is already in use.');
  }
  if (name.startsWith('summary') || name.startsWith('description')) {
    return t('Obrigatório para publicar.', 'Required to publish.');
  }
  return t('Revise este campo.', 'Review this field.');
}

/** Creates and edits a product, then publishes or archives it (003/FR-006 to FR-008). */
export function ProductEditorPage() {
  const { id = 'novo' } = useParams();
  const creating = id === 'novo';
  const go = useNavigate();
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
  const [product, setProduct] = useState<Product | null>(null);
  const [citations, setCitations] = useState<
  Awaited<ReturnType<typeof api.adminProductCitations>>
  >([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [message, setMessage] = useState<{ tone: 'danger' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sitePending, setSitePending] = useState(false);
  const [siteRecovered, setSiteRecovered] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [failureCode, setFailureCode] = useState<string | null>(null);
  // The ref decides at navigation time (state lags one render and would block the
  // post-save redirect).
  const dirtyRef = useRef(false);
  const [dirty, setDirtyState] = useState(false);
  const setDirty = (value: boolean) => {
    dirtyRef.current = value;
    setDirtyState(value);
  };

  useEffect(() => {
    if (!session) {
      return;
    }
    void api.adminCategories(session.token).then(setCategories, (failure: unknown) => {
      setMessage({ tone: 'danger', text: catalogFailure(failure, t) });
    });
    if (!creating) {
      void api.adminProduct(session.token, id).then(setProduct, (failure: unknown) => {
        setMessage({ tone: 'danger', text: catalogFailure(failure, t) });
      });
      void api.adminProductCitations(session.token, id).then(setCitations, () => setCitations([]));
    }
  }, [session, id, creating, t]);

  // Unsaved edits block in-app navigation and warn on tab close or reload.
  const blocker = useBlocker(() => dirtyRef.current);
  useEffect(() => {
    if (!dirty) {
      return undefined;
    }
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const run = async (
    work: () => Promise<Product>,
    done: string,
    pending?: (saved: Product) => string | null,
  ) => {
    setBusy(true);
    setMessage(null);
    try {
      const saved = await work();
      setProduct(saved);
      setInvalid([]);
      setFailureCode(null);
      setDirty(false);
      const pendingText = pending?.(saved) ?? null;
      if (pendingText) {
        setSitePending(true);
        setSiteRecovered(false);
        setMessage({ tone: 'danger', text: pendingText });
      } else {
        setSitePending(false);
        setMessage({ tone: 'success', text: done });
      }
      if (creating) {
        go(`/catalogo/${saved.id}`, { replace: true });
      }
    } catch (failure) {
      const code = failure instanceof ApiFailure ? failure.code : null;
      setFailureCode(code);
      if (failure instanceof ApiFailure && (code === 'translation_missing' || code === 'validation_failed')) {
        setInvalid(failure.fields);
      } else if (code === 'slug_taken') {
        setInvalid(['slug']);
      } else {
        setInvalid([]);
      }
      const missing = failure instanceof ApiFailure && failure.code === 'translation_missing'
        ? failure.fields.map((field) => missingNames(field, t)) : [];
      setMessage({
        tone: 'danger',
        text: missing.length > 0
          ? t(`Não publicado. Faltam: ${missing.join(', ')}.`, `Not published. Missing: ${missing.join(', ')}.`)
          : catalogFailure(failure, t),
      });
    } finally {
      setBusy(false);
    }
  };

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = read(event.currentTarget);
    void run(
      () => (product
        ? api.adminUpdateProduct(session!.token, product.id, input)
        : api.adminCreateProduct(session!.token, input)),
      t('Rascunho salvo.', 'Draft saved.'),
    );
  };

  // 002/FR-024, 003/FR-029: when the site does not confirm the refresh, the write stays
  // published and the screen shows the update as pending until a retry succeeds.
  const pendingText = (saved: Product) => (
    (saved as PublishedProduct).siteRefresh === 'pending'
      ? t(
        'Publicado, mas o site ainda não confirmou a atualização. Fica pendente até a próxima tentativa.',
        'Published, but the site has not confirmed the update yet. It stays pending until the next attempt.',
      )
      : null
  );

  const publish = () => {
    setConfirmPublish(false);
    void run(
      () => api.adminPublish(session!.token, product!.id),
      t('Produto publicado. O site já mostra esta versão.', 'Product published. The site already shows this version.'),
      pendingText,
    );
  };

  // The pending banner polls the queue read; success shows as soon as a retry clears the scope.
  useEffect(() => {
    if (!sitePending || !session) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      void api.adminSiteRefresh(session.token).then((status) => {
        if (!status.scopes.includes('catalog')) {
          setSitePending(false);
          setSiteRecovered(true);
        }
      }, () => undefined);
    }, 2_000);
    return () => window.clearInterval(timer);
  }, [sitePending, session]);

  if (!creating && !product) {
    return <p role={message ? 'alert' : 'status'} className="text-sm text-muted">{message?.text ?? t('Carregando…', 'Loading…')}</p>;
  }
  const status = product
    ? [badgeVariant[product.lifecycle], productStatusLabel(product.lifecycle, t)] as const
    : null;
  const writer = canWriteCatalog(session?.roles ?? []);
  const readOnlyStatus = status ? <Badge variant={status[0]} data-testid="product-status">{status[1]}</Badge> : null;
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link to="/catalogo" className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden />
        {t('Catálogo', 'Catalog')}
      </Link>
      <PageHeader
        title={product?.name ?? t('Novo produto', 'New product')}
        description={product
          ? t(`/${product.slug} · atualizado em ${new Date(product.updatedAt).toLocaleString('pt-BR')}`, `/${product.slug} · updated on ${new Date(product.updatedAt).toLocaleString('en-US')}`)
          : t('O produto nasce como rascunho.', 'The product starts as a draft.')}
        actions={product && writer ? (
          <>
            {status ? <Badge variant={status[0]} className="self-center" data-testid="product-status">{status[1]}</Badge> : null}
            <Button variant="outline" disabled={busy || product.lifecycle === 'archived'} onClick={() => setConfirmArchive(true)}><Archive /> {t('Arquivar', 'Archive')}</Button>
            <Button disabled={busy} onClick={() => setConfirmPublish(true)}>
              <Send /> {t('Publicar', 'Publish')}
            </Button>
          </>
        ) : readOnlyStatus}
      />
      {message ? (
        <p role={message.tone === 'danger' ? 'alert' : 'status'} className={message.tone === 'danger' ? 'rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger' : 'rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success'}>{message.text}</p>
      ) : null}
      {sitePending ? (
        <p
          role="alert"
          data-testid="site-refresh-pending"
          className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning"
        >
          {t(
            'Atualização do site pendente: o público pode ainda ver a versão anterior.',
            'Site update pending: the public may still see the previous version.',
          )}
          {' '}
          {t(
            'A tela avisa quando a próxima tentativa confirmar.',
            'The screen announces when the next attempt confirms.',
          )}
        </p>
      ) : null}
      {siteRecovered ? (
        <p role="status" data-testid="site-refresh-ok" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">
          {t('Site atualizado. A versão publicada está no ar.', 'Site updated. The published version is live.')}
        </p>
      ) : null}
      <form
        key={product?.updatedAt ?? 'new'}
        onSubmit={save}
        onChange={() => { setDirty(true); setInvalid([]); setFailureCode(null); }}
        className="space-y-6"
      >
        <fieldset disabled={!writer} className="contents">
        <Card>
          <CardHeader><CardTitle>{t('Identidade', 'Identity')}</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Nome', 'Name')} error={fieldError('name', invalid, failureCode, t)}>{(fieldId) => <Input id={fieldId} name="name" required maxLength={160} defaultValue={product?.name} />}</Field>
            <Field label="Slug" hint={t('Letras minúsculas, números e hífens.', 'Lowercase letters, numbers, and hyphens.')} error={fieldError('slug', invalid, failureCode, t)}>{(fieldId) => <Input id={fieldId} name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="font-mono" defaultValue={product?.slug} />}</Field>
            <Field label={t('Tipo', 'Type')} error={fieldError('type', invalid, failureCode, t)}>{(fieldId) => (
              <Select id={fieldId} name="type" defaultValue={product?.type ?? 'peptide'}>
                {productTypes.map((type) => (
                  <option key={type} value={type}>{typeName(type, language)}</option>
                ))}
              </Select>
            )}
            </Field>
            <Field label={t('Categoria', 'Category')} error={fieldError('categoryId', invalid, failureCode, t)}>{(fieldId) => (
              <Select id={fieldId} name="categoryId" required defaultValue={product?.categoryId ?? ''}>
                <option value="" disabled>{t('Escolha', 'Choose')}</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>{category.namePt}</option>
                ))}
              </Select>
            )}
            </Field>
            <Field label={t('Nota de evidência', 'Evidence grade')} error={fieldError('evidenceGrade', invalid, failureCode, t)}>{(fieldId) => (
              <Select id={fieldId} name="evidenceGrade" defaultValue={product?.facts.evidenceGrade ?? ''}>
                <option value="">{t('Sem nota', 'No grade')}</option>{['A', 'B', 'C', 'D'].map((grade) => <option key={grade}>{grade}</option>)}
              </Select>
            )}
            </Field>
            <Field label={t('Nota de segurança', 'Safety grade')} error={fieldError('safetyGrade', invalid, failureCode, t)}>{(fieldId) => (
              <Select id={fieldId} name="safetyGrade" defaultValue={product?.facts.safetyGrade ?? ''}>
                <option value="">{t('Sem nota', 'No grade')}</option>{['A', 'B', 'C', 'D'].map((grade) => <option key={grade}>{grade}</option>)}
              </Select>
            )}
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t('Dados de uso', 'Usage data')}</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            {factFields(t).map(([name, label]) => (
              <Field key={name} label={label} error={fieldError(name, invalid, failureCode, t)}>{(fieldId) => <Input id={fieldId} name={name} maxLength={120} defaultValue={product?.facts[name] ?? ''} />}</Field>
            ))}
            {shelfFields(t).map(([name, label]) => (
              <Field key={name} label={label}>{(fieldId) => <Input id={fieldId} name={name} type="number" min={1} max={3650} step={1} defaultValue={product?.facts[name] ?? ''} />}</Field>
            ))}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="needsRefrigeration" defaultChecked={product?.facts.needsRefrigeration ?? false} className="size-4 accent-primary" />
              {t('Precisa de refrigeração', 'Needs refrigeration')}
            </label>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t('Textos EN/PT', 'EN/PT texts')}</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {textFields(t).map(([kind, textLanguage, label]) => (
              <Field key={`${kind}.${textLanguage}`} label={label} error={fieldError(`${kind}.${textLanguage}`, invalid, failureCode, t)}>{(fieldId) => <Textarea id={fieldId} name={`${kind}.${textLanguage}`} rows={kind === 'summary' ? 3 : 6} maxLength={20000} defaultValue={product?.texts[kind]?.[textLanguage] ?? ''} />}</Field>
            ))}
          </CardContent>
        </Card>
        </fieldset>
        {writer ? (
          <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background/90 px-4 py-3 backdrop-blur lg:-mx-8 lg:px-8">
            <p className="text-xs text-muted" data-testid="editor-state">
              {dirty ? t('Alterações não salvas.', 'Unsaved changes.') : t('Tudo salvo.', 'All saved.')}
              {product?.lifecycle === 'published' ? t(' Salvar não muda o site; publique para atualizá-lo.', ' Saving does not change the site; publish to update it.') : ''}
            </p>
            <Button type="submit" variant="secondary" disabled={busy}><Save /> {t('Salvar rascunho', 'Save draft')}</Button>
          </div>
        ) : <p className="text-sm text-muted">{t('Seu papel lê o catálogo, mas não o altera.', 'Your role reads the catalog but does not change it.')}</p>}
      </form>
      {creating ? null : (
        <Card>
          <CardHeader><CardTitle>{t('Citações', 'Citations')}</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {citations.length === 0 ? (
              <p>
                {t('Nenhuma citação neste composto. Uma linha sem chave química não é gravada, e o catálogo não inventa uma.', 'No citation for this compound. A line without a chemical key is not recorded, and the catalog does not invent one.')}
              </p>
            ) : citations.map((citation) => (
              <p key={`${citation.chemicalKey}-${citation.publicId ?? citation.fact}`}>
                {citation.title || citation.chemicalKey}
                {citation.journal ? ` · ${citation.journal}` : ''}
                {citation.year !== null ? ` · ${citation.year}` : ''}
                {citation.publicId ? ` · ${citation.publicId}` : ''}
                {citation.labeledCommunity ? t(' · Relato da comunidade, não é artigo.', ' · Community report, not an article.') : ''}
              </p>
            ))}
          </CardContent>
        </Card>
      )}

      <Dialog
        open={confirmPublish}
        onClose={() => setConfirmPublish(false)}
        title={t('Publicar no catálogo público?', 'Publish to the public catalog?')}
        description={t('O site passa a mostrar esta versão do produto para qualquer visitante imediatamente. Desfazer exige arquivar ou editar e publicar de novo.', 'The site immediately shows this version of the product to every visitor. Undoing requires archiving or editing and publishing again.')}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setConfirmPublish(false)}>{t('Cancelar', 'Cancel')}</Button>
            <Button disabled={busy} onClick={publish}><Send /> {t('Publicar no site', 'Publish to the site')}</Button>
          </>
        )}
      >
        <p className="text-sm text-muted">
          {product ? <span className="font-medium text-foreground">{product.name}</span> : null}
          {product?.lifecycle === 'published'
            ? t(' já está publicado; esta ação substitui a versão no ar.', ' is already published; this action replaces the live version.')
            : t(' sai de rascunho e fica visível no catálogo público.', ' leaves draft and becomes visible in the public catalog.')}
        </p>
        {dirty ? <p className="mt-2 text-sm text-warning">{t('Há alterações não salvas no formulário; a publicação usa o último rascunho salvo.', 'There are unsaved changes in the form; publishing uses the last saved draft.')}</p> : null}
      </Dialog>

      <ConfirmDialog
        open={confirmArchive}
        title={t('Arquivar este produto?', 'Archive this product?')}
        description={t('O produto sai do catálogo público e das buscas do site. Ele continua no backoffice e pode ser editado e publicado de novo.', 'The product leaves the public catalog and the site searches. It stays in the backoffice and can be edited and published again.')}
        confirmLabel={t('Arquivar', 'Archive')}
        destructive
        busy={busy}
        onCancel={() => setConfirmArchive(false)}
        onConfirm={() => {
          setConfirmArchive(false);
          void run(
            () => api.adminArchive(session!.token, product!.id),
            t('Produto arquivado.', 'Product archived.'),
            pendingText,
          );
        }}
      />

      <Dialog
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title={t('Sair sem salvar?', 'Leave without saving?')}
        description={t('Há alterações não salvas neste produto. Se sair agora, elas se perdem.', 'There are unsaved changes in this product. If you leave now, they are lost.')}
        footer={(
          <>
            <Button variant="ghost" onClick={() => blocker.reset?.()}>{t('Continuar editando', 'Keep editing')}</Button>
            <Button variant="destructive" onClick={() => blocker.proceed?.()}>{t('Sair sem salvar', 'Leave without saving')}</Button>
          </>
        )}
      >
        <p className="text-sm text-muted">{t('Salve o rascunho antes de sair para manter as alterações.', 'Save the draft before leaving to keep the changes.')}</p>
      </Dialog>
    </div>
  );
}
