import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Archive, ArrowLeft, Save, Send } from 'lucide-react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader, Select, Textarea,
} from '@x-nurse/ui';
import {
  ApiFailure, productTypes, type Category, type Product, type ProductInput, type ProductType,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';
import { catalogFailure, productStatus, typeNames } from './catalog';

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

/** Creates and edits a product, then publishes or archives it (003/FR-006 to FR-008). */
export function ProductEditorPage() {
  const { id = 'novo' } = useParams();
  const creating = id === 'novo';
  const go = useNavigate();
  const { session } = useOfficeSession();
  const [product, setProduct] = useState<Product | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [message, setMessage] = useState<{ tone: 'danger' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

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
    }
  }, [session, id, creating]);

  const run = async (work: () => Promise<Product>, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const saved = await work();
      setProduct(saved);
      setMessage({ tone: 'success', text: done });
      if (creating) {
        go(`/catalogo/${saved.id}`, { replace: true });
      }
    } catch (failure) {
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
      () => (product ? api.adminUpdateProduct(session!.token, product.id, input) : api.adminCreateProduct(session!.token, input)),
      'Rascunho salvo.',
    );
  };

  if (!creating && !product) {
    return <p role={message ? 'alert' : 'status'} className="text-sm text-muted">{message?.text ?? 'Carregando…'}</p>;
  }
  const status = product ? productStatus[product.lifecycle] : null;
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link to="/catalogo" className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground"><ArrowLeft className="size-4" aria-hidden />Catálogo</Link>
      <PageHeader
        title={product?.name ?? 'Novo produto'}
        description={product ? `/${product.slug} · atualizado em ${new Date(product.updatedAt).toLocaleString('pt-BR')}` : 'O produto nasce como rascunho.'}
        actions={product ? (
          <>
            {status ? <Badge variant={status[0]} className="self-center" data-testid="product-status">{status[1]}</Badge> : null}
            <Button variant="outline" disabled={busy || product.lifecycle === 'archived'} onClick={() => { void run(() => api.adminArchive(session!.token, product.id), 'Produto arquivado.'); }}><Archive /> Arquivar</Button>
            <Button disabled={busy} onClick={() => { void run(() => api.adminPublish(session!.token, product.id), 'Produto publicado. O site já mostra esta versão.'); }}><Send /> Publicar</Button>
          </>
        ) : null}
      />
      {message ? (
        <p role={message.tone === 'danger' ? 'alert' : 'status'} className={message.tone === 'danger' ? 'rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger' : 'rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success'}>{message.text}</p>
      ) : null}
      <form key={product?.updatedAt ?? 'new'} onSubmit={save} className="space-y-6">
        <Card>
          <CardHeader><CardTitle>Identidade</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome">{(fieldId) => <Input id={fieldId} name="name" required maxLength={160} defaultValue={product?.name} />}</Field>
            <Field label="Slug" hint="Letras minúsculas, números e hífens.">{(fieldId) => <Input id={fieldId} name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="font-mono" defaultValue={product?.slug} />}</Field>
            <Field label="Tipo">{(fieldId) => (
              <Select id={fieldId} name="type" defaultValue={product?.type ?? 'peptide'}>
                {productTypes.map((type) => <option key={type} value={type}>{typeNames[type]}</option>)}
              </Select>
            )}
            </Field>
            <Field label="Categoria">{(fieldId) => (
              <Select id={fieldId} name="categoryId" required defaultValue={product?.categoryId ?? ''}>
                <option value="" disabled>Escolha</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.namePt}</option>)}
              </Select>
            )}
            </Field>
            <Field label="Nota de evidência">{(fieldId) => (
              <Select id={fieldId} name="evidenceGrade" defaultValue={product?.facts.evidenceGrade ?? ''}>
                <option value="">Sem nota</option>{['A', 'B', 'C', 'D'].map((grade) => <option key={grade}>{grade}</option>)}
              </Select>
            )}
            </Field>
            <Field label="Nota de segurança">{(fieldId) => (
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
              <Field key={name} label={label}>{(fieldId) => <Input id={fieldId} name={name} maxLength={120} defaultValue={product?.facts[name] ?? ''} />}</Field>
            ))}
            {shelfFields.map(([name, label]) => (
              <Field key={name} label={label}>{(fieldId) => <Input id={fieldId} name={name} type="number" min={1} max={3650} step={1} defaultValue={product?.facts[name] ?? ''} />}</Field>
            ))}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="needsRefrigeration" defaultChecked={product?.facts.needsRefrigeration ?? false} className="size-4" />
              Precisa de refrigeração
            </label>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Textos EN/PT</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {textFields.map(([kind, language, label]) => (
              <Field key={`${kind}.${language}`} label={label}>{(fieldId) => <Textarea id={fieldId} name={`${kind}.${language}`} rows={kind === 'summary' ? 3 : 6} maxLength={20000} defaultValue={product?.texts[kind]?.[language] ?? ''} />}</Field>
            ))}
          </CardContent>
        </Card>
        <Button type="submit" variant="secondary" disabled={busy}><Save /> Salvar rascunho</Button>
      </form>
    </div>
  );
}
