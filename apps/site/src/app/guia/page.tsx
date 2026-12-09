import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight, BookOpen, Calculator, GitCompare, NotebookPen, Search,
} from 'lucide-react';
import { APP_URL } from '../../lib/urls';
import { catalog, productHref, type Product } from '../../lib/catalog';
import { residueCount } from '../../lib/catalog-query';
import { GuideArticle, Term, type ArticleSection } from '../../components/guide-article';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Guia',
  description: 'O que são peptídeos, como ler uma ficha, o que significam os graus de evidência e como guardar.',
};

const buckets: Array<[string, number, number]> = [
  ['2 a 5 resíduos', 2, 5],
  ['6 a 10 resíduos', 6, 10],
  ['11 a 20 resíduos', 11, 20],
  ['21 a 40 resíduos', 21, 40],
  ['Mais de 40', 41, Infinity],
];

const grades: Array<[string, string]> = [
  ['A', 'Estudos em humanos consistentes, com resultados que se repetem.'],
  ['B', 'Alguns estudos em humanos, ainda limitados em tamanho ou duração.'],
  ['C', 'Principalmente estudos em animais ou in vitro.'],
  ['D', 'Pouca pesquisa publicada; predominam relatos.'],
];

const storage: Array<[string, string, string]> = [
  ['Temperatura', 'Geladeira (2–8 °C) ou freezer, conforme a ficha', 'Geladeira (2–8 °C); não congelar, salvo indicação'],
  ['Luz', 'Na embalagem, longe de luz direta', 'Longe de luz direta'],
  ['Prazo', 'Prazo do frasco fechado citado na ficha', 'Dias após misturar citados na ficha'],
  ['Manuseio', 'Deixar chegar à temperatura ambiente antes de abrir', 'Não agitar; usar técnica asséptica a cada uso'],
];

function ChainExplorer({ products }: { products: Product[] }) {
  const sized = products.flatMap((p) => {
    const count = residueCount(p.index?.sequence);
    return count && count > 1 ? [{ p, count }] : [];
  });
  if (!sized.length) return null;
  const inBucket = (lo: number, hi: number) => sized.filter((s) => s.count >= lo && s.count <= hi);
  const max = Math.max(...buckets.map(([, lo, hi]) => inBucket(lo, hi).length), 1);
  return (
    <div className="public-surface p-5">
      <p className="text-sm font-medium text-foreground">Tamanho das cadeias no catálogo</p>
      <p className="mt-1 text-xs">Contagem a partir das sequências publicadas. Abra um grupo para ver as fichas.</p>
      <div className="mt-4 space-y-2">
        {buckets.map(([label, lo, hi]) => {
          const items = inBucket(lo, hi).sort((a, b) => a.count - b.count);
          if (!items.length) return null;
          return (
            <details key={label} className="rounded-lg border border-border">
              <summary className="grid cursor-pointer grid-cols-[minmax(0,8rem)_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-xs">
                <span className="text-foreground">{label}</span>
                <span className="h-2 rounded-full bg-primary" style={{ width: `${(items.length / max) * 100}%` }} aria-hidden />
                <span className="font-mono">{items.length}</span>
              </summary>
              <ul className="flex flex-wrap gap-1.5 border-t border-border p-3">
                {items.map(({ p, count }) => (
                  <li key={p.id}><Link href={productHref(p)} className="inline-flex gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs hover:bg-elevated">{p.name}<span className="font-mono text-muted">{count}</span></Link></li>
                ))}
              </ul>
            </details>
          );
        })}
      </div>
    </div>
  );
}

const journey = [
  {
    icon: Search, title: 'Pesquisar', text: 'Busque por nome, sinônimo ou CAS no catálogo.', href: '/peptideos',
  },
  {
    icon: GitCompare, title: 'Comparar', text: 'Marque até quatro fichas e veja os dados lado a lado.', href: '/peptideos',
  },
  {
    icon: BookOpen, title: 'Ler a ficha', text: 'Estrutura, preparo, faixas citadas, riscos e referências.', href: '/peptideos',
  },
  {
    icon: Calculator, title: 'Calcular', text: 'Concentração, unidades na seringa e data de descarte.', href: '/calculadoras',
  },
  {
    icon: NotebookPen, title: 'Registrar', text: 'No app, seus frascos e registros ficam só com você.', href: `${APP_URL}/criar-conta`,
  },
];

export default async function Page() {
  const products = await catalog.publicProducts('peptide').catch(() => [] as Product[]);
  const graded = (g: string) => products.filter((p) => p.facts.evidenceGrade === g).length;
  const sections: ArticleSection[] = [
    {
      id: 'o-que-sao',
      title: 'O que são peptídeos',
      body: (
        <>
          <p>
            Um <Term id="peptideo">peptídeo</Term> é uma cadeia curta de <Term id="aminoacido">aminoácidos</Term>{' '}
            unidos por <Term id="ligacao-peptidica">ligações peptídicas</Term>. A ordem desses aminoácidos é
            a <Term id="sequencia">sequência</Term>, e cada posição da cadeia é um{' '}
            <Term id="residuo">resíduo</Term>. Muitos peptídeos existem naturalmente no corpo, como
            sinalizadores entre células.
          </p>
          <ChainExplorer products={products} />
        </>
      ),
    },
    {
      id: 'ler-ficha',
      title: 'Como ler uma ficha',
      body: (
        <>
          <p>
            Cada ficha segue a mesma ordem, para que você encontre a mesma informação em qualquer
            item:
          </p>
          <ol className="grid gap-2 sm:grid-cols-2">
            {[
              ['Resumo', 'Os números principais num relance e os graus de evidência e segurança.'],
              ['Estrutura', 'Sequência, massa molar, identificadores e modelo 3D quando publicado.'],
              ['Preparo', 'Materiais, passos de reconstituição e a calculadora local.'],
              ['Faixas citadas', 'O que a literatura e a comunidade descrevem, com a classificação de cada fonte.'],
              ['Ciclo e efeitos', 'Ritmo de uso descrito e o que costuma ser relatado ao longo do tempo.'],
              ['Riscos e referências', 'Contraindicações, interações e os artigos citados com DOI ou PMID.'],
            ].map(([t, d]) => <li key={t} className="rounded-xl border border-border p-3"><strong>{t}</strong><span className="mt-1 block text-xs">{d}</span></li>)}
          </ol>
        </>
      ),
    },
    {
      id: 'evidencia',
      title: 'Graus de evidência',
      body: (
        <>
          <p>
            O <Term id="grau-evidencia">grau de evidência</Term> resume a força dos estudos publicados.
            Ele não diz se algo funciona para você; diz quanto se sabe.
          </p>
          <ol className="space-y-2">
            {grades.map(([g, d]) => (
              <li key={g} className="flex items-center gap-3 rounded-xl border border-border p-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 font-mono font-semibold text-primary">{g}</span>
                <span className="min-w-0 flex-1">{d}</span>
                {products.length ? <Link href={`/peptideos?evidencia=${g}`} className="shrink-0 text-xs text-primary hover:underline">{graded(g)} no catálogo</Link> : null}
              </li>
            ))}
          </ol>
        </>
      ),
    },
    {
      id: 'armazenamento',
      title: 'Pó ou misturado: como guardar',
      body: (
        <>
          <p>
            O <Term id="liofilizado">pó liofilizado</Term> costuma ser mais estável do que a solução depois
            da <Term id="reconstituicao">reconstituição</Term>. A regra geral está abaixo; o prazo de cada
            item está na própria ficha.
          </p>
          <div className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full min-w-[480px] text-left">
              <caption className="sr-only">Armazenamento do pó e da solução</caption>
              <thead className="bg-surface text-xs uppercase tracking-wider">
                <tr><th scope="col" className="px-4 py-3 font-medium">Cuidado</th><th scope="col" className="px-4 py-3 font-medium">Pó (fechado)</th><th scope="col" className="px-4 py-3 font-medium">Misturado</th></tr>
              </thead>
              <tbody>
                {storage.map(([k, a, b]) => <tr key={k} className="border-t border-border"><th scope="row" className="px-4 py-3 font-medium text-foreground">{k}</th><td className="px-4 py-3">{a}</td><td className="px-4 py-3">{b}</td></tr>)}
              </tbody>
            </table>
          </div>
          <p><Link href="/guia/reconstituicao" className="inline-flex items-center gap-1 text-primary hover:underline">Guia de reconstituição passo a passo<ArrowRight className="size-3.5" aria-hidden /></Link></p>
        </>
      ),
    },
    {
      id: 'jornada',
      title: 'Do catálogo ao registro',
      body: (
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {journey.map(({
            icon: Icon, title, text, href,
          }, i) => (
            <li key={title}>
              <a href={href} className="public-surface-hover flex h-full flex-col rounded-2xl border border-border p-4 hover:bg-elevated/40">
                <span className="flex items-center gap-2 text-foreground"><span className="font-mono text-xs text-primary">{i + 1}</span><Icon className="size-4 text-primary" aria-hidden /><strong>{title}</strong></span>
                <span className="mt-2 text-xs">{text}</span>
              </a>
            </li>
          ))}
        </ol>
      ),
    },
  ];
  return (
    <GuideArticle
      design="public-guide"
      eyebrow="Guia"
      title="Peptídeos, do básico à ficha"
      description="O essencial para ler o catálogo com segurança. Conteúdo educativo; não substitui orientação profissional."
      sections={sections}
    />
  );
}
