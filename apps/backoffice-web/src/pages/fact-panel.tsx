import { Badge, Button } from '@x-nurse/ui';
import type { Product } from '@x-nurse/contracts';
import type { OfficeLanguage } from '../language';
import { missingFact } from './desk-labels';
import { cycleLabel, formulaOf } from './catalog-domains';

type Translate = (pt: string, en: string) => string;

/** The source class of a contributing catalog value, in the interface language. */
export function sourceClassLabel(sourceClass: string, t: Translate): string {
  if (sourceClass === 'import' || sourceClass === 'x-synth') {
    return t('cópia importada', 'imported copy');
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

/** Operator label of a provenance field. The raw key stays in the issue line the tests read. */
export function provenanceFieldLabel(field: string, t: Translate): string {
  const labels: Record<string, [string, string]> = {
    name: ['Nome', 'Name'],
    halfLife: ['Meia-vida', 'Half-life'],
    primaryRoute: ['Via principal', 'Primary route'],
    vialSize: ['Frasco', 'Vial'],
    scientificName: ['Nome científico', 'Scientific name'],
    productClass: ['Classe', 'Class'],
    doseFrequency: ['Frequência', 'Frequency'],
    storageTemperature: ['Armazenamento', 'Storage'],
    reconstitution: ['Reconstituição', 'Reconstitution'],
    cycle: ['Ciclo', 'Cycle'],
    formula: ['Fórmula', 'Formula'],
    'summary.pt': ['Resumo em português', 'Summary in Portuguese'],
    'summary.en': ['Resumo em inglês', 'Summary in English'],
    'description.pt': ['Descrição em português', 'Description in Portuguese'],
    'description.en': ['Descrição em inglês', 'Description in English'],
  };
  const pair = labels[field];
  return pair ? t(pair[0], pair[1]) : field;
}

export type ProductProvenanceView = {
  values: readonly {
    id: string;
    field: string;
    value: string;
    class: string;
    sourceKey: string;
    importedAt: string;
    chosen: boolean;
    confirmed: boolean;
    citationCid: string | null;
    citationTitle: string | null;
    citationJournal: string | null;
    citationYear: number | null;
    citationPublicId: string | null;
    revision: number;
  }[];
  fields: readonly { field: string; outcome: 'agreement' | 'conflict' | 'gap' | 'distinct' }[];
};

const outcomes = {
  agreement: ['acordo', 'agreement'],
  conflict: ['em conflito', 'in conflict'],
  gap: ['sem dado', 'no data'],
  distinct: ['fatos distintos', 'distinct facts'],
} as const;

/** One catalog fact: stored values, source key, and the confirm action (009/FR-028). */
export function ProductFactPanel({
  productName, field, provenance, stored, language, t, canConfirm, dirty, onConfirm,
}: {
  productName: string;
  field: string;
  provenance: ProductProvenanceView;
  stored: string | null;
  language: OfficeLanguage;
  t: Translate;
  canConfirm: boolean;
  dirty: boolean;
  onConfirm: (valueId: string, revision: number) => void;
}) {
  const entry = provenance.fields.find((item) => item.field === field);
  const rows = provenance.values.filter((value) => value.field === field);
  const outcome = entry?.outcome ?? (rows.length === 0 && !stored ? 'gap' : 'agreement');
  const label = provenanceFieldLabel(field, t);
  const state = outcomes[outcome];
  const conflict = outcome === 'conflict' && rows.length > 1;
  return (
    <section
      className="space-y-3 rounded-xl border border-border bg-card p-4"
      data-testid="product-fact-panel"
    >
      <h2 className="text-lg font-semibold">{`${productName} · ${label}`}</h2>
      <p>
        <Badge variant={outcome === 'conflict' || outcome === 'gap' ? 'warning' : 'info'}>
          {t(state[0], state[1])}
        </Badge>
      </p>
      {stored ? (
        <p>
          {t('Valor em uso', 'Value in use')}
          {': '}
          {stored}
        </p>
      ) : (
        <p>{missingFact(field, t)}</p>
      )}
      {outcome === 'distinct' ? (
        <p className="text-muted">
          {t(
            'Meia-vida no plasma e duração no tecido são fatos distintos.',
            'Plasma half-life and tissue duration are distinct facts.',
          )}
        </p>
      ) : null}
      {rows.length === 0 ? (
        <p>{t('Nenhuma fonte trouxe este dado.', 'No source brought this fact.')}</p>
      ) : (
        <ul className={conflict ? 'grid gap-3 md:grid-cols-2' : 'space-y-2'}>
          {rows.map((value) => {
            const citationParts = value.class === 'publication' ? [
              value.citationTitle,
              value.citationJournal,
              value.citationYear === null ? null : String(value.citationYear),
              value.citationPublicId,
            ].filter((part) => part !== null && part !== '') : [];
            return (
              <li
                key={value.id}
                className="rounded-lg border border-border p-3"
                data-testid="provenance-value"
              >
                <p className="font-medium whitespace-normal [overflow-wrap:anywhere]">
                  {label}
                  {': '}
                  {value.value}
                </p>
                <p className="text-sm text-muted">
                  {sourceClassLabel(value.class, t)}
                  {' · '}
                  {value.sourceKey}
                  {' · '}
                  {new Date(value.importedAt).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR')}
                  {value.chosen ? t(' · em uso', ' · in use') : t(' · outra fonte', ' · another source')}
                  {value.confirmed ? t(' · confirmado', ' · confirmed') : ''}
                </p>
                {value.class === 'pubchem' && value.citationCid ? (
                  <p className="text-sm text-muted">{`CID ${value.citationCid}`}</p>
                ) : null}
                {citationParts.length > 0 ? (
                  <p className="text-sm text-muted">{citationParts.join(' · ')}</p>
                ) : null}
                {canConfirm && !value.confirmed ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="mt-2"
                    disabled={dirty}
                    onClick={() => onConfirm(value.id, value.revision)}
                  >
                    {t('Usar este valor', 'Use this value')}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Open facts of one product, with the state of each fact. */
export function ProductFactList({
  provenance, selected, t, onSelect,
}: {
  provenance: ProductProvenanceView;
  selected: string;
  t: Translate;
  onSelect: (field: string) => void;
}) {
  return (
    <ul className="space-y-1" data-testid="product-fact-list">
      {provenance.fields.map((entry) => {
        const state = outcomes[entry.outcome];
        return (
          <li key={entry.field}>
            <button
              type="button"
              data-testid={`provenance-fact-${entry.field}`}
              className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left hover:bg-elevated focus-visible:outline-2 focus-visible:outline-focus"
              aria-current={entry.field === selected ? 'true' : undefined}
              onClick={() => onSelect(entry.field)}
            >
              <span>{provenanceFieldLabel(entry.field, t)}</span>
              <Badge variant={entry.outcome === 'conflict' || entry.outcome === 'gap' ? 'warning' : 'secondary'}>
                {t(state[0], state[1])}
              </Badge>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function storedFact(product: Product, field: string, t?: Translate): string | null {
  if (field === 'name') return product.name;
  if (field === 'halfLife') return product.facts.halfLife;
  if (field === 'primaryRoute') return product.facts.primaryRoute;
  if (field === 'vialSize') return product.facts.vialSize;
  if (field === 'scientificName') return product.scientificName;
  if (field === 'productClass') return product.profile.productClass;
  if (field === 'doseFrequency') return product.profile.doseFrequency;
  if (field === 'storageTemperature') return product.facts.storageTemperature;
  if (field === 'cycle') return cycleLabel(product.profile.cycleMinWeeks, product.profile.cycleMaxWeeks, t);
  if (field === 'formula') return formulaOf(product);
  if (field === 'reconstitution') {
    const rows = product.guide?.reconstitution ?? [];
    return rows.length === 0 ? null : rows.map((row) => (
      [row.vial, row.ml, row.concentration].filter((value) => value !== null && value !== undefined).join(' · ')
    )).join('; ');
  }
  if (field === 'summary.pt') return product.texts.summary?.pt ?? null;
  if (field === 'summary.en') return product.texts.summary?.en ?? null;
  if (field === 'description.pt') return product.texts.description?.pt ?? null;
  if (field === 'description.en') return product.texts.description?.en ?? null;
  return null;
}

export function firstOpenFact(provenance: ProductProvenanceView): string | null {
  const conflict = provenance.fields.find((entry) => entry.outcome === 'conflict');
  if (conflict) return conflict.field;
  const gap = provenance.fields.find((entry) => entry.outcome === 'gap');
  return gap?.field ?? provenance.fields[0]?.field ?? null;
}
