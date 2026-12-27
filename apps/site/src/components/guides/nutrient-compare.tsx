import type { FoodPage } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { cn } from '@x-nurse/ui';
import { siteLower, siteNumber, siteSay } from '../../lib/site-say';
import {
  dailyReference, densest, detailNames, mineralKeys, plotsOf, shareOf, trackTone,
  vitaminKeys, type OpenPlot, type Plot, type TrackTone,
} from '../../lib/daily-reference';

const kindText: Record<string, string> = {
  working: 'valor de trabalho',
  snapshot: 'importado',
  estimate: 'estimativa',
  confirmed: 'confirmado',
  default: 'padrão',
};

const toneClass: Record<TrackTone, string> = {
  under: 'bg-accent',
  over: 'bg-danger',
  between: 'bg-warning',
  meet: 'bg-accent',
};

type Fields = FoodPage['fields'];

function relation(amount: number, reference: number, unit: string, locale: Locale): string {
  const gap = reference - amount;
  if (gap > 0) {
    return `${siteSay(locale, 'faltam')} ${siteNumber(locale, gap, 2)} ${unit}`;
  }
  if (gap < 0) {
    return `${siteSay(locale, 'passa')} ${siteNumber(locale, Math.abs(gap), 2)} ${unit}`;
  }
  return siteSay(locale, 'igual à referência');
}

function sides(amount: number, male: number, female: number, unit: string, locale: Locale): string {
  if (male === female) {
    return relation(amount, male, unit, locale);
  }
  return `${siteSay(locale, 'Homem')} ${relation(amount, male, unit, locale)} · ${siteSay(locale, 'Mulher')} ${relation(amount, female, unit, locale)}`;
}

function Track({
  amount, male, female, unit, tall, locale,
}: {
  amount: number;
  male: number;
  female: number;
  unit: string;
  tall?: boolean;
  locale: Locale;
}) {
  const high = Math.max(male, female);
  const low = Math.min(male, female);
  const share = shareOf(amount, high);
  const tone = trackTone(amount, male, female);
  const tick = male === female ? null : (low / high) * 100;
  return (
    <div>
      <p className="text-xs tabular-nums text-muted">{sides(amount, male, female, unit, locale)}</p>
      <div className={cn('relative mt-1.5 overflow-hidden rounded-full bg-elevated', tall ? 'h-5' : 'h-4')} aria-hidden>
        <div
          className={cn('h-full rounded-full', toneClass[tone])}
          style={{
            width: `${Math.min(100, share * 100)}%`,
            minWidth: amount > 0 ? '0.45rem' : 0,
          }}
        />
        {tick === null ? null : (
          <span className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: `${tick}%` }} />
        )}
      </div>
    </div>
  );
}

function reviewOf(fields: Fields, key: string, locale: Locale): string | null {
  const field = fields.find((item) => item.field === key);
  const value = field?.values.find((item) => typeof item.value === 'number');
  if (!value) {
    return null;
  }
  return siteSay(locale, kindText[value.kind] ?? value.kind);
}

function Meter({
  plot, fields, tall, locale,
}: { plot: OpenPlot; fields: Fields; tall?: boolean; locale: Locale }) {
  const row = dailyReference[plot.key];
  if (!row) {
    return null;
  }
  const review = reviewOf(fields, plot.key, locale);
  return (
    <li data-testid={`compare-${plot.key}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className={tall ? 'text-base font-semibold' : 'font-medium'}>
          {siteSay(locale, row.label)}
          {row.kind === 'ai' ? <span className="ml-2 rounded border border-border px-1.5 py-0.5 text-[10px] font-normal tracking-wide text-muted">IA</span> : null}
        </p>
        <p className={cn('font-mono tabular-nums', tall ? 'text-lg' : 'text-sm')}>
          {`${siteNumber(locale, plot.amount, 2)} ${row.unit}`}
        </p>
      </div>
      {review === null ? null : <p className="text-xs text-muted">{review}</p>}
      <div className="mt-1">
        <p className="sr-only">
          {`${siteNumber(locale, shareOf(plot.amount, Math.max(row.male, row.female)) * 100, 0)}%`}
        </p>
        <Track
          amount={plot.amount}
          male={row.male}
          female={row.female}
          unit={row.unit}
          tall={tall}
          locale={locale}
        />
      </div>
    </li>
  );
}

function ConflictRow({ plot, locale }: {
  plot: Extract<Plot, { conflict: true }>; locale: Locale;
}) {
  const row = dailyReference[plot.key];
  if (!row) {
    return null;
  }
  return (
    <li className="space-y-2" data-testid={`compare-${plot.key}`}>
      <p className="font-medium">{siteSay(locale, row.label)}</p>
      <ul className="space-y-1 text-sm">
        {plot.values.map((value) => (
          <li key={value.kind} className="flex flex-wrap items-center gap-2">
            <span className="font-mono tabular-nums">{`${siteNumber(locale, value.value, 2)} ${row.unit}`}</span>
            <span className="text-xs text-muted">{siteSay(locale, kindText[value.kind] ?? value.kind)}</span>
          </li>
        ))}
      </ul>
      <div className="h-4 rounded-full bg-elevated" aria-hidden />
    </li>
  );
}

function CompareCard({
  title, keys, plots, fields, locale,
}: {
  title: string;
  keys: readonly string[];
  plots: Plot[];
  fields: Fields;
  locale: Locale;
}) {
  const rows = keys.flatMap((key) => {
    const plot = plots.find((item) => item.key === key);
    return plot ? [plot] : [];
  });
  if (rows.length === 0) {
    return null;
  }
  return (
    <section className="public-surface p-4 sm:p-5">
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-4 space-y-5">
        {rows.map((plot) => (plot.conflict
          ? <ConflictRow key={plot.key} plot={plot} locale={locale} />
          : <Meter key={plot.key} plot={plot} fields={fields} locale={locale} />))}
      </ul>
    </section>
  );
}

function DetailCard({ fields, locale }: { fields: Fields; locale: Locale }) {
  const rows = Object.keys(detailNames).flatMap((key) => {
    const field = fields.find((item) => item.field === key);
    const found = field?.values.find((item) => typeof item.value === 'number');
    const value = found?.value;
    if (typeof value !== 'number' || !found) {
      return [];
    }
    return [{
      key,
      amount: value,
      label: siteSay(locale, detailNames[key] ?? key),
      review: siteSay(locale, kindText[found.kind] ?? found.kind),
    }];
  });
  if (rows.length === 0) {
    return null;
  }
  const most = Math.max(...rows.map((row) => row.amount), 0);
  return (
    <section className="public-surface p-4 sm:p-5">
      <h3 className="text-sm font-semibold">{siteSay(locale, 'Aminoácidos em 100 g')}</h3>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        {siteSay(locale, 'Gramas em 100 g. Não se somam à proteína.\n        A barra mede cada um diante do maior neste alimento.')}
      </p>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2">
        {rows.map((row) => (
          <li key={row.key} data-testid={`compare-${row.key}`}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{row.label}</span>
              <span className="font-mono tabular-nums">{`${siteNumber(locale, row.amount, 2)} g`}</span>
            </div>
            <p className="text-xs text-muted">{row.review}</p>
            <div className="mt-1 h-3.5 overflow-hidden rounded-full bg-elevated" aria-hidden>
              <div
                className="h-full rounded-full bg-info"
                style={{ width: most === 0 ? '0%' : `${(row.amount / most) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The three nutrients 100 g covers most, beside protein per 100 kcal and the category place. */
export function FoodReadingStrip({
  fields, density, place, locale = 'pt',
}: {
  fields: Fields;
  density: number | null;
  place: { category: string; line: string } | null;
  locale?: Locale;
}) {
  const top = densest(plotsOf(fields));
  if (top.length === 0 && density === null && place === null) {
    return null;
  }
  const densityText = density === null ? null : `${siteNumber(locale, density, 2)} g`;
  return (
    <div data-testid="food-reading" className="border-t border-border/70 pt-3">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        {top.length === 0 ? null : <p className="public-kicker">{siteSay(locale, 'Em 100 g')}</p>}
        {densityText === null && place === null ? null : (
          <dl className="flex flex-wrap gap-x-6 gap-y-1">
            {densityText === null ? null : (
              <div>
                <dt className="text-xs text-muted">{siteSay(locale, 'Proteína em 100 kcal')}</dt>
                <dd className="public-display text-xl" data-testid="sheet-density">{densityText}</dd>
              </div>
            )}
            {place === null ? null : (
              <div>
                <dt className="text-xs text-muted">{`${siteSay(locale, 'Em')} ${siteLower(locale, place.category)}`}</dt>
                <dd className="text-sm font-semibold" data-testid="sheet-rank">{place.line}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
      {top.length === 0 ? null : (
        <ol className="mt-2 grid gap-4 sm:grid-cols-3">
            {top.map((plot) => (
              <Meter key={plot.key} plot={plot} fields={fields} locale={locale} />
            ))}
        </ol>
      )}
    </div>
  );
}

/** 100 g against the adult daily reference. One track; a conflict draws no bar. */
export function NutrientCompare({ fields, locale = 'pt' }: { fields: Fields; locale?: Locale }) {
  const plots = plotsOf(fields);
  const details = Object.keys(detailNames).filter((key) => (
    fields.some((field) => field.field === key)
  ));
  if (plots.length + details.length === 0) {
    return null;
  }
  return (
    <div data-testid="nutrient-compare" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="public-kicker">{siteSay(locale, 'Referência diária')}</p>
          <h2 className="mt-2 text-xl">{siteSay(locale, '100 g diante da referência')}</h2>
        </div>
        <p className="flex flex-wrap gap-4 text-xs text-muted">
          <span className="inline-flex items-center gap-2">
            <span className="size-3 rounded-full bg-accent" aria-hidden />
            {siteSay(locale, 'Abaixo das duas')}
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="size-3 rounded-full bg-warning" aria-hidden />
            {siteSay(locale, 'Entre as duas')}
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="size-3 rounded-full bg-danger" aria-hidden />
            {siteSay(locale, 'Acima das duas')}
          </span>
        </p>
      </div>
      <p className="max-w-3xl text-sm leading-relaxed text-muted">
        {siteSay(locale, 'O fim da barra é a maior referência de adultos de 19 a 30 anos.\n        O traço marca a outra. IA é ingestão adequada: a tabela não fixou uma recomendação.\n        Dietary Reference Intakes, tabelas publicadas pela Health Canada.\n        Comparação, não prescrição.')}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <CompareCard title={siteSay(locale, 'Vitaminas')} keys={vitaminKeys} plots={plots} fields={fields} locale={locale} />
        <CompareCard title={siteSay(locale, 'Minerais e fibra')} keys={mineralKeys} plots={plots} fields={fields} locale={locale} />
      </div>
      <DetailCard fields={fields} locale={locale} />
    </div>
  );
}
