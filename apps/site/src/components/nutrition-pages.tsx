import type { CSSProperties } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Apple, ArrowLeft, ArrowUpRight, Search,
} from 'lucide-react';
import {
  Badge, Card, CardContent, EmptyState, buttonVariants,
} from '@x-nurse/ui';
import type { FoodMacros, FoodPage, PublicFoodSummary } from '@x-nurse/contracts';
import { PropArt } from '@x-nurse/ui/scenes';
import type { Locale } from '@x-nurse/i18n';
import { isDrink, plateShapeOf, vesselOf } from '@x-nurse/ui/plate';
import { siteLower, siteNumber, siteSay } from '../lib/site-say';
import { catalog } from '../lib/catalog';
import { requestLocale } from '../lib/site-request-locale';
import SiteLocale from '../lib/site-locale';
import { pageMeta } from '../lib/seo';
import { initialOf } from '../lib/catalog-query';
import {
  activeFoodFilters, clearFoodFilters, dietLabel, foodDiets, foodHref, foodNameGap, foodOptions,
  foodOtherName, foodTitle, narrowFoods, readFoodQuery,
  type FoodParams,
  chosenFood, moreHref, shownFoods,
} from '../lib/food-list';
import {
  dailyReference, detailNames, micronutrientsOf, nutrientNames, unitSuffix,
} from '../lib/daily-reference';
import { domainGuides } from '../lib/domain-guides';
import {
  bestRank, energyShares, macroNames, proteinPer100Kcal, foodMeasure,
  type FoodRank,
} from '../lib/food-reading';
import {
  labelled, macroTotal, plateFoods, plateProp,
} from '../lib/food-scenes';
import {
  OpeningFrame, SheetFrame, SheetHero,
} from './guides/guide-frame';
import { MacroBars } from './guides/macro-bars';
import { FoodReadingStrip, NutrientCompare } from './guides/nutrient-compare';
import { PropStage } from './guides/prop-stage';
import { ActiveFoodFilters, FoodListBar } from './guides/food-list-bar';
import { foodSuggestions } from '../lib/food-suggestions';
import { fold } from '../lib/search';
import { FoodBoard } from './guides/food-board';
import { FoodControls } from './guides/food-controls';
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

/**
 * The diets a food fits (023/FR-004). A food without a review says so: it is never read as a fit.
 * `first` is the diet the list is narrowed to, so the card shows why it is there.
 */
function DietMarks({
  diets, first = '', limit = Infinity, locale,
}: {
  diets: readonly string[] | null; first?: string; limit?: number; locale: Locale;
}) {
  if (diets === null || diets.length === 0) {
    return (
      <p className="mt-3 text-xs text-muted" data-testid="food-diets-none">
        {diets === null ? siteSay(locale, 'Sem classificação de dieta') : `${siteSay(locale, 'Não marcado em nenhuma das')} ${Object.keys(foodDiets).length} ${siteSay(locale, 'dietas')}`}
      </p>
    );
  }
  const ordered = [...diets].sort((left, right) => (
    Number(right === first) - Number(left === first)
    || dietLabel(left).localeCompare(dietLabel(right), 'pt-BR')
  ));
  const marks = (slugs: string[]) => slugs.map((diet) => (
    <li key={diet}><DietMark slug={diet} locale={locale} /></li>
  ));
  return (
    <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={siteSay(locale, 'Cabe nas dietas')}>
      {marks(ordered.slice(0, limit))}
      {ordered.length > limit ? (
        <li className="relative z-10">
          <details>
            <summary className="cursor-pointer py-0.5 text-xs font-semibold text-primary">{siteSay(locale, 'Mais')} {ordered.length - limit}</summary>
            <ul className="mt-1 flex flex-wrap gap-1.5">{marks(ordered.slice(limit))}</ul>
          </details>
        </li>
      ) : null}
    </ul>
  );
}

const portionNote = 'Dieta pelo tipo de alimento. A porção também conta.';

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
    diets: listed?.diets ?? null,
  };
  const rank = subject === null ? null : bestRank(subject, bank);
  const place = rank === null ? null : {
    category: page.category,
    line: `${rank.place}${siteSay(locale, 'º de')} ${rank.of} ${siteSay(locale, 'em')} ${siteLower(locale, siteSay(locale, macroNames[rank.macro]))}`,
  };
  const drawn = vesselOf(title) ?? plateShapeOf(title, page.category);
  const holder = isDrink(drawn) ? 'Copo' : 'Prato';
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
          <SheetFrame kind="food" label={`${siteSay(locale, holder)} ${siteSay(locale, 'com 100 g')}`}>
            <div className="relative h-48 min-h-48 lg:h-full lg:min-h-0">
              <PropStage
                prop={labelled(
                  plateProp(macros, domainGuides.food.color, macroTotal(macros), drawn),
                  macros,
                )}
                label={`${siteSay(locale, holder)} ${siteSay(locale, 'com 100 g de')} ${title} ${siteSay(locale, 'em 3D')}`}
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
        <div className="flex flex-wrap items-center gap-3">
          <p className="public-kicker" data-testid="guide-kicker">{siteSay(locale, 'Guia de alimentos')}</p>
          <Badge variant="outline"><Apple className="size-3.5" aria-hidden /> {page.category}</Badge>
        </div>
        <h1 className="public-display mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
        <div className="mt-1 flex flex-wrap gap-x-3 text-sm text-muted">
          {page.namePt !== null && page.nameEn !== null ? <p>{page.nameEn}</p> : null}
          {page.scientificName ? <p className="italic">{page.scientificName}</p> : null}
        </div>
        {page.ingredientScientificNames.length > 0 ? (
          <ul className="mt-1 text-sm italic text-muted" data-testid="food-ingredient-names">
            {page.ingredientScientificNames.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        ) : null}
        {(page.duplicateName ?? listed?.duplicateName) ? <NamesakeNotice locale={locale} /> : null}
        <GlycemicValue food={page} locale={locale} />
        <DietMarks diets={page.diets} locale={locale} />
        {page.diets?.length ? (
          <p className="mt-1.5 text-xs text-muted">{siteSay(locale, portionNote)}</p>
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
      <div className="mt-8 space-y-8" style={{ '--domain': domainGuides.food.color } as CSSProperties}>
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
  food, rank, diet, locale,
}: { food: PublicFoodSummary; rank: FoodRank | null; diet: string; locale: Locale }) {
  const title = foodTitle(food);
  const other = foodOtherName(food);
  const gap = foodNameGap(food);
  return (
    <article data-design="food-card" className="public-surface-hover group relative flex flex-col rounded-2xl border border-border bg-card p-5 transition-colors hover:bg-elevated/40">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted">{food.category}</p>
          <h3 className="public-display mt-1 text-lg font-semibold tracking-tight group-hover:text-primary">
            <Link href={SiteLocale.publicPath(locale, `/alimentos/${encodeURIComponent(food.id)}`)} className="after:absolute after:inset-0 after:rounded-2xl">{title}</Link>
          </h3>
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
      <DietMarks diets={food.diets} first={diet} limit={3} locale={locale} />
      {gap ? <Badge variant="warning" className="mt-3 w-fit">{siteSay(locale, 'nome em')} {gap} {siteSay(locale, 'em falta')}</Badge> : null}
    </article>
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

/** The public food bank: the opening narrows and ranks it, and each card opens a food. */
export async function NutritionFoodList({ params }: { params: FoodParams }) {
  const locale = await requestLocale();
  const query = readFoodQuery(params);
  const bank = await catalog.publicFoods();
  let notes: Awaited<ReturnType<typeof catalog.publicDiets>> = [];
  let notesFailed = false;
  try {
    notes = await catalog.publicDiets();
  } catch {
    notesFailed = true;
  }
  if (bank.length === 0) notFound();
  const matched = query.q ? await catalog.publicFoods(query.q) : bank;
  const list = narrowFoods(matched, query);
  const { groups, diets, glycemic } = foodOptions(bank, matched, query);
  const filters = activeFoodFilters(query).map((filter) => ({
    ...filter,
    href: SiteLocale.publicHref(locale, filter.href),
  }));
  const clear = clearFoodFilters(query);
  const noun = list.length === 1 ? 'alimento' : 'alimentos';
  const served = plateFoods(list, locale);
  const onPlate = chosenFood(params);
  const wanted = bank.find(({ id }) => id === onPlate)
    ?? list.find((food) => fold(foodTitle(food)) === fold(query.q));
  const searched = wanted ? plateFoods([wanted], locale)[0] ?? null : null;
  // Only the food the page opens with. The browser asks for each other one when it is chosen.
  const opened = searched ?? served[0];
  const page = opened ? await catalog.publicFoodPage(opened.id).catch(() => null) : null;
  const shown = list.slice(0, shownFoods(params));
  const publicClear = (() => {
    const [path, search] = clear.split('?');
    const prefixed = SiteLocale.publicPath(locale, path ?? '/alimentos');
    return search ? `${prefixed}?${search}` : prefixed;
  })();
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 lg:px-8" data-design="public-nutrition">
      <p className="sr-only" data-testid="guide-kicker">{siteSay(locale, 'Guia de alimentos')}</p>
      <OpeningFrame kind="food" title={siteSay(locale, noun)} total={list.length} about={siteSay(locale, 'Filtre, ordene e escolha um alimento para ver tudo o que há em 100 g dele.')} guide={bank.some(({ macros }) => macros)} overlap={false} locale={locale}>
        <FoodControls
          query={query}
          foods={foodSuggestions(bank)}
          groups={groups}
          diets={diets}
          notes={notes}
          notesFailed={notesFailed}
        />
        <ActiveFoodFilters filters={filters} clear={publicClear} />
        <FoodBoard
          foods={served}
          measure={foodMeasure(query.ordem)}
          cut={foodHref(query, { vista: 'grade' })}
          searched={searched}
          query={query}
          micronutrients={opened && page ? { [opened.id]: micronutrientsOf(page.fields) } : {}}
          color={domainGuides.food.color}
        />
      </OpeningFrame>
      <section aria-label={siteSay(locale, 'Resultados')} className="mt-4 grid min-w-0 gap-4">
        <FoodListBar
          query={query}
          choices={[
            {
              name: 'glicemia' as const,
              label: 'Índice glicêmico',
              options: glycemic.map((option) => ({
                ...option,
                href: SiteLocale.publicHref(locale, option.href),
              })),
            },
          ].filter(({ options }) => options.length > 0)}
        />
        {query.dieta ? <p className="text-sm text-muted">{siteSay(locale, portionNote)}</p> : null}
        {list.length === 0 ? (
          <EmptyState
            icon={<Search />}
            title={siteSay(locale, 'Nada encontrado')}
            description={siteSay(locale, 'Nenhum alimento combina com todos estes filtros. Remova um deles ou limpe tudo.')}
            action={<Link href={publicClear} className={buttonVariants({ variant: 'outline' })}>{siteSay(locale, 'Limpar tudo')}</Link>}
          />
        ) : null}
        {list.length > 0 && query.vista === 'tabela' ? <FoodTable list={shown} locale={locale} /> : null}
        {list.length > 0 && query.vista === 'grade' ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map((food) => (
              <FoodCard
                key={food.id}
                food={food}
                rank={bestRank(food, list)}
                diet={query.dieta}
                locale={locale}
              />
            ))}
          </div>
        ) : null}
        {shown.length < list.length ? (
          <p className="grid justify-items-center gap-2 text-sm text-muted">
            {`${shown.length} ${siteSay(locale, 'de')} ${list.length} ${siteSay(locale, 'alimentos')}`}
            <Link href={SiteLocale.publicPath(locale, moreHref(query, shown.length).split('?')[0]!) + (moreHref(query, shown.length).includes('?') ? `?${moreHref(query, shown.length).split('?')[1]}` : '')} scroll={false} prefetch={false} className={buttonVariants({ variant: 'outline' })}>{siteSay(locale, 'Mostrar mais')}</Link>
          </p>
        ) : null}
      </section>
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
