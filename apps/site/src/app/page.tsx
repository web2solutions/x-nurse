import { ShieldCheck } from 'lucide-react';
import { buttonVariants, cn } from '@x-nurse/ui';
import { siteSay } from '../lib/site-say';
import { SiteSearch } from '../components/site-search';
import { Faq } from '../components/faq';
import { GoalFinder } from '../components/home-lab';
import { AppSuites, SignUpCall } from '../components/home-apps';
import { CatalogMap, CompoundShowcase, SheetAnatomy } from '../components/home-compounds';
import { OpenPages } from '../components/home-pages';
import { catalog, sectionOf, type Category } from '../lib/catalog';
import HomeDomains from '../lib/home-domains';
import HomeShowcase from '../lib/home-showcase';
import { loadSearchRecords } from '../lib/search-data';
import { APP_URL } from '../lib/urls';
import { pageMeta } from '../lib/seo';
import { AccountOffer } from '../components/account-nav';
import { LiveCounts } from '../components/live-counts';
import { requestLocale } from '../lib/site-request-locale';
import SiteLocale from '../lib/site-locale';

export const dynamic = 'force-dynamic';

// 005/FR-017, 032/FR-006: the home page declares its canonical address and sharing preview.
export async function generateMetadata() {
  return pageMeta('X-Coach', '/');
}

const homeDomains = new HomeDomains(catalog);

/** The compound catalogs first, then every public page and every app (005/FR-001, FR-027). */
export default async function Home() {
  const [{ products, stacks, domains: loaded }, categories, records, locale] = await Promise.all([
    homeDomains.load(),
    catalog.publicCategories().catch(() => [] as Category[]),
    loadSearchRecords(),
    requestLocale(),
  ]);
  const domains = loaded.map((domain) => ({
    ...domain, href: SiteLocale.publicPath(locale, domain.href),
  }));
  const showcase = new HomeShowcase(products);
  const goals = categories.flatMap((category) => {
    const listed = products.filter((product) => product.categoryId === category.id);
    return listed.length ? [{
      slug: category.slug,
      name: locale === 'en' ? category.nameEn : category.namePt,
      href: SiteLocale.publicPath(locale, sectionOf(listed[0]!.type)!.href),
      total: listed.length,
      strong: listed.filter((product) => product.facts.evidenceGrade === 'A').length,
    }] : [];
  });
  return (
    <main>
      <LiveCounts />
      <section className="relative border-b border-border" data-design="public-home-hero">
        <div className="bg-grid absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" aria-hidden />
        <div className="relative mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] items-center gap-6 px-4 py-8 sm:py-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-8 lg:px-8 lg:py-10">
          <div className="min-w-0">
            <h1 className="public-display text-[1.6rem] tracking-tight sm:text-4xl xl:text-5xl">
              {siteSay(locale, 'Compostos, treino e nutrição.')}<br /><span className="text-primary">{siteSay(locale, 'Um só coach.')}</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted">
              {siteSay(locale, 'Explore peptídeos, esteroides, SARMs e suplementos em fichas completas. Depois leve\n              tudo para a sua rotina, em um app grátis.')}
            </p>
            <div className="mt-8 flex flex-wrap gap-3 text-sm">
              <AccountOffer
                anonymousHref={`${APP_URL}/criar-conta`}
                anonymousLabel={siteSay(locale, 'Começar grátis')}
                signedInHref={`${APP_URL}/hoje`}
                signedInLabel={siteSay(locale, 'Ir para Hoje')}
                className={cn(buttonVariants({ size: 'lg' }), 'h-auto max-w-full text-center')}
              />
              <a href={domains.length ? '#catalogos' : '#apps'} className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'h-auto max-w-full text-center')}>{domains.length ? siteSay(locale, 'Explorar catálogos') : siteSay(locale, 'Conhecer os apps')}</a>
            </div>
            <p className="mt-3 text-sm text-muted">{siteSay(locale, 'Área do cliente para maiores de 21 anos.')}</p>
            {domains.length ? (
              <div className="mt-8 max-w-xl"><SiteSearch records={records} variant="hero" locale={locale} /></div>
            ) : null}
            <p className="mt-3 text-xs text-muted">{siteSay(locale, 'Conteúdo público, informativo e versionado')}</p>
          </div>
          <CatalogMap domains={domains} />
        </div>
      </section>

      <CompoundShowcase domains={domains} showcase={showcase} stacks={stacks} locale={locale} />

      {goals.length ? (
        <section className="mx-auto max-w-7xl px-4 pb-16 lg:px-8 lg:pb-24" aria-labelledby="categorias">
          <h2 id="categorias" className="public-display text-2xl tracking-tight">{siteSay(locale, 'Encontre pela categoria')}</h2>
          <div className="mt-6"><GoalFinder goals={goals} /></div>
        </section>
      ) : null}

      <SheetAnatomy product={showcase.sheet()} locale={locale} />
      <OpenPages domains={domains} />
      <AppSuites />
      <Faq />

      <section className="mx-auto mt-16 max-w-7xl px-4 lg:mt-20 lg:px-8">
        <div className="relative overflow-hidden rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/15 via-card to-card p-8 sm:p-12">
          <ShieldCheck className="absolute -right-6 -top-6 size-40 text-primary/10" aria-hidden />
          <h2 className="public-display relative text-2xl tracking-tight sm:text-3xl">{siteSay(locale, 'Seu grupo por perto. Sua saúde, cifrada.')}</h2>
          <p className="relative mt-4 max-w-xl text-muted">{siteSay(locale, 'Compartilhe estoque e agenda com quem faz parte da sua rotina. Peso, exames e fotos ficam cifrados por grupo.')}</p>
          <SignUpCall className="relative mt-7" />
        </div>
      </section>
    </main>
  );
}
