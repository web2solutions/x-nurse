import { buttonVariants, cn } from '@x-nurse/ui';
import type { Muscle } from '@x-nurse/ui/scene-layout';
import { siteSay } from '../lib/site-say';
import { SiteSearch } from '../components/site-search';
import { Faq } from '../components/faq';
import { GoalFinder } from '../components/home-lab';
import { AppSuites, SignUpCall, appTotal } from '../components/home-apps';
import { CompoundShowcase, SheetAnatomy } from '../components/home-compounds';
import { HomeBlock } from '../components/home-block';
import { HomeBody } from '../components/home-body';
import { HomeOpening } from '../components/home-opening';
import { OpenPages } from '../components/home-pages';
import { HomePlate } from '../components/home-plate';
import { catalog, sectionOf, type Category } from '../lib/catalog';
import { domainGuides } from '../lib/domain-guides';
import HomeBench from '../lib/home-bench';
import HomeDomains from '../lib/home-domains';
import homeFoods from '../lib/home-foods';
import HomeShowcase from '../lib/home-showcase';
import { bodyExercises, bodyGroups } from '../lib/training-scenes';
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
const EXERCISES_SHOWN = 5;
const food = '[--act:var(--domain-food)]';
const training = '[--act:var(--domain-training)]';

/** What a person eats, takes, and trains, in that order, and the app that joins them (FR-053). */
export default async function Home() {
  const [content, categories, locale] = await Promise.all([
    homeDomains.load(),
    catalog.publicCategories().catch(() => [] as Category[]),
    requestLocale(),
  ]);
  const { products, stacks } = content;
  const domains = content.domains.map((domain) => ({
    ...domain, href: SiteLocale.publicPath(locale, domain.href),
  }));
  const programs = domains.find(({ kind }) => kind === 'program');
  const bench = new HomeBench(content, locale);
  const showcase = new HomeShowcase(products);
  const foods = homeFoods(content.foods, locale);
  const muscles = bodyGroups(bodyExercises({ robots: 'noindex', exercises: content.exercises }, locale))
    .flatMap(({ muscle, exercises }) => (muscle ? [{
      muscle: muscle as Muscle,
      total: exercises.length,
      exercises: exercises.slice(0, EXERCISES_SHOWN)
        .map(({ name, href, equipment }) => ({ name, href, equipment })),
    }] : []));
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
    // The last chapter has its own background, so it meets the footer.
    <main className="-mb-20">
      <LiveCounts />
      <HomeOpening spec={bench.spec} labels={bench.labels} domains={domains}>
        <p className="max-w-xl text-lg text-muted">
          {siteSay(locale, 'Comida, compostos e treino em fichas abertas. No app grátis, os três viram o seu dia.')}
        </p>
        {domains.length ? (
          <div className="mt-5 max-w-xl"><SiteSearch variant="hero" locale={locale} /></div>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <AccountOffer
            anonymousHref={`${APP_URL}/criar-conta`}
            anonymousLabel={siteSay(locale, 'Começar grátis')}
            signedInHref={`${APP_URL}/hoje`}
            signedInLabel={siteSay(locale, 'Ir para Hoje')}
            className={cn(buttonVariants({ size: 'lg' }), 'h-auto max-w-full text-center')}
          />
          <p className="text-muted">{siteSay(locale, 'Área do cliente para maiores de 21 anos.')}</p>
        </div>
        <p className="mt-3 text-xs text-muted">{siteSay(locale, 'Conteúdo público, informativo e versionado')}</p>
      </HomeOpening>

      {foods.length ? (
        <HomeBlock
          name="eat"
          id="come"
          tone={food}
          title={siteSay(locale, 'Monte o prato. Leia o que ele vale.')}
          text={siteSay(locale, 'Toque nos alimentos. Cada um entra com 100 g e os valores publicados na ficha.')}
        >
          <HomePlate
            foods={foods}
            total={content.foods.length}
            href={SiteLocale.publicPath(locale, '/alimentos')}
          />
        </HomeBlock>
      ) : null}

      {products.length || stacks.length ? (
        <HomeBlock
          name="take"
          id="catalogos"
          raised
          title={siteSay(locale, 'Abra a ficha antes de abrir o frasco.')}
          text={siteSay(locale, 'Classe, via, meia-vida, sequência e estrutura na mesma página, sem cadastro.')}
        >
          <div className="mt-6 grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
            <CompoundShowcase
              domains={domains}
              showcase={showcase}
              stacks={stacks}
              locale={locale}
            />
            <SheetAnatomy product={showcase.sheet()} locale={locale} />
          </div>
          {goals.length ? (
            <section className="mt-6" aria-labelledby="categorias">
              <h3 id="categorias" className="mb-3 text-lg font-semibold">{siteSay(locale, 'Encontre pela categoria')}</h3>
              <GoalFinder goals={goals} />
            </section>
          ) : null}
        </HomeBlock>
      ) : null}

      {muscles.length ? (
        <HomeBlock
          name="train"
          id="treina"
          tone={training}
          title={siteSay(locale, 'Escolha o músculo. O treino aparece.')}
          text={siteSay(locale, 'Toque no corpo ou no nome. Cada exercício abre a própria ficha.')}
        >
          <div className="mt-6"><HomeBody groups={muscles} color={domainGuides.exercise.color} list={SiteLocale.publicPath(locale, '/exercicios')} /></div>
          {programs ? (
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border pt-4" data-live-section="program">
              <a href={programs.href} data-domain="program" className="inline-flex items-center font-semibold text-[var(--act)] hover:underline">
                <span data-live-count="program">{`${programs.count} ${siteSay(locale, programs.unit)}`}</span>
              </a>
              {content.programs.slice(0, 4).map(({ id, title }) => (
                <a key={id} href={SiteLocale.publicPath(locale, `/programas/${encodeURIComponent(id)}`)} className="inline-flex items-center text-sm underline decoration-border underline-offset-4 hover:decoration-current">{title}</a>
              ))}
            </div>
          ) : null}
        </HomeBlock>
      ) : null}

      <HomeBlock
        name="day"
        id="apps"
        raised
        title={siteSay(locale, 'Um dia, os três juntos.')}
        text={`${siteSay(locale, 'O que você come, toma e treina cai no mesmo registro.')} ${appTotal} ${siteSay(locale, 'apps. Uma conta grátis.')}`}
      >
        <AppSuites />
      </HomeBlock>

      <HomeBlock
        name="tools"
        id="ferramentas"
        title={siteSay(locale, 'Faça a conta aqui.')}
        text={siteSay(locale, 'Calcule, compare e aprenda direto no navegador, de graça.')}
      >
        <OpenPages domains={domains} />
      </HomeBlock>

      <HomeBlock
        name="start"
        id="comecar"
        raised
        title={siteSay(locale, 'Seu grupo por perto. Sua saúde, cifrada.')}
        text={siteSay(locale, 'Compartilhe estoque e agenda com quem faz parte da sua rotina. Peso, exames e fotos ficam cifrados por grupo.')}
      >
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <SignUpCall />
          <Faq />
        </div>
      </HomeBlock>
    </main>
  );
}
