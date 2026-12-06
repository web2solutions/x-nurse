import type { ReactElement } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Package, Scale, Snowflake, Syringe, Clock, Plus } from 'lucide-react';
import { Badge, Card, CardContent, CardHeader, CardTitle, Disclaimer, buttonVariants, cn } from '@x-nurse/ui';
import { catalog, categoryName, localText, productHref, type Product } from '../lib/catalog';
import { ReconstitutionCalc } from './reconstitution-calc';
import { gradeVariant, ProductCard } from './product-card';
import { APP_URL } from '../lib/urls';

type Section = 'peptideos' | 'suplementos';

/** A published product, or null when it is unknown, unpublished, or under the other section. */
async function published(slug: string, section: Section): Promise<Product | null> {
  const p = await catalog.publicProduct(slug);
  return p && productHref(p) === `/${section}/${p.slug}` ? p : null;
}

/** The public product page, read from the API on every request (005/FR-019). */
export async function ProductPage({ slug, section }: { slug: string; section: Section }) {
  const p = await published(slug, section);
  if (!p) notFound();
  const [categories, siblings] = await Promise.all([catalog.publicCategories(), catalog.publicProducts(p.type)]);
  const back = section === 'suplementos' ? ['/suplementos', 'Suplementos'] : ['/peptideos', 'Peptídeos'];
  const summary = localText(p.texts, 'summary');
  const description = localText(p.texts, 'description');
  const facts = [
    [<Clock key="i" />, 'Meia-vida', p.facts.halfLife],
    [<Package key="i" />, 'Apresentação', p.facts.vialSize],
    [<Scale key="i" />, 'Dose usual', p.facts.commonDose],
    [<Syringe key="i" />, 'Via', p.facts.primaryRoute],
    [<Snowflake key="i" />, 'Armazenamento', p.facts.storageTemperature],
  ].filter(([, , value]) => value) as [ReactElement, string, string][];
  const related = siblings.filter((x) => x.categoryId === p.categoryId && x.id !== p.id).slice(0, 3);
  const jsonLd = { '@context': 'https://schema.org', '@type': 'Drug', name: p.name, description: summary };
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 lg:px-8">
      {/* eslint-disable-next-line react/no-danger */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</gu, '\\u003c') }} />
      <nav aria-label="Trilha" className="mb-6 flex items-center gap-2 text-sm text-muted">
        <Link href={back[0]} className="inline-flex items-center gap-1 hover:text-foreground"><ArrowLeft className="size-4" aria-hidden />{back[1]}</Link>
        <span aria-hidden>/</span><span>{categoryName(categories, p.categoryId)}</span>
      </nav>

      <header className="grid gap-6 border-b border-border pb-8 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <div className="flex flex-wrap gap-1.5">
            {p.facts.evidenceGrade ? <Badge variant={gradeVariant(p.facts.evidenceGrade)}>Evidência {p.facts.evidenceGrade}</Badge> : null}
            {p.facts.safetyGrade ? <Badge variant={gradeVariant(p.facts.safetyGrade)}>Segurança {p.facts.safetyGrade}</Badge> : null}
            {p.facts.regulatoryStatus ? <Badge variant="secondary">{p.facts.regulatoryStatus}</Badge> : null}
            {p.facts.needsRefrigeration ? <Badge variant="outline">Refrigerar</Badge> : null}
          </div>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight">{p.name}</h1>
          <p className="mt-4 max-w-2xl text-lg text-muted" data-testid="product-summary">{summary}</p>
        </div>
        <div className="flex gap-2">
          <a href={`${APP_URL}/estoque?adicionar=${encodeURIComponent(p.slug)}`} className={buttonVariants({ size: 'lg' })}><Plus /> Adicionar ao meu estoque</a>
        </div>
      </header>

      {facts.length ? (
        <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-5">
          {facts.map(([icon, label, value]) => (
            <div key={label} className="bg-card p-4">
              <dt className="flex items-center gap-1.5 text-xs text-subtle [&_svg]:size-3.5">{icon}{label}</dt>
              <dd className="mt-1 text-sm font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_340px]">
        <article className="min-w-0 space-y-12 text-[15px] leading-relaxed">
          {description ? (
            <section id="visao-geral" className="scroll-mt-24">
              <h2 className="mb-3 text-xl font-semibold">Visão geral</h2>
              {description.split(/\n{2,}/u).map((paragraph) => <p key={paragraph} className="mb-3 whitespace-pre-line text-muted">{paragraph}</p>)}
            </section>
          ) : null}
          <Disclaimer />
        </article>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          {p.type === 'supplement' ? null : (
            <Card>
              <CardHeader><CardTitle>Calculadora de reconstituição</CardTitle></CardHeader>
              <CardContent><ReconstitutionCalc compact /></CardContent>
            </Card>
          )}
          <Card className="border-primary/30 bg-primary/5">
            <CardContent className="pt-5">
              <p className="font-medium">Acompanhe no app</p>
              <p className="mt-1 text-sm text-muted">Registre o frasco, a validade e cada dose. Grátis.</p>
              <a href={`${APP_URL}/criar-conta`} className={cn(buttonVariants({ size: 'sm' }), 'mt-4 w-full')}>Criar conta</a>
            </CardContent>
          </Card>
        </aside>
      </div>

      {related.length ? (
        <section className="mt-16">
          <h2 className="mb-4 text-xl font-semibold">Na mesma categoria</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{related.map((r) => <ProductCard key={r.id} p={r} category={categoryName(categories, r.categoryId)} />)}</div>
        </section>
      ) : null}
    </main>
  );
}

export async function productMeta(slug: string, section: Section) {
  const p = await published(slug, section);
  return p ? { title: p.name, description: localText(p.texts, 'summary'), alternates: { canonical: productHref(p) } } : {};
}
