import type { ProductType } from '@x-nurse/contracts';
import { sectionOf } from './catalog';

const categories: Record<string, string> = {
  cognitive: 'Cognição',
  recovery: 'Recuperação',
  hormone: 'Hormonal',
  aesthetics: 'Estética',
  'muscle-gain': 'Ganho de massa',
  'fat-loss': 'Perda de gordura',
};

const risks: Record<string, string> = {
  Low: 'Baixo',
  Moderate: 'Moderado',
  High: 'Alto',
};

export function categoryLabel(slug: string): string {
  return categories[slug] ?? slug;
}

export function riskLabel(risk: string | null): string | null {
  if (!risk) return null;
  return risks[risk] ?? risk;
}

/** 20 and 25 stay a range. A single stated dose stays a single dose. */
export function doseLabel(min: number, max: number, unit: string): string {
  const figure = (value: number): string => (
    Number.isInteger(value) ? String(value) : String(value).replace('.', ',')
  );
  if (min === max) return `${figure(min)} ${unit}`;
  return `${figure(min)}–${figure(max)} ${unit}`;
}

export function memberHref(slug: string, type: ProductType | null): string | null {
  if (!type) return null;
  const section = sectionOf(type);
  return section ? `${section.href}/${slug}` : null;
}

export function horizon(weeks: Array<number | null>): number {
  return weeks.reduce<number>((max, week) => Math.max(max, week ?? 0), 0);
}

export function barBox(
  weekFrom: number,
  weekTo: number,
  total: number,
): { left: string; width: string } {
  const span = Math.max(total, 1);
  const left = ((weekFrom - 1) / span) * 100;
  const width = ((weekTo - weekFrom + 1) / span) * 100;
  return { left: `${left}%`, width: `${Math.max(width, 0)}%` };
}
