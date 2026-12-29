import type { Locale } from '@x-nurse/i18n';
import { siteNumber, siteSay } from './site-say';

/**
 * Published half-lives as numbers a scene can draw (005/FR-028, AC-028.6). The source writes one
 * line for all the forms of an item ("Propionate: 2–3D; Enanthate: 7–10D"). A line that is in
 * doubt, or that does not read as a whole, gives nothing: the sheet still shows it as published.
 */
export type HalfLife = {
  /** The ester or route this half-life belongs to, in Portuguese; null when there is only one. */
  form: string | null;
  /** Hours. Equal when one number is published. */
  low: number;
  high: number;
};

const doubt = /unknown|\brats?\b|\bmice\b|animal|inferred|extrapolated|unverified/iu;

const forms: [RegExp, string][] = [
  [/^(npp|phenylprop)/iu, 'fenilpropionato'],
  [/^prop/iu, 'propionato'],
  [/^(enan|enth)/iu, 'enantato'],
  [/^cyp/iu, 'cipionato'],
  [/^und/iu, 'undecanoato'],
  [/^dec/iu, 'decanoato'],
  [/^hex/iu, 'hexa-hidrobenzilcarbonato'],
  [/^acet/iu, 'acetato'],
  [/^oral/iu, 'oral'],
  [/^inject/iu, 'injetável'],
];

const formOf = (...names: (string | undefined)[]): string | null => {
  const found = names.flatMap((name) => forms.filter(([test]) => test.test((name ?? '').trim())));
  return found[0]?.[1] ?? null;
};

const line = new RegExp([
  String.raw`^(?:([a-z]+):?\s+)?`,
  String.raw`~?\s*(\d+(?:\.\d+)?)(?:\s*[–-]\s*~?(\d+(?:\.\d+)?))?\s*`,
  String.raw`(min(?:ute)?s?|h|hr|hours?|d|days?)`,
  String.raw`(?:\s+([a-z]+))?$`,
].join(''), 'iu');

const hoursIn = (unit: string): number => {
  if (/^min/iu.test(unit)) return 1 / 60;
  return /^d/iu.test(unit) ? 24 : 1;
};

/** Splits at the semicolons that are not inside a note. */
const pieces = (text: string): string[] => text.split(/;(?![^(]*\))/u).map((piece) => piece.trim());

function readPiece(piece: string): HalfLife | null {
  const note = /\(([^)]*)\)/u.exec(piece)?.[1];
  const match = line.exec(piece.replace(/\([^)]*\)/gu, ' ').replace(/\s+/gu, ' ').trim());
  if (!match) return null;
  const [, before, from = '', to, unit = '', after] = match;
  const hours = hoursIn(unit);
  const low = Number(from) * hours;
  const high = Number(to ?? from) * hours;
  if (low <= 0 || high < low) return null;
  return { form: formOf(before, after, note), low, high };
}

export function halfLives(text: string | null | undefined): HalfLife[] {
  if (!text || doubt.test(text)) return [];
  const read = pieces(text).map(readPiece);
  const known = read.filter((one): one is HalfLife => one !== null);
  if (known.length !== read.length) return [];
  const named = new Set(known.map(({ form }) => form));
  // Two numbers with nothing that tells them apart cannot be drawn as two things.
  if (known.length > 1 && (named.has(null) || named.size !== known.length)) return [];
  return known;
}

/** The part that remains after some hours, from 0 to 1, for both ends of the published range. */
export function remaining({ low, high }: Pick<HalfLife, 'low' | 'high'>, hours: number) {
  return { low: 0.5 ** (hours / low), high: 0.5 ** (hours / high) };
}

const figure = (value: number, locale: Locale): string => siteNumber(locale, value, 1);

/** Hours in the unit a person would use. */
export function timeLabel(hours: number, locale: Locale = 'pt'): string {
  if (hours > 0 && hours < 1) return `${figure(hours * 60, locale)} min`;
  if (hours < 48) return `${figure(hours, locale)} h`;
  return `${figure(hours / 24, locale)} ${siteSay(locale, 'dias')}`;
}

/** A published range in one unit: "2–3 dias". */
export function rangeLabel({ low, high }: Pick<HalfLife, 'low' | 'high'>, locale: Locale = 'pt'): string {
  if (low === high) return timeLabel(low, locale);
  const [from, unit] = timeLabel(low, locale).split(' ');
  const [to, last] = timeLabel(high, locale).split(' ');
  return unit === last ? `${from}–${to} ${unit}` : `${timeLabel(low, locale)} ${siteSay(locale, 'a')} ${timeLabel(high, locale)}`;
}

/** What remains, as text: one number, or the two ends of the range. */
export function shareLabel({ low, high }: { low: number; high: number }): string {
  const [from, to] = [Math.round(low * 100), Math.round(high * 100)];
  return from === to ? `${to}%` : `${from}–${to}%`;
}
