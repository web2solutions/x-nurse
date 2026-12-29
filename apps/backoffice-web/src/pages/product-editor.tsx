import {
  type FormEvent, useEffect, useRef, useState,
} from 'react';
import {
  Link, useBlocker, useLocation, useNavigate, useParams, useSearchParams,
} from 'react-router';
import {
  Archive, ArrowLeft, RotateCcw, Save, Send,
} from 'lucide-react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, ConfirmDialog, Dialog, Field, Input,
  PageHeader, Select, Tabs, Textarea, TypeToConfirmDialog,
} from '@x-nurse/ui';
import {
  ApiFailure, productTypes, type Category, type Product, type ProductInput, type ProductPublication,
  type ProductType, type PublishedProduct,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage } from '../language';
import { useOfficeTrailLabel } from '../office-trail';
import { useOfficeSession } from '../session';
import {
  canWriteCatalog, catalogFailure, productStatusLabel, provenanceFieldLabel, typeName,
} from './catalog';
import { missingFact } from './desk-labels';
import {
  categoriesForDomain, cycleLabel, domainOfType, domainPath, monograph, present, sequenceOf,
} from './catalog-domains';
import {
  PeptidePrepFields, prepRowsOf, reconstitutionPayload, syringeOf, syringePayload,
  type PrepRow, type SyringeFields,
} from './catalog-form';
import { CatalogUse } from './catalog-use';
import {
  firstOpenFact, ProductFactList, ProductFactPanel, storedFact,
} from './fact-panel';
import { RecommendationForm } from './recommendation-form';
import { LoadBar, PanelSkeleton } from '../load-state';

type Translate = (pt: string, en: string) => string;
type NativeInvalidControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type SheetReadSource = 'categories' | 'product' | 'citations' | 'provenance' | 'history';
type SheetReadFailure = { source: SheetReadSource; failure: unknown };
const sheetReadLabels: Record<SheetReadSource, readonly [string, string]> = {
  categories: ['Categorias', 'Categories'],
  product: ['Ficha', 'Sheet'],
  citations: ['Citações', 'Citations'],
  provenance: ['Proveniência', 'Provenance'],
  history: ['Histórico', 'History'],
};

function provenanceIssueText(outcome: string, field: string, t: Translate): string {
  if (outcome === 'gap') return missingFact(field, t);
  if (field === 'primaryRoute') return t('Duas vias gravadas', 'Two stored routes');
  return t(
    `Dois valores gravados em ${provenanceFieldLabel(field, t)}`,
    `Two stored values for ${provenanceFieldLabel(field, t)}`,
  );
}

type TextKind = keyof ProductInput['texts'];
type GuideKind = Exclude<TextKind, 'summary' | 'description'>;

/**
 * The product guide sections beyond summary and description (006 §8), each edited in
 * Portuguese and English with a per-language preview (003/FR-007). The kind names are the
 * product_texts kinds and the public guide projection keys.
 */
const guideSections: readonly (readonly [GuideKind, string, string])[] = [
  ['mechanism', 'Mecanismo', 'Mechanism'],
  ['usageOverview', 'Visão geral de uso', 'Usage overview'],
  ['usageProtocol', 'Protocolo de uso', 'Usage protocol'],
  ['dosingByObjective', 'Dose por objetivo', 'Dosing by objective'],
  ['dosingProtocol', 'Protocolo de dosagem', 'Dosing protocol'],
  ['titrationProtocol', 'Protocolo de titulação', 'Titration protocol'],
  ['cycleInfo', 'Ciclo', 'Cycle'],
  ['benefits', 'Benefícios', 'Benefits'],
  ['risks', 'Riscos', 'Risks'],
  ['contraindications', 'Contraindicações', 'Contraindications'],
  ['timeline', 'Linha do tempo', 'Timeline'],
  ['expectationTimeline', 'Cronograma de expectativas', 'Expectation timeline'],
  ['applicationTechnique', 'Técnica de aplicação', 'Application technique'],
  ['administrationSteps', 'Etapas de administração', 'Administration steps'],
  ['storageInstructions', 'Armazenamento', 'Storage instructions'],
  ['importantNotes', 'Notas importantes', 'Important notes'],
  ['combinations', 'Combinações', 'Combinations'],
  ['stacks', 'Associações', 'Stacks'],
  ['faq', 'Perguntas e respostas', 'Questions and answers'],
  ['reconstitutionSteps', 'Reconstituição', 'Reconstitution steps'],
  ['requiredMaterials', 'Materiais necessários', 'Required materials'],
  ['drugInteractions', 'Interações medicamentosas', 'Drug interactions'],
  ['foodTiming', 'Alimentação e horários', 'Food timing'],
  ['consensus', 'Estado do conhecimento', 'State of the knowledge'],
];

const guideSectionNames = Object.fromEntries(
  guideSections.map(([kind, pt, en]) => [kind, [pt, en]]),
) as Record<GuideKind, [string, string]>;

/** Lowercase names of every text kind, for the refusal that names the missing texts. */
const textKindNames: Record<TextKind, [string, string]> = {
  summary: ['resumo', 'summary'],
  description: ['descrição', 'description'],
  ...Object.fromEntries(Object.entries(guideSectionNames)
    .map(([kind, [pt, en]]) => [kind, [pt.toLowerCase(), en.toLowerCase()]])),
} as Record<TextKind, [string, string]>;

type GuideValues = Record<GuideKind, { pt: string; en: string }>;

const emptyGuideValues = (): GuideValues => Object.fromEntries(
  guideSections.map(([kind]) => [kind, { pt: '', en: '' }]),
) as GuideValues;

/** True when the section has text in one language only, so the tab can mark it. */
function incompletePair(values: { pt: string; en: string }): boolean {
  return (values.pt.trim() === '') !== (values.en.trim() === '');
}

const badgeVariant: Record<Product['lifecycle'], 'success' | 'warning' | 'secondary'> = {
  published: 'success',
  draft: 'warning',
  archived: 'secondary',
};

type FactFieldName = Exclude<keyof Product['facts'], 'needsRefrigeration'>;

function factFields(
  t: Translate,
  type: ProductType | null,
): readonly (readonly [FactFieldName, string])[] {
  const peptide = type === 'peptide';
  const cycle = type === 'steroid' || type === 'SARM';
  return [
    ['regulatoryStatus', t('Situação regulatória', 'Regulatory status')],
    ['halfLife', cycle
      ? t('Meia-vida do simulador', 'Simulator half-life')
      : t('Meia-vida', 'Half-life')],
    ['vialSize', peptide ? t('Frasco', 'Vial') : t('Apresentação', 'Presentation')],
    ['commonDose', peptide ? t('Dose de exemplo', 'Example dose') : t('Dose usual', 'Usual dose')],
    ['primaryRoute', t('Via', 'Route')],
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
  if (field === 'type') {
    return t('Tipo do produto', 'Product type');
  }
  if (field === 'recommendation.publication') {
    return t('publicação da recomendação', 'recommendation publication');
  }
  if (field === 'sealedShelfDays') {
    return t('Validade lacrado (dias)', 'Sealed shelf life (days)');
  }
  if (field === 'reconstitutedShelfDays') {
    return t('Validade reconstituído (dias)', 'Reconstituted shelf life (days)');
  }
  const [kind, language] = field.split('.');
  const names = textKindNames[kind as TextKind] ?? [kind, kind];
  const label = language === 'pt'
    ? t('em português', 'in Portuguese')
    : t('em inglês', 'in English');
  const [pt, en] = names;
  return t(`${pt} ${label}`, `${en} ${label}`);
}

function keptText(
  data: FormData,
  name: string,
  fallback: string | null,
): string | null {
  if (!data.has(name)) return fallback;
  const value = String(data.get(name) ?? '').trim();
  return value || null;
}

function keptDays(data: FormData, name: string, fallback: number | null): number | null {
  if (!data.has(name)) return fallback;
  const value = String(data.get(name) ?? '').trim();
  return value === '' ? null : Number(value);
}

function read(form: HTMLFormElement, guide: GuideValues, saved: Product | null): ProductInput {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? '').trim();
  const grade = (name: string) => (keptText(data, name, saved?.facts.evidenceGrade ?? null) as 'A' | 'B' | 'C' | 'D' | null);
  const facts = saved?.facts;
  const texts = Object.fromEntries(
    (['summary', 'description', ...guideSections.map(([kind]) => kind)] as TextKind[])
      .map((kind) => [kind, kind === 'summary' || kind === 'description'
        ? { pt: text(`${kind}.pt`), en: text(`${kind}.en`) }
        : { pt: guide[kind as GuideKind].pt.trim(), en: guide[kind as GuideKind].en.trim() }]),
  ) as ProductInput['texts'];
  return {
    slug: text('slug'),
    name: text('name'),
    type: text('type') as ProductType,
    categoryId: text('categoryId'),
    facts: {
      evidenceGrade: data.has('evidenceGrade') ? grade('evidenceGrade') : (facts?.evidenceGrade ?? null),
      safetyGrade: data.has('safetyGrade')
        ? (keptText(data, 'safetyGrade', facts?.safetyGrade ?? null) as 'A' | 'B' | 'C' | 'D' | null)
        : (facts?.safetyGrade ?? null),
      regulatoryStatus: keptText(data, 'regulatoryStatus', facts?.regulatoryStatus ?? null),
      halfLife: keptText(data, 'halfLife', facts?.halfLife ?? null),
      vialSize: keptText(data, 'vialSize', facts?.vialSize ?? null),
      commonDose: keptText(data, 'commonDose', facts?.commonDose ?? null),
      primaryRoute: keptText(data, 'primaryRoute', facts?.primaryRoute ?? null),
      storageTemperature: keptText(data, 'storageTemperature', facts?.storageTemperature ?? null),
      needsRefrigeration: form.elements.namedItem('needsRefrigeration') !== null
        ? data.get('needsRefrigeration') === 'on'
        : (facts?.needsRefrigeration ?? false),
      sealedShelfDays: keptDays(data, 'sealedShelfDays', facts?.sealedShelfDays ?? null),
      reconstitutedShelfDays: keptDays(data, 'reconstitutedShelfDays', facts?.reconstitutedShelfDays ?? null),
    },
    texts,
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
  if (name === 'type') {
    return t('Escolha o tipo do produto.', 'Choose the product type.');
  }
  if (name === 'slug' && code === 'slug_taken') {
    return t('Este slug já está em uso.', 'This slug is already in use.');
  }
  if (name.startsWith('summary') || name.startsWith('description')) {
    return t('Obrigatório para publicar.', 'Required to publish.');
  }
  if (name.includes('.')) {
    return t('Esta seção exige os dois idiomas.', 'This section requires both languages.');
  }
  return t('Revise este campo.', 'Review this field.');
}

/** Creates and edits a product, then publishes or archives it (003/FR-006 to FR-008). */
function ProductEditor() {
  const { id = 'novo' } = useParams();
  const creating = id === 'novo';
  const [search] = useSearchParams();
  const presetType = productTypes.find((type) => type === search.get('tipo')) ?? '';
  const go = useNavigate();
  const location = useLocation();
  const navigationState: unknown = location.state;
  const savedReceipt = typeof navigationState === 'object' && navigationState !== null
    && Reflect.get(navigationState, 'savedProductId') === id;
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [product, setProduct] = useState<Product | null>(null);
  const [productReading, setProductReading] = useState(!creating);
  const [initialReadAttempt, setInitialReadAttempt] = useState(0);
  const [citations, setCitations] = useState<
  Awaited<ReturnType<typeof api.adminProductCitations>> | null
  >(null);
  const [citationsReading, setCitationsReading] = useState(false);
  const [provenance, setProvenance] = useState<
  Awaited<ReturnType<typeof api.adminProductProvenance>>
  >({ values: [], fields: [], identityPairs: [] });
  const [provenanceReady, setProvenanceReady] = useState(false);
  const [provenanceReading, setProvenanceReading] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [allProducts, setAllProducts] = useState<Product[] | null>(null);
  const [categoryUsageFailure, setCategoryUsageFailure] = useState<unknown>(null);
  const [categoryUsageReading, setCategoryUsageReading] = useState(false);
  const [categoryUsageAttempt, setCategoryUsageAttempt] = useState(0);
  const [sheetReadFailures, setSheetReadFailures] = useState<SheetReadFailure[]>([]);
  const [chosenType, setChosenType] = useState<ProductType | ''>('');
  const [prepRows, setPrepRows] = useState<PrepRow[]>(prepRowsOf(null));
  const prepChanged = useRef(false);
  const syringeChanged = useRef(false);
  const [syringe, setSyringe] = useState<SyringeFields>(syringeOf(null));
  const [message, setMessage] = useState<{ tone: 'danger' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloadFailed, setReloadFailed] = useState(false);
  const reloadGeneration = useRef(0);
  const activeEditor = useRef(true);
  useEffect(() => {
    activeEditor.current = true;
    return () => { activeEditor.current = false; };
  }, []);
  const [sitePending, setSitePending] = useState(false);
  const sitePendingRef = useRef(false);
  const sitePendingTextRef = useRef<string | null>(null);
  const [siteRecovered, setSiteRecovered] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  // 003/FR-009, AC-009.1: the version history, and the version waiting on the restore confirm.
  const [history, setHistory] = useState<ProductPublication[] | null>(null);
  const [historyReading, setHistoryReading] = useState(false);
  const [recommendationRevision, setRecommendationRevision] = useState(0);
  const [confirmRestore, setConfirmRestore] = useState<number | null>(null);
  const [confirmValue, setConfirmValue] = useState<{
    field: string; valueId: string; revision: number;
  } | null>(null);
  const [invalid, setInvalid] = useState<string[]>([]);
  const nativeInvalid = useRef<NativeInvalidControl | null>(null);
  const [failureCode, setFailureCode] = useState<string | null>(null);
  // Guide sections beyond summary/description (003/FR-007): controlled, so the per-language
  // preview renders the text on the screen, not the last saved draft.
  const [guideValues, setGuideValues] = useState<GuideValues>(emptyGuideValues);
  const [activeGuide, setActiveGuide] = useState<GuideKind>('mechanism');
  const guideSeed = useRef<string | null>(null);
  const [guidePreview, setGuidePreview] = useState<'pt' | 'en' | null>(null);
  // The ref decides at navigation time (state lags one render and would block the
  // post-save redirect).
  const dirtyRef = useRef(false);
  const hydratedProductId = useRef<string | null>(null);
  const [dirty, setDirtyState] = useState(false);
  const setDirty = (value: boolean) => {
    dirtyRef.current = value;
    setDirtyState(value);
  };
  const writeGuide = (saved: Product, next: GuideValues) => {
    setGuideValues(next);
    hydratedProductId.current = saved.id;
  };
  const savedGuide = (saved: Product): GuideValues => (
    Object.fromEntries(guideSections.map(([kind]) => [kind, {
      pt: saved.texts[kind]?.pt ?? '',
      en: saved.texts[kind]?.en ?? '',
    }])) as GuideValues
  );
  const hydrateGuide = (saved: Product) => {
    if (dirtyRef.current && hydratedProductId.current === saved.id) {
      return;
    }
    if (dirtyRef.current && hydratedProductId.current !== saved.id) {
      setGuideValues((current) => Object.fromEntries(guideSections.map(([kind]) => [kind, {
        pt: current[kind].pt !== '' ? current[kind].pt : (saved.texts[kind]?.pt ?? ''),
        en: current[kind].en !== '' ? current[kind].en : (saved.texts[kind]?.en ?? ''),
      }])) as GuideValues);
      hydratedProductId.current = saved.id;
      return;
    }
    writeGuide(saved, savedGuide(saved));
  };
  const replaceGuide = (saved: Product) => {
    writeGuide(saved, savedGuide(saved));
  };

  const replacePreparation = (saved: Product) => {
    setPrepRows(prepRowsOf(saved));
    setSyringe(syringeOf(saved));
    prepChanged.current = false;
    syringeChanged.current = false;
  };

  const clearReadFailure = (source: SheetReadSource) => {
    setSheetReadFailures((current) => current.filter((entry) => entry.source !== source));
  };
  const showReadFailure = (source: SheetReadSource, failure: unknown) => {
    setSheetReadFailures((current) => [
      ...current.filter((entry) => entry.source !== source), { source, failure },
    ]);
  };

  useEffect(() => {
    if (!session) {
      return undefined;
    }
    let live = true;
    const generation = reloadGeneration.current + 1;
    reloadGeneration.current = generation;
    void api.adminCategories(session.token).then((rows) => {
      if (live) {
        setCategories(rows);
        clearReadFailure('categories');
      }
    }, (failure: unknown) => {
      if (live) showReadFailure('categories', failure);
    });
    if (!creating) {
      if (!dirtyRef.current) {
        setProductReading(true);
        void api.adminProduct(session.token, id).then((saved) => {
          if (generation !== reloadGeneration.current) return;
          setProductReading(false);
          clearReadFailure('product');
          if (dirtyRef.current) return;
          setProduct(saved);
          replacePreparation(saved);
          hydrateGuide(saved);
        }, (failure: unknown) => {
          if (generation !== reloadGeneration.current) {
            return;
          }
          setProductReading(false);
          showReadFailure('product', failure);
        });
      }
      setCitations(null);
      setCitationsReading(true);
      void api.adminProductCitations(session.token, id).then((rows) => {
        if (!live) {
          return;
        }
        setCitations(rows);
        setCitationsReading(false);
        clearReadFailure('citations');
      }, (failure: unknown) => {
        if (!live) {
          return;
        }
        setCitationsReading(false);
        showReadFailure('citations', failure);
      });
      if (canWriteCatalog(session.roles)) {
        setProvenanceReady(false);
        setProvenanceReading(true);
        void api.adminProductProvenance(session.token, id)
          .then((view) => {
            if (generation !== reloadGeneration.current) {
              return;
            }
            setProvenance(view);
            setProvenanceReady(true);
            setProvenanceReading(false);
            clearReadFailure('provenance');
          }, (failure: unknown) => {
            if (generation !== reloadGeneration.current) {
              return;
            }
            setProvenance({ values: [], fields: [], identityPairs: [] });
            setProvenanceReady(true);
            setProvenanceReading(false);
            showReadFailure('provenance', failure);
          });
      } else {
        setProvenanceReady(true);
      }
      setHistory(null);
      setHistoryReading(true);
      void api.adminProductHistory(session.token, id).then((rows) => {
        if (generation !== reloadGeneration.current) {
          return;
        }
        setHistory(rows);
        setHistoryReading(false);
        clearReadFailure('history');
      }, (failure: unknown) => {
        if (generation !== reloadGeneration.current) {
          return;
        }
        setHistoryReading(false);
        showReadFailure('history', failure);
      });
    }
    return () => {
      live = false;
      reloadGeneration.current += 1;
    };
  }, [session, id, creating, initialReadAttempt]);

  useEffect(() => {
    if (!session) return undefined;
    let live = true;
    setCategoryUsageReading(true);
    void api.adminProducts(session.token).then((rows) => {
      if (live) {
        setAllProducts(rows);
        setCategoryUsageFailure(null);
        setCategoryUsageReading(false);
      }
    }, (failure: unknown) => {
      if (live) {
        setAllProducts(null);
        setCategoryUsageFailure(failure);
        setCategoryUsageReading(false);
      }
    });
    return () => {
      live = false;
    };
  }, [session, id, categoryUsageAttempt]);

  // The saved draft replaces the working copy after load and after each save.
  useEffect(() => {
    if (!product) {
      return;
    }
    hydrateGuide(product);
  }, [product]);

  // Only the success receipt crosses a create redirect; the record still comes from the API.
  useEffect(() => {
    if (!savedReceipt || !product) return;
    setMessage({ tone: 'success', text: t('Rascunho salvo.', 'Draft saved.') });
    go(`${location.pathname}${location.search}${location.hash}`, { replace: true, state: null });
  }, [savedReceipt, product?.id, go, location.pathname, location.search, location.hash, t]);

  // Unsaved edits block in-app navigation and warn on tab close or reload.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => (
    dirtyRef.current && currentLocation.pathname !== nextLocation.pathname
  ));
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

  const locked = busy || reloadFailed;

  const reloadSaved = async (token: string, productId: string) => {
    const generation = reloadGeneration.current + 1;
    reloadGeneration.current = generation;
    const saved = await api.adminProduct(token, productId);
    if (generation !== reloadGeneration.current) return saved;
    clearReadFailure('product');
    if (canWriteCatalog(session?.roles ?? [])) {
      setProvenanceReading(true);
    }
    try {
      const view = canWriteCatalog(session?.roles ?? [])
        ? await api.adminProductProvenance(token, productId)
        : null;
      if (generation !== reloadGeneration.current) {
        return saved;
      }
      setProduct(saved);
      replacePreparation(saved);
      hydrateGuide(saved);
      if (view) {
        setProvenance(view);
        setProvenanceReady(true);
        clearReadFailure('provenance');
      }
      setReloadFailed(false);
      return saved;
    } finally {
      if (generation === reloadGeneration.current) {
        setProvenanceReading(false);
      }
    }
  };

  const run = async (
    work: () => Promise<Product>,
    done: string | ((saved: Product) => string),
    pending?: (saved: Product) => string | null,
  ) => {
    setBusy(true);
    setMessage(null);
    try {
      const saved = await work();
      if (!activeEditor.current) return;
      setProduct(saved);
      replacePreparation(saved);
      setInvalid([]);
      setFailureCode(null);
      setDirty(false);
      replaceGuide(saved);
      // Publish and restore change the version history; reload it with the product.
      const pendingText = pending?.(saved) ?? null;
      if (pendingText) {
        setSitePending(true);
        sitePendingRef.current = true;
        sitePendingTextRef.current = pendingText;
        setSiteRecovered(false);
        setMessage({ tone: 'danger', text: pendingText });
      }
      if (!creating) {
        if (canWriteCatalog(session?.roles ?? [])) {
          try {
            await reloadSaved(session!.token, saved.id);
            if (!activeEditor.current) return;
          } catch (failure) {
            if (!activeEditor.current) return;
            setReloadFailed(true);
            if (!pendingText) {
              setMessage({ tone: 'danger', text: catalogFailure(failure, t) });
            }
            return;
          }
        }
        const generation = reloadGeneration.current;
        setHistoryReading(true);
        void api.adminProductHistory(session!.token, saved.id).then((rows) => {
          if (generation !== reloadGeneration.current) {
            return;
          }
          setHistory(rows);
          setHistoryReading(false);
          clearReadFailure('history');
        }, (failure: unknown) => {
          if (generation === reloadGeneration.current) {
            setHistoryReading(false);
            showReadFailure('history', failure);
          }
        });
        setRecommendationRevision((current) => current + 1);
      }
      if (!pendingText) {
        setSitePending(false);
        sitePendingRef.current = false;
        sitePendingTextRef.current = null;
        setMessage({ tone: 'success', text: typeof done === 'function' ? done(saved) : done });
      }
      if (creating) {
        go(`/catalogo/${saved.id}`, { replace: true, state: { savedProductId: saved.id } });
      }
    } catch (failure) {
      if (!activeEditor.current) return;
      const code = failure instanceof ApiFailure ? failure.code : null;
      setFailureCode(code);
      if (failure instanceof ApiFailure && (code === 'translation_missing' || code === 'validation_failed')) {
        setInvalid(failure.fields);
        // Bring the first refused guide section on screen so its fields show the error.
        const refused = failure.fields
          .map((field) => field.split('.')[0])
          .find((kind) => guideSections.some(([section]) => section === kind));
        if (refused) {
          setActiveGuide(refused as GuideKind);
        }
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
      if (activeEditor.current) setBusy(false);
    }
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = read(event.currentTarget, guideValues, product);
    const savedType = product?.type ?? (chosenType || presetType);
    if (savedType === 'peptide') {
      const nextPrep = reconstitutionPayload(prepRows);
      const storedPrep = product?.guide && typeof product.guide === 'object'
        ? Reflect.get(product.guide, 'reconstitution')
        : undefined;
      // An untouched empty form must not turn a stored null into an empty list (005/AC-019.1).
      if ((creating || prepChanged.current) && (nextPrep.length > 0 || Array.isArray(storedPrep))) {
        input.reconstitution = nextPrep;
      }
      if (creating || syringeChanged.current) input.syringe = syringePayload(syringe);
    }
    const data = new FormData(event.currentTarget);
    if (data.has('doseFrequency')) {
      input.doseFrequency = String(data.get('doseFrequency') ?? '').trim() || null;
    }
    if (savedType === 'steroid' || savedType === 'SARM') {
      const weeks = (name: string) => {
        const value = String(data.get(name) ?? '').trim();
        return value === '' ? null : Number(value);
      };
      input.cycleMinWeeks = weeks('cycleMinWeeks');
      input.cycleMaxWeeks = weeks('cycleMaxWeeks');
    }
    if (!await confirmWrite(t('Salvar rascunho?', 'Save draft?'), input.name || input.slug)) return;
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
      (saved) => t(
        `Publicado como versão ${(saved as PublishedProduct).version ?? ''}. O site já mostra esta versão.`,
        `Published as version ${(saved as PublishedProduct).version ?? ''}. The site already shows this version.`,
      ),
      pendingText,
    );
  };

  // AC-009.1: restoring copies the version into the draft and the product leaves the public
  // catalog at once; like a publish, the site refresh must confirm it (002/FR-024).
  const restore = (version: number) => {
    setConfirmRestore(null);
    void run(
      () => api.adminRestoreProduct(session!.token, product!.id, version),
      t(
        `Versão ${version} copiada para o rascunho. O produto saiu do ar; publique para levá-la ao site.`,
        `Version ${version} copied to the draft. The product went offline; publish to push it to the site.`,
      ),
      (saved) => ((saved as PublishedProduct).siteRefresh === 'pending'
        ? t(
          'Retirado, mas o site ainda não confirmou a atualização. Fica pendente até a próxima tentativa.',
          'Withdrawn, but the site has not confirmed the update yet. It stays pending until the next attempt.',
        )
        : null),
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
          sitePendingRef.current = false;
          sitePendingTextRef.current = null;
          setSiteRecovered(true);
        }
      }, () => undefined);
    }, 2_000);
    return () => window.clearInterval(timer);
  }, [sitePending, session]);

  useEffect(() => {
    const key = product?.id ?? (creating ? `novo:${presetType}` : null);
    if (!key || guideSeed.current === key) return;
    guideSeed.current = key;
    const type = product?.type ?? (presetType || null);
    if (type === 'steroid' || type === 'SARM') setActiveGuide('cycleInfo');
    else if (type === 'supplement' || type === 'supply' || type === 'blend') {
      setActiveGuide('usageOverview');
    } else setActiveGuide('mechanism');
  }, [product, creating, presetType]);

  useEffect(() => {
    const field = invalid[0];
    if (!field) {
      return;
    }
    let tab = 'dados-de-uso';
    if (field === 'name' || field === 'slug' || field === 'type' || field === 'categoryId'
      || field === 'recommendation.publication') {
      tab = 'identidade';
    } else if (field.startsWith('summary.') || field.startsWith('description.')) {
      tab = 'textos';
    } else if (guideSections.some(([section]) => field === section || field.startsWith(`${section}.`))) {
      tab = 'guia';
    }
    if (location.hash !== `#${tab}`) {
      go(`${location.pathname}${location.search}#${tab}`, { replace: true });
    }
    // Jump when a refusal names a field. A later tab click stays on the tab the operator chose.
  }, [go, invalid, location.pathname, location.search]);

  // Native validation happens before submit. Reveal the first invalid field before focusing it.
  useEffect(() => {
    const field = nativeInvalid.current;
    if (!field || field.closest('[hidden]')) return;
    for (let ancestor = field.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
    }
    nativeInvalid.current = null;
    field.focus();
  }, [invalid, location.hash]);

  const trailType = product?.type ?? (presetType || null);
  const trailDomain = trailType ? domainOfType(trailType) : null;
  useOfficeTrailLabel(trailDomain
    ? [
      t(trailDomain.group[0], trailDomain.group[1]),
      t(trailDomain.title[0], trailDomain.title[1]),
      product?.name ?? t('Novo produto', 'New product'),
    ]
    : null);

  if (!creating && !product) {
    const productFailure = sheetReadFailures.find((entry) => entry.source === 'product');
    const failure = productFailure ? catalogFailure(productFailure.failure, t) : message?.text;
    if (productReading || !failure) {
      return <PanelSkeleton label={t('Carregando a ficha', 'Loading the sheet')} />;
    }
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm text-danger">{failure}</p>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setProductReading(true);
            setInitialReadAttempt((current) => current + 1);
          }}
        >
          {t('Tentar de novo', 'Try again')}
        </Button>
      </div>
    );
  }
  const status = product
    ? [badgeVariant[product.lifecycle], productStatusLabel(product.lifecycle, t)] as const
    : null;
  const writer = canWriteCatalog(session?.roles ?? []);
  const evidenceTab = writer ? 'proveniencia' : 'guia';
  const readOnlyStatus = status ? <Badge variant={status[0]} data-testid="product-status">{status[1]}</Badge> : null;
  const sheetType = product?.type ?? (chosenType || presetType || null);
  const isMonograph = product ? monograph(product) : false;
  const showFact = (name: FactFieldName): boolean => {
    if (!product) {
      return sheetType === 'peptide' || sheetType === 'steroid' || sheetType === 'SARM' || !sheetType;
    }
    if (present(product.facts[name])) return true;
    if (isMonograph) return false;
    if (sheetType === 'peptide') return true;
    if (name === 'storageTemperature' || name === 'regulatoryStatus' || name === 'commonDose') {
      return present(product.facts[name]);
    }
    if (sheetType === 'steroid' || sheetType === 'SARM' || sheetType === 'supply') {
      return name === 'halfLife' || name === 'primaryRoute';
    }
    return sheetType === 'supplement' && (name === 'halfLife' || name === 'primaryRoute');
  };
  const hiddenFacts = factFields(t, sheetType).filter(([name]) => (
    !showFact(name) && present(product?.facts[name])
  ));
  const categoryChoices = categoriesForDomain(
    categories,
    allProducts?.filter((item) => item.type === sheetType) ?? [],
    product?.categoryId ?? null,
    allProducts,
  );
  const primaryShelves = shelfFields(t).filter(([name]) => {
    if (sheetType === 'peptide') return true;
    return product !== null && product.facts[name] !== null;
  });
  const usageTitle = (() => {
    if (isMonograph) return t('Monografia', 'Monograph');
    if (sheetType === 'peptide') return t('Frasco, reconstituição e dose', 'Vial, reconstitution, and dose');
    if (sheetType === 'steroid' || sheetType === 'SARM') return t('Simulador', 'Simulator');
    if (sheetType === 'supplement') return t('Uso do suplemento', 'Supplement use');
    if (sheetType === 'supply') return t('Controle de danos', 'Harm control');
    return t('Dados de uso', 'Usage data');
  })();
  let guideOrder: string[] = [];
  if (sheetType === 'steroid' || sheetType === 'SARM') {
    guideOrder = [
      'cycleInfo', 'usageOverview', 'dosingProtocol', 'risks', 'contraindications',
      'drugInteractions', 'storageInstructions',
    ];
  } else if (sheetType === 'peptide') {
    guideOrder = [
      'mechanism', 'usageOverview', 'dosingProtocol', 'titrationProtocol',
      'reconstitutionSteps', 'requiredMaterials', 'applicationTechnique',
      'administrationSteps', 'storageInstructions', 'risks', 'contraindications',
      'drugInteractions', 'importantNotes', 'faq',
    ];
  } else if (sheetType === 'supplement') {
    guideOrder = [
      'usageOverview', 'dosingProtocol', 'benefits', 'risks', 'contraindications',
      'foodTiming', 'storageInstructions',
    ];
  } else if (sheetType === 'supply') {
    guideOrder = [
      'usageOverview', 'risks', 'contraindications', 'drugInteractions',
      'storageInstructions', 'importantNotes',
    ];
  } else if (sheetType === 'blend') {
    guideOrder = ['usageOverview', 'dosingProtocol', 'risks', 'storageInstructions'];
  }
  const orderedGuides = [
    ...guideOrder.flatMap((kind) => guideSections.filter(([section]) => section === kind)),
    ...guideSections.filter(([kind]) => !guideOrder.includes(kind)),
  ];
  const guideFilled = (kind: GuideKind) => (
    guideValues[kind].pt.trim() !== ''
    || guideValues[kind].en.trim() !== ''
    || incompletePair(guideValues[kind])
  );
  const primaryGuides = orderedGuides.filter(([kind]) => (
    guideOrder.includes(kind) || guideFilled(kind) || kind === activeGuide
  ));
  const extraGuides = orderedGuides.filter(([kind]) => (
    !primaryGuides.some(([primary]) => primary === kind)
  ));
  let backPath = '/farmacologia/peptideos';
  if (product) backPath = domainPath(product.type);
  else if (presetType) backPath = domainPath(presetType);
  let backLabel = t('Catálogo', 'Catalog');
  if (product) {
    backLabel = t(domainOfType(product.type).title[0], domainOfType(product.type).title[1]);
  } else if (presetType) {
    backLabel = t(domainOfType(presetType).title[0], domainOfType(presetType).title[1]);
  }
  const writerProvenance = Boolean(product) && canWriteCatalog(session?.roles ?? []);
  const sheetTabs = [
    { id: 'identidade', label: t('Identidade', 'Identity') },
    { id: 'dados-de-uso', label: usageTitle },
    { id: 'textos', label: t('Textos', 'Texts') },
    { id: 'guia', label: t('Guia', 'Guide') },
    ...(writerProvenance ? [{ id: 'proveniencia', label: t('Proveniência', 'Provenance') }] : []),
  ];
  const requestedTab = location.hash.replace('#', '');
  const sheetTab = sheetTabs.some((tab) => tab.id === requestedTab) ? requestedTab : 'identidade';
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link
        to={backPath}
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {backLabel}
      </Link>
      {writeDialog}
      <PageHeader
        title={product?.name ?? t('Novo produto', 'New product')}
        description={product
          ? t(`/${product.slug} · atualizado em ${new Date(product.updatedAt).toLocaleString('pt-BR')}`, `/${product.slug} · updated on ${new Date(product.updatedAt).toLocaleString('en-US')}`)
          : t('O produto nasce como rascunho.', 'The product starts as a draft.')}
        actions={product && writer ? (
          <>
            {status ? <Badge variant={status[0]} className="self-center" data-testid="product-status">{status[1]}</Badge> : null}
            <Button
              variant="outline"
              disabled={locked || product.lifecycle === 'archived'}
              aria-label={t(`Arquivar ${product.name}`, `Archive ${product.name}`)}
              onClick={() => setConfirmArchive(true)}
            >
              <Archive /> {t('Arquivar', 'Archive')}
            </Button>
            <Button
              disabled={locked}
              aria-label={t(`Publicar ${product.name}`, `Publish ${product.name}`)}
              onClick={() => setConfirmPublish(true)}
            >
              <Send /> {t('Publicar', 'Publish')}
            </Button>
          </>
        ) : readOnlyStatus}
      />
      {product && sheetTab === 'dados-de-uso' ? <CatalogUse product={product} t={t} /> : null}
      {product && sheetTab === 'identidade' ? (
        <p className="text-sm text-muted" data-testid="product-origin">
          {t(
            `Origem: ${product.contentOrigin === 'import' || product.contentOrigin === 'x-synth' ? 'cópia importada' : product.contentOrigin}${product.importedAt ? ` · importado em ${new Date(product.importedAt).toLocaleString('pt-BR')}` : ''}`,
            `Origin: ${product.contentOrigin === 'import' || product.contentOrigin === 'x-synth' ? 'imported copy' : product.contentOrigin}${product.importedAt ? ` · imported on ${new Date(product.importedAt).toLocaleString('en-US')}` : ''}`,
          )}
        </p>
      ) : null}
      <Tabs
        label={t('Seções do produto', 'Product sections')}
        value={sheetTab}
        onChange={(next) => {
          go(`${location.pathname}${location.search}#${next}`, { replace: true });
        }}
        tabs={sheetTabs}
      />
      {message ? (
        <p role={message.tone === 'danger' ? 'alert' : 'status'} className={message.tone === 'danger' ? 'rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger' : 'rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success'}>{message.text}</p>
      ) : null}
      {sheetReadFailures.map(({ source, failure }) => (
        <p key={source} role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          {t(sheetReadLabels[source][0], sheetReadLabels[source][1])}
          {': '}
          {catalogFailure(failure, t)}
        </p>
      ))}
      {categoryUsageReading ? <LoadBar label={t('Carregando categorias', 'Loading categories')} /> : null}
      {categoryUsageFailure !== null ? (
        <div data-testid="sheet-category-error" className="space-y-2">
          <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
            {catalogFailure(categoryUsageFailure, t)}
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={categoryUsageReading || busy}
            onClick={() => {
              setCategoryUsageReading(true);
              setCategoryUsageAttempt((current) => current + 1);
            }}
          >
            {t('Recarregar categorias', 'Reload categories')}
          </Button>
        </div>
      ) : null}
      {reloadFailed && product && session ? (
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void reloadSaved(session.token, product.id).then(async () => {
              const generation = reloadGeneration.current;
              try {
                const rows = await api.adminProductHistory(session.token, product.id);
                if (generation === reloadGeneration.current) {
                  setHistory(rows);
                  clearReadFailure('history');
                }
              } catch (failure) {
                // A failed history read keeps the versions already on screen.
                if (generation === reloadGeneration.current) showReadFailure('history', failure);
              }
              setRecommendationRevision((current) => current + 1);
              if (sitePendingRef.current && sitePendingTextRef.current) {
                setMessage({ tone: 'danger', text: sitePendingTextRef.current });
                return;
              }
              setMessage({
                tone: 'success',
                text: t('A tela foi atualizada.', 'The screen was refreshed.'),
              });
            }, (failure: unknown) => {
              setReloadFailed(true);
              setMessage({ tone: 'danger', text: catalogFailure(failure, t) });
            }).finally(() => {
              setBusy(false);
            });
          }}
        >
          {t('Tentar de novo', 'Try again')}
        </Button>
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
        onInvalidCapture={(event) => {
          // Other invalid controls fire in the same validation pass; the first one owns focus.
          event.preventDefault();
          const field = event.target;
          if (nativeInvalid.current || !(field instanceof HTMLInputElement
            || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement)) return;
          const first = Array.from(event.currentTarget.elements).find((control) => (
            (control instanceof HTMLInputElement || control instanceof HTMLSelectElement
              || control instanceof HTMLTextAreaElement)
              && control.willValidate && !control.validity.valid
          ));
          if (field !== first) return;
          nativeInvalid.current = field;
          setFailureCode(null);
          setInvalid([field.name]);
        }}
        onChange={() => { setDirty(true); setInvalid([]); setFailureCode(null); }}
        className="space-y-6"
      >
        <fieldset disabled={!writer || locked} className="contents">
        <Card id="identidade" hidden={sheetTab !== 'identidade'}>
          <CardHeader><CardTitle>{t('Identidade', 'Identity')}</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Nome', 'Name')} error={fieldError('name', invalid, failureCode, t)}>{(fieldId) => <Input id={fieldId} name="name" required maxLength={160} defaultValue={product?.name} />}</Field>
            <Field label="Slug" hint={t('Letras minúsculas, números e hífens.', 'Lowercase letters, numbers, and hyphens.')} error={fieldError('slug', invalid, failureCode, t)}>{(fieldId) => <Input id={fieldId} name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="font-mono" defaultValue={product?.slug} />}</Field>
            {creating && !presetType ? (
            <Field label={t('Tipo', 'Type')} error={fieldError('type', invalid, failureCode, t)}>{(fieldId) => (
              <Select
                id={fieldId}
                name="type"
                required
                defaultValue=""
                onChange={(event) => {
                  const next = productTypes.find((type) => type === event.target.value) ?? '';
                  setChosenType(next);
                }}
              >
                <option value="" disabled>{t('Escolha', 'Choose')}</option>
                {productTypes.map((type) => (
                  <option key={type} value={type}>{typeName(type, language)}</option>
                ))}
              </Select>
            )}
            </Field>
            ) : null}
            {(creating && !presetType) || !sheetType ? null : (
              <p className="text-sm">
                <span className="block text-xs text-muted">{t('Tipo', 'Type')}</span>
                {typeName(sheetType, language)}
                <input type="hidden" name="type" value={sheetType} />
              </p>
            )}
            <Field label={t('Categoria', 'Category')} error={fieldError('categoryId', invalid, failureCode, t)}>{(fieldId) => (
              <Select id={fieldId} name="categoryId" required defaultValue={product?.categoryId ?? ''}>
                <option value="" disabled>{t('Escolha', 'Choose')}</option>
                {categoryChoices.map((category) => (
                  <option key={category.id} value={category.id}>
                    {t(category.namePt, category.nameEn)}
                  </option>
                ))}
              </Select>
            )}
            </Field>
            {product ? (
              <p className="text-sm sm:col-span-2">
                <span className="block text-xs text-muted">{t('Nome científico', 'Scientific name')}</span>
                {product.scientificName || t('Sem nome científico', 'No scientific name')}
                <span className="mt-1 block text-xs text-muted">{t('Vem da importação', 'Comes from the import')}</span>
              </p>
            ) : null}
            {product ? (
              <p className="text-sm">
                <span className="block text-xs text-muted">{t('Classe', 'Class')}</span>
                {product.profile.productClass || t('Sem classe gravada', 'No stored class')}
                <span className="mt-1 block text-xs text-muted">{t('Vem da importação', 'Comes from the import')}</span>
              </p>
            ) : null}
            {product && (product.type === 'peptide' || sequenceOf(product)) ? (
              <p className="text-sm sm:col-span-2">
                <span className="block text-xs text-muted">{t('Sequência', 'Sequence')}</span>
                <span className="font-mono text-xs">{sequenceOf(product) || missingFact('sequence', t)}</span>
                <span className="mt-1 block text-xs text-muted">{t('Vem da importação', 'Comes from the import')}</span>
              </p>
            ) : null}
          </CardContent>
        </Card>
        {sheetType === 'peptide' || showFact('halfLife') || showFact('primaryRoute') || showFact('vialSize') || showFact('commonDose') || showFact('storageTemperature') || showFact('regulatoryStatus') ? (
        <Card id="dados-de-uso" hidden={sheetTab !== 'dados-de-uso'}>
          <CardHeader><CardTitle>{usageTitle}</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            {factFields(t, sheetType).filter(([name]) => showFact(name)).map(([name, label]) => (
              <Field
                key={name}
                label={label}
                error={fieldError(name, invalid, failureCode, t)}
              >{(fieldId) => <Input id={fieldId} name={name} maxLength={120} defaultValue={product?.facts[name] ?? ''} />}</Field>
            ))}
            {primaryShelves.map(([name, label]) => (
              <Field key={name} label={label} error={fieldError(name, invalid, failureCode, t)}>
                {(fieldId) => (
                  <Input
                    id={fieldId}
                    name={name}
                    type="number"
                    min={1}
                    max={3650}
                    step={1}
                    defaultValue={product?.facts[name] ?? ''}
                  />
                )}
              </Field>
            ))}
            {(sheetType === 'supplement' || sheetType === 'supply')
              && (present(product?.profile.doseFrequency) || (sheetType === 'supplement' && !isMonograph)) ? (
                <Field label={t('Frequência', 'Frequency')} error={fieldError('doseFrequency', invalid, failureCode, t)}>
                  {(fieldId) => (
                    <Input
                      id={fieldId}
                      name="doseFrequency"
                      maxLength={80}
                      defaultValue={product?.profile.doseFrequency ?? ''}
                    />
                  )}
                </Field>
              ) : null}
            {sheetType === 'peptide' || product?.facts.needsRefrigeration ? (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="needsRefrigeration" defaultChecked={product?.facts.needsRefrigeration ?? false} className="size-4 accent-primary" />
                {t('Precisa de refrigeração', 'Needs refrigeration')}
              </label>
            ) : null}
            {sheetType === 'peptide' ? (
              <PeptidePrepFields
                rows={prepRows}
                syringe={syringe}
                onRows={(next) => { prepChanged.current = true; setPrepRows(next); }}
                onSyringe={(next) => { syringeChanged.current = true; setSyringe(next); }}
                t={t}
              />
            ) : null}
          </CardContent>
        </Card>
        ) : null}
        {sheetType === 'steroid' || sheetType === 'SARM' ? (
          <Card hidden={sheetTab !== 'dados-de-uso'}>
            <CardHeader><CardTitle>{t('Ciclo do protocolo', 'Protocol cycle')}</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              <Field label={t('Frequência', 'Frequency')} error={fieldError('doseFrequency', invalid, failureCode, t)}>
                {(fieldId) => (
                  <Input
                    id={fieldId}
                    name="doseFrequency"
                    maxLength={80}
                    defaultValue={product?.profile.doseFrequency ?? ''}
                  />
                )}
              </Field>
              <Field label={t('Ciclo mínimo (semanas)', 'Minimum cycle (weeks)')} error={fieldError('cycleMinWeeks', invalid, failureCode, t)}>
                {(fieldId) => (
                  <Input
                    id={fieldId}
                    name="cycleMinWeeks"
                    type="number"
                    min={0}
                    max={520}
                    defaultValue={product?.profile.cycleMinWeeks ?? ''}
                  />
                )}
              </Field>
              <Field label={t('Ciclo máximo (semanas)', 'Maximum cycle (weeks)')} error={fieldError('cycleMaxWeeks', invalid, failureCode, t)}>
                {(fieldId) => (
                  <Input
                    id={fieldId}
                    name="cycleMaxWeeks"
                    type="number"
                    min={0}
                    max={520}
                    defaultValue={product?.profile.cycleMaxWeeks ?? ''}
                  />
                )}
              </Field>
              {product ? (
                <>
              <p><span className="block text-xs text-muted">{t('Classe', 'Class')}</span>{product.profile.productClass || t('Sem classe gravada', 'No stored class')}</p>
              <p><span className="block text-xs text-muted">{t('Ciclo gravado', 'Stored cycle')}</span>{cycleLabel(product.profile.cycleMinWeeks, product.profile.cycleMaxWeeks, t) || missingFact('cycle', t)}</p>
              <p><span className="block text-xs text-muted">{t('Pós-ciclo', 'Post-cycle')}</span>{product.profile.pctRequired ? t('Marcado', 'Marked') : t('Não marcado', 'Not marked')}</p>
              <p><span className="block text-xs text-muted">{t('Auxiliar', 'Ancillary')}</span>{product.profile.ancillaryRequired ? t('Marcado', 'Marked') : t('Não marcado', 'Not marked')}</p>
              <p className="sm:col-span-2"><span className="block text-xs text-muted">{t('Notas da fonte', 'Source notes')}</span>{product.profile.sourceNotes || t('Sem notas da fonte', 'No source notes')}</p>
              <p className="sm:col-span-2 text-xs text-muted">{t('Vem da importação', 'Comes from the import')}</p>
                </>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
        {product && sheetType === 'blend' ? (
          <Card hidden={sheetTab !== 'identidade'}>
            <CardHeader><CardTitle>{t('Fórmula', 'Formula')}</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {product.components.length === 0 ? <p>{t('Fórmula vazia', 'Empty formula')}</p> : product.components.map((part) => (
                <p key={`${part.name}-${part.unit}`}>{part.name} {part.quantity} {part.unit}</p>
              ))}
              <p className="text-xs text-muted">{t('Vem da importação', 'Comes from the import')}</p>
            </CardContent>
          </Card>
        ) : null}
        <details className="rounded-xl border border-border bg-card p-4" hidden={sheetTab !== 'dados-de-uso'}>
            <summary className="cursor-pointer text-sm font-medium">{t('Outros dados do cadastro', 'Other record data')}</summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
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
              {hiddenFacts.map(([name, label]) => (
                <Field key={name} label={label} error={fieldError(name, invalid, failureCode, t)}>
                  {(fieldId) => <Input id={fieldId} name={name} maxLength={120} defaultValue={product?.facts[name] ?? ''} />}
                </Field>
              ))}
            </div>
          </details>
        <Card id="textos" hidden={sheetTab !== 'textos'}>
          <CardHeader><CardTitle>{t('Textos EN/PT', 'EN/PT texts')}</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {textFields(t).map(([kind, textLanguage, label]) => (
              <Field key={`${kind}.${textLanguage}`} label={label} error={fieldError(`${kind}.${textLanguage}`, invalid, failureCode, t)}>{(fieldId) => <Textarea id={fieldId} name={`${kind}.${textLanguage}`} rows={kind === 'summary' ? 3 : 6} maxLength={20000} defaultValue={product?.texts[kind]?.[textLanguage] ?? ''} />}</Field>
            ))}
          </CardContent>
        </Card>
        <Card id="guia" hidden={sheetTab !== 'guia'}>
          <CardHeader><CardTitle>{t('Guia do produto', 'Product guide')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted">
              {t(
                'Cada seção publica em português e inglês juntos. Uma seção com texto em só um idioma segura a publicação, e a recusa nomeia o que falta.',
                'Every section publishes in Portuguese and English together. A section with text in only one language holds the publish, and the refusal names what is missing.',
              )}
            </p>
            <div role="tablist" aria-label={t('Seções do guia', 'Guide sections')} className="flex flex-wrap gap-1">
              {primaryGuides.map(([kind, pt, en]) => {
                const incomplete = incompletePair(guideValues[kind]);
                return (
                  <button
                    key={kind}
                    type="button"
                    role="tab"
                    aria-selected={activeGuide === kind}
                    data-testid={`guide-tab-${kind}`}
                    aria-label={incomplete ? t(`${pt} (seção incompleta)`, `${en} (incomplete section)`) : undefined}
                    className={
                      activeGuide === kind
                        ? 'rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground'
                        : 'rounded-full border border-border px-3 py-1 text-xs font-medium text-muted hover:text-foreground'
                    }
                    onClick={() => setActiveGuide(kind)}
                  >
                    {t(pt, en)}
                    {incomplete ? <span aria-hidden className="ml-1 text-warning">!</span> : null}
                  </button>
                );
              })}
            </div>
            {extraGuides.length > 0 ? (
              <details className="rounded-lg border border-border p-3">
                <summary className="cursor-pointer text-sm font-medium">
                  {t('Outras seções do guia', 'Other guide sections')}
                </summary>
                <div role="tablist" aria-label={t('Outras seções do guia', 'Other guide sections')} className="mt-3 flex flex-wrap gap-1">
                  {extraGuides.map(([kind, pt, en]) => {
                    const incomplete = incompletePair(guideValues[kind]);
                    return (
                      <button
                        key={kind}
                        type="button"
                        role="tab"
                        aria-selected={activeGuide === kind}
                        data-testid={`guide-tab-${kind}`}
                        aria-label={incomplete ? t(`${pt} (seção incompleta)`, `${en} (incomplete section)`) : undefined}
                        className={
                          activeGuide === kind
                            ? 'rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground'
                            : 'rounded-full border border-border px-3 py-1 text-xs font-medium text-muted hover:text-foreground'
                        }
                        onClick={() => setActiveGuide(kind)}
                      >
                        {t(pt, en)}
                        {incomplete ? <span aria-hidden className="ml-1 text-warning">!</span> : null}
                      </button>
                    );
                  })}
                </div>
              </details>
            ) : null}
            {orderedGuides.map(([kind, pt, en]) => (
              <div
                key={kind}
                role="tabpanel"
                hidden={activeGuide !== kind}
                className="grid gap-4 sm:grid-cols-2"
              >
                <Field
                  label={t(`${pt} (PT)`, `${en} (PT)`)}
                  error={fieldError(`${kind}.pt`, invalid, failureCode, t)}
                >
                  {(fieldId) => (
                    <Textarea
                      id={fieldId}
                      rows={8}
                      maxLength={20000}
                      value={guideValues[kind].pt}
                      onChange={(event) => setGuideValues({
                        ...guideValues,
                        [kind]: { ...guideValues[kind], pt: event.target.value },
                      })}
                    />
                  )}
                </Field>
                <Field
                  label={t(`${pt} (EN)`, `${en} (EN)`)}
                  error={fieldError(`${kind}.en`, invalid, failureCode, t)}
                >
                  {(fieldId) => (
                    <Textarea
                      id={fieldId}
                      rows={8}
                      maxLength={20000}
                      lang="en"
                      value={guideValues[kind].en}
                      onChange={(event) => setGuideValues({
                        ...guideValues,
                        [kind]: { ...guideValues[kind], en: event.target.value },
                      })}
                    />
                  )}
                </Field>
              </div>
            ))}
            <section aria-labelledby="guide-preview-heading" className="space-y-2">
              <h3 id="guide-preview-heading" className="text-sm font-semibold">
                {t('Prévia da seção', 'Section preview')}
              </h3>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={guidePreview === 'pt' ? 'default' : 'ghost'}
                  aria-pressed={guidePreview === 'pt'}
                  size="sm"
                  data-testid="guide-preview-pt"
                  onClick={() => setGuidePreview(guidePreview === 'pt' ? null : 'pt')}
                >
                  Português
                </Button>
                <Button
                  type="button"
                  variant={guidePreview === 'en' ? 'default' : 'ghost'}
                  aria-pressed={guidePreview === 'en'}
                  size="sm"
                  data-testid="guide-preview-en"
                  onClick={() => setGuidePreview(guidePreview === 'en' ? null : 'en')}
                >
                  English
                </Button>
              </div>
              {guidePreview ? (
                <article
                  lang={guidePreview}
                  data-testid="guide-preview-panel"
                  className="space-y-2 rounded-lg border border-border p-3 text-sm"
                >
                  {guideValues[activeGuide][guidePreview].trim() !== '' ? (
                    <p className="whitespace-pre-wrap">{guideValues[activeGuide][guidePreview]}</p>
                  ) : (
                    <p className="text-danger">
                      {t(
                        `Falta: ${guideSectionNames[activeGuide][0]} (${guidePreview.toUpperCase()})`,
                        `Missing: ${guideSectionNames[activeGuide][1]} (${guidePreview.toUpperCase()})`,
                      )}
                    </p>
                  )}
                </article>
              ) : null}
            </section>
          </CardContent>
        </Card>
        </fieldset>
        {writer && sheetTab !== 'proveniencia' ? (
          <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background/90 px-4 py-3 backdrop-blur lg:-mx-8 lg:px-8">
            <p className="text-xs text-muted" data-testid="editor-state">
              {dirty ? t('Alterações não salvas.', 'Unsaved changes.') : t('Tudo salvo.', 'All saved.')}
              {product?.lifecycle === 'published' ? t(' Salvar não muda o site; publique para atualizá-lo.', ' Saving does not change the site; publish to update it.') : ''}
            </p>
            <Button
              type="submit"
              variant="secondary"
              disabled={locked}
              aria-label={product
                ? t(`Salvar rascunho de ${product.name}`, `Save draft of ${product.name}`)
                : undefined}
            >
              <Save /> {t('Salvar rascunho', 'Save draft')}
            </Button>
          </div>
        ) : null}
        {!writer ? (
          <p className="text-sm text-muted">{t('Seu papel lê o catálogo, mas não o altera.', 'Your role reads the catalog but does not change it.')}</p>
        ) : null}
      </form>
      {creating || !product || sheetTab !== 'identidade' ? null : (
        <RecommendationForm
          owner={{ kind: 'product', id: product.id, name: product.name }}
          revision={recommendationRevision}
        />
      )}
      {creating || !canWriteCatalog(session?.roles ?? []) ? null : (
        <Card id="proveniencia" hidden={sheetTab !== 'proveniencia'}>
          <CardHeader><CardTitle>{t('Proveniência', 'Provenance')}</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm" data-testid="product-provenance">
            <p className="text-muted">
              {t(
                'Falta: nenhuma fonte trouxe o dado. Dois valores: as fontes discordam. Usar este valor escolhe o valor em uso. Um campo vazio continua em falta.',
                'Missing: no source brought the fact. Two values: the sources disagree. Use this value chooses the value in use. An empty field stays missing.',
              )}
            </p>
            {!provenanceReady ? (
              <PanelSkeleton label={t('Carregando proveniência', 'Loading provenance')} />
            ) : (
            <>
            {provenanceReading ? <LoadBar label={t('Carregando proveniência', 'Loading provenance')} /> : null}
            <ul className="space-y-1" data-testid="provenance-open-issues">
              {provenance.fields.filter((entry) => entry.outcome === 'gap' || entry.outcome === 'conflict')
                .map((entry) => (
                  <li key={`${entry.outcome}-${entry.field}`}>
                    {provenanceIssueText(entry.outcome, entry.field, t)}
                  </li>
                ))}
              {provenance.identityPairs.length === 0 ? (
                <li>{t('Nenhum par de identidade incerto neste produto.', 'No uncertain identity pair on this product.')}</li>
              ) : provenance.identityPairs.map((pair) => (
                <li key={pair.id}>
                  {t(
                    `Par incerto: ${pair.leftSlug} e ${pair.rightSlug}`,
                    `Uncertain pair: ${pair.leftSlug} and ${pair.rightSlug}`,
                  )}
                  {` · ${pair.reason}`}
                </li>
              ))}
            </ul>
            {product && (search.get('fato') ?? firstOpenFact(provenance)) ? (
              <>
                <ProductFactList
                  provenance={provenance}
                  selected={search.get('fato') ?? firstOpenFact(provenance) ?? 'name'}
                  t={t}
                  onSelect={(field) => {
                    const copy = new URLSearchParams(search);
                    copy.set('fato', field);
                    go(`${location.pathname}?${copy.toString()}#proveniencia`, { replace: true });
                  }}
                />
                <ProductFactPanel
                  productName={product.name}
                  field={search.get('fato') ?? firstOpenFact(provenance) ?? 'name'}
                  provenance={provenance}
                  stored={storedFact(product, search.get('fato') ?? firstOpenFact(provenance) ?? 'name', t)}
                  language={language}
                  t={t}
                  canConfirm={canWriteCatalog(session?.roles ?? [])}
                  dirty={dirty || locked}
                  onConfirm={(valueId, revision) => {
                    const field = search.get('fato') ?? firstOpenFact(provenance) ?? 'name';
                    if (dirty) return;
                    setConfirmValue({ field, valueId, revision });
                  }}
                />
              </>
            ) : (
              <p>{t('Nenhuma fonte trouxe dado deste produto.', 'No source brought a fact for this product.')}</p>
            )}
            </>
            )}
          </CardContent>
        </Card>
      )}
      {creating ? null : (
        <Card hidden={sheetTab !== evidenceTab}>
          <CardHeader><CardTitle>{t('Citações', 'Citations')}</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {citations === null && citationsReading ? (
              <div data-testid="product-citations-skeleton">
                <PanelSkeleton label={t('Carregando citações', 'Loading citations')} />
              </div>
            ) : null}
            {citations !== null && citationsReading ? <LoadBar label={t('Carregando citações', 'Loading citations')} /> : null}
            {citations !== null && citations.length === 0 ? (
              <p>
                {t('Nenhuma citação neste composto. Uma linha sem chave química não é gravada, e o catálogo não inventa uma.', 'No citation for this compound. A line without a chemical key is not recorded, and the catalog does not invent one.')}
              </p>
            ) : null}
            {citations !== null && citations.length > 0 ? citations.map((citation) => (
              <p key={`${citation.chemicalKey}-${citation.publicId ?? citation.fact}`}>
                {citation.title || citation.chemicalKey}
                {citation.journal ? ` · ${citation.journal}` : ''}
                {citation.year !== null ? ` · ${citation.year}` : ''}
                {citation.publicId ? ` · ${citation.publicId}` : ''}
                {citation.labeledCommunity ? t(' · Relato da comunidade, não é artigo.', ' · Community report, not an article.') : ''}
              </p>
            )) : null}
          </CardContent>
        </Card>
      )}
      {creating ? null : (
        <Card hidden={sheetTab !== evidenceTab}>
          <CardHeader><CardTitle>{t('Histórico de publicações', 'Publication history')}</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {history === null && historyReading ? (
              <div data-testid="product-history-skeleton">
                <PanelSkeleton label={t('Carregando o histórico', 'Loading the history')} />
              </div>
            ) : null}
            {history !== null && historyReading ? <LoadBar label={t('Carregando o histórico', 'Loading the history')} /> : null}
            {history !== null && history.length === 0 ? (
              <p>
                {product?.lifecycle === 'published'
                  ? t('Publicado. Nenhuma versão de publicação está gravada.', 'Published. No publication version is stored.')
                  : t('Ainda não publicado.', 'Not published yet.')}
              </p>
            ) : null}
            {history !== null && history.length > 0 ? (
              <ol className="space-y-2" data-testid="product-history-list">
                {history.map((publication) => (
                  <li key={publication.version} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {t(`Versão ${publication.version}`, `Version ${publication.version}`)}
                      {' · '}
                      {new Date(publication.publishedAt).toLocaleString(
                        language === 'en' ? 'en-US' : 'pt-BR',
                        { dateStyle: 'short', timeStyle: 'short' },
                      )}
                    </span>
                    {writer ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={locked}
                        aria-label={t(`Restaurar versão ${publication.version} de ${product?.name ?? ''}`, `Restore version ${publication.version} of ${product?.name ?? ''}`)}
                        onClick={() => setConfirmRestore(publication.version)}
                      >
                        <RotateCcw /> {t('Restaurar', 'Restore')}
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : null}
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
            <Button disabled={locked} onClick={publish}><Send /> {t('Publicar no site', 'Publish to the site')}</Button>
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

      <TypeToConfirmDialog
        open={confirmArchive}
        title={t('Arquivar este produto?', 'Archive this product?')}
        description={t('O produto sai do catálogo público e das buscas do site. Ele continua no backoffice e pode ser editado e publicado de novo.', 'The product leaves the public catalog and the site searches. It stays in the backoffice and can be edited and published again.')}
        confirmLabel={t('Arquivar', 'Archive')}
        target={product?.name ?? ''}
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

      <ConfirmDialog
        open={confirmValue !== null}
        title={t('Usar este valor?', 'Use this value?')}
        description={t(
          `${product?.name} · ${confirmValue?.field}. O valor escolhido passa a ser o valor em uso. Os outros valores continuam visíveis.`,
          `${product?.name} · ${confirmValue?.field}. The chosen value becomes the value in use. The other values stay visible.`,
        )}
        confirmLabel={t('Confirmar o valor', 'Confirm the value')}
        busy={busy}
        onCancel={() => setConfirmValue(null)}
        onConfirm={() => {
          if (confirmValue === null || !session || locked) {
            return;
          }
          if (dirty) {
            setConfirmValue(null);
            setMessage({
              tone: 'danger',
              text: t(
                'Salve as alterações do formulário antes de confirmar um valor.',
                'Save the form changes before confirming a value.',
              ),
            });
            return;
          }
          const next = confirmValue;
          setConfirmValue(null);
          setBusy(true);
          void api.adminConfirmProductField(session.token, id, next).then(async (view) => {
            setProvenance(view);
            try {
              await reloadSaved(session.token, id);
              setDirty(false);
              setMessage(null);
            } catch (failure) {
              setReloadFailed(true);
              setMessage({ tone: 'danger', text: catalogFailure(failure, t) });
            }
          }, async (failure: unknown) => {
            if (failure instanceof ApiFailure && failure.code === 'stale_confirmation') {
              try {
                await reloadSaved(session.token, id);
                setMessage({
                  tone: 'danger',
                  text: t(
                    'O valor mudou. A tela foi atualizada; confirme de novo.',
                    'The value changed. The screen was refreshed; confirm again.',
                  ),
                });
              } catch (reloadFailure) {
                setReloadFailed(true);
                setMessage({
                  tone: 'danger',
                  text: catalogFailure(reloadFailure, t),
                });
              }
              return;
            }
            setMessage({ tone: 'danger', text: catalogFailure(failure, t) });
          }).finally(() => {
            setBusy(false);
          });
        }}
      />

      <ConfirmDialog
        open={confirmRestore !== null}
        title={t('Restaurar esta versão?', 'Restore this version?')}
        description={t(
          `${product?.name} · v${confirmRestore}. Os valores dessa versão substituem o rascunho atual e o produto sai do catálogo público até você publicar de novo. O histórico de versões não muda.`,
          `${product?.name} · v${confirmRestore}. The values of this version replace the current draft and the product leaves the public catalog until you publish again. The version history does not change.`,
        )}
        confirmLabel={t('Restaurar', 'Restore')}
        busy={busy}
        onCancel={() => setConfirmRestore(null)}
        onConfirm={() => {
          if (confirmRestore !== null) {
            restore(confirmRestore);
          }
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
            <Button
              variant="destructive"
              onClick={() => {
                if (blocker.state !== 'blocked') return;
                activeEditor.current = false;
                blocker.proceed();
              }}
            >
              {t('Sair sem salvar', 'Leave without saving')}
            </Button>
          </>
        )}
      >
        <p className="text-sm text-muted">{t('Salve o rascunho antes de sair para manter as alterações.', 'Save the draft before leaving to keep the changes.')}</p>
      </Dialog>
    </div>
  );
}

/** A working copy belongs to one record, including after confirmed SPA navigation. */
export function ProductEditorPage() {
  const { id = 'novo' } = useParams();
  return <ProductEditor key={id} />;
}
