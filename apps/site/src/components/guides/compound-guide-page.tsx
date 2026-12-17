import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { buttonVariants } from '@x-nurse/ui';
import { catalog, type Product } from '../../lib/catalog';
import {
  spreadForms, supplyDrawers, timedForms, type TimedForm,
} from '../../lib/compound-scenes';
import { domainGuides } from '../../lib/domain-guides';
import { timeLabel } from '../../lib/half-life';
import { objectives } from '../../lib/objectives';
import { DrawerStage } from './drawer-stage';
import { JarStage } from './jar-stage';
import { TimeStage } from './time-stage';

type CompoundKind = 'steroid' | 'SARM' | 'supplement' | 'supply';
type World = {
  list: string; noun: string; questions: [string, string][];
  toy: (products: Product[]) => ReactNode;
  /** The second scene: the whole domain at a glance. */
  glance: (products: Product[]) => ReactNode;
};

function Heading({ id, children }: { id: string; children: ReactNode }) {
  return <h2 id={id} className="public-display px-4 text-center text-3xl sm:text-6xl">{children}</h2>;
}

/** Every published half-life on one ruler; each step of the ruler is twice the one before. */
function Ruler({ forms }: { forms: TimedForm[] }) {
  const [first] = forms;
  const last = forms.at(-1);
  if (!first || !last || first === last) return null;
  const low = Math.min(...forms.map((form) => form.low)) / 1.4;
  const reach = Math.log((last.high * 1.05) / low);
  const place = (hours: number) => (Math.log(hours / low) / reach) * 100;
  return (
    <section className="mx-auto max-w-6xl px-4 py-16 lg:px-8" aria-labelledby="regua">
      <Heading id="regua">De {timeLabel(Math.min(...forms.map((form) => form.low)))} a {timeLabel(last.high)}.</Heading>
      <ol className="mt-10 space-y-1.5">
        {forms.map((form) => (
          <li key={`${form.slug}-${form.form}`}>
            <Link href={form.href} className="group grid min-h-11 items-center gap-x-4 rounded-lg px-2 hover:bg-elevated/50 grid-cols-[minmax(0,1fr)_6rem] sm:grid-cols-[15rem_minmax(0,1fr)_6rem]">
              <span className="truncate text-sm font-semibold group-hover:text-[var(--domain)]">{form.name}{form.form ? <span className="font-normal text-muted"> {form.form}</span> : null}</span>
              <span className="relative order-last col-span-2 h-5 sm:order-none sm:col-span-1 sm:h-7">
                <span className="absolute inset-y-2 left-0 sm:inset-y-2.5 rounded-full bg-[color-mix(in_srgb,var(--domain)_25%,transparent)]" style={{ width: `${place(form.low)}%` }} aria-hidden />
                <span className="absolute inset-y-1 min-w-3 sm:inset-y-1.5 sm:min-w-4 rounded-full bg-[var(--domain)]" style={{ left: `${place(form.low)}%`, width: `${place(form.high) - place(form.low)}%` }} aria-hidden />
              </span>
              <span className="text-right text-xs text-muted">{form.range}</span>
            </Link>
          </li>
        ))}
      </ol>
      <p className="mt-6 text-center text-sm text-muted">Meia-vida publicada em cada ficha.</p>
    </section>
  );
}

const timed = (kind: 'steroid' | 'SARM'): Pick<World, 'toy' | 'glance'> => ({
  toy: (products) => {
    const forms = spreadForms(timedForms(products), 9);
    return forms.length ? (
      <TimeStage figure={kind === 'SARM' ? 'dial' : 'ampoule'} forms={forms} color={domainGuides[kind].color} className="h-[min(52svh,36rem)] min-h-80" />
    ) : null;
  },
  glance: (products) => <Ruler forms={timedForms(products)} />,
});

const worlds: Record<CompoundKind, World> = {
  steroid: {
    ...timed('steroid'),
    list: '/esteroides',
    noun: 'esteroides',
    questions: [
      ['O que a ampola mostra?', 'Quanto resta da substância, calculado da meia-vida da ficha.'],
      ['Por que o mesmo nome dura tempos diferentes?', 'O éster muda a velocidade. Propionato é rápido. Undecanoato é lento.'],
      ['O que é meia-vida?', 'O tempo até restar metade. Depois de duas, resta um quarto.'],
    ],
  },
  SARM: {
    ...timed('SARM'),
    list: '/sarms',
    noun: 'SARMs',
    questions: [
      ['O que cada barra mostra?', 'O que resta naquela hora do dia, calculado da meia-vida da ficha.'],
      ['Por que algumas barras quase não mudam?', 'A meia-vida é maior que um dia.'],
      ['Por que alguns não têm relógio?', 'A meia-vida em pessoas ainda não foi publicada. A ficha deles está na lista.'],
    ],
  },
  supplement: {
    list: '/suplementos',
    noun: 'suplementos',
    toy: (products) => {
      const jars = objectives(products);
      return jars.length ? <JarStage objectives={jars} /> : null;
    },
    glance: (products) => {
      const jars = objectives(products);
      return jars.length ? (
        <section className="mx-auto max-w-7xl px-4 py-16 lg:px-8" aria-labelledby="podio">
          <Heading id="podio">Os três primeiros de cada pote.</Heading>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {jars.map(({
              key, label, color, items,
            }) => (
              <li key={key} className="rounded-3xl border p-6" style={{ borderColor: color, background: `linear-gradient(180deg, color-mix(in srgb, ${color} 18%, transparent), transparent)` }}>
                <h3 className="public-display text-3xl" style={{ color }}>{label}</h3>
                <ol className="mt-4 space-y-1">
                  {items.slice(0, 3).map((item) => (
                    <li key={item.slug}><Link href={item.href} className="flex min-h-11 items-center justify-between gap-3 border-b border-border text-lg hover:text-[var(--domain)]">{item.name}<span className="public-display" style={{ color }}>{item.score}</span></Link></li>
                  ))}
                </ol>
                <Link href={`/suplementos?objetivo=${key}`} className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold">Ver os {items.length}<ArrowRight className="size-4" aria-hidden /></Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null;
    },
    questions: [
      ['De onde vem a nota?', 'Da ficha de cada suplemento, de 0 a 10. Entra no pote quem tem 3 ou mais.'],
      ['Um suplemento pode estar em dois potes?', 'Sim. Ele cai em cada pote em que a nota chega a 3.'],
    ],
  },
  supply: {
    list: '/insumos',
    noun: 'insumos',
    toy: (products) => (
      <DrawerStage drawers={supplyDrawers(products)} color={domainGuides.supply.color} />
    ),
    glance: (products) => (
      <section className="mx-auto max-w-7xl px-4 py-16 lg:px-8" aria-labelledby="tudo">
        <Heading id="tudo">Tudo aberto.</Heading>
        <ul className="mt-10 gap-4 sm:columns-2 lg:columns-4">
          {supplyDrawers(products).map(({ label, items }) => (
            <li key={label} className="mb-4 break-inside-avoid rounded-2xl border border-border border-t-4 border-t-[var(--domain)] bg-card p-5">
              <h3 className="public-display text-xl">{label}</h3>
              <ul className="mt-2">
                {items.map((item) => <li key={item.slug}><Link href={item.href} className="flex min-h-11 items-center text-muted hover:text-[var(--domain)]">{item.name}</Link></li>)}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    ),
    questions: [
      ['O que decide a gaveta?', 'A classe publicada na ficha de cada insumo.'],
      ['Onde eles entram?', 'Nos stacks. A ficha de cada insumo lista os stacks em que ele aparece.'],
    ],
  },
};

/** The guide of one compound domain: its toy, the domain at a glance, and short answers. */
export async function CompoundGuidePage({ kind }: { kind: CompoundKind }) {
  const products = await catalog.publicProducts(kind);
  if (products.length === 0) notFound();
  const { color, line } = domainGuides[kind];
  const {
    list, noun, toy, glance, questions,
  } = worlds[kind];
  return (
    <main style={{ '--domain': color } as CSSProperties} data-design="domain-guide" data-domain-guide={kind}>
      <section className="relative overflow-hidden pb-10 pt-8" aria-labelledby="guia-titulo">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_55%_at_50%_35%,color-mix(in_srgb,var(--domain)_20%,transparent),transparent)]" aria-hidden />
        <h1 id="guia-titulo" className="public-display px-4 text-center text-4xl sm:text-6xl">{line}</h1>
        {toy(products)}
        <p className="mt-8 px-4 text-center">
          <Link href={list} className={buttonVariants({ size: 'lg' })}>Ver os {products.length} {noun}<ArrowRight className="size-4" aria-hidden /></Link>
        </p>
      </section>
      {glance(products)}
      <section className="mx-auto max-w-3xl px-4 py-16" aria-labelledby="perguntas">
        <h2 id="perguntas" className="public-display text-3xl sm:text-5xl">Perguntas rápidas</h2>
        <dl className="mt-8 divide-y divide-border border-y border-border">
          {questions.map(([question, answer]) => (
            <div key={question} className="py-5">
              <dt className="text-lg font-semibold">{question}</dt>
              <dd className="mt-1 text-muted">{answer}</dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
