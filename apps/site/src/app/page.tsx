import Link from 'next/link';
import { ArrowRight, Atom, Beaker, CalendarCheck, Calculator, Dna, Droplets, FlaskConical, Package, Pill, Search, ShieldCheck, Users } from 'lucide-react';
import { Badge, buttonVariants, cn } from '@x-nurse/ui';
import { ProductCard } from '../components/product-card';
import { Faq } from '../components/faq';
import { HeroArt } from '../components/illustrations';
import { catalog, categoryName } from '../lib/catalog';
import { APP_URL } from '../lib/urls';

const features = [
  { icon: <Package />, title: 'Estoque com validade', text: 'Frascos lacrados e reconstituídos, quanto resta e quando vence.' },
  { icon: <CalendarCheck />, title: 'Agenda de doses', text: 'Protocolos viram agenda. Confirme, pule ou desfaça em um toque.' },
  { icon: <Calculator />, title: 'Cálculos certos', text: 'Concentração, unidades na seringa U-100 e blends sem planilha.' },
  { icon: <Users />, title: 'Para o seu grupo', text: 'Compartilhe estoque e agenda com quem mora com você.' },
];

const categoryIcons = [Beaker, Dna, Droplets, FlaskConical, Atom, Pill];

export const dynamic = 'force-dynamic';

export default async function Home() {
  const [products, categories] = await Promise.all([catalog.publicProducts(), catalog.publicCategories()]);
  const featured = products.slice(0, 6);
  const peptides = products.filter((p) => p.type !== 'supplement').length;
  const supplements = products.length - peptides;
  // Never announce an empty shelf: a zero count hides its part of the badge.
  const tally = [
    peptides ? `${peptides} ${peptides === 1 ? 'peptídeo' : 'peptídeos'}` : '',
    supplements ? `${supplements} ${supplements === 1 ? 'suplemento' : 'suplementos'}` : '',
  ].filter(Boolean).join(' · ');
  const counts = new Map<string, number>();
  products.forEach((p) => counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1));
  const listed = categories.filter((c) => counts.has(c.id));
  return (
    <main>
      <section className="relative overflow-hidden border-b border-border">
        <div className="bg-grid absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" aria-hidden />
        <HeroArt className="pointer-events-none absolute -right-24 top-1/2 hidden w-[520px] -translate-y-1/2 opacity-70 lg:block" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:py-20 lg:grid-cols-[1.1fr_1fr] lg:px-8 lg:py-28">
          <div>
            {tally ? <Badge className="mb-5"><FlaskConical className="size-3" aria-hidden /> {tally}</Badge> : null}
            <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">
              Seu protocolo,<br /><span className="text-primary">medido com precisão.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted">
              Consulte o catálogo, calcule a reconstituição e organize estoque, protocolos e doses do seu grupo. Grátis, em português e inglês.
            </p>
            <form action="/peptideos" className="mt-8 flex max-w-xl gap-2" role="search">
              <label htmlFor="q" className="sr-only">Buscar no catálogo</label>
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
                <input id="q" name="q" placeholder="Buscar BPC-157, semaglutida, creatina…" className="h-12 w-full rounded-lg border border-input bg-surface pl-10 pr-3 text-sm placeholder:text-muted" />
              </div>
              <button type="submit" className={buttonVariants({ size: 'lg' })}>Buscar</button>
            </form>
            <div className="mt-6 flex flex-wrap gap-3 text-sm">
              <a href={`${APP_URL}/criar-conta`} className={buttonVariants({ size: 'lg' })}>Começar grátis <ArrowRight /></a>
              <Link href="/calculadoras" className={buttonVariants({ variant: 'outline', size: 'lg' })}>Abrir calculadoras</Link>
            </div>
          </div>
          <div className="glow relative rounded-2xl border border-border bg-card p-5" aria-label="Prévia do app">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Hoje · Casa Ribeiro</p>
              <Badge variant="warning">1 atrasada</Badge>
            </div>
            <ul className="mt-4 space-y-2">
              {[['07:30', 'BPC-157', '250 mcg · 5 UI', 'success'], ['12:00', 'Ipamorelina', '200 mcg · 4 UI', 'warning'], ['21:30', 'Ipamorelina', '200 mcg · 4 UI', 'secondary']].map(([t, n, d, v]) => (
                <li key={t} className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3">
                  <span className="font-mono text-sm text-muted tabular-nums">{t}</span>
                  <div className="flex-1"><p className="text-sm font-medium">{n}</p><p className="text-xs text-muted">{d}</p></div>
                  <Badge variant={v as 'success'}>{v === 'success' ? 'Feita' : v === 'warning' ? 'Atrasada' : 'Pendente'}</Badge>
                </li>
              ))}
            </ul>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[['62%', 'BPC-157'], ['4 d', 'Ipamorelina'], ['206 d', 'Semaglutida']].map(([v, l]) => (
                <div key={l} className="rounded-lg bg-elevated p-2.5"><p className="font-mono text-lg font-semibold tabular-nums">{v}</p><p className="text-[11px] text-muted">{l}</p></div>
              ))}
            </div>
          </div>
        </div>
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

      <section className="mx-auto max-w-7xl px-4 lg:px-8">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-primary">Catálogo</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight">Mais consultados</h2>
          </div>
          <Link href="/peptideos" className={buttonVariants({ variant: 'link' })}>Ver todos <ArrowRight /></Link>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {featured.map((p) => <ProductCard key={p.id} p={p} category={categoryName(categories, p.categoryId)} />)}
        </div>
      </section>

      {listed.length ? (
        <section className="mx-auto mt-16 max-w-7xl px-4 lg:mt-20 lg:px-8">
          <h2 className="text-2xl font-semibold tracking-tight">Categorias</h2>
          <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            {listed.map((c, i) => {
              const Icon = categoryIcons[i % categoryIcons.length]!;
              return (
                <Link key={c.id} href={`/peptideos?categoria=${c.slug}`} className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3.5 text-sm hover:border-primary/40">
                  <Icon className="size-4 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1 break-words leading-snug">{c.namePt}</span>
                  <span className="shrink-0 font-mono text-xs text-muted">{counts.get(c.id)}</span>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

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
