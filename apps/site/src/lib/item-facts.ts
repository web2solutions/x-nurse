import type { PublicProgramCatalog, StackSummary } from '@x-nurse/contracts';
import { readableChain } from '@x-nurse/ui/residues';
import type { Locale } from '@x-nurse/i18n';
import type { Product } from './catalog';
import { frequencyLabel, routeLabel } from './catalog-query';
import { categoryLabel, riskLabel } from './stack-timeline';
import { siteNumber, siteSay } from './site-say';

export type FactName = 'Meia-vida' | 'Via' | 'Classe' | 'Frequência' | 'Ciclo' | 'Massa' | 'Sequência';
export type ItemFact<Name extends string = string> = [Name, string];

const sameText = (left: string, right: string): boolean => (
  left.localeCompare(right, 'pt', { sensitivity: 'accent' }) === 0
);

const cycleLabel = (min: number | null, max: number | null): string | null => {
  if (min === null || max === null || max < min) return null;
  return min === max ? `${min} sem` : `${min}–${max} sem`;
};

/** The published facts of an item in the order a card shows them; an absent one is left out. */
export function itemFacts(product: Product, category = '', locale: Locale = 'pt'): ItemFact<FactName>[] {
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
      ? `${siteNumber(locale, index.molarMass, 1)} g/mol` : null],
    ['Sequência', chain ? `${chain.length} ${siteSay(locale, 'aminoácidos')}` : null],
  ];
  return all.filter((entry): entry is ItemFact<FactName> => Boolean(entry[1]));
}

/** The published facts of a stack, beside the tower that draws its time. */
export function stackFacts(stack: StackSummary): ItemFact[] {
  const risk = riskLabel(stack.risk);
  return [
    ...(stack.categories.length
      ? [['Objetivo', stack.categories.map(categoryLabel).join(' · ')] satisfies ItemFact] : []),
    ['Compostos', String(stack.compounds)],
    ...(risk ? [['Risco descrito', risk] satisfies ItemFact] : []),
  ];
}

/** The published volume of a program. The sets for each day are an average of it. */
export function programFacts({ volume }: PublicProgramCatalog['programs'][number], locale: Locale = 'pt'): ItemFact[] {
  if (!volume) return [];
  return [
    ['Dias', String(volume.days)],
    ['Séries', String(volume.sets)],
    ...(volume.days > 0 ? [['Média por dia', `${siteNumber(locale, volume.sets / volume.days, 1)} ${siteSay(locale, 'séries')}`] satisfies ItemFact] : []),
  ];
}
