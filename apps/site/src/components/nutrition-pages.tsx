import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Apple, ArrowDownAZ, ArrowLeft, ArrowUpRight, LayoutGrid, Search, SlidersHorizontal, Table2,
} from 'lucide-react';
import {
  Badge, Card, CardContent, Disclaimer, EmptyState, PageHeader, buttonVariants, cn,
} from '@x-nurse/ui';
import type { FoodPage, PublicFoodSummary } from '@x-nurse/contracts';
import { catalog } from '../lib/catalog';
import { initialOf } from '../lib/catalog-query';
import {
  foodHref, foodNameGap, foodOtherName, foodTitle, narrowFoods, readFoodQuery,
  type FoodParams, type FoodQuery,
} from '../lib/food-list';
import { CatalogMap } from './UI/catalog-map';
import { FoodCategoryPhoto } from './catalog-art';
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
  serving: 'Porção descrita',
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
        <Link href="/alimentos" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />Alimentos
        </Link>
      </nav>
      <header className="public-hero grid items-center gap-6 border-b border-border p-6 pb-8 sm:grid-cols-[1fr_220px] sm:p-8">
        <div className="min-w-0">
        <p className="public-kicker" data-testid="guide-kicker">Guia de alimentos</p>
        <Badge variant="outline" className="mt-4"><Apple className="size-3.5" aria-hidden /> {page.category}</Badge>
        <h1 className="public-display mt-4 text-4xl font-semibold tracking-tight">{title}</h1>
        {page.namePt !== null && page.nameEn !== null ? (
          <p className="mt-2 text-sm text-muted">{page.nameEn}</p>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          {page.nameGaps.map((gap) => (
            <Badge key={gap} variant="warning">nome {gap} em falta</Badge>
          ))}
        </div>
        <p className="mt-5 max-w-xl text-sm leading-relaxed text-muted">Composição descrita por 100 g. O registro não define uma porção para você. As etiquetas mostram o estado de revisão de cada valor.</p>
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

const chip = (active: boolean) => cn(
  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors',
  active ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted hover:bg-elevated',
);

const aside = 'public-surface h-fit min-w-0 space-y-6 p-4 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto';

const letterId = (letter: string) => `letra-${letter === '#' ? 'num' : letter}`;

function FoodCard({ food }: { food: PublicFoodSummary }) {
  const title = foodTitle(food);
  const other = foodOtherName(food);
  const gap = foodNameGap(food);
  return (
    <Link href={`/alimentos/${encodeURIComponent(food.id)}`} className="public-surface-hover group flex flex-col rounded-2xl border border-border bg-card p-5 transition-colors hover:bg-elevated/40">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted">{food.category}</p>
          <h3 className="public-display mt-1 text-lg font-semibold tracking-tight group-hover:text-primary">{title}</h3>
          {other ? <p className="mt-1 text-sm text-muted">{other}</p> : null}
        </div>
        <ArrowUpRight className="size-4 shrink-0 text-muted group-hover:text-primary" aria-hidden />
      </div>
      {gap ? <Badge variant="warning" className="mt-3 w-fit">nome em {gap} em falta</Badge> : null}
    </Link>
  );
}

function FoodTable({ list }: { list: PublicFoodSummary[] }) {
  const firstOf = new Map<string, string>();
  list.forEach((food) => {
    const letter = initialOf(foodTitle(food));
    if (!firstOf.has(letter)) firstOf.set(letter, food.id);
  });
  return (
    <div>
      {firstOf.size > 1 ? (
        <nav aria-label="Índice de A a Z" className="mb-3 flex flex-wrap gap-1">
          {[...firstOf.keys()].map((letter) => (
            <a key={letter} href={`#${letterId(letter)}`} className="grid size-8 place-items-center rounded-md border border-border font-mono text-xs text-muted hover:bg-elevated hover:text-foreground">{letter}</a>
          ))}
        </nav>
      ) : null}
      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full min-w-[640px] text-left text-sm">
          <caption className="sr-only">Alimentos publicados neste recorte</caption>
          <thead className="bg-surface text-xs uppercase tracking-wider text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Nome</th>
              <th scope="col" className="px-4 py-3 font-medium">Outro nome</th>
              <th scope="col" className="px-4 py-3 font-medium">Categoria</th>
            </tr>
          </thead>
          <tbody>
            {list.map((food) => {
              const letter = initialOf(foodTitle(food));
              const anchor = firstOf.get(letter) === food.id ? letterId(letter) : undefined;
              const gap = foodNameGap(food);
              return (
                <tr key={food.id} id={anchor} className="scroll-mt-32 border-t border-border hover:bg-elevated/40">
                  <th scope="row" className="px-4 py-3 font-medium">
                    <Link href={`/alimentos/${encodeURIComponent(food.id)}`} className="hover:text-primary">{foodTitle(food)}</Link>
                    {gap ? <span className="mt-1 block text-xs font-normal text-muted">nome em {gap} em falta</span> : null}
                  </th>
                  <td className="px-4 py-3 text-muted">{foodOtherName(food) ?? '—'}</td>
                  <td className="px-4 py-3 text-muted">{food.category}</td>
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
  const query = readFoodQuery(params);
  const bank = await catalog.publicFoods();
  if (bank.length === 0) notFound();
  const matched = query.q ? await catalog.publicFoods(query.q) : bank;
  const list = narrowFoods(matched, query);
  const counts = new Map<string, number>();
  bank.forEach((food) => counts.set(food.category, (counts.get(food.category) ?? 0) + 1));
  const categories = [...counts.entries()].sort((left, right) => left[0].localeCompare(right[0], 'pt'));
  const to = (change: Partial<FoodQuery>) => foodHref(query, change);
  const filtered = Boolean(query.q || query.categoria);
  const leaders = [...counts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], 'pt'))
    .slice(0, 3);
  const tiles: Array<[string, number]> = [
    ['Categorias', categories.length],
    ...leaders,
  ];
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" data-design="public-nutrition">
      <PageHeader
        eyebrow="Guia de alimentos"
        title="Alimentos"
        description="Guia de leitura de cada alimento: nome, categoria e composição descritos por 100 g."
      />
      <p className="sr-only" data-testid="guide-kicker">Guia de alimentos</p>
      <section className="public-hero mt-8 grid items-center gap-5 overflow-hidden p-5 sm:p-7 lg:grid-cols-[1fr_240px]" aria-label="Orientação do guia">
        <div>
          <p className="public-kicker">Leitura por categoria</p>
          <h2 className="public-display mt-2 text-xl font-semibold sm:text-2xl">Escolha um alimento para ver a composição.</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">A busca encontra o nome publicado e o apelido. A composição de cada ficha está descrita por 100 g.</p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted">
            <span className="rounded-full border border-border bg-background/60 px-3 py-1.5">{bank.length} publicados</span>
            <span className="rounded-full border border-border bg-background/60 px-3 py-1.5">{list.length} neste recorte</span>
            {query.categoria ? <span className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-primary">{query.categoria}</span> : null}
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Números do guia">
            {tiles.map(([name, value]) => (
              <div key={name} className="rounded-xl border border-border bg-background/60 px-3 py-2">
                <dt className="text-[11px] uppercase tracking-wider text-muted">{name}</dt>
                <dd className="public-display mt-0.5 text-xl font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="mx-auto hidden w-full max-w-56 lg:block">
          <FoodCategoryPhoto category={query.categoria || 'Carnes'} />
        </div>
      </section>
      <CatalogMap
        base="/alimentos"
        total={bank.length}
        entries={categories.map(([name, count]) => ({ slug: name, name, count }))}
      />
      <div className="mt-8 grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside aria-label="Filtros" className={aside}>
          <form role="search" action="/alimentos" className="relative">
            {query.categoria ? <input type="hidden" name="categoria" value={query.categoria} /> : null}
            {query.ordem !== 'nome' ? <input type="hidden" name="ordem" value={query.ordem} /> : null}
            {query.vista !== 'grade' ? <input type="hidden" name="vista" value={query.vista} /> : null}
            <label htmlFor="alimento-q" className="sr-only">Buscar pelo nome</label>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input id="alimento-q" name="q" defaultValue={query.q} placeholder="Nome ou apelido" className="h-10 w-full rounded-lg border border-input bg-surface pl-9 pr-3 text-sm placeholder:text-muted" />
          </form>
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted"><SlidersHorizontal className="size-3.5" aria-hidden /> Categoria</p>
            <ul className="flex flex-wrap gap-1.5 lg:flex-col lg:gap-0.5">
              <li><Link href={to({ categoria: '' })} className={cn('block rounded-lg px-3 py-1.5 text-sm', !query.categoria ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-elevated')}>Todas</Link></li>
              {categories.map(([name, count]) => (
                <li key={name}>
                  <Link href={to({ categoria: name })} className={cn('flex justify-between gap-3 rounded-lg px-3 py-1.5 text-sm', query.categoria === name ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-elevated')}>
                    <span className="min-w-0 break-words">{name}</span>
                    <span className="hidden shrink-0 font-mono text-xs text-muted lg:inline">{count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {filtered ? <Link href={to({ q: '', categoria: '' })} className="block text-xs text-primary hover:underline">Limpar todos os filtros</Link> : null}
        </aside>
        <section aria-label="Resultados" className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">{list.length} {list.length === 1 ? 'item' : 'itens'}</p>
            <div className="flex flex-wrap items-center gap-3">
              <nav aria-label="Ordenar por" className="flex flex-wrap items-center gap-1.5">
                <ArrowDownAZ className="size-4 text-muted" aria-hidden />
                <Link href={to({ ordem: 'nome' })} className={chip(query.ordem === 'nome')} aria-current={query.ordem === 'nome' ? 'true' : undefined}>A–Z</Link>
                <Link href={to({ ordem: 'categoria' })} className={chip(query.ordem === 'categoria')} aria-current={query.ordem === 'categoria' ? 'true' : undefined}>Categoria</Link>
              </nav>
              <nav aria-label="Modo de exibição" className="flex gap-1">
                <Link href={to({ vista: 'grade' })} className={chip(query.vista === 'grade')} aria-current={query.vista === 'grade' ? 'true' : undefined}><LayoutGrid className="size-3.5" aria-hidden />Grade</Link>
                <Link href={to({ vista: 'tabela' })} className={chip(query.vista === 'tabela')} aria-current={query.vista === 'tabela' ? 'true' : undefined}><Table2 className="size-3.5" aria-hidden />Tabela</Link>
              </nav>
            </div>
          </div>
          {list.length === 0 ? (
            <EmptyState
              icon={<Search />}
              title="Nada encontrado"
              description="Nenhum alimento combina com essa busca nesta categoria."
              action={<Link href={to({ q: '', categoria: '' })} className={buttonVariants({ variant: 'outline' })}>Limpar filtros</Link>}
            />
          ) : null}
          {list.length > 0 && query.vista === 'tabela' ? <FoodTable list={list} /> : null}
          {list.length > 0 && query.vista === 'grade' ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((food) => <FoodCard key={food.id} food={food} />)}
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
    title: page.namePt ?? page.nameEn ?? 'Alimento',
    robots: page.noindex ? { index: false } : { index: true },
  };
}
