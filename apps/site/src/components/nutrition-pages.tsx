import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Apple, ArrowDownAZ, ArrowLeft, ArrowUpRight, LayoutGrid, Search, Table2,
} from 'lucide-react';
import {
  Badge, Card, CardContent, EmptyState, buttonVariants, cn,
} from '@x-nurse/ui';
import type { FoodMacros, FoodPage, PublicFoodSummary } from '@x-nurse/contracts';
import { PropArt } from '@x-nurse/ui/scenes';
import type { Locale } from '@x-nurse/i18n';
import { siteLower, siteNumber, siteSay } from '../lib/site-say';
import { catalog } from '../lib/catalog';
import { requestLocale } from '../lib/site-request-locale';
import SiteLocale from '../lib/site-locale';
import { pageMeta } from '../lib/seo';
import { initialOf } from '../lib/catalog-query';
import {
  dietLabel, foodHref, foodNameGap, foodOtherName, foodShortcut, foodSorts, foodTitle,
  glycemicCutoff, narrowFoods, readFoodQuery, type FoodParams, type FoodQuery, type FoodSort,
} from '../lib/food-list';
import {
  dailyReference, detailNames, nutrientNames, unitSuffix,
} from '../lib/daily-reference';
import { domainGuides } from '../lib/domain-guides';
import {
  bestRank, energyShares, macroNames, proteinPer100Kcal, rankings, type FoodRank,
} from '../lib/food-reading';
import {
  plateFoods, plateFull, plateProp,
} from '../lib/food-scenes';
import {
  OpeningFrame, SheetFrame, SheetHero,
} from './guides/guide-frame';
import { MacroBars } from './guides/macro-bars';
import { FoodReadingStrip, NutrientCompare } from './guides/nutrient-compare';
import { PropStage } from './guides/prop-stage';
import { FoodBoard } from './guides/food-board';
import { FoodChoiceControl } from './guides/food-controls';
import { FoodStrip } from './guides/food-strip';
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

function DietMark({ slug, locale }: { slug: string; locale: Locale }) {
  const label = siteSay(locale, dietLabel(slug));
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs">
      <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
        <circle cx="8" cy="8" r="6.5" className="fill-primary/15 stroke-primary/50" />
        <path d="M5 8.2c.8 1.4 2 2.1 3 2.1s2.2-.7 3-2.1" className="stroke-primary" fill="none" />
      </svg>
      {label}
    </span>
  );
}

type FoodDistinctions = Pick<PublicFoodSummary, 'glycemicIndex' | 'glycemicCommunity'>;

function GlycemicValue({ food, locale }: { food: FoodDistinctions; locale: Locale }) {
  if (food.glycemicIndex === null) return null;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm" data-testid="food-glycemic">
      <span>{siteSay(locale, 'Índice glicêmico')} {food.glycemicIndex}</span>
      {food.glycemicCommunity ? <Badge variant="outline">{siteSay(locale, 'Comunidade')}</Badge> : null}
    </p>
  );
}

function NamesakeNotice({ locale }: { locale: Locale }) {
  return (
    <p className="mt-2 border-l-2 border-primary pl-2 text-sm font-medium">
      {siteSay(locale, 'Mesmo nome, composição diferente')}
    </p>
  );
}

/** The public food page, read from the API on every request (008/FR-014). */
export async function NutritionFoodPage({ id }: { id: string }) {
  const locale = await requestLocale();

  const page = await catalog.publicFoodPage(id);
  if (!page) {
    notFound();
  }
  const title = page.namePt ?? page.nameEn ?? siteSay(locale, 'Alimento');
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
    diets: listed?.diets ?? [],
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
        <Badge variant="outline" className="mt-3"><Apple className="size-3.5" aria-hidden /> {page.category}</Badge>
        <h1 className="public-display mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
        {page.namePt !== null && page.nameEn !== null ? (
          <p className="mt-1 text-sm text-muted">{page.nameEn}</p>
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
        {listed && listed.diets.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={siteSay(locale, 'Dietas com este alimento')}>
            {listed.diets.map((diet) => (
              <li key={diet}>
                <DietMark slug={diet} locale={locale} />
              </li>
            ))}
          </ul>
        ) : null}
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

const chip = (active: boolean) => cn(
  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors',
  active ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted hover:bg-elevated',
);

const aside = 'public-surface h-fit min-w-0 space-y-6 p-4';

const tableMacros = [['calories', 'kcal'], ['protein', 'Proteína (g)'], ['carbohydrate', 'Carboidrato (g)'], ['fat', 'Gordura (g)']] as const;

const letterId = (letter: string) => `letra-${letter === '#' ? 'num' : letter}`;

/** What the four published values say about a food: each line is computed from them. */
function FoodReading({ food, rank, locale }: {
  food: PublicFoodSummary; rank: FoodRank | null; locale: Locale;
}) {
  if (!food.macros) return null;
  const shares = energyShares(food.macros);
  const density = proteinPer100Kcal(food.macros);
  return (
    <>
      <MacroBars macros={food.macros} shares={shares} locale={locale} />
      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
        {density === null ? null : (
          <div>
            <dt className="text-xs text-muted">{siteSay(locale, 'Proteína em 100 kcal')}</dt>
            <dd className="font-semibold" data-testid="food-density">{siteNumber(locale, density, 1)} g</dd>
          </div>
        )}
        {rank ? (
          <div>
            <dt className="text-xs text-muted">{siteSay(locale, 'Em')} {siteLower(locale, food.category)}</dt>
            <dd className="font-semibold" data-testid="food-rank">{rank.place}{siteSay(locale, 'º de')} {rank.of} {siteSay(locale, 'em')} {siteLower(locale, siteSay(locale, macroNames[rank.macro]))}</dd>
          </div>
        ) : null}
      </dl>
    </>
  );
}

function FoodCard({
  food, rank, locale,
}: { food: PublicFoodSummary; rank: FoodRank | null; locale: Locale }) {
  const title = foodTitle(food);
  const other = foodOtherName(food);
  const gap = foodNameGap(food);
  return (
    <Link
      href={SiteLocale.publicPath(locale, `/alimentos/${encodeURIComponent(food.id)}`)}
      data-design="food-card"
      className="public-surface-hover group flex flex-col rounded-2xl border border-border bg-card p-5 transition-colors hover:bg-elevated/40"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted">{food.category}</p>
          <h3 className="public-display mt-1 text-lg font-semibold tracking-tight group-hover:text-primary">{title}</h3>
          {food.duplicateName ? <NamesakeNotice locale={locale} /> : null}
          {other ? <p className="mt-1 text-sm text-muted">{other}</p> : null}
          {food.scientificName ? <p className="mt-1 text-sm italic text-muted">{food.scientificName}</p> : null}
        </div>
        <ArrowUpRight className="size-4 shrink-0 text-muted group-hover:text-primary" aria-hidden />
      </div>
      {food.macros ? (
        <div className="mt-2 flex items-end justify-between gap-4">
          <p className="leading-none">
            <span className="public-display text-4xl" data-macro="calories">{siteNumber(locale, food.macros.calories, 1)}</span>
            <span className="ml-1.5 text-sm text-muted">{siteSay(locale, 'kcal em 100 g')}</span>
          </p>
          <PropArt prop={plateProp(food.macros, domainGuides.food.color)} className="-mt-4 h-20 shrink-0" />
        </div>
      ) : null}
      <FoodReading food={food} rank={rank} locale={locale} />
      <GlycemicValue food={food} locale={locale} />
      {food.diets.length === 0 ? null : (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={siteSay(locale, 'Dietas com este alimento')}>
          {food.diets.slice(0, 3).map((diet) => (
            <li key={diet}>
              <DietMark slug={diet} locale={locale} />
            </li>
          ))}
          {food.diets.length > 3 ? (
            <li>
              <details>
                <summary className="cursor-pointer text-xs text-primary">{siteSay(locale, 'Ver dietas')}</summary>
                <ul className="mt-1 flex flex-wrap gap-1.5">
                  {food.diets.slice(3).map((diet) => (
                    <li key={diet}>
                      <DietMark slug={diet} locale={locale} />
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ) : null}
        </ul>
      )}
      {gap ? <Badge variant="warning" className="mt-3 w-fit">{siteSay(locale, 'nome em')} {gap} {siteSay(locale, 'em falta')}</Badge> : null}
    </Link>
  );
}

function FoodTable({ list, locale }: { list: PublicFoodSummary[]; locale: Locale }) {
  const firstOf = new Map<string, string>();
  list.forEach((food) => {
    const letter = initialOf(foodTitle(food));
    if (!firstOf.has(letter)) firstOf.set(letter, food.id);
  });
  return (
    <div>
      {firstOf.size > 1 ? (
        <nav aria-label={siteSay(locale, 'Índice de A a Z')} className="mb-3 flex flex-wrap gap-1">
          {[...firstOf.keys()].map((letter) => (
            <a key={letter} href={`#${letterId(letter)}`} className="grid size-8 place-items-center rounded-md border border-border font-mono text-xs text-muted hover:bg-elevated hover:text-foreground">{letter}</a>
          ))}
        </nav>
      ) : null}
      <div className="min-w-0 rounded-2xl border border-border">
        <table className="w-full table-fixed text-left text-sm [overflow-wrap:anywhere] max-xl:block">
          <caption className="sr-only">{siteSay(locale, 'Alimentos publicados neste recorte, com valores para 100 g')}</caption>
          <thead className="bg-surface text-xs uppercase tracking-wider text-muted max-xl:sr-only">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">{siteSay(locale, 'Nome')}</th>
              <th scope="col" className="px-4 py-3 font-medium">{siteSay(locale, 'Outro nome')}</th>
              <th scope="col" className="px-4 py-3 font-medium">{siteSay(locale, 'Categoria')}</th>
              {tableMacros.map(([key, label]) => <th key={key} scope="col" className="px-4 py-3 text-right font-medium">{siteSay(locale, label)}</th>)}
            </tr>
          </thead>
          <tbody className="max-xl:block">
            {list.map((food) => {
              const letter = initialOf(foodTitle(food));
              const anchor = firstOf.get(letter) === food.id ? letterId(letter) : undefined;
              const gap = foodNameGap(food);
              return (
                <tr key={food.id} id={anchor} className="scroll-mt-32 border-t border-border hover:bg-elevated/40 max-xl:grid max-xl:grid-cols-2">
                  <th scope="row" className="px-4 py-3 font-medium max-xl:col-span-2">
                    <Link href={SiteLocale.publicPath(locale, `/alimentos/${encodeURIComponent(food.id)}`)} className="hover:text-primary">{foodTitle(food)}</Link>
                    {food.duplicateName ? <NamesakeNotice locale={locale} /> : null}
                    <GlycemicValue food={food} locale={locale} />
                    {gap ? <span className="mt-1 block text-xs font-normal text-muted">{siteSay(locale, 'nome em')} {gap} {siteSay(locale, 'em falta')}</span> : null}
                  </th>
                  <td className="px-4 py-3 text-muted">
                    <span aria-hidden className="block text-xs xl:hidden">{siteSay(locale, 'Outro nome')}</span>
                    {foodOtherName(food) ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-muted">
                    <span aria-hidden className="block text-xs xl:hidden">{siteSay(locale, 'Categoria')}</span>
                    {food.category}
                  </td>
                  {tableMacros.map(([key, label]) => (
                    <td key={key} className="px-4 py-3 font-mono xl:text-right">
                      <span aria-hidden className="block font-sans text-xs text-muted xl:hidden">{siteSay(locale, label)}</span>
                      {food.macros ? siteNumber(locale, food.macros[key], 1) : '—'}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The public food bank. Each card opens the guide of that food. */
export async function NutritionFoodList({ params }: { params: FoodParams }) {
  const locale = await requestLocale();
  const query = readFoodQuery(params);
  const bank = await catalog.publicFoods();
  if (bank.length === 0) notFound();
  const matched = query.q ? await catalog.publicFoods(query.q) : bank;
  const list = narrowFoods(matched, query);
  const counts = new Map<string, number>();
  bank.forEach((food) => counts.set(food.category, (counts.get(food.category) ?? 0) + 1));
  const categories = [...counts.entries()].sort((left, right) => left[0].localeCompare(right[0], 'pt'));
  const dietCounts = new Map<string, number>();
  bank.forEach((food) => food.diets.forEach((diet) => {
    dietCounts.set(diet, (dietCounts.get(diet) ?? 0) + 1);
  }));
  const diets = [...dietCounts.entries()].sort((left, right) => left[0].localeCompare(right[0], 'pt'));
  const glycemicReady = glycemicCutoff !== null && bank.some((food) => food.glycemicIndex !== null);
  const to = (change: Partial<FoodQuery>) => {
    const href = foodHref(query, change);
    const [path, search] = href.split('?');
    const prefixed = SiteLocale.publicPath(locale, path ?? '/alimentos');
    return search ? `${prefixed}?${search}` : prefixed;
  };
  const filtered = Boolean(query.q || query.categoria || query.dieta || query.glicemia);
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 lg:px-8" data-design="public-nutrition">
      <p className="sr-only" data-testid="guide-kicker">{siteSay(locale, 'Guia de alimentos')}</p>
      <OpeningFrame kind="food" title="alimentos" total={list.length} guide={bank.some(({ macros }) => macros)} overlap={false}>
        <FoodBoard
          key={`${query.q}|${query.categoria}|${query.dieta}|${query.glicemia}`}
          rankings={rankings(plateFoods(list, locale))}
          color={domainGuides.food.color}
          compact
        />
        <FoodStrip
          key={`strip|${query.q}|${query.categoria}|${query.dieta}|${query.glicemia}`}
          items={list.map((food) => ({
            id: food.id,
            label: foodShortcut(food, locale),
            href: SiteLocale.publicPath(locale, `/alimentos/${encodeURIComponent(food.id)}`),
          }))}
        />
        <div className="grid gap-4 px-4 pb-4 sm:grid-cols-2 sm:px-8">
          <FoodChoiceControl
            label={siteSay(locale, 'Grupo')}
            chosen={query.categoria}
            choices={[
              { id: '', label: siteSay(locale, 'Todos'), href: to({ categoria: '' }) },
              ...categories.map(([name, count]) => ({
                id: name, label: name, href: to({ categoria: name }), count,
              })),
            ]}
          />
          <FoodChoiceControl
            label={siteSay(locale, 'Dieta')}
            chosen={query.dieta}
            choices={[
              { id: '', label: siteSay(locale, 'Todas'), href: to({ dieta: '' }) },
              ...diets.map(([name, count]) => ({
                id: name, label: siteSay(locale, dietLabel(name)), href: to({ dieta: name }), count,
              })),
            ]}
          />
        </div>
      </OpeningFrame>
      <div className="mt-8 grid gap-8">
        <aside aria-label={siteSay(locale, 'Filtros')} className={aside}>
          <form role="search" action={SiteLocale.publicPath(locale, '/alimentos')} className="relative">
            {query.categoria ? <input type="hidden" name="categoria" value={query.categoria} /> : null}
            {query.dieta ? <input type="hidden" name="dieta" value={query.dieta} /> : null}
            {query.glicemia ? <input type="hidden" name="glicemia" value={query.glicemia} /> : null}
            {query.ordem !== 'nome' ? <input type="hidden" name="ordem" value={query.ordem} /> : null}
            {query.vista !== 'grade' ? <input type="hidden" name="vista" value={query.vista} /> : null}
            <label htmlFor="alimento-q" className="sr-only">{siteSay(locale, 'Buscar pelo nome')}</label>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input id="alimento-q" name="q" defaultValue={query.q} placeholder={siteSay(locale, 'Nome ou apelido')} className="h-10 w-full rounded-lg border border-input bg-surface pl-9 pr-3 text-sm placeholder:text-muted" />
          </form>
          {glycemicReady ? (
            <nav aria-label={siteSay(locale, 'Índice glicêmico')} className="flex flex-wrap gap-1.5">
              <Link href={to({ glicemia: '' })} className={chip(!query.glicemia)}>{siteSay(locale, 'Todos')}</Link>
              <Link href={to({ glicemia: 'baixo' })} className={chip(query.glicemia === 'baixo')}>{siteSay(locale, 'Baixo índice glicêmico')}</Link>
              <Link href={to({ glicemia: 'alto' })} className={chip(query.glicemia === 'alto')}>{siteSay(locale, 'Alto índice glicêmico')}</Link>
            </nav>
          ) : null}
          {filtered ? <Link href={to({
            q: '', categoria: '', dieta: '', glicemia: '',
          })} className="block text-xs text-primary hover:underline">{siteSay(locale, 'Limpar todos os filtros')}</Link> : null}
        </aside>
        <section aria-label={siteSay(locale, 'Resultados')} className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">{list.length} {list.length === 1 ? 'item' : 'itens'}</p>
            <div className="flex flex-wrap items-center gap-3">
              <nav aria-label={siteSay(locale, 'Ordenar por')} className="flex flex-wrap items-center gap-1.5">
                <ArrowDownAZ className="size-4 text-muted" aria-hidden />
                {(Object.keys(foodSorts) as FoodSort[]).map((key) => (
                  <Link key={key} href={to({ ordem: key })} className={chip(query.ordem === key)} aria-current={query.ordem === key ? 'true' : undefined}>{foodSorts[key]}</Link>
                ))}
              </nav>
              <nav aria-label={siteSay(locale, 'Modo de exibição')} className="flex gap-1">
                <Link href={to({ vista: 'grade' })} className={chip(query.vista === 'grade')} aria-current={query.vista === 'grade' ? 'true' : undefined}><LayoutGrid className="size-3.5" aria-hidden />{siteSay(locale, 'Grade')}</Link>
                <Link href={to({ vista: 'tabela' })} className={chip(query.vista === 'tabela')} aria-current={query.vista === 'tabela' ? 'true' : undefined}><Table2 className="size-3.5" aria-hidden />{siteSay(locale, 'Tabela')}</Link>
              </nav>
            </div>
          </div>
          {list.length === 0 ? (
            <EmptyState
              icon={<Search />}
              title={siteSay(locale, 'Nada encontrado')}
              description={siteSay(locale, 'Nenhum alimento combina com essa busca nesta categoria.')}
              action={<Link href={to({ q: '', categoria: '' })} className={buttonVariants({ variant: 'outline' })}>{siteSay(locale, 'Limpar filtros')}</Link>}
            />
          ) : null}
          {list.length > 0 && query.vista === 'tabela' ? <FoodTable list={list} locale={locale} /> : null}
          {list.length > 0 && query.vista === 'grade' ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((food) => (
                <FoodCard key={food.id} food={food} rank={bestRank(food, list)} locale={locale} />
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </main>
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
