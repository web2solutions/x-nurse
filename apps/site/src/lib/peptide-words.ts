import { halfLives } from './half-life';

/** The published facts of a peptide in Portuguese (005/FR-029). The catalog has most in English. */

const nothing = /^(unknown|n\/?a|none|not (known|established))$/iu;

const comma = (text: string): string => text.replace(/(\d)\.(\d)(?!\d{2}\b)/gu, '$1,$2');

const timeWords: readonly [RegExp, string][] = [
  [/^minutes to low hours$/iu, 'de minutos a poucas horas'],
  [/^minutes \(cleared rapidly from plasma\)$/iu, 'minutos (sai rápido do plasma)'],
  [/\bseveral hours\b/giu, 'várias horas'],
  [/\bless than\b/giu, 'menos de'],
  [/\babout\b/giu, 'cerca de'],
  [/\bafter IV epoetin alfa\b/giu, 'após epoetina alfa intravenosa'],
  [/\bapproved labels\b/giu, 'bulas aprovadas'],
  [/\b(\p{Lu}\p{L}+) label\b/gu, 'bula de $1'],
  [/(\d)\s*(?:hours?|hr|h)\b/giu, '$1 h'],
  [/(\d)\s*(?:minutes?|mins?)\b/giu, '$1 min'],
  [/(\d)\s*(?:days?|d)\b/giu, '$1 dias'],
  [/(\d)\s*weeks?\b/giu, '$1 semanas'],
  [/\bweeks\b/giu, 'semanas'],
  [/\bestimated\b/giu, 'estimado'],
  [/\bintravenous\b/giu, 'intravenosa'],
  [/\bsubcutaneous\b/giu, 'subcutânea'],
  [/\brats\b/giu, 'em ratos'],
  [/\bmice\b/giu, 'em camundongos'],
  [/\binitial\b/giu, 'inicial'],
  [/\bdepot\b/giu, 'depósito'],
  [/\bIV\b/gu, 'intravenosa'],
  [/\bSC\b/gu, 'subcutânea'],
  [/\bIP\b/gu, 'intraperitoneal'],
  [/\bIN\b/gu, 'nasal'],
  [/\bIR\b/gu, 'liberação imediata'],
  [/(\d) to (\d)/giu, '$1 a $2'],
  [/(\d)\s*-\s*(\d)/gu, '$1–$2'],
  [/(^|[^\d,–~])1 dias\b/gu, '$11 dia'],
  [/(^|[^\d,–~])1 semanas\b/gu, '$11 semana'],
];

const write = (text: string, words: readonly [RegExp, string][]): string => (
  words.reduce((left, [from, to]) => left.replace(from, to), text)
);

/** Published half-life, or null when the catalog says that it has none. */
export function halfLifeLabel(value: string | null): string | null {
  if (!value || nothing.test(value.trim())) return null;
  return comma(write(value.trim(), timeWords));
}

/** The shortest and the longest half-life a bar can show, in hours. */
const [SHORTEST, LONGEST] = [1 / 60, 24 * 15];

/** What a row says about the half-life, and the share of its bar when one can be drawn. */
export type LifeNote = { text: string; share: number | null };

/**
 * The half-life in a few words. A bar needs one number or one range measured in people. Each step
 * of the bar multiplies the time, because the list goes from one minute to two weeks.
 */
export function lifeNote(value: string | null): LifeNote | null {
  const label = halfLifeLabel(value);
  if (!label) return null;
  const [only, second] = halfLives(value);
  if (only && !second) {
    const share = Math.log(only.high / SHORTEST) / Math.log(LONGEST / SHORTEST);
    return { text: label, share: Math.min(1, Math.max(0.03, share)) };
  }
  return { text: label, share: null };
}

const vialWords: readonly [RegExp, string][] = [
  [/\s*(?:\bper vial\b|\/vial\b)/giu, ' por frasco'],
  [/^(\d[\d.,]* ?mL) prefilled pen\b/iu, 'Caneta pré-enchida de $1'],
  [/\bcontains\b/giu, 'contém'],
  [/\btotal (\d[\d.,]* ?\p{L}+)/giu, 'total de $1'],
  [/(\d ?\p{L}+) total\b/giu, '$1 no total'],
  [/, or (\d)/giu, ' ou $1'],
  [/\bIU\b/gu, 'UI'],
];

/** The published amount, in the words of the sheet. */
export function vialLabel(value: string | null): string | null {
  return value ? comma(write(value, vialWords)) : null;
}

/** The amount as a label has room for it: "10 mg", "5 mg + 5 mg", "2 mg, 5 mg, 10 mg". */
export function amountLabel(value: string | null): string {
  return vialLabel(value) ?? '';
}

/** The complete published storage sentence, including every condition and care clause. */
export function storageLabel(value: string | null): string | null {
  return value ? comma(value.trim()) : null;
}

const statuses: Record<string, string> = {
  'not fda-approved': 'Sem aprovação da FDA',
  'not an fda-approved drug': 'Sem aprovação da FDA',
  'fda-approved product exists': 'Existe produto aprovado pela FDA',
  'cosmetic ingredient, not a drug': 'Ingrediente cosmético, não é medicamento',
  'diluent. not a medicine.': 'Diluente, não é remédio',
  'blend. composition not listed.': 'Mistura sem composição publicada',
};

/** The regulatory status in Portuguese; one the site does not know shows as published. */
export function statusLabel(value: string | null | undefined): string {
  const raw = (value ?? '').trim();
  return statuses[raw.toLowerCase()] ?? raw;
}

/** A row keeps the same complete regulatory sentence as the focused reading. */
export function statusNote(value: string | null | undefined): string {
  return statusLabel(value);
}
