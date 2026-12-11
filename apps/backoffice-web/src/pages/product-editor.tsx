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
} from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';
import {
  canWriteCatalog, catalogFailure, productStatus, typeNames,
} from './catalog';

const factFields = [
  ['regulatoryStatus', 'Situação regulatória'],
  ['halfLife', 'Meia-vida'],
  ['vialSize', 'Apresentação'],
  ['commonDose', 'Dose usual'],
  ['primaryRoute', 'Via principal'],
  ['storageTemperature', 'Armazenamento'],
] as const;

const shelfFields = [
  ['sealedShelfDays', 'Validade lacrado (dias)'],
  ['reconstitutedShelfDays', 'Validade reconstituído (dias)'],
] as const;

const textFields = [
  ['summary', 'pt', 'Resumo (PT)'],
  ['summary', 'en', 'Resumo (EN)'],
  ['description', 'pt', 'Descrição (PT)'],
  ['description', 'en', 'Descrição (EN)'],
] as const;

const missingNames: Record<string, string> = {
  'summary.pt': 'resumo em português',
  'summary.en': 'resumo em inglês',
  'description.pt': 'descrição em português',
  'description.en': 'descrição em inglês',
};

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
function fieldError(name: string, invalid: string[], code: string | null): string | undefined {
  const hit = invalid.some((field) => field === name || field.endsWith(`.${name}`));
  if (!hit) {
    return undefined;
  }
  if (name === 'slug' && code === 'slug_taken') {
    return 'Este slug já está em uso.';
  }
  if (name.startsWith('summary') || name.startsWith('description')) {
    return 'Obrigatório para publicar.';
  }
  return 'Revise este campo.';
}

/** Creates and edits a product, then publishes or archives it (003/FR-006 to FR-008). */
export function ProductEditorPage() {
  const { id = 'novo' } = useParams();
  const creating = id === 'novo';
  const go = useNavigate();
  const { session } = useOfficeSession();
  const [product, setProduct] = useState<Product | null>(null);
  const [citations, setCitations] = useState<
  Awaited<ReturnType<typeof api.adminProductCitations>>
  >([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [message, setMessage] = useState<{ tone: 'danger' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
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
      setMessage({ tone: 'danger', text: catalogFailure(failure) });
    });
    if (!creating) {
      void api.adminProduct(session.token, id).then(setProduct, (failure: unknown) => {
        setMessage({ tone: 'danger', text: catalogFailure(failure) });
      });
      void api.adminProductCitations(session.token, id).then(setCitations, () => setCitations([]));
    }
  }, [session, id, creating]);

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

  const run = async (work: () => Promise<Product>, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const saved = await work();
      setProduct(saved);
      setInvalid([]);
      setFailureCode(null);
      setDirty(false);
      setMessage({ tone: 'success', text: done });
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
        ? failure.fields.map((field) => missingNames[field] ?? field) : [];
      setMessage({
        tone: 'danger',
        text: missing.length > 0 ? `Não publicado. Faltam: ${missing.join(', ')}.` : catalogFailure(failure),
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
      'Rascunho salvo.',
    );
  };

  const publish = () => {
    setConfirmPublish(false);
    void run(() => api.adminPublish(session!.token, product!.id), 'Produto publicado. O site já mostra esta versão.');
  };

  if (!creating && !product) {
    return <p role={message ? 'alert' : 'status'} className="text-sm text-muted">{message?.text ?? 'Carregando…'}</p>;
  }
  const status = product ? productStatus[product.lifecycle] : null;
  const writer = canWriteCatalog(session?.roles ?? []);
  const readOnlyStatus = status ? <Badge variant={status[0]} data-testid="product-status">{status[1]}</Badge> : null;
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link to="/catalogo" className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden />
        Catálogo
      </Link>
      <PageHeader
        title={product?.name ?? 'Novo produto'}
        description={product ? `/${product.slug} · atualizado em ${new Date(product.updatedAt).toLocaleString('pt-BR')}` : 'O produto nasce como rascunho.'}
        actions={product && writer ? (
          <>
            {status ? <Badge variant={status[0]} className="self-center" data-testid="product-status">{status[1]}</Badge> : null}
            <Button variant="outline" disabled={busy || product.lifecycle === 'archived'} onClick={() => setConfirmArchive(true)}><Archive /> Arquivar</Button>
            <Button disabled={busy} onClick={() => setConfirmPublish(true)}>
              <Send /> Publicar
            </Button>
          </>
        ) : readOnlyStatus}
      />
      {message ? (
        <p role={message.tone === 'danger' ? 'alert' : 'status'} className={message.tone === 'danger' ? 'rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger' : 'rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success'}>{message.text}</p>
      ) : null}
      <form
        key={product?.updatedAt ?? 'new'}
        onSubmit={save}
        onChange={() => { setDirty(true); setInvalid([]); setFailureCode(null); }}
        className="space-y-6"
      >
        <fieldset disabled={!writer} className="contents">
        <Card>
          <CardHeader><CardTitle>Identidade</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome" error={fieldError('name', invalid, failureCode)}>{(fieldId) => <Input id={fieldId} name="name" required maxLength={160} defaultValue={product?.name} />}</Field>
            <Field label="Slug" hint="Letras minúsculas, números e hífens." error={fieldError('slug', invalid, failureCode)}>{(fieldId) => <Input id={fieldId} name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="font-mono" defaultValue={product?.slug} />}</Field>
            <Field label="Tipo" error={fieldError('type', invalid, failureCode)}>{(fieldId) => (
              <Select id={fieldId} name="type" defaultValue={product?.type ?? 'peptide'}>
                {productTypes.map((type) => (
                  <option key={type} value={type}>{typeNames[type]}</option>
                ))}
              </Select>
            )}
            </Field>
            <Field label="Categoria" error={fieldError('categoryId', invalid, failureCode)}>{(fieldId) => (
              <Select id={fieldId} name="categoryId" required defaultValue={product?.categoryId ?? ''}>
                <option value="" disabled>Escolha</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>{category.namePt}</option>
                ))}
              </Select>
            )}
            </Field>
            <Field label="Nota de evidência" error={fieldError('evidenceGrade', invalid, failureCode)}>{(fieldId) => (
              <Select id={fieldId} name="evidenceGrade" defaultValue={product?.facts.evidenceGrade ?? ''}>
                <option value="">Sem nota</option>{['A', 'B', 'C', 'D'].map((grade) => <option key={grade}>{grade}</option>)}
              </Select>
            )}
            </Field>
            <Field label="Nota de segurança" error={fieldError('safetyGrade', invalid, failureCode)}>{(fieldId) => (
              <Select id={fieldId} name="safetyGrade" defaultValue={product?.facts.safetyGrade ?? ''}>
                <option value="">Sem nota</option>{['A', 'B', 'C', 'D'].map((grade) => <option key={grade}>{grade}</option>)}
              </Select>
            )}
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Dados de uso</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            {factFields.map(([name, label]) => (
              <Field key={name} label={label} error={fieldError(name, invalid, failureCode)}>{(fieldId) => <Input id={fieldId} name={name} maxLength={120} defaultValue={product?.facts[name] ?? ''} />}</Field>
            ))}
            {shelfFields.map(([name, label]) => (
              <Field key={name} label={label}>{(fieldId) => <Input id={fieldId} name={name} type="number" min={1} max={3650} step={1} defaultValue={product?.facts[name] ?? ''} />}</Field>
            ))}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="needsRefrigeration" defaultChecked={product?.facts.needsRefrigeration ?? false} className="size-4 accent-primary" />
              Precisa de refrigeração
            </label>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Textos EN/PT</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {textFields.map(([kind, language, label]) => (
              <Field key={`${kind}.${language}`} label={label} error={fieldError(`${kind}.${language}`, invalid, failureCode)}>{(fieldId) => <Textarea id={fieldId} name={`${kind}.${language}`} rows={kind === 'summary' ? 3 : 6} maxLength={20000} defaultValue={product?.texts[kind]?.[language] ?? ''} />}</Field>
            ))}
          </CardContent>
        </Card>
        </fieldset>
        {writer ? (
          <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background/90 px-4 py-3 backdrop-blur lg:-mx-8 lg:px-8">
            <p className="text-xs text-muted" data-testid="editor-state">
              {dirty ? 'Alterações não salvas.' : 'Tudo salvo.'}
              {product?.lifecycle === 'published' ? ' Salvar não muda o site; publique para atualizá-lo.' : ''}
            </p>
            <Button type="submit" variant="secondary" disabled={busy}><Save /> Salvar rascunho</Button>
          </div>
        ) : <p className="text-sm text-muted">Seu papel lê o catálogo, mas não o altera.</p>}
      </form>
      {creating ? null : (
        <Card>
          <CardHeader><CardTitle>Citações</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {citations.length === 0 ? (
              <p>
                Nenhuma citação neste composto. Uma linha sem chave química
                não é gravada, e o catálogo não inventa uma.
              </p>
            ) : citations.map((citation) => (
              <p key={`${citation.chemicalKey}-${citation.publicId ?? citation.fact}`}>
                {citation.title || citation.chemicalKey}
                {citation.journal ? ` · ${citation.journal}` : ''}
                {citation.year !== null ? ` · ${citation.year}` : ''}
                {citation.publicId ? ` · ${citation.publicId}` : ''}
                {citation.labeledCommunity ? ' · Relato da comunidade, não é artigo.' : ''}
              </p>
            ))}
          </CardContent>
        </Card>
      )}

      <Dialog
        open={confirmPublish}
        onClose={() => setConfirmPublish(false)}
        title="Publicar no catálogo público?"
        description="O site passa a mostrar esta versão do produto para qualquer visitante imediatamente. Desfazer exige arquivar ou editar e publicar de novo."
        footer={(
          <>
            <Button variant="ghost" onClick={() => setConfirmPublish(false)}>Cancelar</Button>
            <Button disabled={busy} onClick={publish}><Send /> Publicar no site</Button>
          </>
        )}
      >
        <p className="text-sm text-muted">
          {product ? <span className="font-medium text-foreground">{product.name}</span> : null}
          {product?.lifecycle === 'published' ? ' já está publicado; esta ação substitui a versão no ar.' : ' sai de rascunho e fica visível no catálogo público.'}
        </p>
        {dirty ? <p className="mt-2 text-sm text-warning">Há alterações não salvas no formulário; a publicação usa o último rascunho salvo.</p> : null}
      </Dialog>

      <ConfirmDialog
        open={confirmArchive}
        title="Arquivar este produto?"
        description="O produto sai do catálogo público e das buscas do site. Ele continua no backoffice e pode ser editado e publicado de novo."
        confirmLabel="Arquivar"
        destructive
        busy={busy}
        onCancel={() => setConfirmArchive(false)}
        onConfirm={() => {
          setConfirmArchive(false);
          void run(() => api.adminArchive(session!.token, product!.id), 'Produto arquivado.');
        }}
      />

      <Dialog
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title="Sair sem salvar?"
        description="Há alterações não salvas neste produto. Se sair agora, elas se perdem."
        footer={(
          <>
            <Button variant="ghost" onClick={() => blocker.reset?.()}>Continuar editando</Button>
            <Button variant="destructive" onClick={() => blocker.proceed?.()}>Sair sem salvar</Button>
          </>
        )}
      >
        <p className="text-sm text-muted">Salve o rascunho antes de sair para manter as alterações.</p>
      </Dialog>
    </div>
  );
}
