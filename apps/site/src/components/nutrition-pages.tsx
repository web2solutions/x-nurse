import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Apple, ArrowLeft } from 'lucide-react';
import { Badge, Card, CardContent, Disclaimer } from '@x-nurse/ui';
import type { FoodPage } from '@x-nurse/contracts';
import { catalog } from '../lib/catalog';

type LabeledValue = FoodPage['fields'][number]['values'][number];

/** The Portuguese label of each provenance kind (003/FR-031 mirrored on 008/FR-014). */
const labelText: Record<LabeledValue['kind'], string> = {
  working: 'valor de trabalho',
  snapshot: 'importado',
  estimate: 'estimativa',
  confirmed: 'confirmado',
  default: 'padrão',
};

/** Portuguese names of the nutrient fields shown on the public page. */
const fieldText: Record<string, string> = {
  calories: 'Calorias',
  protein: 'Proteína',
  carbohydrate: 'Carboidrato',
  fat: 'Gordura',
  collagen: 'Colágeno',
  servingUnit: 'Unidade da porção',
  servingSizeGrams: 'Gramas da porção',
  vitaminA: 'Vitamina A',
  vitaminC: 'Vitamina C',
  vitaminE: 'Vitamina E',
  vitaminK: 'Vitamina K',
  vitaminD: 'Vitamina D',
  iron: 'Ferro',
  zinc: 'Zinco',
  magnesium: 'Magnésio',
  calcium: 'Cálcio',
  potassium: 'Potássio',
  sodium: 'Sódio',
  leucine: 'Leucina',
  isoleucine: 'Isoleucina',
  valine: 'Valina',
};

function FieldRow({ field }: { field: FoodPage['fields'][number] }) {
  return (
    <div className="bg-card p-4" data-testid={`food-field-${field.field}`}>
      <dt className="flex items-center gap-2 text-xs text-subtle">
        {fieldText[field.field] ?? field.field}
        {field.gap ? <Badge variant="outline">sem dado</Badge> : null}
        {field.conflict ? <Badge variant="warning">em conflito</Badge> : null}
      </dt>
      <dd className="mt-1 space-y-1 text-sm font-medium">
        {field.values.length === 0 ? <p>—</p> : null}
        {field.values.map((value, at) => (
          <p key={`${value.kind}-${at}`} className="flex items-center gap-2">
            <span>{value.value}</span>
            <Badge variant={value.kind === 'default' ? 'secondary' : 'outline'}>
              {labelText[value.kind]}
            </Badge>
          </p>
        ))}
      </dd>
    </div>
  );
}

/** The public food page, read from the API on every request (008/FR-014). */
export async function NutritionFoodPage({ id }: { id: string }) {
  const page = await catalog.publicFoodPage(id);
  if (!page) {
    notFound();
  }
  const title = page.namePt ?? page.nameEn ?? 'Alimento';
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 lg:px-8" data-design="public-nutrition">
      <nav aria-label="Trilha" className="mb-6 text-sm text-muted">
        <Link href="/" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />Início
        </Link>
      </nav>
      <header className="public-hero border-b border-border p-6 pb-8 sm:p-8">
        <Badge variant="outline"><Apple className="size-3.5" aria-hidden /> {page.category}</Badge>
        <h1 className="public-display mt-4 text-4xl font-semibold tracking-tight">{title}</h1>
        {page.namePt !== null && page.nameEn !== null ? (
          <p className="mt-2 text-sm text-muted">{page.nameEn}</p>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          {page.nameGaps.map((gap) => (
            <Badge key={gap} variant="warning">nome {gap} em falta</Badge>
          ))}
        </div>
      </header>
      <div className="mt-8 space-y-8">
        <Card className="public-surface">
          <CardContent className="p-0">
            <dl className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2">
              {page.fields.map((field) => <FieldRow key={field.field} field={field} />)}
            </dl>
          </CardContent>
        </Card>
        <Disclaimer />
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
    title: page.namePt ?? page.nameEn ?? 'Alimento',
    robots: page.noindex ? { index: false } : { index: true },
  };
}
