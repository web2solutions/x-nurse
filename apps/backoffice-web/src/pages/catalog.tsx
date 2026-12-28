import {
  useCallback, useEffect, useMemo, useState,
} from 'react';
import { Navigate, useSearchParams } from 'react-router';
import {
  Button, Panel,
} from '@x-nurse/ui';
import {
  ApiFailure, type Lifecycle, type Product, type ProductType,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage, type OfficeLanguage } from '../language';
import { useOfficeSession } from '../session';
import type { CatalogDomain } from './catalog-domains';
import {
  firstOpenFact, ProductFactList, ProductFactPanel, provenanceFieldLabel, storedFact,
} from './fact-panel';
import { DeskSkeleton, PanelSkeleton } from '../load-state';

export { provenanceFieldLabel, sourceClassLabel } from './fact-panel';

export const productStatusTones = {
  published: 'success',
  draft: 'warning',
  archived: 'neutral',
} as const;

type Translate = (pt: string, en: string) => string;

/** The status label of a product in the interface language. */
export function productStatusLabel(lifecycle: Lifecycle, t: Translate): string {
  const labels: Record<Lifecycle, [string, string]> = {
    published: ['Publicado', 'Published'],
    draft: ['Rascunho', 'Draft'],
    archived: ['Arquivado', 'Archived'],
  };
  const [pt, en] = labels[lifecycle];
  return t(pt, en);
}

/** Catalog writes belong to the super admin and the catalog editor; support only reads (§6.1). */
export function canWriteCatalog(roles: readonly string[]): boolean {
  return roles.includes('super admin') || roles.includes('catalog editor');
}

/** The product type name in the interface language. */
export function typeName(type: ProductType, language: OfficeLanguage): string {
  const names: Record<ProductType, Record<OfficeLanguage, string>> = {
    peptide: { pt: 'Peptídeo', en: 'Peptide' },
    steroid: { pt: 'Esteroide', en: 'Steroid' },
    SARM: { pt: 'SARM', en: 'SARM' },
    supplement: { pt: 'Suplemento', en: 'Supplement' },
    supply: { pt: 'Fármaco', en: 'Drug' },
    blend: { pt: 'Blend', en: 'Blend' },
  };
  return names[type][language];
}

/** The message for a refused catalog call, in the interface language. */
export function catalogFailure(failure: unknown, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: t('Seu papel não permite esta ação no catálogo. Abra outra mesa ou peça acesso.', 'Your role does not allow this action in the catalog. Open another desk or request access.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    slug_taken: t('Este slug já está em uso.', 'This slug is already in use.'),
    category_missing: t('Escolha uma categoria existente.', 'Choose an existing category.'),
    validation_failed: t('Revise os campos destacados.', 'Review the highlighted fields.'),
    not_found: t('Item não encontrado.', 'Item not found.'),
  };
  return messages[code] ?? t(
    'O catálogo não respondeu. Tente de novo. O menu continua disponível.',
    'The catalog did not answer. Try again. The menu stays available.',
  );
}

/**
 * The review queue of group-created compounded products (decision 0019 item 17; XNU-174).
 * The catalog editor sees each new group product with its composition and decides to make it
 * public or keep it private; the decision records who reviewed it and when. A public product
 * still reaches the site only after it is published, like any other product.
 */
export function GroupProductReview({ onChanged }: { onChanged: () => void }) {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [pending, setPending] = useState<Product[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      setPending(await api.adminGroupProducts(session.token));
      setError(null);
    } catch (failure) {
      setError(catalogFailure(failure, t));
    }
  }, [session, t]);

  useEffect(() => { void load(); }, [load]);

  const decide = async (product: Product, visibility: 'public' | 'group') => {
    if (!session) {
      return;
    }
    const action = visibility === 'public'
      ? t('Aprovar para o catálogo público?', 'Approve for the public catalog?')
      : t('Manter no grupo?', 'Keep in group?');
    if (!await confirmWrite(action, product.name)) return;
    setBusy(product.id);
    setError(null);
    try {
      await api.reviewGroupProduct(session.token, product.id, visibility);
      await load();
      onChanged();
    } catch (failure) {
      setError(catalogFailure(failure, t));
    } finally {
      setBusy(null);
    }
  };

  if (pending === null || pending.length === 0) {
    return error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null;
  }
  return (
    <Panel
      testId="group-product-review"
      title={t('Produtos de grupos para revisar', 'Group products to review')}
      description={t(
        'Produtos manipulados criados por grupos. Por padrão só o grupo vê; tornar público não publica — o produto entra no catálogo público só depois de publicado.',
        'Compounded products created by groups. Only the group sees them by default; making one public does not publish it — it reaches the public catalog only after a publish.',
      )}
    >
      {writeDialog}
      {error ? <p role="alert" className="mt-3 text-sm text-danger">{error}</p> : null}
      <ul className="space-y-3">
        {pending.map((product) => (
          <li key={product.id} data-testid="review-row" className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{product.name}</span>
              <span className="block text-sm text-muted" data-testid="review-composition">
                {product.components.map((component) => `${component.name} ${component.quantity} ${component.unit}`).join(' · ')}
              </span>
            </span>
            <Button
              size="sm"
              data-testid="review-approve"
              disabled={busy === product.id}
              onClick={() => { void decide(product, 'public'); }}
            >
              {t('Tornar público', 'Make public')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              data-testid="review-keep-private"
              disabled={busy === product.id}
              onClick={() => { void decide(product, 'group'); }}
            >
              {t('Manter privado', 'Keep private')}
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

type OpenIssue = Awaited<ReturnType<typeof api.adminProvenanceIssues>>[number];
type ProductProvenance = Awaited<ReturnType<typeof api.adminProductProvenance>>;

function issueKey(issue: OpenIssue): string {
  return `${issue.kind}-${issue.slug ?? ''}-${issue.field ?? ''}-${issue.leftSlug ?? ''}-${issue.rightSlug ?? ''}`;
}

/** Provenance follow-up or import runs for one domain desk (003/FR-030, FR-031, 009/FR-022). */
export function CatalogFollowUp({
  products, section, domain, onChanged,
}: {
  products: readonly Product[];
  section: 'provenance' | 'imports' | 'fact';
  domain: CatalogDomain;
  onChanged?: () => void;
}) {
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
  const [importRuns, setImportRuns] = useState<Awaited<ReturnType<typeof api.adminImportRuns>>>([]);
  const [openIssues, setOpenIssues] = useState<OpenIssue[]>([]);
  const [issuesReady, setIssuesReady] = useState(false);
  const [provenanceById, setProvenanceById] = useState<Record<string, ProductProvenance>>({});
  const [error, setError] = useState<string | null>(null);
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [params, setParams] = useSearchParams();
  const [needle, setNeedle] = useState('');
  const ids = useMemo(() => new Set(products.map((product) => product.id)), [products]);
  const slugs = useMemo(() => new Set(products.map((product) => product.slug)), [products]);

  useEffect(() => {
    if (!session || !canWriteCatalog(session.roles)) {
      return;
    }
    void Promise.all([
      api.adminImportRuns(session.token),
      api.adminProvenanceIssues(session.token),
    ]).then(async ([runs, issues]) => {
      setImportRuns(runs);
      setOpenIssues(issues);
      const productIds = [...new Set(issues.flatMap((issue) => (
        issue.productId && ids.has(issue.productId) ? [issue.productId] : []
      )))];
      const rows = await Promise.all(productIds.map(async (productId) => (
        [productId, await api.adminProductProvenance(session.token, productId)] as const
      )));
      setProvenanceById(Object.fromEntries(rows));
      setIssuesReady(true);
      setError(null);
    }).catch((failure: unknown) => {
      setError(catalogFailure(failure, t));
    });
  }, [session, t, ids]);

  const selectedId = params.get('produto');
  useEffect(() => {
    if (!session || !selectedId || provenanceById[selectedId]) return;
    void api.adminProductProvenance(session.token, selectedId).then((row) => {
      setProvenanceById((current) => ({ ...current, [selectedId]: row }));
    }, (failure: unknown) => {
      setError(catalogFailure(failure, t));
    });
  }, [session, selectedId, provenanceById, t]);

  if (!canWriteCatalog(session?.roles ?? [])) {
    return error ? <p role="alert" className="text-sm text-danger">{error}</p> : null;
  }
  const issues = openIssues.filter((issue) => (
    issue.kind === 'identity'
      ? slugs.has(issue.leftSlug ?? '') || slugs.has(issue.rightSlug ?? '')
      : ids.has(issue.productId ?? '')
  ));
  const groups = new Map<string, OpenIssue[]>();
  issues.forEach((issue) => {
    const key = issue.kind === 'identity'
      ? `pair:${issue.leftSlug ?? ''}:${issue.rightSlug ?? ''}`
      : (issue.productId ?? issue.name ?? issueKey(issue));
    const current = groups.get(key) ?? [];
    current.push(issue);
    groups.set(key, current);
  });
  if (section === 'imports') {
    return (
      <div className="space-y-4">
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <Panel title={t('Importações', 'Import runs')} description={t('Cada execução do snapshot do catálogo, com as contagens. A mesma execução aparece em cada mesa de produto.', 'Each catalog snapshot run, with its counts. The same run appears on every product desk.')}>
          <ul className="space-y-2 text-sm" data-testid="import-runs">
            {importRuns.length === 0 ? (
              <li>{t('Nenhuma importação registrada.', 'No import run recorded.')}</li>
            ) : importRuns.map((run) => (
              <li key={run.id} data-testid={`import-run-${run.id}`} className="rounded-lg border border-border p-3">
                <p>
                  {t('Início', 'Start')}
                  {': '}
                  {new Date(run.startedAt).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR')}
                </p>
                <p>
                  {t('Término', 'Finish')}
                  {': '}
                  {run.finishedAt
                    ? new Date(run.finishedAt).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR')
                    : t('Em execução', 'Running')}
                </p>
                <p>
                  {t('Situação', 'State')}
                  {': '}
                  {{ running: t('Em execução', 'Running'), succeeded: t('Concluída', 'Succeeded'), failed: t('Falhou', 'Failed') }[run.status]}
                </p>
                <p>
                  {t(`${run.createdCount} criados`, `${run.createdCount} created`)}
                  {' · '}
                  {t(`${run.updatedCount} atualizados`, `${run.updatedCount} updated`)}
                  {' · '}
                  {t(`${run.skippedCount} pulados`, `${run.skippedCount} skipped`)}
                  {' · '}
                  {t(`${run.failedCount} falhos`, `${run.failedCount} failed`)}
                </p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    );
  }
  const confirmValue = async (
    productId: string,
    name: string,
    field: string,
    valueId: string,
    revision: number,
  ) => {
    if (!session) return;
    const label = `${name} · ${provenanceFieldLabel(field, t)}`;
    if (!await confirmWrite(t('Usar este valor?', 'Use this value?'), label)) return;
    try {
      const next = await api.adminConfirmProductField(
        session.token,
        productId,
        { field, valueId, revision },
      );
      setProvenanceById((current) => ({ ...current, [productId]: next }));
      setOpenIssues(await api.adminProvenanceIssues(session.token));
      onChanged?.();
      setError(null);
    } catch (failure) {
      setError(catalogFailure(failure, t));
    }
  };
  const wanted = needle.trim().toLocaleLowerCase('pt-BR');
  const productRows = [...groups.entries()].flatMap(([key, rows]) => {
    const first = rows[0];
    if (!first || first.kind === 'identity' || !first.productId) return [];
    const name = first.name ?? key;
    if (wanted !== '' && !name.toLocaleLowerCase('pt-BR').includes(wanted)) return [];
    const conflict = rows.some((issue) => issue.kind === 'conflict');
    const fields = [...new Set(rows.flatMap((issue) => (issue.field ? [issue.field] : [])))];
    return [{
      id: first.productId,
      name,
      count: rows.length,
      facts: fields.map((field) => provenanceFieldLabel(field, t)).join(', '),
      state: conflict ? t('em conflito', 'in conflict') : t('sem dado', 'no data'),
      field: rows.find((issue) => issue.kind === 'conflict')?.field
        ?? rows[0]?.field
        ?? 'name',
    }];
  });
  const pairs = issues.filter((issue) => issue.kind === 'identity');
  const selected = products.find((product) => product.id === selectedId) ?? null;
  const selectedProvenance = selected ? provenanceById[selected.id] : undefined;
  const selectedFact = params.get('fato')
    ?? (selectedProvenance ? firstOpenFact(selectedProvenance) : null);
  const openProduct = (productId: string, field: string) => {
    const copy = new URLSearchParams(params);
    if (section === 'fact') copy.delete('aba');
    else copy.set('aba', 'proveniencia');
    copy.set('produto', productId);
    copy.set('fato', field);
    setParams(copy, { replace: true });
  };
  return (
    <div className="space-y-4">
      {writeDialog}
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      {selected && !selectedProvenance && !error ? (
        <PanelSkeleton label={t('Carregando proveniência', 'Loading provenance')} />
      ) : null}
      {selected && selectedProvenance && selectedFact ? (
        <div className="space-y-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const copy = new URLSearchParams(params);
              copy.delete('produto');
              copy.delete('fato');
              setParams(copy, { replace: true });
            }}
          >
            {t(`Voltar aos ${domain.title[0].toLocaleLowerCase('pt-BR')}`, `Back to ${domain.title[1].toLocaleLowerCase('en-US')}`)}
          </Button>
          <ProductFactList
            provenance={selectedProvenance}
            selected={selectedFact}
            t={t}
            onSelect={(field) => openProduct(selected.id, field)}
          />
          <ProductFactPanel
            productName={selected.name}
            field={selectedFact}
            provenance={selectedProvenance}
            stored={storedFact(selected, selectedFact, t)}
            language={language}
            t={t}
            canConfirm
            dirty={false}
            onConfirm={(valueId, revision) => {
              void confirmValue(selected.id, selected.name, selectedFact, valueId, revision);
            }}
          />
        </div>
      ) : null}
      {issuesReady || error ? null : <DeskSkeleton label={t('Carregando proveniência', 'Loading provenance')} />}
      {section !== 'fact' && issuesReady && !selectedId ? <Panel
        title={t('O que falta conferir', 'What still needs a check')}
        description={t(
          `${productRows.length} produtos com fato aberto neste catálogo. Abrir o produto mostra o fato.`,
          `${productRows.length} products with an open fact in this catalog. Opening the product shows the fact.`,
        )}
      >
        <label className="mb-3 block max-w-md text-sm">
          <span className="mb-1 block text-xs text-muted">{t('Buscar produto', 'Search product')}</span>
          <input
            type="search"
            className="h-9 w-full rounded-md border border-border bg-background px-3"
            value={needle}
            onChange={(event) => setNeedle(event.target.value)}
            aria-label={t('Buscar produto', 'Search product')}
          />
        </label>
        <ul className="space-y-2 text-sm" data-testid="catalog-open-issues">
          {productRows.length === 0 && pairs.length === 0 ? (
            <li>{t('Nada falta conferir neste catálogo.', 'Nothing in this catalog still needs a check.')}</li>
          ) : productRows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                data-testid={`provenance-product-${row.id}`}
                className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-left hover:bg-elevated focus-visible:outline-2 focus-visible:outline-focus"
                onClick={() => openProduct(row.id, row.field ?? 'name')}
              >
                <span className="font-medium">{row.name}</span>
                <span className="text-muted">
                  {row.facts}
                  {' · '}
                  {row.count === 1
                    ? t('1 fato aberto', '1 open fact')
                    : t(`${row.count} fatos abertos`, `${row.count} open facts`)}
                  {' · '}
                  {row.state}
                </span>
              </button>
            </li>
          ))}
          {pairs.map((issue) => (
            <li key={issueKey(issue)} className="rounded-lg border border-border p-3">
              {t(
                `Par incerto: ${issue.leftSlug} e ${issue.rightSlug}`,
                `Uncertain pair: ${issue.leftSlug} and ${issue.rightSlug}`,
              )}
            </li>
          ))}
        </ul>
      </Panel> : null}
    </div>
  );
}

/** `/catalogo` is not a work screen. Each domain has its own catalog (009/FR-019). */
export function CatalogPage() {
  return <Navigate to="/farmacologia/peptideos" replace />;
}
