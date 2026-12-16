import Link from 'next/link';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { buttonVariants, cn } from '@x-nurse/ui';
import { ProductCard } from '../components/product-card';
import { SiteSearch } from '../components/site-search';
import { Faq } from '../components/faq';
import { SequenceStrip, ToolsGrid } from '../components/home-blocks';
import { GoalFinder } from '../components/home-lab';
import {
  CatalogShelf, DayInTheApp, RoleChapters, RoleMap, SignUpCall,
} from '../components/home-roles';
import {
  catalog, categoryName, sectionOf, type Category,
} from '../lib/catalog';
import HomeDomains from '../lib/home-domains';
import { loadSearchRecords } from '../lib/search-data';
import { APP_URL } from '../lib/urls';

export const dynamic = 'force-dynamic';

const homeDomains = new HomeDomains(catalog);

/** One coach with four roles, and every published catalog (005/FR-001, FR-027). */
export default async function Home() {
  const [{ products, domains }, categories, records] = await Promise.all([
    homeDomains.load(),
    catalog.publicCategories().catch(() => [] as Category[]),
    loadSearchRecords(),
  ]);
  const featured = products.slice(0, 6);
  const catalogHref = products[0] ? sectionOf(products[0].type)!.href : undefined;
  const goals = categories.flatMap((category) => {
    const listed = products.filter((product) => product.categoryId === category.id);
    return listed.length ? [{
      slug: category.slug,
      name: category.namePt,
      href: sectionOf(listed[0]!.type)!.href,
      total: listed.length,
      strong: listed.filter((product) => product.facts.evidenceGrade === 'A').length,
    }] : [];
  });
  return (
    <main>
      <section className="relative border-b border-border" data-design="public-home-hero">
        <div className="bg-grid absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" aria-hidden />
        <div className="relative mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] items-center gap-12 px-4 py-12 sm:py-16 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:px-8 lg:py-20">
          <div className="min-w-0">
            <h1 className="public-display text-[1.6rem] tracking-tight sm:text-4xl xl:text-5xl">
              Um coach.<br /><span className="text-primary">Quatro especialidades.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted">
              Nutrição, treino, contenção de danos e alta performance no mesmo app. Feito para quem
              não pode contratar vários profissionais ao mesmo tempo.
            </p>
            <div className="mt-8 flex flex-wrap gap-3 text-sm">
              <a href={`${APP_URL}/criar-conta`} className={cn(buttonVariants({ size: 'lg' }), 'h-auto max-w-full text-center')}>Começar grátis <ArrowRight /></a>
              <Link href="/calculadoras" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'h-auto max-w-full text-center')}>Abrir calculadoras</Link>
            </div>
            <p className="mt-3 text-sm text-muted">Área do cliente para maiores de 21 anos.</p>
            {domains.length ? (
              <div className="mt-8 max-w-xl"><SiteSearch records={records} variant="hero" /></div>
            ) : null}
            <p className="mt-3 text-xs text-muted">Conteúdo público, versionado e sem recomendação pessoal</p>
          </div>
          <RoleMap />
        </div>
      </section>

      <RoleChapters domains={domains} />
      <CatalogShelf domains={domains} />
      <DayInTheApp />

      {goals.length ? (
        <section className="mx-auto max-w-7xl px-4 lg:px-8" aria-labelledby="objetivo">
          <h2 id="objetivo" className="public-display text-2xl tracking-tight">O que você procura?</h2>
          <div className="mt-6"><GoalFinder goals={goals} /></div>
        </section>
      ) : null}

      {featured.length ? (
        <section className="mx-auto mt-16 max-w-7xl px-4 lg:mt-20 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-x-4">
            <h2 className="public-display text-2xl tracking-tight">Publicados no catálogo</h2>
            {catalogHref ? <Link href={catalogHref} className={buttonVariants({ variant: 'link' })}>Ver todos <ArrowRight /></Link> : null}
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((p) => (
              <ProductCard key={p.id} p={p} category={categoryName(categories, p.categoryId)} />
            ))}
          </div>
        </section>
      ) : null}

      <SequenceStrip products={products} />
      <ToolsGrid />
      <Faq />

      <section className="mx-auto mt-16 max-w-7xl px-4 lg:mt-20 lg:px-8">
        <div className="relative overflow-hidden rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/15 via-card to-card p-8 sm:p-12">
          <ShieldCheck className="absolute -right-6 -top-6 size-40 text-primary/10" aria-hidden />
          <h2 className="public-display relative text-2xl tracking-tight sm:text-3xl">Seu grupo por perto. Sua saúde, cifrada.</h2>
          <p className="relative mt-4 max-w-xl text-muted">Compartilhe estoque e agenda com quem mora com você. Peso, exames e fotos ficam cifrados por grupo: nem o suporte vê sem um motivo registrado.</p>
          <SignUpCall className="relative mt-7" />
        </div>
      </section>
    </main>
  );
}
