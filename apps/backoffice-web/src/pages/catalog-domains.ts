import type { Category, Product, ProductType } from '@x-nurse/contracts';

export type CatalogDomain = {
  slug: string;
  path: string;
  group: [string, string];
  type: ProductType;
  title: [string, string];
  purpose: [string, string];
  /** Facts the public sheet of this domain uses. A missing one is a gap. */
  publicFacts: readonly PublicFact[];
};

export type PublicFact = 'halfLife' | 'primaryRoute' | 'vialSize' | 'sequence' | 'cycle' | 'class';

export const catalogDomains: readonly CatalogDomain[] = [
  {
    slug: 'peptideos',
    path: '/farmacologia/peptideos',
    group: ['Farmacologia', 'Pharmacology'],
    type: 'peptide',
    title: ['Peptídeos', 'Peptides'],
    purpose: [
      'Papel: o peptídeo publicado entra no estoque, é reconstituído e vira a dose do dia. O operador mantém o frasco e não edita a dose do membro.',
      'Role: a published peptide enters stock, is reconstituted, and becomes the day dose. The operator keeps the vial and does not edit the member dose.',
    ],
    publicFacts: ['halfLife', 'primaryRoute', 'vialSize', 'sequence', 'class'],
  },
  {
    slug: 'esteroides',
    path: '/farmacologia/esteroides',
    group: ['Farmacologia', 'Pharmacology'],
    type: 'steroid',
    title: ['Esteroides', 'Steroids'],
    purpose: [
      'Papel: a meia-vida do esteroide alimenta o simulador e o ciclo alimenta o protocolo. Esteroide não entra em Controle de danos.',
      'Role: the steroid half-life feeds the simulator and the cycle feeds the protocol. A steroid does not enter Harm control.',
    ],
    publicFacts: ['halfLife', 'primaryRoute', 'cycle', 'class'],
  },
  {
    slug: 'sarms',
    path: '/farmacologia/sarms',
    group: ['Farmacologia', 'Pharmacology'],
    type: 'SARM',
    title: ['SARMs', 'SARMs'],
    purpose: [
      'Papel: o SARM entra no protocolo com frequência, meia-vida para o simulador e ciclo. SARM não entra em Controle de danos.',
      'Role: the SARM enters the protocol with frequency, half-life for the simulator, and cycle. A SARM does not enter Harm control.',
    ],
    publicFacts: ['halfLife', 'primaryRoute', 'cycle', 'class'],
  },
  {
    slug: 'suplementos',
    path: '/farmacologia/suplementos',
    group: ['Farmacologia', 'Pharmacology'],
    type: 'supplement',
    title: ['Suplementos', 'Supplements'],
    purpose: [
      'Papel: o suplemento é o que o membro toma. Nome científico sem meia-vida abre monografia, não lacuna.',
      'Role: the supplement is what the member takes. A scientific name and no half-life opens a monograph, not a gap.',
    ],
    publicFacts: [],
  },
  {
    slug: 'farmacos',
    path: '/controle-de-danos/farmacos',
    group: ['Controle de danos', 'Harm control'],
    type: 'supply',
    title: ['Fármacos', 'Drugs'],
    purpose: [
      'Papel: o fármaco publicado entra em Controle de danos. Esteroide e SARM não entram nesta lista.',
      'Role: a published drug enters Harm control. Steroids and SARMs do not enter this list.',
    ],
    publicFacts: [],
  },
  {
    slug: 'blends',
    path: '/farmacologia/blends',
    group: ['Farmacologia', 'Pharmacology'],
    type: 'blend',
    title: ['Blends', 'Blends'],
    purpose: [
      'Papel: a fórmula do blend alimenta a calculadora do membro, com componente, quantidade e unidade.',
      'Role: the blend formula feeds the member calculator, with component, quantity, and unit.',
    ],
    publicFacts: [],
  },
];

export function domainOf(slug: string | undefined): CatalogDomain | null {
  if (slug === 'insumos') {
    return catalogDomains.find((domain) => domain.slug === 'farmacos') ?? null;
  }
  return catalogDomains.find((domain) => domain.slug === slug) ?? null;
}

export function domainOfType(type: ProductType): CatalogDomain {
  const match = catalogDomains.find((domain) => domain.type === type);
  if (!match) {
    throw new Error(`Unknown catalog type: ${type}`);
  }
  return match;
}

export function domainPath(type: ProductType): string {
  return domainOfType(type).path;
}

/** True when the stored text is present. */
export function present(value: string | number | null | undefined): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  return Boolean(value && value.trim() !== '');
}

/** A gap is shown only when this domain's public sheet uses the fact and the value is absent. */
export function showsGap(
  domain: CatalogDomain,
  fact: PublicFact,
  value: string | null | undefined,
): boolean {
  return domain.publicFacts.includes(fact) && !present(value);
}

/** Pharmacopoeia monograph: scientific name stored and no half-life. */
export function monograph(product: Product): boolean {
  return present(product.scientificName) && !present(product.facts.halfLife);
}

/** Stored reconstitution steps, or the gap the member use needs. */
export function reconstitutionLabel(
  product: Product,
  t: (pt: string, en: string) => string,
): string {
  const steps = product.guide?.reconstitution ?? [];
  if (steps.length === 0) return t('Sem passos', 'No steps');
  if (steps.length === 1) return t('1 passo', '1 step');
  return t(`${steps.length} passos`, `${steps.length} steps`);
}

export function cycleLabel(
  min: number | null,
  max: number | null,
  t: (pt: string, en: string) => string = (pt) => pt,
): string | null {
  if (min === null || max === null || max < min) return null;
  const span = min === max ? `${min}` : `${min}–${max}`;
  return t(`${span} semanas`, `${span} weeks`);
}

export function sequenceOf(product: Product): string | null {
  const indexed = product.index?.sequence;
  if (present(indexed)) return indexed ?? null;
  const scalar = product.guide?.scalars.aminoAcidSequence;
  return typeof scalar === 'string' && scalar.trim() !== '' ? scalar : null;
}

export function formulaOf(product: Product): string | null {
  if (product.components.length === 0) return null;
  return product.components.map((part) => `${part.name} ${part.quantity} ${part.unit}`).join(' · ');
}

/** Current-domain and unused categories; a failed usage read preserves only the stored choice. */
export function categoriesForDomain(
  categories: readonly Category[],
  products: readonly Pick<Product, 'categoryId'>[],
  currentId: string | null,
  allProducts: readonly Pick<Product, 'categoryId'>[] | null,
): Category[] {
  if (allProducts === null) return categories.filter((category) => category.id === currentId);
  const used = new Set(products.map((product) => product.categoryId).filter((id) => id !== null));
  const assigned = new Set(
    allProducts.map((product) => product.categoryId).filter((id) => id !== null),
  );
  if (currentId) used.add(currentId);
  return categories.filter((category) => used.has(category.id) || !assigned.has(category.id));
}
