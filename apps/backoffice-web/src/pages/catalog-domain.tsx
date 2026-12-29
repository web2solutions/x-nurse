import {
  type FormEvent, useCallback, useEffect, useLayoutEffect, useMemo,
  useRef, useState, type ReactNode,
} from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { PackageOpen, Plus } from 'lucide-react';
import {
  Badge, Button, CrudGrid, Field, Input, PageHeader, Select, StatusBadge, Tabs,
  buttonVariants, type Column,
} from '@x-nurse/ui';
import type { Category, Product, ProductInput } from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage, type OfficeLanguage } from '../language';
import { useOfficeTrailLabel } from '../office-trail';
import { useOfficeSession } from '../session';
import {
  canWriteCatalog, catalogFailure, CatalogFollowUp, GroupProductReview,
  productStatusLabel, productStatusTones,
} from './catalog';
import {
  categoriesForDomain, cycleLabel, domainOf, formulaOf, monograph, present,
  reconstitutionLabel, sequenceOf, showsGap,
  type CatalogDomain,
} from './catalog-domains';
import {
  PeptidePrepFields, prepRowsOf, reconstitutionPayload, syringeOf, syringePayload,
  type PrepRow, type SyringeFields,
} from './catalog-form';
import { CatalogUse } from './catalog-use';
import { ProductReadiness } from './domain-readiness';
import { DeskSkeleton, LoadBar } from '../load-state';
import { DeskCounts } from './desk-grid';
import {
  frequencyLabel, listGap, missingFact, routeLabel,
} from './desk-labels';

type Translate = (pt: string, en: string) => string;

type CatalogSnapshot<T> = {
  domain: CatalogDomain['type']; operator: string; value: T;
};

export { catalogDomains, domainOf, domainPath } from './catalog-domains';
export type { CatalogDomain } from './catalog-domains';

function cell(
  domain: CatalogDomain,
  fact: 'halfLife' | 'primaryRoute' | 'vialSize' | 'sequence' | 'cycle' | 'class',
  value: string | null | undefined,
  t: Translate,
): string {
  if (present(value)) return value ?? '';
  return missingFact(fact, t);
}

function factCell(
  value: string,
  gap: boolean,
  onState: () => void,
  t: Translate,
  canOpen: boolean,
): ReactNode {
  const state = (
    <Badge variant={gap ? 'warning' : 'info'}>
      {gap ? t('sem dado', 'no data') : t('valor em uso', 'value in use')}
    </Badge>
  );
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <span>{value}</span>
      {canOpen ? (
        <button
          type="button"
          className="rounded focus-visible:outline-2 focus-visible:outline-focus"
          onClick={onState}
        >
          {state}
        </button>
      ) : state}
    </span>
  );
}

function supplementHalfLife(product: Product, t: Translate): string {
  if (present(product.facts.halfLife)) return product.facts.halfLife ?? '';
  if (monograph(product)) return '—';
  return listGap('halfLife', t);
}

function listCell(
  domain: CatalogDomain,
  fact: 'halfLife' | 'primaryRoute' | 'vialSize' | 'sequence' | 'cycle' | 'class',
  value: string | null | undefined,
  t: Translate,
): string {
  if (present(value)) return value ?? '';
  return listGap(fact, t);
}

function productInput(product: Product, form: HTMLFormElement): ProductInput {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? '').trim();
  const nullable = (name: string) => text(name) || null;
  const days = (name: string) => (text(name) === '' ? null : Number(text(name)));
  return {
    slug: product.slug,
    name: text('name') || product.name,
    type: product.type,
    categoryId: text('categoryId'),
    facts: {
      ...product.facts,
      halfLife: data.has('halfLife') ? nullable('halfLife') : product.facts.halfLife,
      primaryRoute: data.has('primaryRoute') ? nullable('primaryRoute') : product.facts.primaryRoute,
      vialSize: data.has('vialSize') ? nullable('vialSize') : product.facts.vialSize,
      commonDose: data.has('commonDose') ? nullable('commonDose') : product.facts.commonDose,
      storageTemperature: data.has('storageTemperature')
        ? nullable('storageTemperature')
        : product.facts.storageTemperature,
      needsRefrigeration: form.elements.namedItem('needsRefrigeration') !== null
        ? data.get('needsRefrigeration') === 'on'
        : product.facts.needsRefrigeration,
      sealedShelfDays: data.has('sealedShelfDays') ? days('sealedShelfDays') : product.facts.sealedShelfDays,
      reconstitutedShelfDays: data.has('reconstitutedShelfDays')
        ? days('reconstitutedShelfDays')
        : product.facts.reconstitutedShelfDays,
    },
    texts: product.texts,
    ...(data.has('doseFrequency') ? { doseFrequency: nullable('doseFrequency') } : {}),
    ...(data.has('cycleMinWeeks') ? { cycleMinWeeks: days('cycleMinWeeks') } : {}),
    ...(data.has('cycleMaxWeeks') ? { cycleMaxWeeks: days('cycleMaxWeeks') } : {}),
  };
}

function ProductDetail({
  product, domain, categories, domainProducts, allProducts, writer, onSaved,
}: {
  product: Product;
  domain: CatalogDomain;
  categories: Category[];
  domainProducts: Product[];
  allProducts: Product[] | null;
  writer: boolean;
  onSaved: () => void;
}) {
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [tab, setTab] = useState<'view' | 'edit'>('view');
  const [error, setError] = useState<string | null>(null);
  const [prepRows, setPrepRows] = useState<PrepRow[]>(prepRowsOf(product));
  const [prepDirty, setPrepDirty] = useState(false);
  const [syringe, setSyringe] = useState<SyringeFields>(syringeOf(product));
  const [syringeDirty, setSyringeDirty] = useState(false);
  const [categoryDraft, setCategoryDraft] = useState<Category | null>(null);
  const [categoryRejected, setCategoryRejected] = useState(false);
  const category = categories.find((item) => item.id === product.categoryId);
  const categoryChoices = categoriesForDomain(
    categories,
    domainProducts,
    product.categoryId,
    allProducts,
  );
  const selectedCategoryId = categoryDraft?.id ?? product.categoryId ?? '';
  const categoryPending = categoryDraft !== null && categoryDraft.id !== product.categoryId
    && (allProducts === null || !categoryChoices.some((item) => item.id === categoryDraft.id));
  const visibleCategoryChoices = categoryDraft
    && !categoryChoices.some((item) => item.id === categoryDraft.id)
    ? [...categoryChoices, categoryDraft] : categoryChoices;
  const categoryNow = useRef({ id: selectedCategoryId, ready: !categoryPending });
  useLayoutEffect(() => {
    categoryNow.current = { id: selectedCategoryId, ready: !categoryPending };
  }, [selectedCategoryId, categoryPending]);
  useEffect(() => {
    setCategoryDraft((current) => (current?.id === product.categoryId ? null : current));
  }, [product.categoryId]);
  useEffect(() => {
    if (!categoryPending) setCategoryRejected(false);
  }, [categoryPending, selectedCategoryId]);
  const categoryProblem = categoryPending || categoryRejected;
  const categoryMessage = t('Revise a categoria antes de salvar.', 'Review the category before saving.');
  const cycle = cycleLabel(product.profile.cycleMinWeeks, product.profile.cycleMaxWeeks, t);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!session) return;
    const input = productInput(product, form);
    const categoryReady = () => categoryNow.current.ready
      && categoryNow.current.id === input.categoryId && input.categoryId !== '';
    if (!categoryReady()) {
      setCategoryRejected(true);
      return;
    }
    setCategoryRejected(false);
    if (!await confirmWrite(t('Salvar produto?', 'Save product?'), product.name)) return;
    if (!categoryReady()) {
      setCategoryRejected(true);
      return;
    }
    setError(null);
    try {
      if (product.type === 'peptide' && prepDirty) {
        input.reconstitution = reconstitutionPayload(prepRows);
      }
      if (product.type === 'peptide' && syringeDirty) {
        input.syringe = syringePayload(syringe);
      }
      await api.adminUpdateProduct(session.token, product.id, input);
      onSaved();
    } catch (failure) {
      setError(catalogFailure(failure, t));
    }
  };
  return (
    <div className="space-y-3">
      {writeDialog}
      <Tabs
        label={t('Linha do produto', 'Product row')}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'view', label: t('Dados', 'Data') },
          { id: 'edit', label: t('Edição', 'Edit') },
        ]}
      />
      {tab === 'view' ? (
        <div className="space-y-3">
        <CatalogUse product={product} t={t} />
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div><dt className="text-xs text-muted">{t('Nome', 'Name')}</dt><dd>{product.name}</dd></div>
          <div><dt className="text-xs text-muted">Slug</dt><dd className="font-mono text-xs">{product.slug}</dd></div>
          <div><dt className="text-xs text-muted">{t('Categoria', 'Category')}</dt><dd>{category ? t(category.namePt, category.nameEn) : t('Sem categoria gravada', 'No stored category')}</dd></div>
          <div><dt className="text-xs text-muted">{t('Status', 'Status')}</dt><dd>{productStatusLabel(product.lifecycle, t)}</dd></div>
          {present(product.scientificName) || domain.type === 'supplement' ? (
            <div><dt className="text-xs text-muted">{t('Nome científico', 'Scientific name')}</dt><dd>{product.scientificName || t('Sem nome científico', 'No scientific name')}</dd></div>
          ) : null}
          {present(product.profile.productClass) || domain.type !== 'peptide' ? (
            <div><dt className="text-xs text-muted">{t('Classe', 'Class')}</dt><dd>{product.profile.productClass || t('Sem classe gravada', 'No stored class')}</dd></div>
          ) : (
            <div><dt className="text-xs text-muted">{t('Classe', 'Class')}</dt><dd>{t('Sem classe gravada', 'No stored class')}</dd></div>
          )}
          {present(product.facts.halfLife) || showsGap(domain, 'halfLife', product.facts.halfLife) || domain.type === 'supply' || (domain.type === 'supplement' && !monograph(product)) ? (
            <div><dt className="text-xs text-muted">{t('Meia-vida', 'Half-life')}</dt><dd>{cell(domain, 'halfLife', product.facts.halfLife, t)}</dd></div>
          ) : null}
          {domain.type === 'supplement' && monograph(product) ? (
            <div><dt className="text-xs text-muted">{t('Meia-vida', 'Half-life')}</dt><dd>{t('Monografia', 'Monograph')}</dd></div>
          ) : null}
          {present(product.facts.primaryRoute) || showsGap(domain, 'primaryRoute', product.facts.primaryRoute) || domain.type === 'supply' ? (
            <div>
              <dt className="text-xs text-muted">{t('Via principal', 'Primary route')}</dt>
              <dd>
                {present(product.facts.primaryRoute)
                  ? `${routeLabel(product.facts.primaryRoute, t)} · ${product.facts.primaryRoute}`
                  : missingFact('primaryRoute', t)}
              </dd>
            </div>
          ) : null}
          {present(product.profile.doseFrequency) || domain.type === 'steroid' || domain.type === 'SARM' ? (
            <div>
              <dt className="text-xs text-muted">{t('Frequência', 'Frequency')}</dt>
              <dd>{product.profile.doseFrequency || missingFact('frequency', t)}</dd>
            </div>
          ) : null}
          {present(product.facts.storageTemperature) ? (
            <div><dt className="text-xs text-muted">{t('Armazenamento', 'Storage')}</dt><dd>{product.facts.storageTemperature}</dd></div>
          ) : null}
          {present(product.facts.regulatoryStatus) ? (
            <div><dt className="text-xs text-muted">{t('Situação regulatória', 'Regulatory status')}</dt><dd>{product.facts.regulatoryStatus}</dd></div>
          ) : null}
          {product.facts.safetyGrade ? (
            <div><dt className="text-xs text-muted">{t('Nota de segurança', 'Safety grade')}</dt><dd>{product.facts.safetyGrade}</dd></div>
          ) : null}
          {product.facts.evidenceGrade ? (
            <div><dt className="text-xs text-muted">{t('Nota de evidência', 'Evidence grade')}</dt><dd>{product.facts.evidenceGrade}</dd></div>
          ) : null}
          {(domain.type === 'steroid' || domain.type === 'SARM') ? (
            <div className="sm:col-span-2"><dt className="text-xs text-muted">{t('Notas da fonte', 'Source notes')}</dt><dd>{product.profile.sourceNotes || t('Sem notas da fonte', 'No source notes')}</dd></div>
          ) : null}
          {present(product.facts.vialSize) || showsGap(domain, 'vialSize', product.facts.vialSize) ? (
            <div><dt className="text-xs text-muted">{t('Apresentação', 'Presentation')}</dt><dd>{cell(domain, 'vialSize', product.facts.vialSize, t)}</dd></div>
          ) : null}
          {cycle || showsGap(domain, 'cycle', cycle) ? (
            <div><dt className="text-xs text-muted">{t('Ciclo', 'Cycle')}</dt><dd>{cycle ?? missingFact('cycle', t)}</dd></div>
          ) : null}
          {sequenceOf(product) || showsGap(domain, 'sequence', sequenceOf(product)) ? (
            <div className="sm:col-span-2"><dt className="text-xs text-muted">{t('Sequência', 'Sequence')}</dt><dd className="font-mono text-xs">{sequenceOf(product) ?? missingFact('sequence', t)}</dd></div>
          ) : null}
          {domain.type === 'blend' ? (
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted">{t('Fórmula', 'Formula')}</dt>
              <dd>{formulaOf(product) ?? t('Fórmula vazia', 'Empty formula')}</dd>
            </div>
          ) : null}
          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="text-xs text-muted">{t('Resumo', 'Summary')}</dt>
            <dd className="whitespace-normal [overflow-wrap:anywhere]">{product.texts.summary?.[language === 'en' ? 'en' : 'pt'] || t('Sem resumo em português', 'No English summary')}</dd>
          </div>
          <div>
            <Link to={`/catalogo/${product.id}`} className="text-sm text-primary-text hover:underline">
              {t('Abrir a ficha', 'Open the sheet')}
            </Link>
          </div>
        </dl>
        </div>
      ) : null}
      {tab === 'edit' && writer ? (
        <form onSubmit={(event) => { void save(event); }} className="grid gap-3 sm:grid-cols-2">
          <p className="text-sm font-medium sm:col-span-2">{t('Identidade', 'Identity')}</p>
          <Field label={t('Nome', 'Name')}>{(id) => <Input id={id} name="name" required maxLength={160} defaultValue={product.name} />}</Field>
          <Field
            label={t('Categoria', 'Category')}
            error={categoryProblem ? categoryMessage : undefined}
          >{(id) => (
            <Select
              id={id}
              name="categoryId"
              required
              value={selectedCategoryId}
              onChange={(event) => {
                const chosen = visibleCategoryChoices.find(
                  (item) => item.id === event.target.value,
                );
                if (chosen) setCategoryDraft(chosen.id === product.categoryId ? null : chosen);
              }}
            >
              <option value="" disabled>{t('Escolha', 'Choose')}</option>
              {visibleCategoryChoices.map((item) => (
                <option key={item.id} value={item.id}>{t(item.namePt, item.nameEn)}</option>
              ))}
            </Select>
          )}</Field>
          {present(product.facts.halfLife) || domain.publicFacts.includes('halfLife') || !monograph(product) ? (
            <Field label={domain.type === 'steroid' || domain.type === 'SARM'
              ? t('Meia-vida do simulador', 'Simulator half-life')
              : t('Meia-vida', 'Half-life')}
            >{(id) => <Input id={id} name="halfLife" defaultValue={product.facts.halfLife ?? ''} />}</Field>
          ) : null}
          {present(product.facts.primaryRoute) || domain.publicFacts.includes('primaryRoute') ? (
            <Field label={t('Via', 'Route')}>{(id) => <Input id={id} name="primaryRoute" defaultValue={product.facts.primaryRoute ?? ''} />}</Field>
          ) : null}
          {domain.type === 'peptide' ? (
            <>
              <p className="text-sm font-medium sm:col-span-2">{t('Frasco e reconstituição', 'Vial and reconstitution')}</p>
              <Field label={t('Frasco', 'Vial')}>{(id) => <Input id={id} name="vialSize" defaultValue={product.facts.vialSize ?? ''} />}</Field>
              <Field label={t('Dose de exemplo', 'Example dose')}>{(id) => <Input id={id} name="commonDose" defaultValue={product.facts.commonDose ?? ''} />}</Field>
              <Field label={t('Validade reconstituído (dias)', 'Reconstituted shelf life (days)')}>
                {(id) => (
                  <Input
                    id={id}
                    name="reconstitutedShelfDays"
                    type="number"
                    min={1}
                    max={3650}
                    defaultValue={product.facts.reconstitutedShelfDays ?? ''}
                  />
                )}
              </Field>
              <PeptidePrepFields
                rows={prepRows}
                syringe={syringe}
                onRows={(next) => { setPrepRows(next); setPrepDirty(true); }}
                onSyringe={(next) => { setSyringe(next); setSyringeDirty(true); }}
                t={t}
              />
            </>
          ) : null}
          {((present(product.profile.doseFrequency) && domain.type !== 'steroid' && domain.type !== 'SARM') || (domain.type === 'supplement' && !monograph(product))) ? (
            <Field label={t('Frequência', 'Frequency')}>
              {(id) => <Input id={id} name="doseFrequency" defaultValue={product.profile.doseFrequency ?? ''} />}
            </Field>
          ) : null}
          {domain.type === 'steroid' || domain.type === 'SARM' ? (
            <>
              <Field label={t('Frequência', 'Frequency')}>{(id) => <Input id={id} name="doseFrequency" defaultValue={product.profile.doseFrequency ?? ''} />}</Field>
              <Field label={t('Ciclo mínimo (semanas)', 'Minimum cycle (weeks)')}>
                {(id) => <Input id={id} name="cycleMinWeeks" type="number" min={0} max={520} defaultValue={product.profile.cycleMinWeeks ?? ''} />}
              </Field>
              <Field label={t('Ciclo máximo (semanas)', 'Maximum cycle (weeks)')}>
                {(id) => <Input id={id} name="cycleMaxWeeks" type="number" min={0} max={520} defaultValue={product.profile.cycleMaxWeeks ?? ''} />}
              </Field>
            </>
          ) : null}
          <div className="sm:col-span-2">
            <Button type="submit" disabled={categoryPending}>{t('Salvar', 'Save')}</Button>
          </div>
          {error ? <p role="alert" className="sm:col-span-2 text-sm text-danger">{error}</p> : null}
        </form>
      ) : null}
      {tab === 'edit' && !writer ? <p className="text-sm text-muted">{t('Seu papel só lê este catálogo.', 'Your role only reads this catalog.')}</p> : null}
    </div>
  );
}

function emptyTitle(
  products: Product[] | null,
  domain: CatalogDomain,
  t: Translate,
): string {
  if (!products) return t('Carregando…', 'Loading…');
  if (domain.type === 'blend') {
    return t(
      'Nenhum blend neste catálogo. Crie o rascunho da fórmula.',
      'No blend in this catalog. Create the formula draft.',
    );
  }
  return t('Nenhum item neste catálogo', 'No item in this catalog');
}

function deskCounts(
  domain: CatalogDomain,
  products: readonly Product[],
  t: Translate,
): { href: string; label: string }[] {
  const mine = products.filter((product) => product.type === domain.type);
  const published = mine.filter((product) => product.lifecycle === 'published');
  const items = [{
    href: domain.path,
    label: t(`${mine.length} no catálogo`, `${mine.length} in the catalog`),
  }];
  const ready = (product: Product) => new ProductReadiness(product);
  if (domain.type === 'peptide') {
    const missing = (gap: string) => (
      published.filter((product) => ready(product).peptideGap(gap)).length
    );
    items.push(
      {
        href: `${domain.path}?lacuna=via`,
        label: t(`${missing('via')} sem via`, `${missing('via')} without a route`),
      },
      {
        href: `${domain.path}?lacuna=meia-vida`,
        label: t(
          `${missing('meia-vida')} sem meia-vida`,
          `${missing('meia-vida')} without a half-life`,
        ),
      },
      {
        href: `${domain.path}?lacuna=frasco`,
        label: t(`${missing('frasco')} sem frasco`, `${missing('frasco')} without a vial`),
      },
      {
        href: `${domain.path}?lacuna=reconstituicao`,
        label: t(
          `${missing('reconstituicao')} sem reconstituição`,
          `${missing('reconstituicao')} without reconstitution`,
        ),
      },
    );
  }
  if (domain.type === 'steroid' || domain.type === 'SARM') {
    const missing = (gap: string) => (
      published.filter((product) => ready(product).cycleGap(gap)).length
    );
    items.push(
      {
        href: `${domain.path}?lacuna=via`,
        label: t(`${missing('via')} sem via`, `${missing('via')} without a route`),
      },
      {
        href: `${domain.path}?lacuna=meia-vida`,
        label: t(
          `${missing('meia-vida')} sem meia-vida`,
          `${missing('meia-vida')} without a half-life`,
        ),
      },
      {
        href: `${domain.path}?lacuna=ciclo`,
        label: t(`${missing('ciclo')} sem ciclo`, `${missing('ciclo')} without a cycle`),
      },
    );
  }
  if (domain.type === 'blend') {
    const empty = published.filter((product) => formulaOf(product) === null).length;
    items.push({
      href: `${domain.path}?lacuna=formula`,
      label: t(`${empty} com fórmula vazia`, `${empty} with an empty formula`),
    });
  }
  return items;
}

/** One product domain: only that type, with the columns and the row panel of that domain. */
export function CatalogDomainPage() {
  const slug = useLocation().pathname.split('/').pop();
  const domain = domainOf(slug);
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const writer = canWriteCatalog(session?.roles ?? []);
  const operatorEmail = session?.email;
  const sessionNow = useRef(session);
  useLayoutEffect(() => { sessionNow.current = session; }, [session]);
  const [productSnapshot, setProductSnapshot] = useState<CatalogSnapshot<Product[]> | null>(null);
  const [allProducts, setAllProducts] = useState<Product[] | null>(null);
  const [readingSnapshot, setReadingSnapshot] = useState<CatalogSnapshot<boolean> | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [stockSnapshot, setStockSnapshot] = useState<CatalogSnapshot<Set<string>> | null>(null);
  const [params, setParams] = useSearchParams();
  const text = params.get('busca') ?? '';
  const [expanded, setExpanded] = useState<string | null>(null);
  const [failureSnapshot, setFailureSnapshot] = useState<CatalogSnapshot<unknown> | null>(null);
  const [categoryUsageFailureSnapshot, setCategoryUsageFailureSnapshot] = useState<
  CatalogSnapshot<unknown> | null
  >(null);
  function owned<T>(snapshot: CatalogSnapshot<T> | null): CatalogSnapshot<T> | null {
    return snapshot?.domain === domain?.type && snapshot?.operator === operatorEmail
      ? snapshot : null;
  }
  const products = owned(productSnapshot)?.value ?? null;
  const stockIds = owned(stockSnapshot)?.value ?? null;
  const reading = owned(readingSnapshot)?.value ?? true;
  const categoryUsageFailure = owned(categoryUsageFailureSnapshot);
  const failure = owned(failureSnapshot);
  const error = failure ? catalogFailure(failure.value, t) : null;

  // Translation and token renewal keep this domain alive; another domain or operator does not.
  const readScope = useMemo(() => ({
    operatorEmail, domain, active: true, generation: 0,
  }), [operatorEmail, domain]);
  const load = useCallback(async () => {
    const owner = sessionNow.current;
    const { domain: selected } = readScope;
    if (!readScope.active || !owner || owner.email !== readScope.operatorEmail || !selected) return;
    readScope.generation += 1;
    const { generation } = readScope;
    const current = () => readScope.active && generation === readScope.generation;
    const domainType = selected.type;
    const operator = owner.email;
    function snapshot<T>(value: T): CatalogSnapshot<T> {
      return { domain: domainType, operator, value };
    }
    setReadingSnapshot(snapshot(true));
    try {
      const [list, known] = await Promise.all([
        api.adminProducts(owner.token, { type: selected.type }),
        api.adminCategories(owner.token),
      ]);
      if (!current()) return;
      setProductSnapshot(snapshot(list));
      setCategories(known);
      // Domain ownership is not a category field. Existing usage excludes only categories
      // already assigned exclusively to another domain; a failed read keeps the saved choice.
      try {
        const all = await api.adminProducts(owner.token);
        if (!current()) return;
        setAllProducts(all);
        setCategoryUsageFailureSnapshot(null);
      } catch (categoryFailure) {
        if (!current()) return;
        setAllProducts(null);
        setCategoryUsageFailureSnapshot(snapshot(categoryFailure));
      }
      const bi = selected.type === 'supply'
        ? await api.adminBiHarm(owner.token)
        : await api.adminBiPharmacology(owner.token);
      if (!current()) return;
      setStockSnapshot(snapshot(new Set(bi.stock.map((row) => row.productId))));
      setFailureSnapshot(null);
    } catch (readFailure) {
      if (current()) setFailureSnapshot(snapshot(readFailure));
    } finally {
      if (current()) setReadingSnapshot(snapshot(false));
    }
  }, [readScope]);

  useEffect(() => {
    readScope.active = true;
    void load();
    return () => {
      readScope.active = false;
      readScope.generation += 1;
    };
  }, [load, readScope]);

  const categoryName = useCallback((id: string | null) => {
    const match = categories.find((category) => category.id === id);
    return match ? t(match.namePt, match.nameEn) : t('Sem categoria gravada', 'No stored category');
  }, [categories, t]);

  const needle = text.trim().toLocaleLowerCase('pt-BR');
  const lacuna = params.get('lacuna');
  const leitura = params.get('leitura');
  const uso = params.get('uso');
  const rows = useMemo(() => (products ?? []).filter((product) => {
    const named = needle === ''
      || product.name.toLocaleLowerCase('pt-BR').includes(needle)
      || product.slug.includes(needle)
      || (product.scientificName ?? '').toLocaleLowerCase('pt-BR').includes(needle);
    if (!named) return false;
    if ((lacuna || leitura || uso) && product.lifecycle !== 'published') return false;
    if (uso === 'fora' && (stockIds === null || stockIds.has(product.id))) return false;
    const ready = new ProductReadiness(product);
    if (leitura === 'monografia') return ready.monograph();
    if (!lacuna) return true;
    if (lacuna === 'formula') return product.type === 'blend' && formulaOf(product) === null;
    return ready.peptideGap(lacuna) || ready.cycleGap(lacuna);
  }), [products, needle, lacuna, leitura, uso, stockIds]);

  const columns = useMemo<Column<Product>[]>(() => {
    if (!domain) return [];
    const openProvenance = (product: Product, field: string) => {
      const copy = new URLSearchParams(params);
      copy.delete('aba');
      copy.set('produto', product.id);
      copy.set('fato', field);
      setParams(copy, { replace: true });
    };
    const name: Column<Product> = {
      key: 'name',
      header: t('Nome', 'Name'),
      sortValue: (product) => product.name,
      cell: (product) => (
        <Link to={`/catalogo/${product.id}`} className="font-medium hover:text-primary-text">{product.name}</Link>
      ),
    };
    const status: Column<Product> = {
      key: 'status',
      header: t('Status', 'Status'),
      sortValue: (product) => product.lifecycle,
      cell: (product) => (
        <StatusBadge tone={productStatusTones[product.lifecycle]}>
          {productStatusLabel(product.lifecycle, t)}
        </StatusBadge>
      ),
    };
    if (domain.type === 'peptide') {
      return [
        name,
        {
          key: 'vial',
          header: t('Apresentação', 'Presentation'),
          sortValue: (product) => product.facts.vialSize,
          cell: (product) => factCell(
            listCell(domain, 'vialSize', product.facts.vialSize, t),
            !present(product.facts.vialSize),
            () => openProvenance(product, 'vialSize'),
            t,
            writer,
          ),
        },
        {
          key: 'route',
          header: t('Via', 'Route'),
          sortValue: (product) => product.facts.primaryRoute,
          cell: (product) => factCell(
            present(product.facts.primaryRoute)
              ? routeLabel(product.facts.primaryRoute, t)
              : listCell(domain, 'primaryRoute', product.facts.primaryRoute, t),
            !present(product.facts.primaryRoute),
            () => openProvenance(product, 'primaryRoute'),
            t,
            writer,
          ),
        },
        {
          key: 'halfLife',
          header: t('Meia-vida', 'Half-life'),
          sortValue: (product) => product.facts.halfLife,
          cell: (product) => factCell(
            listCell(domain, 'halfLife', product.facts.halfLife, t),
            !present(product.facts.halfLife) && domain.type !== 'supplement',
            () => openProvenance(product, 'halfLife'),
            t,
            writer,
          ),
        },
        {
          key: 'reconstitution',
          header: t('Reconstituição', 'Reconstitution'),
          sortValue: (product) => (product.guide?.reconstitution ?? []).length,
          cell: (product) => factCell(
            reconstitutionLabel(product, t),
            (product.guide?.reconstitution ?? []).length === 0,
            () => openProvenance(product, 'reconstitution'),
            t,
            writer,
          ),
        },
        status,
      ];
    }
    if (domain.type === 'steroid' || domain.type === 'SARM') {
      return [
        name,
        {
          key: 'class',
          header: t('Classe', 'Class'),
          sortValue: (product) => product.profile.productClass,
          cell: (product) => factCell(
            present(product.profile.productClass)
              ? product.profile.productClass ?? ''
              : '',
            !present(product.profile.productClass),
            () => openProvenance(product, 'productClass'),
            t,
            writer,
          ),
        },
        {
          key: 'halfLife',
          header: t('Meia-vida', 'Half-life'),
          sortValue: (product) => product.facts.halfLife,
          cell: (product) => factCell(
            listCell(domain, 'halfLife', product.facts.halfLife, t),
            !present(product.facts.halfLife) && domain.type !== 'supplement',
            () => openProvenance(product, 'halfLife'),
            t,
            writer,
          ),
        },
        {
          key: 'route',
          header: t('Via', 'Route'),
          sortValue: (product) => product.facts.primaryRoute,
          cell: (product) => factCell(
            present(product.facts.primaryRoute)
              ? routeLabel(product.facts.primaryRoute, t)
              : listCell(domain, 'primaryRoute', product.facts.primaryRoute, t),
            !present(product.facts.primaryRoute),
            () => openProvenance(product, 'primaryRoute'),
            t,
            writer,
          ),
        },
        {
          key: 'frequency',
          header: t('Frequência', 'Frequency'),
          sortValue: (product) => product.profile.doseFrequency,
          className: 'whitespace-nowrap',
          cell: (product) => factCell(
            present(product.profile.doseFrequency)
              ? frequencyLabel(product.profile.doseFrequency, t)
              : listGap('frequency', t),
            !present(product.profile.doseFrequency),
            () => openProvenance(product, 'doseFrequency'),
            t,
            writer,
          ),
        },
        {
          key: 'cycle',
          header: t('Ciclo', 'Cycle'),
          sortValue: (product) => cycleLabel(
            product.profile.cycleMinWeeks,
            product.profile.cycleMaxWeeks,
          ),
          className: 'whitespace-nowrap',
          cell: (product) => factCell(
            listCell(
              domain,
              'cycle',
              cycleLabel(product.profile.cycleMinWeeks, product.profile.cycleMaxWeeks, t),
              t,
            ),
            cycleLabel(product.profile.cycleMinWeeks, product.profile.cycleMaxWeeks, t) === null,
            () => openProvenance(product, 'cycle'),
            t,
            writer,
          ),
        },
        status,
      ];
    }
    if (domain.type === 'supplement') {
      return [
        name,
        {
          key: 'scientific',
          header: t('Nome científico', 'Scientific name'),
          sortValue: (product) => product.scientificName,
          cell: (product) => factCell(
            product.scientificName || '',
            !present(product.scientificName),
            () => openProvenance(product, 'scientificName'),
            t,
            writer,
          ),
        },
        {
          key: 'class',
          header: t('Classe', 'Class'),
          sortValue: (product) => product.profile.productClass,
          cell: (product) => factCell(
            present(product.profile.productClass)
              ? product.profile.productClass ?? ''
              : '',
            !present(product.profile.productClass),
            () => openProvenance(product, 'productClass'),
            t,
            writer,
          ),
        },
        {
          key: 'halfLife',
          header: t('Meia-vida', 'Half-life'),
          sortValue: (product) => product.facts.halfLife,
          cell: (product) => factCell(
            supplementHalfLife(product, t),
            !present(product.facts.halfLife) && !monograph(product),
            () => openProvenance(product, 'halfLife'),
            t,
            writer,
          ),
        },
        {
          key: 'route',
          header: t('Via', 'Route'),
          sortValue: (product) => product.facts.primaryRoute,
          cell: (product) => factCell(
            present(product.facts.primaryRoute)
              ? routeLabel(product.facts.primaryRoute, t)
              : listGap('primaryRoute', t),
            !present(product.facts.primaryRoute),
            () => openProvenance(product, 'primaryRoute'),
            t,
            writer,
          ),
        },
        {
          key: 'category',
          header: t('Categoria', 'Category'),
          sortValue: (product) => categoryName(product.categoryId),
          cell: (product) => categoryName(product.categoryId),
        },
        status,
      ];
    }
    if (domain.type === 'supply') {
      const stored = (products ?? []).some((product) => present(product.facts.storageTemperature));
      return [
        name,
        {
          key: 'class',
          header: t('Classe', 'Class'),
          sortValue: (product) => product.profile.productClass,
          cell: (product) => factCell(
            present(product.profile.productClass)
              ? product.profile.productClass ?? ''
              : '',
            !present(product.profile.productClass),
            () => openProvenance(product, 'productClass'),
            t,
            writer,
          ),
        },
        {
          key: 'halfLife',
          header: t('Meia-vida', 'Half-life'),
          sortValue: (product) => product.facts.halfLife,
          cell: (product) => factCell(
            supplementHalfLife(product, t),
            !present(product.facts.halfLife) && !monograph(product),
            () => openProvenance(product, 'halfLife'),
            t,
            writer,
          ),
        },
        {
          key: 'route',
          header: t('Via', 'Route'),
          sortValue: (product) => product.facts.primaryRoute,
          cell: (product) => factCell(
            present(product.facts.primaryRoute)
              ? routeLabel(product.facts.primaryRoute, t)
              : listGap('primaryRoute', t),
            !present(product.facts.primaryRoute),
            () => openProvenance(product, 'primaryRoute'),
            t,
            writer,
          ),
        },
        ...(stored ? [{
          key: 'storage',
          header: t('Armazenamento', 'Storage'),
          sortValue: (product: Product) => product.facts.storageTemperature,
          cell: (product: Product) => factCell(
            product.facts.storageTemperature
              || t('Sem armazenamento', 'No storage'),
            !present(product.facts.storageTemperature),
            () => openProvenance(product, 'storageTemperature'),
            t,
            writer,
          ),
        }] : []),
        status,
      ];
    }
    return [
      name,
      {
        key: 'formula',
        header: t('Fórmula', 'Formula'),
        sortValue: (product) => product.components.length,
        cell: (product) => factCell(
          formulaOf(product) ?? t('Fórmula vazia', 'Empty formula'),
          formulaOf(product) === null,
          () => openProvenance(product, 'formula'),
          t,
          writer,
        ),
      },
      status,
    ];
  }, [categoryName, domain, params, products, setParams, t, writer]);

  useOfficeTrailLabel(domain
    ? [t(domain.group[0], domain.group[1]), t(domain.title[0], domain.title[1])]
    : null);

  if (!domain) {
    return <p role="alert">{t('Este catálogo não existe.', 'This catalog does not exist.')}</p>;
  }

  const withDeskSearch = (href: string) => {
    const queryStart = href.indexOf('?');
    const destination = queryStart < 0 ? href : href.slice(0, queryStart);
    const query = new URLSearchParams(queryStart < 0 ? '' : href.slice(queryStart + 1));
    if (text) query.set('busca', text);
    else query.delete('busca');
    const search = query.toString();
    return search ? `${destination}?${search}` : destination;
  };
  const aba = params.get('aba');
  const deskTab = writer && (aba === 'proveniencia' || aba === 'importacoes') ? aba : 'lista';

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={t(domain.group[0], domain.group[1])}
        title={t(domain.title[0], domain.title[1])}
        description={products ? t(`${rows.length} ${domain.title[0] === 'SARMs' ? 'SARMs' : domain.title[0].toLocaleLowerCase('pt-BR')}`, `${rows.length} ${domain.title[1]}`) : t(`Carregando ${domain.title[0].toLocaleLowerCase('pt-BR')}`, `Loading ${domain.title[1]}`)}
        actions={writer ? (
          <Link to={`/catalogo/novo?tipo=${domain.type}`} className={buttonVariants()}>
            <Plus /> {t('Novo produto', 'New product')}
          </Link>
        ) : null}
      />
      <p className="text-sm text-muted">{t(domain.purpose[0], domain.purpose[1])}</p>
      {products ? (
        <DeskCounts items={deskCounts(domain, products, t).map((item) => ({
          ...item, href: withDeskSearch(item.href),
        }))} />
      ) : null}
      {lacuna || leitura || uso ? (
        <p className="text-sm">
          {t('Lista filtrada pelo painel do domínio.', 'List filtered by the domain dashboard.')}
          {' '}
          <Link to={withDeskSearch(domain.path)} className="text-primary-text hover:underline">{t('Limpar filtro', 'Clear filter')}</Link>
        </p>
      ) : null}
      {error ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-danger">{error}</p>
          <Button type="button" variant="outline" onClick={() => { void load(); }}>
            {t('Tentar de novo', 'Try again')}
          </Button>
        </div>
      ) : null}
      {writer && categoryUsageFailure ? (
        <div data-testid="catalog-category-error" className="space-y-2">
          <p role="alert" className="text-sm text-danger">
            {t('Não foi possível carregar outras categorias.', 'Other categories could not be loaded.')}
          </p>
          <Button type="button" variant="outline" disabled={reading} onClick={() => { void load(); }}>
            {t('Recarregar categorias', 'Reload categories')}
          </Button>
        </div>
      ) : null}
      {writer ? (
        <Tabs
          label={t('Seções do catálogo', 'Catalog sections')}
          value={deskTab}
          onChange={(next) => {
            const copy = new URLSearchParams(params);
            if (next === 'lista') copy.delete('aba');
            else copy.set('aba', next);
            setParams(copy, { replace: true });
          }}
          tabs={[
            { id: 'lista', label: t('Lista', 'List') },
            { id: 'proveniencia', label: t('Proveniência', 'Provenance') },
            { id: 'importacoes', label: t('Importações', 'Import runs') },
          ]}
        />
      ) : null}
      {deskTab === 'lista' ? (
        <>
          {domain.type === 'blend' && writer ? <GroupProductReview onChanged={() => { void load(); }} /> : null}
          <div className="max-w-md">
            <Field label={t('Buscar neste catálogo', 'Search this catalog')}>
              {(id) => (
                <Input
                  id={id}
                  type="search"
                  value={text}
                  onChange={(event) => {
                    const copy = new URLSearchParams(params);
                    if (event.target.value) copy.set('busca', event.target.value);
                    else copy.delete('busca');
                    setParams(copy, { replace: true });
                  }}
                />
              )}
            </Field>
          </div>
          {!products && reading ? (
            <DeskSkeleton label={t(`Carregando ${domain.title[0].toLocaleLowerCase('pt-BR')}`, `Loading ${domain.title[1]}`)} />
          ) : null}
          {products && reading ? (
            <LoadBar label={t(`Carregando ${domain.title[0].toLocaleLowerCase('pt-BR')}`, `Loading ${domain.title[1]}`)} />
          ) : null}
          {products ? <CrudGrid
            caption={t(domain.title[0], domain.title[1])}
            columns={columns}
            rows={rows}
            rowKey={(product) => product.id}
            expandedKey={expanded}
            onExpandedChange={setExpanded}
            testId="catalog-table"
            detail={(product) => (
              <ProductDetail
                product={product}
                domain={domain}
                categories={categories}
                domainProducts={products ?? []}
                writer={writer}
                allProducts={allProducts}
                onSaved={() => { void load(); }}
              />
            )}
            empty={{
              icon: <PackageOpen />,
              title: emptyTitle(products, domain, t),
            }}
          /> : null}
        </>
      ) : null}
      {deskTab === 'lista' && params.get('produto') && writer ? (
        <CatalogFollowUp products={products ?? []} section="fact" domain={domain} onChanged={() => { void load(); }} />
      ) : null}
      {deskTab === 'proveniencia' ? (
        <CatalogFollowUp products={products ?? []} section="provenance" domain={domain} onChanged={() => { void load(); }} />
      ) : null}
      {deskTab === 'importacoes' ? (
        <CatalogFollowUp products={products ?? []} section="imports" domain={domain} />
      ) : null}
    </div>
  );
}

export function domainTitle(domain: CatalogDomain, language: OfficeLanguage, t: Translate): string {
  return language === 'en' ? domain.title[1] : t(domain.title[0], domain.title[1]);
}
