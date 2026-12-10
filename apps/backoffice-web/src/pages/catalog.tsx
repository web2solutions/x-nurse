import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import { Link } from 'react-router';
import { PackageOpen, Plus } from 'lucide-react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Field, Input, PageHeader,
  Select, TBody, TD, TH, THead, TR, Table, buttonVariants,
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

function NewCategory({ onCreated }: { onCreated: () => void }) {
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
    <Card>
      <CardHeader><CardTitle>Nova categoria</CardTitle></CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
          <Field label="Nome da categoria (PT)">{(id) => <Input id={id} name="namePt" required maxLength={120} />}</Field>
          <Field label="Nome da categoria (EN)">{(id) => <Input id={id} name="nameEn" required maxLength={120} />}</Field>
          <Field label="Slug da categoria">{(id) => <Input id={id} name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="font-mono" />}</Field>
          <Button type="submit" variant="secondary"><Plus /> Criar categoria</Button>
        </form>
        {error ? <p role="alert" className="mt-3 text-sm text-danger">{error}</p> : null}
      </CardContent>
    </Card>
  );
}

export function CatalogPage() {
  const { session } = useOfficeSession();
  const [type, setType] = useState<ProductType | ''>('');
  const [lifecycle, setLifecycle] = useState<Lifecycle | ''>('');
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

  const categoryName = (id: string | null) => (
    id ? categories.find((category) => category.id === id)?.namePt ?? '—' : 'Não consta no guia'
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Catálogo"
        description={products ? `${products.length} produtos neste filtro` : 'Carregando…'}
        actions={<Link to="/catalogo/novo" className="inline-flex"><Button><Plus /> Novo produto</Button></Link>}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Select aria-label="Tipo" className="w-44" value={type} onChange={(event) => setType(event.target.value as ProductType | '')}>
          <option value="">Todos os tipos</option>
          {Object.entries(typeNames).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </Select>
        <Select aria-label="Status" className="w-44" value={lifecycle} onChange={(event) => setLifecycle(event.target.value as Lifecycle | '')}>
          <option value="">Todos os status</option>
          {Object.entries(productStatus).map(([value, [, label]]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </Select>
      </div>
      {products && products.length === 0 ? (
        <EmptyState
          icon={<PackageOpen />}
          title="Nenhum produto"
          description="Nenhum produto neste filtro. Crie o primeiro produto ou ajuste os filtros."
          action={<Link to="/catalogo/novo" className={buttonVariants({ variant: 'outline' })}><Plus /> Novo produto</Link>}
        />
      ) : (
        <Card>
          <Table>
            <THead>
              <TR>
                <TH>Produto</TH>
                <TH>Tipo</TH>
                <TH>Categoria</TH>
                <TH>Evidência</TH>
                <TH>Status</TH>
                <TH>Atualizado</TH>
              </TR>
            </THead>
            <TBody>
              {(products ?? []).map((product) => {
                const [variant, label] = productStatus[product.lifecycle];
                return (
                  <TR key={product.id}>
                    <TD><Link to={`/catalogo/${product.id}`} className="font-medium hover:text-primary">{product.name}</Link><p className="font-mono text-xs text-subtle">/{product.slug}</p></TD>
                    <TD>{typeNames[product.type]}</TD>
                    <TD className="text-muted">{categoryName(product.categoryId)}</TD>
                    <TD>{product.facts.evidenceGrade ? <Badge variant="outline">{product.facts.evidenceGrade}</Badge> : '—'}</TD>
                    <TD><Badge variant={variant}>{label}</Badge></TD>
                    <TD className="tabular-nums text-muted">{new Date(product.updatedAt).toLocaleDateString('pt-BR')}</TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </Card>
      )}
      <NewCategory onCreated={() => { void load(); }} />
    </div>
  );
}
