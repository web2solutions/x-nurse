import type { Category, Product } from './catalog';

/**
 * A purpose a visitor of the peptide list comes with (005/FR-029). Each interest niche the
 * catalog publishes stays its own choice. Categories join only when they answer the same question.
 */
export type PeptideGoal = { key: string; label: string; color: string };

type Goal = PeptideGoal & {
  categories: readonly string[];
  /** Items whose own published text names this purpose, while their category names another. */
  items?: readonly string[];
};

const goals: readonly Goal[] = [
  {
    key: 'emagrecimento',
    label: 'Emagrecimento',
    color: '#fb923c',
    categories: ['weight-loss-support-compound'],
    items: ['liraglutide', 'survodutide'],
  },
  {
    key: 'musculo',
    label: 'Músculo',
    color: '#f87171',
    categories: ['muscle'],
  },
  {
    key: 'crescimento',
    label: 'Fatores de crescimento',
    color: '#fb7185',
    categories: ['growth-factor-support-compound'],
  },
  {
    key: 'gh',
    label: 'GH',
    color: '#f43f5e',
    categories: ['gh-secretagogue-support-compound'],
  },
  {
    key: 'articulacoes',
    label: 'Articulações',
    color: '#4ade80',
    categories: ['joint-tendon-recovery-support'],
  },
  {
    key: 'recuperacao',
    label: 'Recuperação e lesões',
    color: '#34d399',
    categories: [
      'tissue-repair-recovery-compound', 'tissue-healing-and-injury-recovery',
      'anti-inflammatory', 'pain-management',
    ],
    items: ['tb-500'],
  },
  {
    key: 'pele',
    label: 'Pele',
    color: '#f472b6',
    categories: ['skin-and-tissue-support-compound'],
  },
  {
    key: 'estetica',
    label: 'Estética',
    color: '#e879f9',
    categories: ['aesthetic-support-compound'],
  },
  {
    key: 'antienvelhecimento',
    label: 'Antienvelhecimento',
    color: '#facc15',
    categories: ['anti-aging-support-compound'],
    items: ['slu-pp-322'],
  },
  {
    key: 'longevidade',
    label: 'Longevidade',
    color: '#fde047',
    categories: ['longevity'],
  },
  {
    key: 'energia',
    label: 'Energia',
    color: '#fbbf24',
    categories: ['mitocondrial-energy-support-compound'],
  },
  {
    key: 'foco',
    label: 'Foco',
    color: '#a78bfa',
    categories: ['cognitive-support-compound'],
    items: ['pe-22-28', 'adamax'],
  },
  {
    key: 'neuroprotecao',
    label: 'Neuroproteção',
    color: '#c4b5fd',
    categories: ['neuroprotection'],
  },
  {
    key: 'sono',
    label: 'Sono',
    color: '#818cf8',
    categories: ['delta-sleep-inducing-compound'],
  },
  {
    key: 'hormonios',
    label: 'Hormônios',
    color: '#38bdf8',
    categories: ['reproductive-hormones-support-compound'],
  },
  {
    key: 'libido',
    label: 'Libido',
    color: '#22d3ee',
    categories: ['sexual-drive-health-support-compound'],
  },
  {
    key: 'imunidade',
    label: 'Imunidade',
    color: '#2dd4bf',
    categories: ['immune-support-compound'],
  },
  {
    key: 'saude',
    label: 'Saúde geral',
    color: '#5eead4',
    categories: ['general-health'],
  },
  {
    key: 'cardiovascular',
    label: 'Cardiovascular',
    color: '#67e8f9',
    categories: ['cardiovascular'],
  },
  {
    key: 'diluentes',
    label: 'Diluentes',
    color: '#94a3b8',
    categories: ['diluent'],
  },
];

const byItem = new Map(goals.flatMap((goal) => (goal.items ?? []).map((slug) => [slug, goal])));
const byCategory = new Map(goals.flatMap((goal) => goal.categories.map((slug) => [slug, goal])));
const place = new Map(goals.map(({ key }, index) => [key, index]));

const rest: PeptideGoal = { key: 'sem-objetivo', label: 'Sem objetivo publicado', color: '#94a3b8' };

/** The one purpose of a peptide. A category that no purpose names is a purpose of its own. */
export function goalOf(product: Product, categories: readonly Category[]): PeptideGoal {
  const category = categories.find(({ id }) => id === product.categoryId);
  const goal = byItem.get(product.slug) ?? byCategory.get(category?.slug ?? '');
  if (goal) return goal;
  return category ? { key: category.slug, label: category.namePt, color: rest.color } : rest;
}

/** The purposes the list has items for, in the order of the public, new categories after them. */
export function goalsOf(
  products: readonly Product[],
  categories: readonly Category[],
): PeptideGoal[] {
  const found = new Map(products.map((product) => {
    const goal = goalOf(product, categories);
    return [goal.key, goal];
  }));
  const last = goals.length;
  return [...found.values()].sort((left, right) => (
    (place.get(left.key) ?? last) - (place.get(right.key) ?? last)
    || left.label.localeCompare(right.label, 'pt-BR')
  ));
}

/** The peptides of a purpose, or of a category an older address names; all without either. */
export function ofGoal(
  products: Product[],
  key: string,
  categories: readonly Category[],
): Product[] {
  if (!key) return products;
  const within = products.filter((product) => goalOf(product, categories).key === key);
  if (within.length > 0 || place.has(key)) return within;
  const category = categories.find(({ slug }) => slug === key);
  return category ? products.filter(({ categoryId }) => categoryId === category.id) : products;
}

/** The categories of a purpose, whose curated comparisons the list suggests (005/FR-008). */
export function categoriesOf(key: string, categories: readonly Category[]): Category[] {
  const goal = goals.find((one) => one.key === key);
  return categories.filter(({ slug }) => (goal ? goal.categories.includes(slug) : slug === key));
}
