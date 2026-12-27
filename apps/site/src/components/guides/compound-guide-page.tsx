import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import type { Locale } from '@x-nurse/i18n';
import { catalog, type Product } from '../../lib/catalog';
import { requestLocale } from '../../lib/site-request-locale';
import SiteLocale from '../../lib/site-locale';
import {
  harmSignals, spreadForms, timedForms, type TimedForm,
} from '../../lib/compound-scenes';
import { domainGuides } from '../../lib/domain-guides';
import { timeLabel } from '../../lib/half-life';
import { harmCatalog, noHarm } from '../../lib/harm-control';
import type { HarmDomain } from '../../lib/harm-items';
import { objectives } from '../../lib/objectives';
import { CollateralIndex } from './collateral-groups';
import { GuideFrame, Heading, guideStage } from './guide-frame';
import { JarStage } from './jar-stage';
import { GuideSignals } from './signal-stage';
import { SupplyWeeks } from './supply-weeks';
import { TimeStage } from './time-stage';

type CompoundKind = 'steroid' | 'SARM' | 'supplement' | 'supply';
type World = {
  list: string; noun: string; questions: [string, string][];
  toy: (products: Product[], domain: HarmDomain) => ReactNode;
  /** The second scene: the whole domain at a glance. */
  glance: (products: Product[], domain: HarmDomain) => ReactNode;
};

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

const timed = (kind: 'steroid' | 'SARM', locale: Locale): Pick<World, 'toy' | 'glance'> => ({
  toy: (products) => {
    const forms = spreadForms(timedForms(products, locale), 9);
    return forms.length ? (
      <TimeStage figure={kind === 'SARM' ? 'dial' : 'ampoule'} forms={forms} color={domainGuides[kind].color} className={guideStage} />
    ) : null;
  },
  glance: (products) => <Ruler forms={timedForms(products, locale)} />,
});

const guideList = (locale: Locale, path: string) => SiteLocale.publicPath(locale, path);

const worldsFor = (locale: Locale): Record<CompoundKind, World> => ({
  steroid: {
    ...timed('steroid', locale),
    list: guideList(locale, '/esteroides'),
    noun: 'esteroides',
    questions: [
      ['O que a ampola mostra?', 'Quanto resta da substância, calculado da meia-vida da ficha.'],
      ['Por que o mesmo nome dura tempos diferentes?', 'O éster muda a velocidade. Propionato é rápido. Undecanoato é lento.'],
      ['O que é meia-vida?', 'O tempo até restar metade. Depois de duas, resta um quarto.'],
    ],
  },
  SARM: {
    ...timed('SARM', locale),
    list: guideList(locale, '/sarms'),
    noun: 'SARMs',
    questions: [
      ['O que cada barra mostra?', 'O que resta naquela hora do dia, calculado da meia-vida da ficha.'],
      ['Por que algumas barras quase não mudam?', 'A meia-vida é maior que um dia.'],
      ['Por que alguns não têm relógio?', 'A meia-vida em pessoas ainda não foi publicada. A ficha deles está na lista.'],
    ],
  },
  supplement: {
    list: guideList(locale, '/suplementos'),
    noun: 'suplementos',
    toy: (products) => {
      const jars = objectives(products, locale);
      return jars.length ? <JarStage objectives={jars} /> : null;
    },
    glance: (products) => {
      const jars = objectives(products, locale);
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
                <Link href={`${guideList(locale, '/suplementos')}?objetivo=${key}`} className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold">Ver os {items.length}<ArrowRight className="size-4" aria-hidden /></Link>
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
    list: guideList(locale, '/controle-de-danos'),
    noun: 'itens',
    toy: (products, domain) => (
      <GuideSignals
        signals={harmSignals(products, domain)}
        color={domainGuides.supply.color}
        className="lg:h-[max(34rem,calc(100dvh-17rem))]"
      />
    ),
    glance: (products, domain) => (
      <>
        <SupplyWeeks products={products} />
        <Ruler forms={timedForms(products, locale)} />
        <div className="mx-auto max-w-7xl px-4 py-16 lg:px-8">
          <CollateralIndex signals={harmSignals(products, domain)} />
        </div>
      </>
    ),
    questions: [
      ['Por onde começo?', 'Pelo colateral. O corpo mostra o ponto e a lista mostra o que se usa para ele. No catálogo dá para começar pelo composto em uso.'],
      ['O ponto mostra onde o item age?', 'Não. É um desenho para achar o colateral. O que está publicado sobre cada item fica na ficha.'],
      ['Quem diz que um composto causa um colateral?', 'Bulas da FDA e estudos publicados. Cada frase leva à fonte e diz se fala do composto ou da classe.'],
      ['De onde vêm as semanas?', 'Dos stacks publicados. O guia mostra quando cada item entra, sem dose.'],
      ['Só fármacos entram aqui?', 'Não. Entram fármacos, peptídeos, plantas e suplementos. Cada nome abre a ficha no catálogo dele.'],
      ['Por que não há esteroides aqui?', 'Porque eles têm catálogo próprio. Aqui fica o que é usado para controlar colaterais.'],
    ],
  },
});

/** The guide of one compound domain: its toy, the domain at a glance, and short answers. */
export async function CompoundGuidePage({ kind }: { kind: CompoundKind }) {
  const locale = await requestLocale();
  const domain = kind === 'supply' ? await harmCatalog()
    : { ...noHarm, items: await catalog.publicProducts(kind) };
  const products = domain.items;
  if (products.length === 0) notFound();
  const {
    list, noun, toy, glance, questions,
  } = worldsFor(locale)[kind];
  return (
    <GuideFrame kind={kind} list={list} action={`Ver os ${products.length} ${noun}`} toy={toy(products, domain)} questions={questions}>
      {glance(products, domain)}
    </GuideFrame>
  );
}
