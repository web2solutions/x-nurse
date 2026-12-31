import type { Product } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { siteNumber } from './site-say';

/** Side-by-side reading of up to four published products (P1). Values come from typed fields. */
export const COMPARE_MAX = 4;
export const COMPARE_SEPARATOR = '-vs-';

/** The slugs in a comparison address, de-duplicated, at most four; null when fewer than two. */
export function compareSlugs(path: string): string[] | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return null; // a `%` typed by hand: the address names no pair
  }
  const slugs = Array.from(new Set(decoded.split(COMPARE_SEPARATOR)
    .map((slug) => slug.trim().toLowerCase())
    .filter((slug) => /^[a-z0-9]+(-[a-z0-9]+)*$/u.test(slug))));
  return slugs.length >= 2 ? slugs.slice(0, COMPARE_MAX) : null;
}

export function compareHref(slugs: string[], base = '/peptideos'): string {
  return `${base}/comparar/${slugs.slice(0, COMPARE_MAX).join(COMPARE_SEPARATOR)}`;
}

type Guide = NonNullable<Product['guide']>;
type Scalar = string | number | null | undefined;

/** A guide scalar as display text; empty strings are absent. */
export function scalarText(guide: Guide | undefined, key: string): string | null {
  const value: Scalar = guide?.scalars[key];
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text || null;
}

/** A guide text in the page language, else the other language. */
export function guideText(
  guide: Guide | undefined,
  key: string,
  locale: Locale = 'pt',
): string | null {
  const text = guide?.texts[key];
  const chosen = locale === 'en' ? (text?.en ?? text?.pt) : (text?.pt ?? text?.en);
  const value = (chosen ?? '').trim();
  return value || null;
}

/** A guide text stored as a JSON array of strings, or an empty list. */
export function guideList(guide: Guide | undefined, key: string, locale: Locale = 'pt'): string[] {
  const value = guideText(guide, key, locale);
  if (!value?.startsWith('[')) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
      : [];
  } catch {
    return [];
  }
}

/** A plain dose such as "250 mcg" or "1,5 mg" in micrograms; anything else is unknown. */
export function doseMcg(value: Scalar): number | null {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*(mcg|µg|mg)\s*$/iu.exec(String(value ?? ''));
  if (!match) return null;
  const amount = Number((match[1] ?? '').replace(',', '.'));
  if (!(amount > 0)) return null;
  return (match[2] ?? '').toLowerCase() === 'mg' ? amount * 1000 : amount;
}

export type CitedDose = { label: string; mcg: number; text: string };

const tierNames: Record<string, string> = {
  Beginner: 'Inicial', Moderate: 'Moderada', Aggressive: 'Avançada', Advanced: 'Avançada',
};

/** Cited protocol tiers whose dose is a plain amount, for the shared dose axis. */
export function citedDoses(guide: Guide | undefined): CitedDose[] {
  return (guide?.protocolTiers ?? []).flatMap((tier) => {
    const mcg = doseMcg(tier.dose);
    if (mcg === null) return [];
    const name = String(tier.name ?? '');
    return [{ label: tierNames[name] ?? name, mcg, text: String(tier.dose) }];
  });
}

/** Position from 0 to 100 on a log axis spanning the given doses (one decade each side min). */
export function logAxis(values: number[]): { min: number; max: number; at: (v: number) => number } {
  const lows = values.length ? Math.min(...values) : 1;
  const highs = values.length ? Math.max(...values) : 10;
  const min = 10 ** Math.floor(Math.log10(lows));
  const max = 10 ** Math.max(Math.ceil(Math.log10(highs)), Math.log10(min) + 1);
  const span = Math.log10(max) - Math.log10(min);
  return { min, max, at: (v) => ((Math.log10(v) - Math.log10(min)) / span) * 100 };
}

/** Mass text for an axis tick: micrograms under 1 mg, else milligrams. */
export function massLabel(mcg: number, locale: Locale = 'pt'): string {
  return mcg >= 1000 ? `${siteNumber(locale, mcg / 1000)} mg` : `${siteNumber(locale, mcg)} mcg`;
}
