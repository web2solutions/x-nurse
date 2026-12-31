'use client';

import { useEffect, useState } from 'react';
import type { Locale } from '@x-nurse/i18n';
import { ArrowLeft, Scale } from 'lucide-react';
import {
  Badge, PageHeader, PublishedText, cn,
} from '@x-nurse/ui';
import Link from './page-link';
import { siteNumber, siteSay } from '../lib/site-say';
import {
  categoryName, localText, publicProductHref, type Category, type Product,
} from '../lib/catalog';
import { browserApi } from '../lib/browser-api';
import { useSiteLocale } from './site-locale-provider';
import SiteLocale from '../lib/site-locale';
import { useAddressPath } from '../lib/address';
import { halfLifeHours, residueCount, routeLabel } from '../lib/catalog-query';
import {
  citedDoses, compareSlugs, guideList, logAxis, massLabel, scalarText,
} from '../lib/compare';
import { cardLead } from '../lib/card-copy';
import { gradeVariant } from './product-card';

const palette = ['#4265f9', '#22c55e', '#f59e0b', '#ec4899'];

function CompareCard({
  product, color, locale,
}: { product: Product; color: string; locale: Locale }) {
  const lead = cardLead(PublishedText.plain(
    localText(product.texts, 'summary'),
  ));
  return (
    <article className="public-surface flex flex-col p-5" style={{ borderTop: `3px solid ${color}` }}>
      <h2 className="public-display text-xl font-semibold">
        <Link href={publicProductHref(locale, product)} className="hover:text-primary">{product.name}</Link>
      </h2>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {[[siteSay(locale, 'Evidência'), product.facts.evidenceGrade], [siteSay(locale, 'Segurança'), product.facts.safetyGrade]]
          .map(([label, grade]) => (
            grade ? <Badge key={label} variant={gradeVariant(grade)}>{`${label} ${grade}`}</Badge> : null
          ))}
      </div>
      {lead ? <p className="mt-3 line-clamp-4 text-sm text-muted">{lead}</p> : null}
      <Link href={publicProductHref(locale, product)} className="mt-auto pt-4 text-sm text-primary hover:underline">
        {siteSay(locale, 'Ver ficha completa')}
      </Link>
    </article>
  );
}

const difficulty: Record<string, string> = {
  beginner: 'Iniciante', intermediate: 'Intermediária', advanced: 'Avançada',
};

type Row = { label: string; values: Array<string | null>; hint?: string };

function shelfDays(p: Product, locale: Locale): string | null {
  const min = scalarText(p.guide, 'mixedShelfDaysMin');
  const max = scalarText(p.guide, 'mixedShelfDaysMax');
  const days = siteSay(locale, 'dias');
  if (min && max && min !== max) return `${min}–${max} ${days}`;
  if (min ?? max) return `${min ?? max} ${days}`;
  return p.facts.reconstitutedShelfDays ? `${p.facts.reconstitutedShelfDays} ${days}` : null;
}

function rowsOf(products: Product[], categories: Category[], locale: Locale): Row[] {
  const rows: Row[] = [
    { label: siteSay(locale, 'Categoria'), values: products.map((p) => categoryName(categories, p.categoryId, locale) || null) },
    { label: siteSay(locale, 'Classe'), values: products.map((p) => p.index?.peptideClass ?? scalarText(p.guide, 'peptideClass')) },
    { label: siteSay(locale, 'Situação regulatória'), values: products.map((p) => p.facts.regulatoryStatus) },
    { label: siteSay(locale, 'Meia-vida'), values: products.map((p) => p.facts.halfLife) },
    { label: siteSay(locale, 'Via principal'), values: products.map((p) => routeLabel(p.facts.primaryRoute) || null) },
    { label: siteSay(locale, 'Frequência citada'), values: products.map((p) => scalarText(p.guide, 'frequencyPt') ?? scalarText(p.guide, 'frequencyEn')) },
    { label: siteSay(locale, 'Dose comum citada'), values: products.map((p) => p.facts.commonDose ?? scalarText(p.guide, 'commonDose')) },
    { label: siteSay(locale, 'Maior dose citada'), values: products.map((p) => scalarText(p.guide, 'doseCeiling')) },
    { label: siteSay(locale, 'Apresentação'), values: products.map((p) => p.facts.vialSize ?? scalarText(p.guide, 'vialSize')) },
    {
      label: siteSay(locale, 'Massa molar'),
      values: products.map((p) => (p.index?.molarMass ? `${siteNumber(locale, p.index.molarMass, 2)} g/mol` : scalarText(p.guide, 'molarMass'))),
    },
    {
      label: siteSay(locale, 'Sequência'),
      values: products.map((p) => {
        const count = residueCount(scalarText(p.guide, 'aminoAcidSequence'));
        return count ? `${count} ${siteSay(locale, 'resíduos')}` : null;
      }),
    },
    { label: siteSay(locale, 'Armazenamento'), values: products.map((p) => p.facts.storageTemperature ?? scalarText(p.guide, 'storageTemperature')) },
    { label: siteSay(locale, 'Após misturar'), values: products.map((p) => shelfDays(p, locale)), hint: siteSay(locale, 'Prazo citado para o frasco já misturado.') },
    {
      label: siteSay(locale, 'Dificuldade'),
      values: products.map((p) => {
        const value = scalarText(p.guide, 'difficulty');
        return value ? siteSay(locale, difficulty[value.toLowerCase()] ?? value) : null;
      }),
    },
    { label: siteSay(locale, 'Revisado em'), values: products.map((p) => scalarText(p.guide, 'reviewedAt')) },
  ];
  return rows.filter((row) => row.values.some(Boolean));
}

function HalfLifeBars({ products, locale }: { products: Product[]; locale: Locale }) {
  const hours = products.map((p) => halfLifeHours(p.facts.halfLife));
  if (hours.filter((h) => h !== null).length < 2) return null;
  const axis = logAxis(hours.filter((h): h is number => h !== null).map((h) => h * 60));
  return (
    <section aria-labelledby="meia-vida" className="public-surface p-5">
      <h2 id="meia-vida" className="public-display text-lg font-semibold">{siteSay(locale, 'Meia-vida lado a lado')}</h2>
      <p className="mt-1 text-sm text-muted">{siteSay(locale, 'Escala logarítmica em minutos, a partir do valor publicado em cada ficha.')}</p>
      <ul className="mt-4 space-y-3">
        {products.map((p, i) => {
          const h = hours[i];
          return (
            <li key={p.id} className="grid grid-cols-[minmax(0,8rem)_1fr] items-center gap-3 text-sm">
              <span className="truncate">{p.name}</span>
              {h === null ? <span className="text-xs text-muted">{siteSay(locale, 'Sem valor numérico publicado')}</span> : (
                <span className="flex items-center gap-2">
                  <span className="h-2.5 rounded-full" style={{ width: `${Math.max(axis.at(h * 60), 2)}%`, background: palette[i] }} aria-hidden />
                  <span className="shrink-0 font-mono text-xs text-muted">{p.facts.halfLife}</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function DoseAxis({ products, locale }: { products: Product[]; locale: Locale }) {
  const doses = products.map((p) => citedDoses(p.guide));
  const all = doses.flat().map((d) => d.mcg);
  if (!all.length) return null;
  const axis = logAxis(all);
  const decades = Math.round(Math.log10(axis.max / axis.min));
  const ticks = Array.from({ length: decades + 1 }, (_, i) => axis.min * 10 ** i);
  return (
    <section aria-labelledby="doses" className="public-surface p-5">
      <h2 id="doses" className="public-display text-lg font-semibold">{siteSay(locale, 'Faixas citadas numa mesma escala')}</h2>
      <p className="mt-1 text-sm text-muted">
        {siteSay(locale, 'Escala logarítmica das faixas publicadas em cada ficha. É uma leitura do que foi citado, não\n        uma recomendação, e não preenche nenhuma calculadora.')}
      </p>
      <div className="mt-5 space-y-5">
        {products.map((p, i) => (
          <div key={p.id}>
            <p className="text-sm font-medium">{p.name}</p>
            {doses[i]?.length ? (
              <div className="relative mt-2 h-8 rounded-full bg-background/60" role="img" aria-label={`${p.name}: ${doses[i]?.map((d) => `${d.label} ${d.text}`).join(', ')}`}>
                {doses[i]?.map((d) => (
                  <span key={`${d.label}-${d.mcg}`} className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background" style={{ left: `${axis.at(d.mcg)}%`, background: palette[i] }} title={`${d.label}: ${d.text}`} />
                ))}
              </div>
            ) : <p className="mt-1 text-xs text-muted">{siteSay(locale, 'Sem faixa numérica publicada.')}</p>}
          </div>
        ))}
        <div className="relative h-5 text-[11px] text-muted" aria-hidden>
          {ticks.map((t, i) => {
            let shift = '-translate-x-1/2';
            if (i === 0) shift = '';
            else if (i === ticks.length - 1) shift = '-translate-x-full';
            return <span key={t} className={cn('absolute whitespace-nowrap font-mono', shift)} style={{ left: `${axis.at(t)}%` }}>{massLabel(t, locale)}</span>;
          })}
        </div>
      </div>
      <table className="mt-4 w-full text-left text-xs">
        <caption className="sr-only">{siteSay(locale, 'Faixas citadas por item')}</caption>
        <tbody>
          {products.map((p, i) => (
            <tr key={p.id} className="border-t border-border">
              <th scope="row" className="py-2 pr-3 font-medium">{p.name}</th>
              <td className="py-2 text-muted">{doses[i]?.map((d) => `${d.label}: ${d.text}`).join(' · ') || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function ListColumns({
  products, title, kind, tone, locale,
}: {
  products: Product[]; title: string; kind: string; tone: 'risk' | 'benefit'; locale: Locale;
}) {
  const lists = products.map((p) => guideList(p.guide, kind));
  if (!lists.some((l) => l.length)) return null;
  return (
    <section aria-label={title} className="public-surface p-5">
      <h2 className="public-display text-lg font-semibold">{title}</h2>
      <div className="mt-4 grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 14rem), 1fr))' }}>
        {products.map((p, i) => (
          <details key={p.id} className="rounded-xl border border-border p-3" open={(lists[i]?.length ?? 0) <= 4}>
            <summary className="cursor-pointer text-sm font-medium">
              {p.name}
              {' '}
              <span className={cn('ml-1 rounded-full px-2 py-0.5 font-mono text-[11px]', tone === 'risk' ? 'bg-amber-500/10 text-amber-500' : 'bg-emerald-500/10 text-emerald-500')}>{lists[i]?.length ?? 0}</span>
            </summary>
            {lists[i]?.length ? (
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-muted">
                {lists[i]?.map((item) => <li key={item}>{item}</li>)}
              </ul>
            ) : <p className="mt-2 text-xs text-muted">{siteSay(locale, 'Nada publicado nesta ficha.')}</p>}
          </details>
        ))}
      </div>
    </section>
  );
}

type Base = '/peptideos' | '/suplementos' | '/esteroides' | '/sarms' | '/controle-de-danos';

type Read =
  | { state: 'loading' }
  | { state: 'missing' }
  | { state: 'failed' }
  | { state: 'ready'; asked: number; products: Product[]; categories: Category[] };

async function readComparison(slugs: string[]): Promise<Read> {
  const [found, categories] = await Promise.all([
    Promise.all(slugs.map((slug) => browserApi.publicProduct(slug))),
    browserApi.publicCategories(),
  ]);
  const products = found.filter((p): p is Product => p !== null);
  if (products.length < 2) return { state: 'missing' };
  return {
    state: 'ready', asked: slugs.length, products, categories,
  };
}

function Comparison({
  asked, products, categories, locale, base,
}: {
  asked: number; products: Product[]; categories: Category[]; locale: Locale; base: Base;
}) {
  const missing = asked - products.length;
  const rows = rowsOf(products, categories, locale);
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" data-design="public-compare">
      <Link href={SiteLocale.publicPath(locale, base)} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground"><ArrowLeft className="size-4" aria-hidden />{siteSay(locale, 'Voltar ao catálogo')}</Link>
      <div className="mt-4" />
      <PageHeader
        eyebrow={siteSay(locale, 'Comparar')}
        title={products.map((p) => p.name).join(' × ')}
        description={siteSay(locale, 'Dados publicados de cada ficha, lado a lado. Nenhum valor é estimado para preencher lacunas.')}
      />
      {missing ? <p className="mt-3 text-xs text-muted">{missing === 1 ? siteSay(locale, 'Um item pedido não está publicado') : `${siteNumber(locale, missing)} ${siteSay(locale, 'itens pedidos não estão publicados')}`} {siteSay(locale, 'e ficou fora da comparação.')}</p> : null}
      <div className="mt-8 grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 15rem), 1fr))' }}>
        {products.map((p, i) => (
          <CompareCard key={p.id} product={p} color={palette[i] ?? '#4265f9'} locale={locale} />
        ))}
      </div>
      <section aria-labelledby="dados" className="mt-8">
        <h2 id="dados" className="public-display flex items-center gap-2 text-lg font-semibold"><Scale className="size-5 text-primary" aria-hidden />{siteSay(locale, 'Dados alinhados')}</h2>
        <div className="mt-3 overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[560px] text-left text-sm">
            <caption className="sr-only">{siteSay(locale, 'Comparação dos dados publicados')}</caption>
            <thead className="bg-surface text-xs uppercase tracking-wider text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">{siteSay(locale, 'Campo')}</th>
                {products.map((p) => <th key={p.id} scope="col" className="px-4 py-3 font-medium normal-case tracking-normal text-foreground">{p.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-t border-border align-top">
                  <th scope="row" className="px-4 py-3 font-medium text-muted" title={row.hint}>{row.label}</th>
                  {row.values.map((value, i) => <td key={products[i]?.id} className="px-4 py-3">{value ?? <span className="text-muted">—</span>}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <div className="mt-8 grid gap-6">
        <HalfLifeBars products={products} locale={locale} />
        <DoseAxis products={products} locale={locale} />
        <ListColumns locale={locale} products={products} title={siteSay(locale, 'Benefícios descritos')} kind="benefits" tone="benefit" />
        <ListColumns locale={locale} products={products} title={siteSay(locale, 'Riscos descritos')} kind="risks" tone="risk" />
        <ListColumns locale={locale} products={products} title={siteSay(locale, 'Contraindicações')} kind="contraindications" tone="risk" />
        <ListColumns locale={locale} products={products} title={siteSay(locale, 'Interações descritas')} kind="drugInteractions" tone="risk" />
      </div>
      <p className="mt-8 rounded-xl border border-border bg-surface p-4 text-xs leading-relaxed text-muted">
        {siteSay(locale, 'Comparar fichas não indica qual usar nem combinar. As faixas são citações da literatura e\n        da comunidade, com a classificação mostrada em cada ficha.')}
      </p>
    </main>
  );
}

function Notice({
  title, locale, base, retry,
}: {
  title: string; locale: Locale; base: Base; retry?: () => void;
}) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center px-4 py-24 text-center" data-design="public-empty">
      <h1 className="public-display text-2xl font-semibold">{title}</h1>
      <div className="mt-6 flex gap-3 text-sm">
        {retry ? <button type="button" onClick={retry} className="rounded-full border border-border px-4 py-2">{siteSay(locale, 'Tentar de novo')}</button> : null}
        <Link href={SiteLocale.publicPath(locale, base)} className="rounded-full border border-border px-4 py-2">{siteSay(locale, 'Voltar ao catálogo')}</Link>
      </div>
    </main>
  );
}

/**
 * P1: published products side by side. One file answers every pair of a section, and the browser
 * reads the pair from its address and the data from the public API (039/AC-001.2).
 */
export function ComparePage({ base }: { base: Base }) {
  const locale = useSiteLocale();
  const [read, setRead] = useState<Read>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // back and forward keep the component: the pair is read again when the address changes
  const path = useAddressPath('');
  useEffect(() => {
    let wanted = true;
    const pair = window.location.pathname.split('/').filter(Boolean).at(-1) ?? '';
    const slugs = compareSlugs(pair);
    setRead({ state: 'loading' });
    (slugs ? readComparison(slugs) : Promise.resolve<Read>({ state: 'missing' }))
      .then((next) => { if (wanted) setRead(next); })
      .catch(() => { if (wanted) setRead({ state: 'failed' }); });
    return () => { wanted = false; };
  }, [attempt, path]);
  const names = read.state === 'ready' ? read.products.map((p) => p.name).join(' × ') : '';
  useEffect(() => {
    if (names) document.title = `${siteSay(locale, 'Comparar produtos')} ${names}`;
  }, [names, locale]);

  if (read.state === 'ready') {
    return <Comparison {...read} locale={locale} base={base} />;
  }
  if (read.state === 'loading') {
    return <main className="flex-1 px-4 py-24 text-center text-muted" aria-busy="true">{siteSay(locale, 'Carregando a comparação')}</main>;
  }
  if (read.state === 'missing') {
    return <Notice title={siteSay(locale, 'Comparação não encontrada')} locale={locale} base={base} />;
  }
  return (
    <Notice
      title={siteSay(locale, 'Não foi possível carregar a comparação')}
      locale={locale}
      base={base}
      retry={() => setAttempt((n) => n + 1)}
    />
  );
}
