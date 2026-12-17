import { readableChain } from '@x-nurse/ui/residues';
import type { Product } from './catalog';
import { frequencyLabel, routeLabel } from './catalog-query';

export type FactName = 'Meia-vida' | 'Via' | 'Classe' | 'Frequência' | 'Ciclo' | 'Massa' | 'Sequência';
export type ItemFact = [FactName, string];

const sameText = (left: string, right: string): boolean => (
  left.localeCompare(right, 'pt', { sensitivity: 'accent' }) === 0
);

const cycleLabel = (min: number | null, max: number | null): string | null => {
  if (min === null || max === null || max < min) return null;
  return min === max ? `${min} sem` : `${min}–${max} sem`;
};

/** The published facts of an item in the order a card shows them; an absent one is left out. */
export function itemFacts(product: Product, category = ''): ItemFact[] {
  const { facts, profile, index } = product;
  const chain = product.type === 'peptide' ? readableChain(index?.sequence) : null;
  const all: [FactName, string | null][] = [
    ['Meia-vida', facts.halfLife],
    ['Via', routeLabel(facts.primaryRoute)],
    ['Classe', profile.productClass && !sameText(profile.productClass, category)
      ? profile.productClass : null],
    ['Frequência', frequencyLabel(profile.doseFrequency)],
    ['Ciclo', cycleLabel(profile.cycleMinWeeks, profile.cycleMaxWeeks)],
    ['Massa', index?.molarMass
      ? `${index.molarMass.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g/mol` : null],
    ['Sequência', chain ? `${chain.length} aminoácidos` : null],
  ];
  return all.filter((entry): entry is ItemFact => Boolean(entry[1]));
}
