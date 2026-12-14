import Link from 'next/link';
import {
  ArrowRight, BookOpen, CalendarClock, Calculator, GitCompare, Languages, LineChart, Repeat,
} from 'lucide-react';
import { residueInfo, residueLegend, sequenceTokens } from '@x-nurse/ui/guide';
import { productHref, type Product } from '../lib/catalog';
import { publishedArticles } from '../lib/editorial';

const BEADS_MAX = 24;

/** Same residue classes and colours as the product page beads (`@x-nurse/ui/guide`). */
function beadsOf(sequence: string | null | undefined) {
  const clean = (sequence ?? '').replace(/^H-|-(NH2|OH)$/gu, '');
  return sequenceTokens(clean).slice(0, BEADS_MAX).map(residueInfo);
}

/** H2: published sequences as beads coloured by residue class, each linking to its sheet. */
export function SequenceStrip({ products }: { products: Product[] }) {
  const rows = products
    .map((p) => ({ p, beads: beadsOf(p.index?.sequence) }))
    .filter((row) => row.beads.length >= 3)
    .slice(0, 3);
  if (!rows.length) return null;
  return (
    <section className="mx-auto mt-16 max-w-7xl px-4 lg:mt-20 lg:px-8" aria-labelledby="sequencias">
      <p className="public-kicker">Estrutura</p>
      <h2 id="sequencias" className="public-display mt-1 text-2xl font-semibold tracking-tight">Sequências publicadas</h2>
      <p className="mt-2 max-w-2xl text-sm text-muted">Cada conta é um aminoácido, colorido pela classe. Abra a ficha para ver a estrutura completa.</p>
      <ul className="mt-6 space-y-3">
        {rows.map(({ p, beads }) => (
          <li key={p.id}>
            <Link href={productHref(p)} className="public-surface block p-4 hover:bg-elevated/40">
              <span className="flex items-baseline justify-between gap-3 text-sm"><span className="font-semibold">{p.name}</span><span className="font-mono text-xs text-muted">{beads.length} resíduos{beads.length >= BEADS_MAX ? '+' : ''}</span></span>
              <span className="mt-3 flex flex-wrap gap-1" aria-label={`Sequência: ${beads.map((b) => b.code).join('-')}`} role="img">
                {beads.map((b, i) => (
                  <span key={`${i}-${b.code}`} title={b.name} className="public-bead grid h-7 min-w-9 place-items-center rounded-full border px-1.5 font-mono text-[11px]" style={{
                    animationDelay: `${i * 35}ms`, color: residueLegend[b.kind].color, borderColor: `${residueLegend[b.kind].color}66`, background: `${residueLegend[b.kind].color}22`,
                  }}>{b.code}</span>
                ))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <ul className="mt-3 flex flex-wrap gap-3 text-xs text-muted" aria-label="Legenda das classes">
        {Object.entries(residueLegend).map(([k, item]) => (
          <li key={k} className="flex items-center gap-1.5"><span className="size-3 rounded-full" style={{ background: item.color }} aria-hidden />{item.label}</li>
        ))}
      </ul>
    </section>
  );
}

const tools = [
  {
    icon: Calculator, title: 'Concentração e seringa', text: 'Frasco, água e quantidade em unidades.', href: '/calculadoras#concentracao',
  },
  {
    icon: Repeat, title: 'Unidades para quantidade', text: 'O que há nas unidades aspiradas.', href: '/calculadoras#reversa',
  },
  {
    icon: Languages, title: 'Conversor mg · mcg · UI', text: 'Massa, UI e escalas de seringa.', href: '/calculadoras#conversor',
  },
  {
    icon: CalendarClock, title: 'Data de descarte', text: 'Até quando usar o frasco misturado.', href: '/calculadoras#descarte',
  },
  {
    icon: LineChart, title: 'Meia-vida e acúmulo', text: 'Modelo de aplicações repetidas.', href: '/calculadoras#acumulo',
  },
  {
    icon: GitCompare, title: 'Comparar fichas', text: 'Até quatro itens lado a lado.', href: '/peptideos',
  },
  {
    icon: BookOpen, title: 'Guia de reconstituição', text: 'Passo a passo, tabela e cuidados.', href: '/guia/reconstituicao',
  },
  {
    icon: BookOpen, title: 'Glossário', text: 'Termos das fichas em linguagem simples.', href: '/glossario',
  },
];

/** H4: every public tool and guide, one click from the home. */
export async function ToolsGrid() {
  // 005/FR-002: the guide link only appears while a guide article is published.
  const guide = (await publishedArticles()).length > 0;
  return (
    <section className="mx-auto mt-16 max-w-7xl px-4 lg:mt-20 lg:px-8" aria-labelledby="ferramentas">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="public-kicker">Ferramentas</p>
          <h2 id="ferramentas" className="public-display mt-1 text-2xl font-semibold tracking-tight">Calcular, comparar, entender</h2>
        </div>
        {guide ? <Link href="/guia" className="hidden items-center gap-1 text-sm text-primary hover:underline sm:inline-flex">Ler o guia<ArrowRight className="size-4" aria-hidden /></Link> : null}
      </div>
      <ul className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tools.map(({
          icon: Icon, title, text, href,
        }) => (
          <li key={title}>
            <Link href={href} className="flex h-full gap-3 rounded-xl border border-border bg-card p-4 hover:border-primary/40">
              <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span className="min-w-0"><span className="block text-sm font-medium">{title}</span><span className="mt-0.5 block text-xs text-muted">{text}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
