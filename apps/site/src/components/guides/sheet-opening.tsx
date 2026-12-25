import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import type { BodyPlace, Prop } from '@x-nurse/ui/scene-layout';
import { readableChain } from '@x-nurse/ui/residues';
import { catalog, type Product } from '../../lib/catalog';
import { routeLabel } from '../../lib/catalog-query';
import { rhythm, harmSignals, timedForms } from '../../lib/compound-scenes';
import { domainGuides, hasWorld } from '../../lib/domain-guides';
import { harmCatalog, noHarm } from '../../lib/harm-control';
import { classLabel } from '../../lib/harm-items';
import { scoresOf } from '../../lib/objectives';
import { ChainViewer } from './chain-viewer';
import { SheetFrame, sheetStage } from './guide-frame';
import { PropStage } from './prop-stage';
import { TimeStage } from './time-stage';

const Frame = ({ product, label, children }: {
  product: Product; label: string; children: ReactNode;
}) => (hasWorld(product.type)
  ? <SheetFrame kind={product.type} label={label}>{children}</SheetFrame>
  : null);

/** The open jar of a supplement: how often, which way, and its published scores. */
async function JarSheet({ product }: { product: Product }) {
  const { label, perDay } = rhythm(product);
  const scores = scoresOf(product);
  const { classes } = await harmCatalog().catch(() => noHarm);
  const facts = [
    ['Classe', classLabel(product, classes)],
    ['Via', routeLabel(product.facts.primaryRoute)],
    ['Frequência', label],
  ].filter(([, value]) => value);
  if (!scores.length && !facts.length) return null;
  return (
    <Frame product={product} label="Resumo do suplemento">
      <div className="grid items-center gap-6 sm:grid-cols-2">
        <PropStage prop={{ kind: 'jar', color: domainGuides.supplement.color, pills: perDay }} label="Pote do suplemento em 3D" className={sheetStage} />
        <div className="grid gap-6">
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

const signalOf = (place: BodyPlace): Prop => ({
  kind: 'signals', color: domainGuides.supply.color, places: [place], lit: 0,
});

/** The signal of a supply on the body, with the published stacks it enters. */
async function SignalSheet({ product }: { product: Product }) {
  const stacks = (await catalog.publicStacks().catch(() => []))
    .filter(({ memberSlugs }) => memberSlugs.includes(product.slug));
  const domain = await harmCatalog().catch(() => noHarm);
  const signals = harmSignals([product], domain).filter(({ items }) => items.length);
  const signal = signals.find(({ place: own }) => own);
  const place = signal?.place;
  if (!place && !stacks.length) return null;
  return (
    <Frame product={product} label="Sinal no corpo">
      <div className={cn('grid items-center gap-6', place && 'sm:grid-cols-2')}>
        {place ? <PropStage prop={signalOf(place)} label={`Sinal de ${signal.label} em 3D`} className={sheetStage} /> : null}
        <div>
          {place ? (
            <ul aria-label="Colaterais em que age">
              {signals.filter(({ place: own }) => own).map(({ key, label }) => (
                <li key={key}><Link href={`/controle-de-danos?faixa=${key}`} className="public-display inline-flex min-h-11 items-center gap-2 text-2xl text-[var(--domain)] hover:underline sm:text-3xl">{label}<ArrowRight className="size-4" aria-hidden /></Link></li>
              ))}
            </ul>
          ) : null}
          {place ? <p className="mt-1 text-xs text-muted">Desenho por colateral. Não indica local de ação.</p> : null}
          {stacks.length ? <p className="mt-4 font-semibold">{`Entra em ${stacks.length} ${stacks.length === 1 ? 'stack' : 'stacks'}`}</p> : null}
          <ul className="mt-2 flex flex-wrap gap-2">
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
      <Frame product={product} label="Sequência de aminoácidos em 3D"><ChainViewer tokens={tokens} stage={sheetStage} /></Frame>
    ) : null;
  }
  if (product.type === 'steroid' || product.type === 'SARM') {
    const forms = timedForms([product]);
    return forms.length ? (
      <Frame product={product} label="Tempo em 3D">
        <TimeStage figure={product.type === 'SARM' ? 'dial' : 'ampoule'} forms={forms} color={domainGuides[product.type].color} linked={false} className={sheetStage} />
      </Frame>
    ) : null;
  }
  if (product.type === 'supplement') return <JarSheet product={product} />;
  return product.type === 'supply' ? <SignalSheet product={product} /> : null;
}
