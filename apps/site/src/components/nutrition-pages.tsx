import { notFound } from 'next/navigation';
import {
  Apple, ArrowLeft,
} from 'lucide-react';
import {
  Badge, Card, CardContent,
} from '@x-nurse/ui';
import type { FoodMacros, FoodPage, PublicFoodSummary } from '@x-nurse/contracts';
import Link from './page-link';
import { catalog } from '../lib/catalog';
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
import { DietMark, GlycemicValue, NamesakeNotice } from './food-marks';
import { MacroBars } from './guides/macro-facts';
import { FoodReadingStrip, NutrientCompare } from './guides/nutrient-compare';
import { PropStage } from './guides/prop-stage';
import { PublicLearningArt } from './UI/public-learning-art';

type LabeledValue = FoodPage['fields'][number]['values'][number];

const quantity = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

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

function FieldRow({ field }: { field: FoodPage['fields'][number] }) {
  const suffix = unitSuffix(field.field);
  return (
    <div className="bg-card p-3" data-testid={`food-field-${field.field}`}>
      <dt className="flex items-center gap-2 text-xs text-subtle">
        {nutrientNames[field.field] ?? field.field}
        {field.gap ? <Badge variant="outline">sem dado</Badge> : null}
        {field.conflict ? <Badge variant="warning">em conflito</Badge> : null}
      </dt>
      <dd className="mt-1 space-y-1 text-sm font-medium">
        {field.values.length === 0 ? <p>—</p> : null}
        {field.values.map((value, at) => (
          <p key={`${value.kind}-${at}`} className="flex flex-wrap items-center gap-2">
            <span className="font-mono tabular-nums">
              {typeof value.value === 'number' ? `${quantity.format(value.value)}${suffix}` : value.value}
            </span>
            <Badge variant={value.kind === 'default' ? 'secondary' : 'outline'}>
              {labelText[value.kind]}
            </Badge>
          </p>
        ))}
      </dd>
    </div>
  );
}

const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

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
  const page = await catalog.publicFoodPage(id);
  if (!page) {
    notFound();
  }
  const title = page.namePt ?? page.nameEn ?? 'Alimento';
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
    diets: listed?.diets ?? [],
  };
  const rank = subject === null ? null : bestRank(subject, bank);
  const place = rank === null ? null : {
    category: page.category,
    line: `${rank.place}º de ${rank.of} em ${macroNames[rank.macro].toLocaleLowerCase('pt-BR')}`,
  };
  return (
    <main className="mx-auto w-full px-4 py-5 lg:px-8" data-design="public-nutrition" data-food-sheet="">
      <nav aria-label="Trilha" className="mb-4 text-sm text-muted">
        <Link href="/alimentos" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />Alimentos
        </Link>
      </nav>
      <SheetHero
        kind="food"
        stretch
        fit
        scene={macros ? (
          <SheetFrame kind="food" label="Prato com 100 g">
            <div className="relative h-48 min-h-48 lg:h-full lg:min-h-0">
              <PropStage
                prop={plateProp(macros, domainGuides.food.color, plateFull(macros, 20))}
                label={`Prato com 100 g de ${title} em 3D`}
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
          />
        )}
      >
        <p className="public-kicker" data-testid="guide-kicker">Guia de alimentos</p>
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
        {(page.duplicateName ?? listed?.duplicateName) ? <NamesakeNotice /> : null}
        <GlycemicValue food={page} />
        {listed && listed.diets.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Dietas com este alimento">
            {listed.diets.map((diet) => (
              <li key={diet}>
                <DietMark slug={diet} />
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-2">
          {page.nameGaps.map((gap) => (
            <Badge key={gap} variant="warning">nome {gap} em falta</Badge>
          ))}
        </div>
        {macros ? (
          <>
            <p className="mt-4 leading-none">
              <span className="public-display text-5xl text-[var(--domain)]" data-macro="calories">{decimal.format(macros.calories)}</span>
              <span className="ml-2 text-muted">kcal em 100 g</span>
            </p>
            <MacroBars macros={macros} shares={energyShares(macros)} />
          </>
        ) : null}
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">Composição descrita por 100 g. O registro não define uma porção para você.</p>
      </SheetHero>
      <div className="mt-8 space-y-8">
        <NutrientCompare fields={page.fields} />
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="public-kicker">Revisão</p>
            <h2 className="mt-2 text-lg">Estado de revisão</h2>
          </div>
          <p className="max-w-sm text-xs leading-relaxed text-muted">
            Aqui ficam os números que as barras não desenham, com a unidade e o estado.
            A comparação com a referência diária está nas barras acima.
          </p>
        </div>
        <details className="public-surface group p-4 text-sm">
          <summary className="cursor-pointer font-medium text-primary">Como ler as etiquetas</summary>
          <p className="mt-3 max-w-2xl leading-relaxed text-muted">Confirmado indica revisão pela curadoria. Importado mostra o valor recebido. Valor de trabalho identifica a versão em edição. Estimativa precisa de revisão. Sem dado significa que a quantidade está ausente; zero continua sendo zero. Em conflito significa que há valores diferentes, exibidos juntos.</p>
        </details>
        <Card className="public-surface">
          <CardContent className="p-0">
            <dl className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2">
              {revisionFields(page.fields).map((field) => (
                <FieldRow key={field.field} field={field} />
              ))}
            </dl>
          </CardContent>
        </Card>
        <p className="text-xs text-muted">Nenhuma faixa descrita nesta ficha é uma dose para você.</p>
      </div>
    </main>
  );
}

/** Reads the published foods; the browser selects from them (039/FR-005). */
export async function NutritionFoodIndex() {
  const bank = await catalog.publicFoods();
  if (bank.length === 0) notFound();
  return <FoodList bank={bank} />;
}

export async function foodMeta(id: string) {
  const page = await catalog.publicFoodPage(id);
  if (!page) {
    return {};
  }
  return {
    title: page.namePt ?? page.nameEn ?? 'Alimento',
    robots: page.noindex ? { index: false } : { index: true },
  };
}
