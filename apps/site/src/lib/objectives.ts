import type { Locale } from '@x-nurse/i18n';
import { productHref, publicProductHref, type Product } from './catalog';

export type ObjectiveKey = 'massa' | 'definicao' | 'forca' | 'resistencia' | 'recuperacao' | 'foco';

const scores: Record<ObjectiveKey, {
  label: string; color: string;
  field: 'muscleGrowthScore' | 'fatLossScore' | 'strengthScore' | 'enduranceScore' | 'recoveryScore' | 'cognitionScore';
}> = {
  massa: { label: 'Massa', color: '#f472b6', field: 'muscleGrowthScore' },
  definicao: { label: 'Definição', color: '#fb923c', field: 'fatLossScore' },
  forca: { label: 'Força', color: '#f87171', field: 'strengthScore' },
  resistencia: { label: 'Resistência', color: '#38bdf8', field: 'enduranceScore' },
  recuperacao: { label: 'Recuperação', color: '#34d399', field: 'recoveryScore' },
  foco: { label: 'Foco', color: '#a78bfa', field: 'cognitionScore' },
};

export const objectiveKeys = Object.keys(scores) as ObjectiveKey[];

export const isObjective = (value: string): value is ObjectiveKey => Object.hasOwn(scores, value);

/** The published score, from 0 to 10, from which an item goes into the jar of an objective. */
export const OBJECTIVE_SCORE = 3;

export const objectiveLabel = (key: ObjectiveKey): string => scores[key].label;

export const inObjective = (product: Product, key: ObjectiveKey): boolean => (
  (product.profile[scores[key].field] ?? 0) >= OBJECTIVE_SCORE
);

export type ObjectiveItem = { slug: string; name: string; href: string; score: number };
export type Objective = { key: ObjectiveKey; label: string; color: string; items: ObjectiveItem[] };

/** The jars: each objective with the items scored for it, the highest score first. */
export function objectives(products: readonly Product[], locale?: Locale): Objective[] {
  const hrefFor = (product: Product) => (
    locale ? publicProductHref(locale, product) : productHref(product)
  );
  return objectiveKeys.flatMap((key) => {
    const { label, color, field } = scores[key];
    const items = products.filter((product) => inObjective(product, key)).map((product) => ({
      slug: product.slug,
      name: product.name,
      href: hrefFor(product),
      score: product.profile[field] ?? 0,
    })).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'pt-BR'));
    return items.length ? [{
      key, label, color, items,
    }] : [];
  });
}

export type ObjectiveScore = { key: ObjectiveKey; label: string; color: string; score: number };

/** The published scores of one item, the highest first. */
export function scoresOf(product: Product): ObjectiveScore[] {
  return objectiveKeys.map((key) => ({
    key,
    label: scores[key].label,
    color: scores[key].color,
    score: product.profile[scores[key].field] ?? 0,
  })).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score);
}
