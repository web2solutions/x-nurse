import { notFound } from 'next/navigation';
import { ArrowLeft, Scale } from 'lucide-react';
import {
  Badge, PageHeader, PublishedText, cn,
} from '@x-nurse/ui';
import Link from './page-link';
import {
  catalog, categoryName, localText, productHref, type Category, type Product,
} from '../lib/catalog';
import { halfLifeHours, residueCount, routeLabel } from '../lib/catalog-query';
import {
  COMPARE_SEPARATOR, citedDoses, compareHref, compareSlugs, guideList, logAxis, massLabel,
  scalarText,
} from '../lib/compare';
import { sitePages } from '../lib/pages/site-pages';
import { cardLead } from '../lib/card-copy';
import { gradeVariant } from './product-card';

const palette = ['#4265f9', '#22c55e', '#f59e0b', '#ec4899'];

function CompareCard({ product, color }: { product: Product; color: string }) {
  const lead = cardLead(PublishedText.plain(
    localText(product.texts, 'summary'),
  ));
  return (
    <article className="public-surface flex flex-col p-5" style={{ borderTop: `3px solid ${color}` }}>
      <h2 className="public-display text-xl font-semibold">
        <Link href={productHref(product)} className="hover:text-primary">{product.name}</Link>
      </h2>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {[['Evidência', product.facts.evidenceGrade], ['Segurança', product.facts.safetyGrade]]
          .map(([label, grade]) => (
            grade ? <Badge key={label} variant={gradeVariant(grade)}>{`${label} ${grade}`}</Badge> : null
          ))}
      </div>
      {lead ? <p className="mt-3 line-clamp-4 text-sm text-muted">{lead}</p> : null}
      <Link href={productHref(product)} className="mt-auto pt-4 text-sm text-primary hover:underline">
        Ver ficha completa
      </Link>
    </article>
  );
}

const difficulty: Record<string, string> = {
  beginner: 'Iniciante', intermediate: 'Intermediária', advanced: 'Avançada',
};

type Row = { label: string; values: Array<string | null>; hint?: string };

function shelfDays(p: Product): string | null {
  const min = scalarText(p.guide, 'mixedShelfDaysMin');
  const max = scalarText(p.guide, 'mixedShelfDaysMax');
  if (min && max && min !== max) return `${min}–${max} dias`;
  if (min ?? max) return `${min ?? max} dias`;
  return p.facts.reconstitutedShelfDays ? `${p.facts.reconstitutedShelfDays} dias` : null;
}

function rowsOf(products: Product[], categories: Category[]): Row[] {
  const rows: Row[] = [
    { label: 'Categoria', values: products.map((p) => categoryName(categories, p.categoryId) || null) },
    { label: 'Classe', values: products.map((p) => p.index?.peptideClass ?? scalarText(p.guide, 'peptideClass')) },
    { label: 'Situação regulatória', values: products.map((p) => p.facts.regulatoryStatus) },
    { label: 'Meia-vida', values: products.map((p) => p.facts.halfLife) },
    { label: 'Via principal', values: products.map((p) => routeLabel(p.facts.primaryRoute) || null) },
    { label: 'Frequência citada', values: products.map((p) => scalarText(p.guide, 'frequencyPt') ?? scalarText(p.guide, 'frequencyEn')) },
    { label: 'Dose comum citada', values: products.map((p) => p.facts.commonDose ?? scalarText(p.guide, 'commonDose')) },
    { label: 'Maior dose citada', values: products.map((p) => scalarText(p.guide, 'doseCeiling')) },
    { label: 'Apresentação', values: products.map((p) => p.facts.vialSize ?? scalarText(p.guide, 'vialSize')) },
    {
      label: 'Massa molar',
      values: products.map((p) => (p.index?.molarMass ? `${p.index.molarMass.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} g/mol` : scalarText(p.guide, 'molarMass'))),
    },
    {
      label: 'Sequência',
      values: products.map((p) => {
        const count = residueCount(scalarText(p.guide, 'aminoAcidSequence'));
        return count ? `${count} resíduos` : null;
      }),
    },
    { label: 'Armazenamento', values: products.map((p) => p.facts.storageTemperature ?? scalarText(p.guide, 'storageTemperature')) },
    { label: 'Após misturar', values: products.map(shelfDays), hint: 'Prazo citado para o frasco já misturado.' },
    {
      label: 'Dificuldade',
      values: products.map((p) => {
        const value = scalarText(p.guide, 'difficulty');
        return value ? (difficulty[value.toLowerCase()] ?? value) : null;
      }),
    },
    { label: 'Revisado em', values: products.map((p) => scalarText(p.guide, 'reviewedAt')) },
  ];
  return rows.filter((row) => row.values.some(Boolean));
}

function HalfLifeBars({ products }: { products: Product[] }) {
  const hours = products.map((p) => halfLifeHours(p.facts.halfLife));
  if (hours.filter((h) => h !== null).length < 2) return null;
  const axis = logAxis(hours.filter((h): h is number => h !== null).map((h) => h * 60));
  return (
    <section aria-labelledby="meia-vida" className="public-surface p-5">
      <h2 id="meia-vida" className="public-display text-lg font-semibold">Meia-vida lado a lado</h2>
      <p className="mt-1 text-sm text-muted">Escala logarítmica em minutos, a partir do valor publicado em cada ficha.</p>
      <ul className="mt-4 space-y-3">
        {products.map((p, i) => {
          const h = hours[i];
          return (
            <li key={p.id} className="grid grid-cols-[minmax(0,8rem)_1fr] items-center gap-3 text-sm">
              <span className="truncate">{p.name}</span>
              {h === null ? <span className="text-xs text-muted">Sem valor numérico publicado</span> : (
                <span className="flex items-center gap-2">
                  <span className="h-2.5 rounded-full" style={{ width: `${Math.max(axis.at(h * 60), 2)}%`, background: palette[i] }} aria-hidden />
                  <span className="shrink-0 font-mono text-xs text-muted">{p.facts.halfLife}</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function DoseAxis({ products }: { products: Product[] }) {
  const doses = products.map((p) => citedDoses(p.guide));
  const all = doses.flat().map((d) => d.mcg);
  if (!all.length) return null;
  const axis = logAxis(all);
  const decades = Math.round(Math.log10(axis.max / axis.min));
  const ticks = Array.from({ length: decades + 1 }, (_, i) => axis.min * 10 ** i);
  return (
    <section aria-labelledby="doses" className="public-surface p-5">
      <h2 id="doses" className="public-display text-lg font-semibold">Faixas citadas numa mesma escala</h2>
      <p className="mt-1 text-sm text-muted">
        Escala logarítmica das faixas publicadas em cada ficha. É uma leitura do que foi citado, não
        uma recomendação, e não preenche nenhuma calculadora.
      </p>
      <div className="mt-5 space-y-5">
        {products.map((p, i) => (
          <div key={p.id}>
            <p className="text-sm font-medium">{p.name}</p>
            {doses[i]?.length ? (
              <div className="relative mt-2 h-8 rounded-full bg-background/60" role="img" aria-label={`${p.name}: ${doses[i]?.map((d) => `${d.label} ${d.text}`).join(', ')}`}>
                {doses[i]?.map((d) => (
                  <span key={`${d.label}-${d.mcg}`} className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background" style={{ left: `${axis.at(d.mcg)}%`, background: palette[i] }} title={`${d.label}: ${d.text}`} />
                ))}
              </div>
            ) : <p className="mt-1 text-xs text-muted">Sem faixa numérica publicada.</p>}
          </div>
        ))}
        <div className="relative h-5 text-[11px] text-muted" aria-hidden>
          {ticks.map((t, i) => {
            let shift = '-translate-x-1/2';
            if (i === 0) shift = '';
            else if (i === ticks.length - 1) shift = '-translate-x-full';
            return <span key={t} className={cn('absolute whitespace-nowrap font-mono', shift)} style={{ left: `${axis.at(t)}%` }}>{massLabel(t)}</span>;
          })}
        </div>
      </div>
      <table className="mt-4 w-full text-left text-xs">
        <caption className="sr-only">Faixas citadas por item</caption>
        <tbody>
          {products.map((p, i) => (
            <tr key={p.id} className="border-t border-border">
              <th scope="row" className="py-2 pr-3 font-medium">{p.name}</th>
              <td className="py-2 text-muted">{doses[i]?.map((d) => `${d.label}: ${d.text}`).join(' · ') || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function ListColumns({
  products, title, kind, tone,
}: {
  products: Product[]; title: string; kind: string; tone: 'risk' | 'benefit';
}) {
  const lists = products.map((p) => guideList(p.guide, kind));
  if (!lists.some((l) => l.length)) return null;
  return (
    <section aria-label={title} className="public-surface p-5">
      <h2 className="public-display text-lg font-semibold">{title}</h2>
      <div className="mt-4 grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 14rem), 1fr))' }}>
        {products.map((p, i) => (
          <details key={p.id} className="rounded-xl border border-border p-3" open={(lists[i]?.length ?? 0) <= 4}>
            <summary className="cursor-pointer text-sm font-medium">
              {p.name}
              {' '}
              <span className={cn('ml-1 rounded-full px-2 py-0.5 font-mono text-[11px]', tone === 'risk' ? 'bg-amber-500/10 text-amber-500' : 'bg-emerald-500/10 text-emerald-500')}>{lists[i]?.length ?? 0}</span>
            </summary>
            {lists[i]?.length ? (
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-muted">
                {lists[i]?.map((item) => <li key={item}>{item}</li>)}
              </ul>
            ) : <p className="mt-2 text-xs text-muted">Nada publicado nesta ficha.</p>}
          </details>
        ))}
      </div>
    </section>
  );
}

/** P1: published products side by side, read from the API on every request. */
/** Tab title with the published names; an unknown slug stays as typed. */
export async function compareTitle(pair: string): Promise<string> {
  const slugs = compareSlugs(pair) ?? [];
  const names = await Promise.all(slugs.map(async (slug) => (
    (await catalog.publicProduct(slug).catch(() => null))?.name ?? slug)));
  return `Comparar ${names.join(' × ')}`;
}

export async function ComparePage({
  pair, base,
}: {
  pair: string;
  base: '/peptideos' | '/suplementos' | '/esteroides' | '/sarms' | '/controle-de-danos';
}) {
  const slugs = compareSlugs(pair);
  if (!slugs) notFound();
  const [found, categories] = await Promise.all([
    Promise.all(slugs.map((slug) => catalog.publicProduct(slug))),
    catalog.publicCategories(),
  ]);
  const products = found.filter((p): p is Product => p !== null);
  if (products.length < 2) notFound();
  const rows = rowsOf(products, categories);
  const missing = slugs.length - products.length;
  // One address for each comparison: another spelling of the same one gets no file of its own.
  if (!missing && pair === slugs.join(COMPARE_SEPARATOR)) {
    sitePages()?.keep(compareHref(slugs, base));
  }
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" data-design="public-compare">
      <Link href={base} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground"><ArrowLeft className="size-4" aria-hidden />Voltar ao catálogo</Link>
      <div className="mt-4" />
      <PageHeader
        eyebrow="Comparar"
        title={products.map((p) => p.name).join(' × ')}
        description="Dados publicados de cada ficha, lado a lado. Nenhum valor é estimado para preencher lacunas."
      />
      {missing ? <p className="mt-3 text-xs text-muted">{missing === 1 ? 'Um item pedido não está publicado' : `${missing} itens pedidos não estão publicados`} e ficou fora da comparação.</p> : null}
      <div className="mt-8 grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 15rem), 1fr))' }}>
        {products.map((p, i) => (
          <CompareCard key={p.id} product={p} color={palette[i] ?? '#4265f9'} />
        ))}
      </div>
      <section aria-labelledby="dados" className="mt-8">
        <h2 id="dados" className="public-display flex items-center gap-2 text-lg font-semibold"><Scale className="size-5 text-primary" aria-hidden />Dados alinhados</h2>
        <div className="mt-3 overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[560px] text-left text-sm">
            <caption className="sr-only">Comparação dos dados publicados</caption>
            <thead className="bg-surface text-xs uppercase tracking-wider text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Campo</th>
                {products.map((p) => <th key={p.id} scope="col" className="px-4 py-3 font-medium normal-case tracking-normal text-foreground">{p.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-t border-border align-top">
                  <th scope="row" className="px-4 py-3 font-medium text-muted" title={row.hint}>{row.label}</th>
                  {row.values.map((value, i) => <td key={products[i]?.id} className="px-4 py-3">{value ?? <span className="text-muted">—</span>}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <div className="mt-8 grid gap-6">
        <HalfLifeBars products={products} />
        <DoseAxis products={products} />
        <ListColumns products={products} title="Benefícios descritos" kind="benefits" tone="benefit" />
        <ListColumns products={products} title="Riscos descritos" kind="risks" tone="risk" />
        <ListColumns products={products} title="Contraindicações" kind="contraindications" tone="risk" />
        <ListColumns products={products} title="Interações descritas" kind="drugInteractions" tone="risk" />
      </div>
      <p className="mt-8 rounded-xl border border-border bg-surface p-4 text-xs leading-relaxed text-muted">
        Comparar fichas não indica qual usar nem combinar. As faixas são citações da literatura e
        da comunidade, com a classificação mostrada em cada ficha.
      </p>
    </main>
  );
}
