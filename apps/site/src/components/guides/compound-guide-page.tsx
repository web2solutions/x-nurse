import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import type { Locale } from '@x-nurse/i18n';
import Link from '../page-link';
import { siteSay } from '../../lib/site-say';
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
async function Ruler({ forms }: { forms: TimedForm[] }) {
  const locale = await requestLocale();

  const [first] = forms;
  const last = forms.at(-1);
  if (!first || !last || first === last) return null;
  const low = Math.min(...forms.map((form) => form.low)) / 1.4;
  const reach = Math.log((last.high * 1.05) / low);
  const place = (hours: number) => (Math.log(hours / low) / reach) * 100;
  return (
    <section className="mx-auto max-w-6xl px-4 py-16 lg:px-8" aria-labelledby="regua">
      <Heading id="regua">{siteSay(locale, 'De')} {timeLabel(Math.min(...forms.map((form) => form.low)), locale)} {siteSay(locale, 'a')} {timeLabel(last.high, locale)}.</Heading>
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
      <p className="mt-6 text-center text-sm text-muted">{siteSay(locale, 'Meia-vida publicada em cada ficha.')}</p>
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
      [siteSay(locale, 'O que a ampola mostra?'), siteSay(locale, 'Quanto resta da substância, calculado da meia-vida da ficha.')],
      [siteSay(locale, 'Por que o mesmo nome dura tempos diferentes?'), siteSay(locale, 'O éster muda a velocidade. Propionato é rápido. Undecanoato é lento.')],
      [siteSay(locale, 'O que é meia-vida?'), siteSay(locale, 'O tempo até restar metade. Depois de duas, resta um quarto.')],
    ],
  },
  SARM: {
    ...timed('SARM', locale),
    list: guideList(locale, '/sarms'),
    noun: 'SARMs',
    questions: [
      [siteSay(locale, 'O que cada barra mostra?'), siteSay(locale, 'O que resta naquela hora do dia, calculado da meia-vida da ficha.')],
      [siteSay(locale, 'Por que algumas barras quase não mudam?'), siteSay(locale, 'A meia-vida é maior que um dia.')],
      [siteSay(locale, 'Por que alguns não têm relógio?'), siteSay(locale, 'A meia-vida em pessoas ainda não foi publicada. A ficha deles está na lista.')],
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
          <Heading id="podio">{siteSay(locale, 'Os três primeiros de cada pote.')}</Heading>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {jars.map(({
              key, label, color, items,
            }) => (
              <li key={key} className="rounded-3xl border p-6" style={{ borderColor: color, background: `linear-gradient(180deg, color-mix(in srgb, ${color} 18%, transparent), transparent)` }}>
                <h3 className="public-display text-3xl" style={{ color }}>{siteSay(locale, label)}</h3>
                <ol className="mt-4 space-y-1">
                  {items.slice(0, 3).map((item) => (
                    <li key={item.slug}><Link href={item.href} className="flex min-h-11 items-center justify-between gap-3 border-b border-border text-lg hover:text-[var(--domain)]">{item.name}<span className="public-display" style={{ color }}>{item.score}</span></Link></li>
                  ))}
                </ol>
                <Link href={`${guideList(locale, '/suplementos')}?objetivo=${key}`} className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold">{siteSay(locale, 'Ver os')} {items.length}<ArrowRight className="size-4" aria-hidden /></Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null;
    },
    questions: [
      [siteSay(locale, 'De onde vem a nota?'), siteSay(locale, 'Da ficha de cada suplemento, de 0 a 10. Entra no pote quem tem 3 ou mais.')],
      [siteSay(locale, 'Um suplemento pode estar em dois potes?'), siteSay(locale, 'Sim. Ele cai em cada pote em que a nota chega a 3.')],
    ],
  },
  supply: {
    list: guideList(locale, '/controle-de-danos'),
    noun: 'itens',
    toy: (products, domain) => (
      <GuideSignals
        signals={harmSignals(products, domain, locale)}
        color={domainGuides.supply.color}
        locale={locale}
        className="lg:h-[max(34rem,calc(100dvh-17rem))]"
      />
    ),
    glance: (products, domain) => (
      <>
        <SupplyWeeks products={products} />
        <Ruler forms={timedForms(products, locale)} />
        <div className="mx-auto max-w-7xl px-4 py-16 lg:px-8">
          <CollateralIndex signals={harmSignals(products, domain, locale)} locale={locale} />
        </div>
      </>
    ),
    questions: [
      [siteSay(locale, 'Por onde começo?'), siteSay(locale, 'Pelo colateral. O corpo mostra o ponto e a lista mostra o que se usa para ele. No catálogo dá para começar pelo composto em uso.')],
      [siteSay(locale, 'O ponto mostra onde o item age?'), siteSay(locale, 'Não. É um desenho para achar o colateral. O que está publicado sobre cada item fica na ficha.')],
      [siteSay(locale, 'Quem diz que um composto causa um colateral?'), siteSay(locale, 'Bulas da FDA e estudos publicados. Cada frase leva à fonte e diz se fala do composto ou da classe.')],
      [siteSay(locale, 'De onde vêm as semanas?'), siteSay(locale, 'Dos stacks publicados. O guia mostra quando cada item entra, sem dose.')],
      [siteSay(locale, 'Só fármacos entram aqui?'), siteSay(locale, 'Não. Entram fármacos, peptídeos, plantas e suplementos. Cada nome abre a ficha no catálogo dele.')],
      [siteSay(locale, 'Por que não há esteroides aqui?'), siteSay(locale, 'Porque eles têm catálogo próprio. Aqui fica o que é usado para controlar colaterais.')],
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
    <GuideFrame locale={locale} kind={kind} list={list} action={`${siteSay(locale, 'Ver os')} ${products.length} ${siteSay(locale, noun)}`} toy={toy(products, domain)} questions={questions}>
      {glance(products, domain)}
    </GuideFrame>
  );
}
