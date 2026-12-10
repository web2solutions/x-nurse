import Link from 'next/link';
import {
  ArrowRight, Atom, Beaker, CalendarCheck, Calculator, Dna, Droplets,
  FlaskConical, Package, Pill, Search, ShieldCheck, Users,
} from 'lucide-react';
import { Badge, buttonVariants, cn } from '@x-nurse/ui';
import { ProductCard } from '../components/product-card';
import { Faq } from '../components/faq';
import { HeroArt } from '../components/illustrations';
import {
  catalog, categoryName, publishedSections, sectionOf,
} from '../lib/catalog';
import { APP_URL } from '../lib/urls';
import { FeatureExplorer } from '../components/UI/feature-explorer';
import { SequenceStrip, ToolsGrid } from '../components/home-blocks';
import { DoseLab, GoalFinder, type LabVial } from '../components/home-lab';

const features = [
  { icon: <Package />, title: 'Estoque com validade', text: 'Frascos lacrados e reconstituídos, quanto resta e quando vence.' },
  { icon: <CalendarCheck />, title: 'Agenda de doses', text: 'Protocolos viram agenda. Confirme, pule ou desfaça em um toque.' },
  { icon: <Calculator />, title: 'Cálculos certos', text: 'Concentração, unidades na seringa U-100 e blends sem planilha.' },
  { icon: <Users />, title: 'Para o seu grupo', text: 'Compartilhe estoque e agenda com quem mora com você.' },
];

const categoryIcons = [Beaker, Dna, Droplets, FlaskConical, Atom, Pill];

export const dynamic = 'force-dynamic';

export default async function Home() {
  const [all, categories, sections] = await Promise.all([
    catalog.publicProducts(), catalog.publicCategories(), publishedSections(),
  ]);
  // Only products a public catalog page lists are shown or counted here (005/FR-002).
  const products = all.filter((p) => sectionOf(p.type));
  const featured = products.slice(0, 6);
  const countOf = (type: 'peptide' | 'steroid' | 'supplement') => (
    products.filter((p) => p.type === type).length
  );
  const peptides = countOf('peptide');
  const steroids = countOf('steroid');
  const supplements = countOf('supplement');
  const search = sections[0]?.href;
  // Never announce an empty shelf: a zero count hides its part of the badge.
  const tally = [
    peptides ? `${peptides} ${peptides === 1 ? 'peptídeo' : 'peptídeos'}` : '',
    steroids ? `${steroids} ${steroids === 1 ? 'esteroide' : 'esteroides'}` : '',
    supplements ? `${supplements} ${supplements === 1 ? 'suplemento' : 'suplementos'}` : '',
  ].filter(Boolean).join(' · ');
  const counts = new Map<string, number>();
  const homes = new Map<string, string>();
  products.forEach((p) => {
    if (!p.categoryId) return;
    counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
    if (!homes.has(p.categoryId)) homes.set(p.categoryId, sectionOf(p.type)!.href);
  });
  const listed = categories.filter((c) => counts.has(c.id));
  // H1: only presentations published as a plain "N mg" feed the lab; doses never do.
  const vials: LabVial[] = products.flatMap((p) => {
    const match = p.type === 'peptide' ? /^(\d+(?:[.,]\d+)?)\s*mg$/iu.exec(p.facts.vialSize ?? '') : null;
    return match ? [{ slug: p.slug, name: p.name, mg: Number((match[1] ?? '').replace(',', '.')) }] : [];
  }).slice(0, 6);
  const goals = listed.map((c) => ({
    slug: c.slug,
    name: c.namePt,
    href: homes.get(c.id) ?? '/peptideos',
    total: counts.get(c.id) ?? 0,
    strong: products.filter((p) => p.categoryId === c.id && p.facts.evidenceGrade === 'A').length,
  }));
  return (
    <main>
      <section className="relative overflow-hidden border-b border-border py-1" data-design="public-home-hero">
        <div className="bg-grid absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" aria-hidden />
        <HeroArt className="pointer-events-none absolute -right-24 top-1/2 hidden w-[520px] -translate-y-1/2 opacity-70 lg:block" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:py-20 lg:grid-cols-[1.1fr_1fr] lg:px-8 lg:py-28">
          <div>
            {tally ? <Badge className="mb-5"><FlaskConical className="size-3" aria-hidden /> {tally}</Badge> : null}
            <p className="public-kicker mb-3">Catálogo público · dados editoriais</p>
            <h1 className="public-display text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">
              Seu protocolo,<br /><span className="text-primary">medido com precisão.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted">
              Consulte o catálogo, calcule a reconstituição e organize estoque, protocolos e doses
              do seu grupo. Grátis, em português e inglês.
            </p>
            {search ? (
              <form action={search} className="mt-8 flex max-w-xl gap-2" role="search">
                <label htmlFor="q" className="sr-only">Buscar no catálogo</label>
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
                  <input id="q" name="q" placeholder="Buscar BPC-157, semaglutida, creatina…" className="h-12 w-full rounded-lg border border-input bg-surface pl-10 pr-3 text-sm placeholder:text-muted" />
                </div>
                <button type="submit" className={buttonVariants({ size: 'lg' })}>Buscar</button>
              </form>
            ) : null}
            <div className="mt-6 flex flex-wrap gap-3 text-sm">
              <a href={`${APP_URL}/criar-conta`} className={buttonVariants({ size: 'lg' })}>Começar grátis <ArrowRight /></a>
              <Link href="/calculadoras" className={buttonVariants({ variant: 'outline', size: 'lg' })}>Abrir calculadoras</Link>
            </div>
          </div>
          <section className="min-w-0" aria-label="Como funciona">
            <FeatureExplorer catalogHref={search} />
            <p className="mt-3 text-xs text-muted">Conteúdo público, versionado e sem recomendação pessoal</p>
          </section>
        </div>
      </section>

      {products.length ? (
        <section className="mx-auto max-w-7xl px-4 pt-10 lg:px-8 lg:pt-14" aria-label="Estado do catálogo">
          <dl className="grid gap-3 sm:grid-cols-3">
            {[
              ['Fichas publicadas', products.length],
              ['Categorias com conteúdo', listed.length],
              ['Catálogos ativos', sections.length],
            ].map(([label, value]) => (
              <div key={label} className="public-metric flex items-center justify-between gap-4">
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <section className="mx-auto max-w-7xl px-4 pt-16 lg:px-8 lg:pt-20" aria-labelledby="laboratorio">
        <p className="public-kicker">Laboratório</p>
        <h2 id="laboratorio" className="public-display mt-1 text-2xl font-semibold tracking-tight">Veja a conta da seringa ao vivo</h2>
        <p className="mt-2 max-w-2xl text-sm text-muted">Mude o frasco, o diluente e a quantidade. Tudo é calculado no seu navegador.</p>
        <div className="mt-6"><DoseLab vials={vials} /></div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 lg:px-8 lg:py-20">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <div key={f.title} className="flex gap-4 rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/30">
              <span className="inline-flex h-fit rounded-lg bg-primary/10 p-2 text-primary [&_svg]:size-5">{f.icon}</span>
              <div>
                <h2 className="font-semibold">{f.title}</h2>
                <p className="mt-1 text-sm text-muted">{f.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {featured.length ? (
        <section className="mx-auto max-w-7xl px-4 lg:px-8">
          <div className="flex items-end justify-between">
            <div>
              <p className="public-kicker">Catálogo</p>
              <h2 className="public-display mt-1 text-2xl font-semibold tracking-tight">Publicados no catálogo</h2>
            </div>
            {search ? <Link href={search} className={buttonVariants({ variant: 'link' })}>Ver todos <ArrowRight /></Link> : null}
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((p) => (
              <ProductCard key={p.id} p={p} category={categoryName(categories, p.categoryId)} />
            ))}
          </div>
        </section>
      ) : null}

      <SequenceStrip products={products} />

      {goals.length ? (
        <section className="mx-auto mt-16 max-w-7xl px-4 lg:mt-20 lg:px-8" aria-labelledby="objetivo">
          <p className="public-kicker">Por objetivo</p>
          <h2 id="objetivo" className="public-display mt-1 text-2xl font-semibold tracking-tight">O que você procura?</h2>
          <div className="mt-6"><GoalFinder goals={goals} /></div>
        </section>
      ) : null}

      {listed.length ? (
        <section className="mx-auto mt-16 max-w-7xl px-4 lg:mt-20 lg:px-8">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="public-kicker">Mapa do catálogo</p>
              <h2 className="public-display mt-1 text-2xl font-semibold tracking-tight">Categorias</h2>
            </div>
            <p className="hidden max-w-xs text-right text-sm text-muted sm:block">Explore apenas categorias com fichas publicadas.</p>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            {listed.map((c, i) => {
              const Icon = categoryIcons[i % categoryIcons.length]!;
              return (
                <Link key={c.id} href={`${homes.get(c.id)}?categoria=${c.slug}`} className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3.5 text-sm hover:border-primary/40">
                  <Icon className="size-4 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1 break-words leading-snug">{c.namePt}</span>
                  <span className="shrink-0 font-mono text-xs text-muted">{counts.get(c.id)}</span>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      <ToolsGrid />

      <Faq />

      <section className="mx-auto mt-16 max-w-7xl px-4 lg:mt-20 lg:px-8">
        <div className="relative overflow-hidden rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/10 via-card to-card p-8 sm:p-12">
          <ShieldCheck className="absolute -right-6 -top-6 size-40 text-primary/10" aria-hidden />
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Seus dados de saúde, cifrados.</h2>
          <p className="mt-3 max-w-xl text-muted">Peso, exames e fotos ficam cifrados por grupo. Nem o suporte vê sem um motivo registrado.</p>
          <a href={`${APP_URL}/criar-conta`} className={cn(buttonVariants({ size: 'lg' }), 'mt-6')}>Criar conta grátis</a>
        </div>
      </section>
    </main>
  );
}
