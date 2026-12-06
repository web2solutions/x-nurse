import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, BookOpen, Clock, Droplets, FlaskConical, Package, Plus, Scale, Snowflake, Syringe, Timer } from 'lucide-react';
import { Badge, Card, CardContent, CardHeader, CardTitle, Disclaimer, TBody, TD, TH, THead, TR, Table, buttonVariants, cn } from '@x-nurse/ui';
import { categoryName, findProduct, products, reconstitutionRows, type ProductType } from '@x-nurse/fixtures';
import { ReconstitutionCalc } from './reconstitution-calc';
import { gradeVariant, ProductCard, productHref } from './product-card';
import { APP_URL } from '../lib/urls';

const sections = [
  ['visao-geral', 'Visão geral'], ['mecanismo', 'Mecanismo'], ['uso', 'Uso e doses'], ['reconstituicao', 'Reconstituição'],
  ['riscos', 'Riscos e contraindicações'], ['referencias', 'Referências'],
] as const;

export function ProductPage({ slug, type }: { slug: string; type: ProductType }) {
  const p = findProduct(slug);
  if (!p || p.type !== type || p.status !== 'published') notFound();
  const back = type === 'peptide' ? ['/peptideos', 'Peptídeos'] : ['/suplementos', 'Suplementos'];
  const facts = [
    [<Clock key="i" />, 'Meia-vida', p.halfLife], [<Package key="i" />, 'Apresentação', p.vialSize], [<Scale key="i" />, 'Dose usual', p.commonDose],
    [<Timer key="i" />, 'Frequência', p.frequency], [<Syringe key="i" />, 'Via', p.route], [<Snowflake key="i" />, 'Armazenamento', p.storage],
    [<Droplets key="i" />, 'Validade reconstituído', p.reconstitutedShelfLife], [<FlaskConical key="i" />, 'Massa molar', p.molarMass],
  ] as const;
  const related = products.filter((x) => x.category === p.category && x.slug !== p.slug && x.status === 'published').slice(0, 3);
  const jsonLd = { '@context': 'https://schema.org', '@type': 'Drug', name: p.name, alternateName: p.synonyms, description: p.summary };
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 lg:px-8">
      {/* eslint-disable-next-line react/no-danger */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <nav aria-label="Trilha" className="mb-6 flex items-center gap-2 text-sm text-muted">
        <Link href={back[0]} className="inline-flex items-center gap-1 hover:text-foreground"><ArrowLeft className="size-4" aria-hidden />{back[1]}</Link>
        <span aria-hidden>/</span><span>{categoryName(p.category)}</span>
      </nav>

      <header className="grid gap-6 border-b border-border pb-8 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <div className="flex flex-wrap gap-1.5">
            <Badge variant={gradeVariant(p.evidenceGrade)}>Evidência {p.evidenceGrade}</Badge>
            <Badge variant={gradeVariant(p.safetyGrade)}>Segurança {p.safetyGrade}</Badge>
            <Badge variant="secondary">{p.regulatoryStatus}</Badge>
          </div>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight">{p.name}</h1>
          <p className="mt-1 text-sm text-subtle">{p.synonyms.join(' · ')} · <span className="font-mono">{p.formula}</span></p>
          <p className="mt-4 max-w-2xl text-lg text-muted">{p.summary}</p>
        </div>
        <div className="flex gap-2">
          <a href={`${APP_URL}/estoque?adicionar=${p.slug}`} className={buttonVariants({ size: 'lg' })}><Plus /> Adicionar ao meu estoque</a>
          <Link href={`/comparar?a=${p.slug}`} className={buttonVariants({ variant: 'outline', size: 'lg' })}>Comparar</Link>
        </div>
      </header>

      <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4">
        {facts.map(([icon, label, value]) => (
          <div key={label} className="bg-card p-4">
            <dt className="flex items-center gap-1.5 text-xs text-subtle [&_svg]:size-3.5">{icon}{label}</dt>
            <dd className="mt-1 text-sm font-medium">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-10 grid gap-10 lg:grid-cols-[200px_1fr_340px]">
        <nav aria-label="Seções" className="hidden lg:block">
          <ul className="sticky top-24 space-y-1 border-l border-border text-sm">
            {sections.map(([id, label]) => <li key={id}><a href={`#${id}`} className="-ml-px block border-l border-transparent py-1 pl-4 text-muted hover:border-primary hover:text-foreground">{label}</a></li>)}
          </ul>
        </nav>

        <article className="min-w-0 space-y-12 text-[15px] leading-relaxed">
          <section id="visao-geral" className="scroll-mt-24">
            <h2 className="mb-3 text-xl font-semibold">Visão geral</h2>
            <p className="text-muted">{p.summary} Classe: {p.peptideClass}. Situação regulatória: {p.regulatoryStatus.toLowerCase()}.</p>
          </section>
          <section id="mecanismo" className="scroll-mt-24">
            <h2 className="mb-3 text-xl font-semibold">Mecanismo</h2>
            <p className="text-muted">{p.mechanism}</p>
          </section>
          <section id="uso" className="scroll-mt-24">
            <h2 className="mb-3 text-xl font-semibold">Uso e doses descritas</h2>
            <p className="mb-4 text-muted">Faixas descritas na literatura e em relatos de uso. Não são recomendação.</p>
            <Table>
              <THead><TR><TH>Nível</TH><TH>Dose</TH><TH>Frequência</TH><TH>Duração</TH><TH>Fonte</TH></TR></THead>
              <TBody>
                {[['Inicial', '250 mcg', 'Diária', '4 semanas', 'Relatos'], ['Intermediário', '500 mcg', 'Diária', '6 semanas', 'Relatos'], ['Estudo', '10 mcg/kg', 'Diária', '—', 'Pré-clínico']].map((r) => (
                  <TR key={r[0]}>{r.map((c, i) => <TD key={c} className={i === 1 ? 'font-mono tabular-nums' : ''}>{c}</TD>)}</TR>
                ))}
              </TBody>
            </Table>
          </section>
          <section id="reconstituicao" className="scroll-mt-24">
            <h2 className="mb-3 text-xl font-semibold">Reconstituição</h2>
            <Table>
              <THead><TR><TH>Frasco</TH><TH>Água bacteriostática</TH><TH>Concentração</TH><TH>Dose</TH><TH className="text-right">Seringa U-100</TH></TR></THead>
              <TBody>
                {reconstitutionRows.map((r) => (
                  <TR key={`${r.vialMg}-${r.waterMl}`} className="font-mono tabular-nums">
                    <TD>{r.vialMg} mg</TD><TD>{r.waterMl} ml</TD><TD>{r.mgPerMl.toFixed(1)} mg/ml</TD><TD>{r.doseMcg} mcg</TD><TD className="text-right text-primary">{r.units} UI</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </section>
          <section id="riscos" className="scroll-mt-24">
            <h2 className="mb-3 text-xl font-semibold">Riscos e contraindicações</h2>
            <ul className="list-disc space-y-1.5 pl-5 text-muted marker:text-accent">
              <li>Dados de segurança em humanos limitados ou ausentes para uso prolongado.</li>
              <li>Reações no local de aplicação: vermelhidão, coceira, nódulo.</li>
              <li>Evite durante gestação, lactação e na presença de neoplasia ativa.</li>
            </ul>
          </section>
          <section id="referencias" className="scroll-mt-24">
            <h2 className="mb-3 flex items-center gap-2 text-xl font-semibold"><BookOpen className="size-5 text-primary" aria-hidden />Referências</h2>
            <ol className="list-decimal space-y-2 pl-5 text-sm text-muted">
              <li>Autor A, Autor B. Título do estudo de exemplo. <i>Revista</i>. 2019;12(3):45–52.</li>
              <li>Autor C et al. Outro estudo de exemplo. <i>Revista</i>. 2022;8:101–110.</li>
            </ol>
          </section>
          <Disclaimer />
        </article>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardHeader><CardTitle>Calculadora de reconstituição</CardTitle></CardHeader>
            <CardContent><ReconstitutionCalc compact /></CardContent>
          </Card>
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{related.map((r) => <ProductCard key={r.slug} p={r} />)}</div>
        </section>
      ) : null}
    </main>
  );
}

export function productParams(type: ProductType) {
  return products.filter((p) => p.type === type && p.status === 'published').map((p) => ({ slug: p.slug }));
}

export function productMeta(slug: string) {
  const p = findProduct(slug);
  return p ? { title: p.name, description: p.summary, alternates: { canonical: productHref(p) } } : {};
}
