import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Apple, ArrowLeft } from 'lucide-react';
import {
  Badge, Card, CardContent, Disclaimer,
} from '@x-nurse/ui';
import type { FoodPage } from '@x-nurse/contracts';
import { catalog } from '../lib/catalog';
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
  const massField = ['protein', 'carbohydrate', 'fat', 'collagen'].includes(field.field);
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
          <div key={`${value.kind}-${at}`}>
            <p className="flex flex-wrap items-center gap-2">
              <span className={massField ? 'font-mono text-xl tabular-nums' : ''}>{value.value}{massField ? ' g' : ''}{field.field === 'calories' ? ' kcal' : ''}</span>
              <Badge variant={value.kind === 'default' ? 'secondary' : 'outline'}>
                {labelText[value.kind]}
              </Badge>
            </p>
            {massField && typeof value.value === 'number' && value.value >= 0 ? (
              <div aria-hidden className="mt-3 h-2 overflow-hidden rounded-full bg-elevated">
                <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, value.value)}%` }} />
              </div>
            ) : null}
          </div>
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
    <main className="mx-auto w-full max-w-5xl px-4 py-8 lg:px-8" data-design="public-nutrition">
      <nav aria-label="Trilha" className="mb-6 text-sm text-muted">
        <Link href="/" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />Início
        </Link>
      </nav>
      <header className="public-hero grid items-center gap-6 border-b border-border p-6 pb-8 sm:grid-cols-[1fr_220px] sm:p-8">
        <div className="min-w-0">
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
        <p className="mt-5 max-w-xl text-sm leading-relaxed text-muted">Veja a quantidade de cada nutriente em 100 g. As etiquetas mostram o estado de revisão de cada valor.</p>
        </div>
        <div className="mx-auto w-48 sm:w-full"><PublicLearningArt kind="nutrition" /></div>
      </header>
      <div className="mt-8 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="public-kicker">Composição</p><h2 className="mt-2 text-xl">Valores para 100 g</h2></div>
          <p className="max-w-sm text-xs leading-relaxed text-muted">As barras representam gramas em 100 g; valores acima de 100 g ocupam a barra inteira. O número continua visível.</p>
        </div>
        <details className="public-surface group p-4 text-sm">
          <summary className="cursor-pointer font-medium text-primary">Como ler as etiquetas</summary>
          <p className="mt-3 max-w-2xl leading-relaxed text-muted">Confirmado indica revisão pela curadoria. Importado mostra o valor recebido. Valor de trabalho identifica a versão em edição. Estimativa precisa de revisão. Sem dado significa que a quantidade está ausente; zero continua sendo zero. Em conflito significa que há valores diferentes, exibidos juntos.</p>
        </details>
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
