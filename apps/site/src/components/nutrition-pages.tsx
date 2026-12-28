import { notFound } from 'next/navigation';
import {
  Apple, ArrowLeft,
} from 'lucide-react';
import {
  Badge, Card, CardContent,
} from '@x-nurse/ui';
import type { FoodMacros, FoodPage, PublicFoodSummary } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { AddressSelection } from '../lib/address';
import Link from './page-link';
import { siteLower, siteNumber, siteSay } from '../lib/site-say';
import { catalog } from '../lib/catalog';
import { requestLocale } from '../lib/site-request-locale';
import SiteLocale from '../lib/site-locale';
import { pageMeta } from '../lib/seo';
import {
  dailyReference, detailNames, nutrientNames, unitSuffix,
} from '../lib/daily-reference';
import { domainGuides } from '../lib/domain-guides';
import {
  bestRank, energyShares, macroNames, proteinPer100Kcal,
} from '../lib/food-reading';
import { plateFull, plateProp } from '../lib/food-scenes';
import { SheetFrame, SheetHero } from './guides/guide-frame';
import { FoodList } from './food-list';
import { DietMarks, GlycemicValue, NamesakeNotice } from './food-marks';
import { MacroBars } from './guides/macro-bars';
import { FoodReadingStrip, NutrientCompare } from './guides/nutrient-compare';
import { PropStage } from './guides/prop-stage';
import { PublicLearningArt } from './UI/public-learning-art';

type LabeledValue = FoodPage['fields'][number]['values'][number];

/** The Portuguese label of each provenance kind (003/FR-031 mirrored on 008/FR-014). */
const labelText: Record<LabeledValue['kind'], string> = {
  working: 'valor de trabalho',
  snapshot: 'importado',
  estimate: 'estimativa',
  confirmed: 'confirmado',
  default: 'padrão',
};

/** Charted nutrients stay on the bars. The revision list keeps what the chart does not carry. */
function revisionFields(fields: FoodPage['fields']): FoodPage['fields'] {
  return fields.filter((field) => {
    if (field.gap || field.conflict || field.field === 'protein') {
      return true;
    }
    return !dailyReference[field.field] && !detailNames[field.field];
  });
}

function FieldRow({ field, locale }: { field: FoodPage['fields'][number]; locale: Locale }) {
  const suffix = unitSuffix(field.field);
  return (
    <div className="bg-card p-3" data-testid={`food-field-${field.field}`}>
      <dt className="flex items-center gap-2 text-xs text-subtle">
        {siteSay(locale, nutrientNames[field.field] ?? field.field)}
        {field.gap ? <Badge variant="outline">{siteSay(locale, 'sem dado')}</Badge> : null}
        {field.conflict ? <Badge variant="warning">{siteSay(locale, 'em conflito')}</Badge> : null}
      </dt>
      <dd className="mt-1 space-y-1 text-sm font-medium">
        {field.values.length === 0 ? <p>—</p> : null}
        {field.values.map((value, at) => (
          <p key={`${value.kind}-${at}`} className="flex flex-wrap items-center gap-2">
            <span className="font-mono tabular-nums">
              {typeof value.value === 'number' ? `${siteNumber(locale, value.value, 2)}${suffix}` : value.value}
            </span>
            <Badge variant={value.kind === 'default' ? 'secondary' : 'outline'}>
              {siteSay(locale, labelText[value.kind])}
            </Badge>
          </p>
        ))}
      </dd>
    </div>
  );
}

/** The four values of the plate; null when one is missing or has two published versions. */
function pageMacros(page: FoodPage): FoodMacros | null {
  const read = (name: keyof FoodMacros): number | null => {
    const field = page.fields.find((item) => item.field === name);
    if (!field || field.gap || field.conflict) return null;
    const value = (field.values.find(({ kind }) => kind === 'confirmed') ?? field.values[0])?.value;
    return typeof value === 'number' ? value : null;
  };
  const [calories, protein, carbohydrate, fat] = [read('calories'), read('protein'), read('carbohydrate'), read('fat')];
  return calories === null || protein === null || carbohydrate === null || fat === null ? null : {
    calories, protein, carbohydrate, fat,
  };
}

/** The public food page, read from the API on every request (008/FR-014). */
export async function NutritionFoodPage({ id }: { id: string }) {
  const locale = await requestLocale();

  const page = await catalog.publicFoodPage(id);
  if (!page) {
    notFound();
  }
  const title = (locale === 'en' ? page.nameEn ?? page.namePt : page.namePt ?? page.nameEn)
    ?? siteSay(locale, 'Alimento');
  const macros = pageMacros(page);
  const bank = await catalog.publicFoods().catch(() => [] as PublicFoodSummary[]);
  const listed = bank.find((food) => food.id === id) ?? null;
  const subject: PublicFoodSummary | null = macros === null ? null : {
    id,
    namePt: page.namePt,
    nameEn: page.nameEn,
    category: page.category as PublicFoodSummary['category'],
    macros,
    scientificName: listed?.scientificName ?? null,
    glycemicIndex: listed?.glycemicIndex ?? null,
    aliases: listed?.aliases ?? [],
    diets: page.diets ?? listed?.diets ?? null,
  };
  const rank = subject === null ? null : bestRank(subject, bank);
  const place = rank === null ? null : {
    category: page.category,
    line: `${rank.place}${siteSay(locale, 'º de')} ${rank.of} ${siteSay(locale, 'em')} ${siteLower(locale, siteSay(locale, macroNames[rank.macro]))}`,
  };
  return (
    <main className="mx-auto w-full px-4 py-5 lg:px-8" data-design="public-nutrition" data-food-sheet="">
      <nav aria-label={siteSay(locale, 'Trilha')} className="mb-4 text-sm text-muted">
        <Link href={SiteLocale.publicPath(await requestLocale(), '/alimentos')} className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />{siteSay(locale, 'Alimentos')}
        </Link>
      </nav>
      <SheetHero
        kind="food"
        stretch
        fit
        scene={macros ? (
          <SheetFrame kind="food" label={siteSay(locale, 'Prato com 100 g')}>
            <div className="relative h-48 min-h-48 lg:h-full lg:min-h-0">
              <PropStage
                prop={plateProp(macros, domainGuides.food.color, plateFull(macros, 20))}
                label={`${siteSay(locale, 'Prato com 100 g de')} ${title} ${siteSay(locale, 'em 3D')}`}
                className="absolute inset-0 h-full"
              />
            </div>
          </SheetFrame>
        ) : <div className="mx-auto w-48"><PublicLearningArt kind="nutrition" /></div>}
        below={(
          <FoodReadingStrip
            fields={page.fields}
            density={macros === null ? null : proteinPer100Kcal(macros)}
            place={place}
            locale={locale}
          />
        )}
      >
        <p className="public-kicker" data-testid="guide-kicker">{siteSay(locale, 'Guia de alimentos')}</p>
        <Badge variant="outline" className="mt-3"><Apple className="size-3.5" aria-hidden /> {siteSay(locale, page.category)}</Badge>
        <h1 className="public-display mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
        {page.namePt !== null && page.nameEn !== null ? (
          <p className="mt-1 text-sm text-muted">{locale === 'en' ? page.namePt : page.nameEn}</p>
        ) : null}
        {page.scientificName ? (
          <p className="mt-1 text-sm italic text-muted">{page.scientificName}</p>
        ) : null}
        {page.ingredientScientificNames.length > 0 ? (
          <ul className="mt-1 text-sm italic text-muted" data-testid="food-ingredient-names">
            {page.ingredientScientificNames.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        ) : null}
        {(page.duplicateName ?? listed?.duplicateName) ? <NamesakeNotice locale={locale} /> : null}
        <GlycemicValue food={page} locale={locale} />
        <DietMarks diets={page.diets ?? listed?.diets ?? null} locale={locale} />
        <div className="mt-2 flex flex-wrap gap-2">
          {page.nameGaps.map((gap) => (
            <Badge key={gap} variant="warning">{siteSay(locale, 'nome')} {gap} {siteSay(locale, 'em falta')}</Badge>
          ))}
        </div>
        {macros ? (
          <>
            <p className="mt-4 leading-none">
              <span className="public-display text-5xl text-[var(--domain)]" data-macro="calories">{siteNumber(locale, macros.calories, 1)}</span>
              <span className="ml-2 text-muted">{siteSay(locale, 'kcal em 100 g')}</span>
            </p>
            <MacroBars macros={macros} shares={energyShares(macros)} locale={locale} />
          </>
        ) : null}
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">{siteSay(locale, 'Composição descrita por 100 g. O registro não define uma porção para você.')}</p>
      </SheetHero>
      <div className="mt-8 space-y-8">
        <NutrientCompare fields={page.fields} locale={locale} />
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="public-kicker">{siteSay(locale, 'Revisão')}</p>
            <h2 className="mt-2 text-lg">{siteSay(locale, 'Estado de revisão')}</h2>
          </div>
          <p className="max-w-sm text-xs leading-relaxed text-muted">
            {siteSay(locale, 'Aqui ficam os números que as barras não desenham, com a unidade e o estado.\n            A comparação com a referência diária está nas barras acima.')}
          </p>
        </div>
        <details className="public-surface group p-4 text-sm">
          <summary className="cursor-pointer font-medium text-primary">{siteSay(locale, 'Como ler as etiquetas')}</summary>
          <p className="mt-3 max-w-2xl leading-relaxed text-muted">{siteSay(locale, 'Confirmado indica revisão pela curadoria. Importado mostra o valor recebido. Valor de trabalho identifica a versão em edição. Estimativa precisa de revisão. Sem dado significa que a quantidade está ausente; zero continua sendo zero. Em conflito significa que há valores diferentes, exibidos juntos.')}</p>
        </details>
        <Card className="public-surface">
          <CardContent className="p-0">
            <dl className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2">
              {revisionFields(page.fields).map((field) => (
                <FieldRow key={field.field} field={field} locale={locale} />
              ))}
            </dl>
          </CardContent>
        </Card>
        <p className="text-xs text-muted">{siteSay(locale, 'Nenhuma faixa descrita nesta ficha é uma dose para você.')}</p>
      </div>
    </main>
  );
}

/** Reads the published foods; the browser selects from them (039/FR-005). */
export async function NutritionFoodIndex({ selection = {} }: {
  selection?: Record<string, string>;
} = {}) {
  const [bank, notes] = await Promise.all([
    catalog.publicFoods(),
    catalog.publicDiets().then(
      (value) => ({ value, failed: false }),
      () => ({ value: [], failed: true }),
    ),
  ]);
  if (bank.length === 0) notFound();
  return (
    <AddressSelection selection={selection}>
      <FoodList selection={selection} bank={bank} notes={notes.value} notesFailed={notes.failed} />
    </AddressSelection>
  );
}

export async function foodMeta(id: string) {
  const page = await catalog.publicFoodPage(id);
  if (!page) {
    return {};
  }
  return {
    ...await pageMeta(
      page.namePt ?? page.nameEn ?? 'Alimento',
      `/alimentos/${encodeURIComponent(id)}`,
    ),
    robots: page.noindex ? { index: false } : { index: true },
  };
}
