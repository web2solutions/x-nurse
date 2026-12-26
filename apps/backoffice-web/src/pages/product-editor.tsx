import {
  type FormEvent, useEffect, useRef, useState,
} from 'react';
import {
  Link, useBlocker, useNavigate, useParams,
} from 'react-router';
import {
  Archive, ArrowLeft, RotateCcw, Save, Send,
} from 'lucide-react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, ConfirmDialog, Dialog, Field, Input,
  PageHeader, Select, Textarea, TypeToConfirmDialog,
} from '@x-nurse/ui';
import {
  ApiFailure, productTypes, type Category, type Product, type ProductInput, type ProductPublication,
  type ProductType, type PublishedProduct,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage } from '../language';
import { useOfficeSession } from '../session';
import {
  canWriteCatalog, catalogFailure, productStatusLabel, typeName,
} from './catalog';
import { RecommendationForm } from './recommendation-form';

type Translate = (pt: string, en: string) => string;

function sourceClassLabel(sourceClass: string, t: Translate): string {
  if (sourceClass === 'import' || sourceClass === 'x-synth') {
    return t('snapshot importado', 'imported snapshot');
  }
  if (sourceClass === 'pubchem') {
    return 'PubChem';
  }
  if (sourceClass === 'publication') {
    return t('publicação científica', 'scientific publication');
  }
  if (sourceClass === 'catalog') {
    return t('página de catálogo', 'catalog page');
  }
  if (sourceClass === 'community') {
    return t('relato da comunidade', 'community report');
  }
  return t('fonte', 'source');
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

function read(form: HTMLFormElement, guide: GuideValues): ProductInput {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? '').trim();
  const nullable = (name: string) => text(name) || null;
  const grade = (name: string) => (nullable(name) as 'A' | 'B' | 'C' | 'D' | null);
  const days = (name: string) => (text(name) === '' ? null : Number(text(name)));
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
export function ProductEditorPage() {
  const { id = 'novo' } = useParams();
  const creating = id === 'novo';
  const go = useNavigate();
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [product, setProduct] = useState<Product | null>(null);
  const [citations, setCitations] = useState<
  Awaited<ReturnType<typeof api.adminProductCitations>>
  >([]);
  const [provenance, setProvenance] = useState<
  Awaited<ReturnType<typeof api.adminProductProvenance>>
  >({ values: [], fields: [], identityPairs: [] });
  const [categories, setCategories] = useState<Category[]>([]);
  const [message, setMessage] = useState<{ tone: 'danger' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloadFailed, setReloadFailed] = useState(false);
  const reloadGeneration = useRef(0);
  const [sitePending, setSitePending] = useState(false);
  const sitePendingRef = useRef(false);
  const sitePendingTextRef = useRef<string | null>(null);
  const [siteRecovered, setSiteRecovered] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  // 003/FR-009, AC-009.1: the version history, and the version waiting on the restore confirm.
  const [history, setHistory] = useState<ProductPublication[]>([]);
  const [recommendationRevision, setRecommendationRevision] = useState(0);
  const [confirmRestore, setConfirmRestore] = useState<number | null>(null);
  const [confirmValue, setConfirmValue] = useState<{
    field: string; valueId: string; revision: number;
  } | null>(null);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [failureCode, setFailureCode] = useState<string | null>(null);
  // Guide sections beyond summary/description (003/FR-007): controlled, so the per-language
  // preview renders the text on the screen, not the last saved draft.
  const [guideValues, setGuideValues] = useState<GuideValues>(emptyGuideValues);
  const [activeGuide, setActiveGuide] = useState<GuideKind>('mechanism');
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

  useEffect(() => {
    if (!session) {
      return;
    }
    void api.adminCategories(session.token).then(setCategories, (failure: unknown) => {
      setMessage({ tone: 'danger', text: catalogFailure(failure, t) });
    });
    if (!creating) {
      if (dirtyRef.current) {
        reloadGeneration.current += 1;
        return;
      }
      const generation = reloadGeneration.current + 1;
      reloadGeneration.current = generation;
      void api.adminProduct(session.token, id).then((saved) => {
        if (generation !== reloadGeneration.current) {
          return;
        }
        setProduct(saved);
        hydrateGuide(saved);
      }, (failure: unknown) => {
        if (generation !== reloadGeneration.current) {
          return;
        }
        setMessage({ tone: 'danger', text: catalogFailure(failure, t) });
      });
      void api.adminProductCitations(session.token, id).then((rows) => {
        if (generation !== reloadGeneration.current) {
          return;
        }
        setCitations(rows);
      }, () => {
        if (generation !== reloadGeneration.current) {
          return;
        }
        setCitations([]);
      });
      if (canWriteCatalog(session.roles)) {
        void api.adminProductProvenance(session.token, id)
          .then((view) => {
            if (generation !== reloadGeneration.current) {
              return;
            }
            setProvenance(view);
          }, (failure: unknown) => {
            if (generation !== reloadGeneration.current) {
              return;
            }
            setProvenance({ values: [], fields: [], identityPairs: [] });
            setMessage({ tone: 'danger', text: catalogFailure(failure, t) });
          });
      }
      void api.adminProductHistory(session.token, id).then((rows) => {
        if (generation !== reloadGeneration.current) {
          return;
        }
        setHistory(rows);
      }, () => {
        if (generation !== reloadGeneration.current) {
          return;
        }
        setHistory([]);
      });
    }
  }, [session, id, creating, t, language]);

  // The saved draft replaces the working copy after load and after each save.
  useEffect(() => {
    if (!product) {
      return;
    }
    hydrateGuide(product);
  }, [product]);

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

  const locked = busy || reloadFailed;

  const reloadSaved = async (token: string, productId: string) => {
    const generation = reloadGeneration.current + 1;
    reloadGeneration.current = generation;
    const saved = await api.adminProduct(token, productId);
    const view = canWriteCatalog(session?.roles ?? [])
      ? await api.adminProductProvenance(token, productId)
      : null;
    if (generation !== reloadGeneration.current) {
      return saved;
    }
    setProduct(saved);
    hydrateGuide(saved);
    if (view) {
      setProvenance(view);
    }
    setReloadFailed(false);
    return saved;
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
      setProduct(saved);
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
          } catch (failure) {
            setReloadFailed(true);
            if (!pendingText) {
              setMessage({ tone: 'danger', text: catalogFailure(failure, t) });
            }
            return;
          }
        }
        const generation = reloadGeneration.current;
        void api.adminProductHistory(session!.token, saved.id).then((rows) => {
          if (generation !== reloadGeneration.current) {
            return;
          }
          setHistory(rows);
        }, () => undefined);
        setRecommendationRevision((current) => current + 1);
      }
      if (!pendingText) {
        setSitePending(false);
        sitePendingRef.current = false;
        sitePendingTextRef.current = null;
        setMessage({ tone: 'success', text: typeof done === 'function' ? done(saved) : done });
      }
      if (creating) {
        go(`/catalogo/${saved.id}`, { replace: true });
      }
    } catch (failure) {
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
      setBusy(false);
    }
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = read(event.currentTarget, guideValues);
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
      {product ? (
        <p className="text-sm text-muted" data-testid="product-origin">
          {t(
            `Origem: ${product.contentOrigin === 'x-synth' ? 'snapshot importado' : product.contentOrigin}${product.importedAt ? ` · importado em ${new Date(product.importedAt).toLocaleString('pt-BR')}` : ''}`,
            `Origin: ${product.contentOrigin === 'x-synth' ? 'imported snapshot' : product.contentOrigin}${product.importedAt ? ` · imported on ${new Date(product.importedAt).toLocaleString('en-US')}` : ''}`,
          )}
        </p>
      ) : null}
      {message ? (
        <p role={message.tone === 'danger' ? 'alert' : 'status'} className={message.tone === 'danger' ? 'rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger' : 'rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success'}>{message.text}</p>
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
                }
              } catch {
                // A failed history read keeps the versions already on screen.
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
        onChange={() => { setDirty(true); setInvalid([]); setFailureCode(null); }}
        className="space-y-6"
      >
        <fieldset disabled={!writer || locked} className="contents">
        <Card>
          <CardHeader><CardTitle>{t('Identidade', 'Identity')}</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Nome', 'Name')} error={fieldError('name', invalid, failureCode, t)}>{(fieldId) => <Input id={fieldId} name="name" required maxLength={160} defaultValue={product?.name} />}</Field>
            <Field label="Slug" hint={t('Letras minúsculas, números e hífens.', 'Lowercase letters, numbers, and hyphens.')} error={fieldError('slug', invalid, failureCode, t)}>{(fieldId) => <Input id={fieldId} name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="font-mono" defaultValue={product?.slug} />}</Field>
            <Field label={t('Tipo', 'Type')} error={fieldError('type', invalid, failureCode, t)}>{(fieldId) => (
              <Select
                id={fieldId}
                name="type"
                required
                defaultValue={product?.type ?? ''}
                onInvalid={() => setInvalid(['type'])}
              >
                <option value="" disabled>{t('Escolha', 'Choose')}</option>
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
                  <option key={category.id} value={category.id}>
                    {t(category.namePt, category.nameEn)}
                  </option>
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
        <Card>
          <CardHeader><CardTitle>{t('Guia do produto', 'Product guide')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted">
              {t(
                'Cada seção publica em português e inglês juntos. Uma seção com texto em só um idioma segura a publicação, e a recusa nomeia o que falta.',
                'Every section publishes in Portuguese and English together. A section with text in only one language holds the publish, and the refusal names what is missing.',
              )}
            </p>
            <div role="tablist" aria-label={t('Seções do guia', 'Guide sections')} className="flex flex-wrap gap-1">
              {guideSections.map(([kind, pt, en]) => {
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
            {guideSections.map(([kind, pt, en]) => (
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
        {writer ? (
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
        ) : <p className="text-sm text-muted">{t('Seu papel lê o catálogo, mas não o altera.', 'Your role reads the catalog but does not change it.')}</p>}
      </form>
      {creating || !product ? null : (
        <RecommendationForm
          owner={{ kind: 'product', id: product.id, name: product.name }}
          revision={recommendationRevision}
        />
      )}
      {creating || !canWriteCatalog(session?.roles ?? []) ? null : (
        <Card>
          <CardHeader><CardTitle>{t('Proveniência', 'Provenance')}</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm" data-testid="product-provenance">
            <ul className="space-y-1" data-testid="provenance-open-issues">
              {provenance.fields.filter((entry) => entry.outcome === 'gap' || entry.outcome === 'conflict')
                .map((entry) => (
                  <li key={`${entry.outcome}-${entry.field}`}>
                    {entry.outcome === 'gap'
                      ? t(`Lacuna em ${entry.field}`, `Gap on ${entry.field}`)
                      : t(`Conflito em ${entry.field}`, `Conflict on ${entry.field}`)}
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
            {provenance.values.length === 0 ? (
              <p>{t('Nenhum valor contribuinte neste produto.', 'No contributing value on this product.')}</p>
            ) : null}
            {provenance.fields.map((entry) => {
              const rows = provenance.values.filter((value) => value.field === entry.field);
              const labels = {
                agreement: t('Acordo', 'Agreement'),
                conflict: t('Conflito', 'Conflict'),
                gap: t('Lacuna', 'Gap'),
                distinct: t('Fatos distintos', 'Distinct facts'),
              } as const;
              return (
                <section key={entry.field} className="space-y-2" data-testid="provenance-field">
                  <h3 className="font-medium">{entry.field} · {labels[entry.outcome]}</h3>
                  {entry.outcome === 'distinct' ? (
                    <p className="text-muted">
                      {t(
                        'Meia-vida no plasma e duração no tecido são fatos distintos.',
                        'Plasma half-life and tissue duration are distinct facts.',
                      )}
                    </p>
                  ) : null}
                  {rows.map((value) => {
                    const citationParts = value.class === 'publication' ? [
                      value.citationTitle,
                      value.citationJournal,
                      value.citationYear === null ? null : String(value.citationYear),
                      value.citationPublicId,
                    ].filter((part) => part !== null && part !== '') : [];
                    return (
                      <div key={value.id} className="rounded-lg border border-border p-3" data-testid="provenance-value">
                        <p className="font-medium">{value.field}: {value.value}</p>
                        <p className="text-muted">
                          {sourceClassLabel(value.class, t)}
                          {' · '}
                          {value.sourceKey}
                          {' · '}
                          {new Date(value.importedAt).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR')}
                          {value.chosen ? t(' · escolhido', ' · chosen') : t(' · não escolhido', ' · not chosen')}
                          {value.confirmed ? t(' · confirmado', ' · confirmed') : ''}
                        </p>
                        {value.class === 'pubchem' && value.citationCid ? (
                          <p className="text-muted">{`CID ${value.citationCid}`}</p>
                        ) : null}
                        {citationParts.length > 0 ? (
                          <p className="text-muted">{citationParts.join(' · ')}</p>
                        ) : null}
                        {(canWriteCatalog(session?.roles ?? [])
                          && !value.confirmed
                          && [
                            'name', 'halfLife', 'primaryRoute',
                            'summary.pt', 'summary.en', 'description.pt', 'description.en',
                          ].includes(value.field)) ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              className="mt-2"
                              disabled={dirty || locked}
                              onClick={() => {
                                if (dirty) {
                                  return;
                                }
                                setConfirmValue({
                                  field: value.field,
                                  valueId: value.id,
                                  revision: value.revision,
                                });
                              }}
                            >
                              {t('Confirmar este valor', 'Confirm this value')}
                            </Button>
                          ) : null}
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </CardContent>
        </Card>
      )}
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
      {creating ? null : (
        <Card>
          <CardHeader><CardTitle>{t('Histórico de publicações', 'Publication history')}</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {history.length === 0 ? (
              <p>{t('Ainda não publicado.', 'Not published yet.')}</p>
            ) : (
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
            )}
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
        title={t('Confirmar este valor?', 'Confirm this value?')}
        description={t(
          `${product?.name} · ${confirmValue?.field}. O valor escolhido passa a ser o valor de trabalho. Os outros valores continuam visíveis.`,
          `${product?.name} · ${confirmValue?.field}. The chosen value becomes the working value. The other values stay visible.`,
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
            <Button variant="destructive" onClick={() => blocker.proceed?.()}>{t('Sair sem salvar', 'Leave without saving')}</Button>
          </>
        )}
      >
        <p className="text-sm text-muted">{t('Salve o rascunho antes de sair para manter as alterações.', 'Save the draft before leaving to keep the changes.')}</p>
      </Dialog>
    </div>
  );
}
