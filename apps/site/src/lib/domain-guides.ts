import { cache } from 'react';
import {
  readableChain, residueInfo, residueLegend, type ResidueClass,
} from '@x-nurse/ui/residues';
import { figureKinds } from '@x-nurse/ui/scene-layout';
import type { Locale } from '@x-nurse/i18n';
import {
  catalog, productHref, publicProductHref, type Product, type ProductType,
} from './catalog';
import HomeDomains, { type DomainKind, type HomeDomain } from './home-domains';

/** The identity of one public domain (005/FR-028, FR-029, decision 0026). */
export type DomainGuide = {
  kind: DomainKind;
  /** Last part of `/guia/<slug>`. The API refuses an article with one of these addresses. */
  slug: string;
  color: string;
  /** The one sentence of the first screen. */
  line: string;
  /** False until the wave of this domain lands (XNU-179); the hub then opens its list. */
  ready: boolean;
};

export const domainGuides: Record<DomainKind, DomainGuide> = {
  peptide: {
    kind: 'peptide', slug: 'peptideos', color: '#38bdf8', line: 'Gire. É um peptídeo.', ready: true,
  },
  steroid: {
    kind: 'steroid', slug: 'esteroides', color: '#ffb454', line: 'Arraste o tempo.', ready: true,
  },
  SARM: {
    kind: 'SARM', slug: 'sarms', color: '#a78bfa', line: '24 horas. Uma cápsula.', ready: true,
  },
  supplement: {
    kind: 'supplement', slug: 'suplementos', color: '#f472b6', line: 'Escolha o objetivo.', ready: true,
  },
  supply: {
    kind: 'supply', slug: 'controle-de-danos', color: '#2dd4bf', line: 'Leia os sinais.', ready: true,
  },
  stack: {
    kind: 'stack', slug: 'stacks', color: '#818cf8', line: 'Monte semana a semana.', ready: true,
  },
  food: {
    kind: 'food', slug: 'alimentos', color: '#7ddc5a', line: 'Monte o prato.', ready: true,
  },
  exercise: {
    kind: 'exercise', slug: 'exercicios', color: '#ff7a66', line: 'Toque no músculo.', ready: true,
  },
  program: {
    kind: 'program', slug: 'programas', color: '#c8d3e6', line: 'Carregue a barra.', ready: true,
  },
};

/** A published domain as the hub shows it: its identity, its count, and where it opens. */
export type OpenDomain = DomainGuide & Pick<HomeDomain, 'label' | 'count' | 'unit'> & {
  list: string; href: string;
};

/** The published domains in the order of the figures (005/FR-028, AC-028.2). */
export function openDomains(domains: readonly HomeDomain[]): OpenDomain[] {
  return figureKinds.flatMap((kind) => {
    const found = domains.find((domain) => domain.kind === kind);
    if (!found) return [];
    const guide = domainGuides[kind];
    return [{
      ...guide,
      label: found.label,
      count: found.count,
      unit: found.unit,
      list: found.href,
      href: guide.ready ? `/guia/${guide.slug}` : found.href,
    }];
  });
}

/** One read per request of everything that is published, shared by the layout and the pages. */
export const publishedDomains = cache(async (): Promise<OpenDomain[]> => (
  openDomains((await new HomeDomains(catalog).load()).domains)
));

/** A peptide whose published sequence can be drawn as one chain. */
export type DrawnChain = { slug: string; name: string; href: string; tokens: string[] };

/** The chains of a list, from the shortest to the longest. Items in doubt are left out. */
export function drawnChains(products: readonly Product[], locale?: Locale): DrawnChain[] {
  return products.flatMap((product) => {
    const tokens = product.type === 'peptide' ? readableChain(product.index?.sequence) : null;
    return tokens ? [{
      slug: product.slug,
      name: product.name,
      href: locale ? publicProductHref(locale, product) : productHref(product),
      tokens,
    }] : [];
  }).sort((a, b) => a.tokens.length - b.tokens.length || a.name.localeCompare(b.name, 'pt-BR'));
}

const filled = (product: Product): number => [
  product.facts.evidenceGrade, product.index?.hasStructure, product.facts.halfLife,
  product.index?.mechanism, product.index?.molarMass,
].filter(Boolean).length + (product.facts.evidenceGrade === 'A' ? 1 : 0);

/** The chains that open the guide: the most complete sheets, of a size the eye can follow. */
export function guideChains(
  products: readonly Product[],
  limit = 12,
  locale?: Locale,
): DrawnChain[] {
  const score = new Map(products.map((product) => [product.slug, filled(product)]));
  const chains = drawnChains(products, locale);
  const clear = chains.filter(({ tokens }) => tokens.length >= 5 && tokens.length <= 45);
  return (clear.length ? clear : chains)
    .sort((a, b) => (score.get(b.slug) ?? 0) - (score.get(a.slug) ?? 0)
      || a.name.localeCompare(b.name, 'pt-BR'))
    .slice(0, limit);
}

/** One side-chain class: its part of every residue drawn, from 0 to 1, and its amino acids. */
export type ResidueShare = { kind: ResidueClass; names: string[]; share: number };

/** How much of the drawn chains each class is. A residue without a known class is left out. */
export function residueShares(chains: readonly DrawnChain[]): ResidueShare[] {
  const known = chains.flatMap(({ tokens }) => tokens.map(residueInfo))
    .filter(({ kind }) => kind !== 'other');
  return (Object.keys(residueLegend) as ResidueClass[]).flatMap((kind) => {
    const found = known.filter((residue) => residue.kind === kind);
    if (!found.length) return [];
    const names = [...new Set(found.map(({ name }) => name))]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return [{ kind, names, share: found.length / known.length }];
  });
}

/** The weight of a glycine inside a chain, in g/mol: no amino acid weighs less. */
const LIGHTEST_RESIDUE = 57;

/**
 * False when the published structure cannot be the published sequence: it weighs less than a chain
 * of that many of the lightest amino acid. The card then draws the sequence (005/FR-029).
 */
export function structureFits(product: Pick<Product, 'index'>): boolean {
  if (!product.index?.hasStructure) return false;
  const { molarMass, sequence } = product.index;
  const length = readableChain(sequence)?.length ?? 0;
  return molarMass === null || molarMass >= length * LIGHTEST_RESIDUE;
}

/** The product types with a world of their own; each one is also a domain. */
export type WorldType = Extract<ProductType, DomainKind>;

export const hasWorld = (type: ProductType): type is WorldType => Object.hasOwn(domainGuides, type);

/** The accents that the color system also has, darker on a light page (030/NFR-001). */
const themed: Record<string, string> = {
  '#38bdf8': 'var(--domain-compounds)',
  '#a78bfa': 'var(--domain-progress)',
  '#2dd4bf': 'var(--domain-health)',
};

/** The accent of a domain for text and edges; a scene keeps its own color. */
export const accentOf = (color: string): string => themed[color] ?? color;
