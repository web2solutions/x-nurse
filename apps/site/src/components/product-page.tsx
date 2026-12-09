import type { ReactElement } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft, Package, Scale, Snowflake, Syringe, Clock, Plus, FlaskConical,
} from 'lucide-react';
import {
  Badge, Card, CardContent, CardHeader, CardTitle, buttonVariants, cn,
} from '@x-nurse/ui';
import {
  catalog, categoryName, localText, productHref, type Product,
} from '../lib/catalog';
import { PeptideGuideView } from './peptide-guide';
import { ReconstitutionCalc } from './reconstitution-calc';
import { gradeVariant, ProductCard } from './product-card';
import { MoleculeArt } from './illustrations';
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
  const [categories, siblings] = await Promise.all([
    catalog.publicCategories(), catalog.publicProducts(p.type),
  ]);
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
  const evidence: [string, string, 'success' | 'default' | 'warning' | 'danger' | 'secondary'][] = [];
  if (p.facts.evidenceGrade) evidence.push(['Grau de evidência', p.facts.evidenceGrade, gradeVariant(p.facts.evidenceGrade)]);
  if (p.facts.safetyGrade) evidence.push(['Grau de segurança', p.facts.safetyGrade, gradeVariant(p.facts.safetyGrade)]);
  if (p.facts.regulatoryStatus) evidence.push(['Situação regulatória', p.facts.regulatoryStatus, 'secondary']);
  const related = p.categoryId
    ? siblings.filter((x) => x.categoryId === p.categoryId && x.id !== p.id).slice(0, 3)
    : [];
  const citations = await catalog.publicCitations(p.id);
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'Drug', name: p.name, description: summary,
  };
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 lg:px-8" data-design="public-product">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</gu, '\\u003c') }} />
      <nav aria-label="Trilha" className="mb-6 flex items-center gap-2 text-sm text-muted">
        <Link href={back[0]} className="inline-flex items-center gap-1 hover:text-foreground"><ArrowLeft className="size-4" aria-hidden />{back[1]}</Link>
        <span aria-hidden>/</span><span>{categoryName(categories, p.categoryId)}</span>
      </nav>

      <header className="public-hero grid gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_260px] lg:items-center">
        <div className="relative z-10">
          <p className="public-kicker">Ficha pública · {categoryName(categories, p.categoryId)}</p>
          <div className="flex flex-wrap gap-1.5">
            {p.facts.evidenceGrade ? (
              <Badge variant={gradeVariant(p.facts.evidenceGrade)}>
                Evidência {p.facts.evidenceGrade}
              </Badge>
            ) : null}
            {p.facts.safetyGrade ? (
              <Badge variant={gradeVariant(p.facts.safetyGrade)}>
                Segurança {p.facts.safetyGrade}
              </Badge>
            ) : null}
            {p.facts.regulatoryStatus ? <Badge variant="secondary">{p.facts.regulatoryStatus}</Badge> : null}
            {p.facts.needsRefrigeration ? <Badge variant="outline">Refrigerar</Badge> : null}
          </div>
          <h1 className="public-display mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">{p.name}</h1>
          {summary ? <p className="mt-4 max-w-2xl text-lg text-muted" data-testid="product-summary">{summary}</p> : null}
        </div>
        <div className="relative z-10 flex flex-col items-center gap-4 lg:items-stretch">
          <div className="rounded-2xl border border-primary/25 bg-primary/10 p-5"><MoleculeArt className="mx-auto w-44" /><p className="mt-2 text-center text-xs text-muted">Ilustração editorial da estrutura</p></div>
          <a href={`${APP_URL}/estoque?adicionar=${encodeURIComponent(p.slug)}`} className={buttonVariants({ size: 'lg' })}><Plus /> Adicionar ao meu estoque</a>
        </div>
      </header>

      <nav aria-label="Nesta ficha" className="mt-6 flex flex-wrap gap-2 text-sm">
        {p.guide ? <Link href="#guia" className="rounded-full border border-border px-4 py-2 hover:border-primary">Guia</Link> : null}
        {!p.guide && description ? <Link href="#visao-geral" className="rounded-full border border-border px-4 py-2 hover:border-primary">Visão geral</Link> : null}
        {!p.guide && evidence.length ? <Link href="#evidencia" className="rounded-full border border-border px-4 py-2 hover:border-primary">Evidência e segurança</Link> : null}
        <Link href="#citacoes" className="rounded-full border border-border px-4 py-2 hover:border-primary">Citações</Link>
        {p.type !== 'supplement' ? <Link href="#calculo" className="rounded-full border border-border px-4 py-2 hover:border-primary">Calcular concentração</Link> : null}
        {related.length ? <Link href="#relacionados" className="rounded-full border border-border px-4 py-2 hover:border-primary">Na mesma categoria</Link> : null}
      </nav>

      {!p.guide && facts.length ? (
        <dl className="public-surface mt-8 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-px overflow-hidden border border-border bg-border">
          {facts.map(([icon, label, value]) => (
            <div key={label} className="bg-card/95 p-4">
              <dt className="flex items-center gap-1.5 text-xs text-muted [&_svg]:size-3.5">{icon}{label}</dt>
              <dd className="mt-1 text-sm font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_340px]">
        <article className="public-reading min-w-0 space-y-10">
          {p.guide ? (
            <section id="guia" className="scroll-mt-24">
              <PeptideGuideView guide={p.guide} />
            </section>
          ) : null}
          {!p.guide && description ? (
            <section id="visao-geral" className="scroll-mt-24">
              <h2 className="public-display mb-3 text-xl font-semibold">Visão geral</h2>
              {description.split(/\n{2,}/u).map((paragraph) => <p key={paragraph} className="mb-3 whitespace-pre-line text-muted">{paragraph}</p>)}
            </section>
          ) : null}

          <section id="citacoes" className="scroll-mt-24">
            <h2 className="mb-3 text-xl font-semibold">Citações</h2>
            {citations.length === 0 ? (
              <p className="text-sm text-muted">Nenhuma citação foi trazida para este composto. O catálogo não inventa uma.</p>
            ) : (
              <ul className="space-y-3">
                {citations.map((citation) => (
                  <li key={`${citation.chemicalKey}-${citation.publicId ?? citation.fact}`} className="rounded-xl border border-border bg-card p-4 text-sm">
                    <p className="font-medium">{citation.title || citation.chemicalKey}</p>
                    <p className="text-muted">
                      {[citation.journal, citation.year, citation.publicId]
                        .filter((part) => part !== null && part !== '').join(' · ')}
                    </p>
                    {citation.labeledCommunity ? (
                      <p>Relato da comunidade. Não é um artigo científico.</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {!p.guide && evidence.length ? (
            <section id="evidencia" className="scroll-mt-24">
              <h2 className="public-display mb-3 text-xl font-semibold">Evidência e segurança</h2>
              <dl className="grid gap-3 sm:grid-cols-3">
                {evidence.map(([label, value, variant]) => (
                  <div key={label} className="rounded-xl border border-border bg-card p-4">
                    <dt className="text-xs text-muted">{label}</dt>
                    <dd className="mt-2"><Badge variant={variant}>{value}</Badge></dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-muted">
                Graus atribuídos pela curadoria do catálogo a partir das fontes de cada ficha.
                Conteúdo informativo, não é recomendação de uso.
              </p>
            </section>
          ) : null}

          {!p.guide && !description && !evidence.length ? (
            <section className="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-12 text-center">
              <MoleculeArt className="w-56 opacity-80" />
              <h2 className="mt-6 flex items-center gap-2 text-lg font-semibold"><FlaskConical className="size-5 text-primary" aria-hidden /> Ficha em preparação</h2>
              <p className="mt-2 max-w-md text-sm text-muted">
                A descrição, as faixas de dose e a revisão de evidência deste item estão sendo
                escritas pela curadoria.
                Volte em breve — os dados publicados acima já passaram por revisão.
              </p>
            </section>
          ) : null}
        </article>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          {p.type === 'supplement' ? null : (
            <Card id="calculo" className="scroll-mt-24">
              <CardHeader><CardTitle>Calculadora de reconstituição</CardTitle></CardHeader>
              <CardContent><ReconstitutionCalc compact initial={null} /></CardContent>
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
        <section id="relacionados" className="mt-16 scroll-mt-24">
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
