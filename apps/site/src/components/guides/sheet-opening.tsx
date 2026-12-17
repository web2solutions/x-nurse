import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { PropArt } from '@x-nurse/ui/scenes';
import { readableChain } from '@x-nurse/ui/residues';
import { catalog, type Product } from '../../lib/catalog';
import { routeLabel } from '../../lib/catalog-query';
import { rhythm, timedForms } from '../../lib/compound-scenes';
import { domainGuides } from '../../lib/domain-guides';
import { scoresOf } from '../../lib/objectives';
import { ChainViewer } from './chain-viewer';
import { TimeStage } from './time-stage';

function Frame({ product, label, children }: {
  product: Product; label: string; children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      style={{ '--domain': domainGuides[product.type as 'peptide'].color } as CSSProperties}
      className="mb-6 rounded-3xl border border-[color-mix(in_srgb,var(--domain)_35%,var(--color-border))] bg-[radial-gradient(60%_80%_at_50%_30%,color-mix(in_srgb,var(--domain)_18%,transparent),transparent)] pb-5"
      data-sheet-opening={product.type}
    >
      {children}
    </section>
  );
}

/** The open jar of a supplement: how often, which way, and its published scores. */
function JarSheet({ product }: { product: Product }) {
  const { label, perDay } = rhythm(product);
  const scores = scoresOf(product);
  const facts = [
    ['Classe', product.profile.productClass ?? ''],
    ['Via', routeLabel(product.facts.primaryRoute)],
    ['Frequência', label],
  ].filter(([, value]) => value);
  if (!scores.length && !facts.length) return null;
  return (
    <Frame product={product} label="Resumo do suplemento">
      <div className="grid items-center gap-6 p-6 sm:grid-cols-[14rem_minmax(0,1fr)] sm:p-8">
        <PropArt prop={{ kind: 'jar', color: domainGuides.supplement.color, pills: perDay }} className="mx-auto h-56" />
        <div className="grid gap-6 lg:grid-cols-2">
          <dl className="space-y-3">
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt className="text-xs uppercase tracking-wider text-muted">{name}</dt>
                <dd className="public-display text-xl">{value}</dd>
              </div>
            ))}
          </dl>
          {scores.length ? (
            <dl className="space-y-2" aria-label="Notas de 0 a 10">
              {scores.map(({
                key, label: name, color, score,
              }) => (
                <div key={key} className="grid grid-cols-[7rem_minmax(0,1fr)_2rem] items-center gap-3 text-sm">
                  <dt>{name}</dt>
                  <dd className="contents">
                    <span className="h-3 overflow-hidden rounded-full bg-border" aria-hidden><span className="block h-full rounded-full" style={{ width: `${score * 10}%`, backgroundColor: color }} /></span>
                    <span className="public-display text-right">{score}</span>
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      </div>
    </Frame>
  );
}

/** The open drawer of a supply, with the published stacks it enters. */
async function DrawerSheet({ product }: { product: Product }) {
  const stacks = (await catalog.publicStacks().catch(() => []))
    .filter(({ memberSlugs }) => memberSlugs.includes(product.slug));
  return (
    <Frame product={product} label="Gaveta do insumo">
      <div className="grid items-center gap-6 p-6 sm:grid-cols-[16rem_minmax(0,1fr)] sm:p-8">
        <PropArt prop={{ kind: 'drawer', color: domainGuides.supply.color, label: product.name }} className="mx-auto h-56" />
        <div>
          <p className="public-display text-2xl sm:text-3xl">{stacks.length ? `Entra em ${stacks.length} ${stacks.length === 1 ? 'stack' : 'stacks'}` : product.profile.productClass}</p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {stacks.map((stack) => (
              <li key={stack.slug}><Link href={`/stacks/${stack.slug}`} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm hover:border-[var(--domain)]">{stack.name}<ArrowRight className="size-3.5 text-[var(--domain)]" aria-hidden /></Link></li>
            ))}
          </ul>
        </div>
      </div>
    </Frame>
  );
}

/**
 * The scene that opens an item page (005/FR-030), drawn from that item's published data. An item
 * without the data of its scene opens without it.
 */
export function SheetOpening({ product, sequence }: { product: Product; sequence: string }) {
  if (product.type === 'peptide') {
    const tokens = readableChain(sequence);
    return tokens ? (
      <Frame product={product} label="Sequência de aminoácidos em 3D"><ChainViewer tokens={tokens} stage="h-64 sm:h-80" /></Frame>
    ) : null;
  }
  if (product.type === 'steroid' || product.type === 'SARM') {
    const forms = timedForms([product]);
    return forms.length ? (
      <Frame product={product} label="Tempo em 3D">
        <TimeStage figure={product.type === 'SARM' ? 'dial' : 'ampoule'} forms={forms} color={domainGuides[product.type].color} linked={false} className="h-64 sm:h-80" />
      </Frame>
    ) : null;
  }
  if (product.type === 'supplement') return <JarSheet product={product} />;
  return product.type === 'supply' ? <DrawerSheet product={product} /> : null;
}
