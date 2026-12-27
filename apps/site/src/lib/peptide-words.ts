import { halfLives, rangeLabel } from './half-life';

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
    return { text: rangeLabel(only), share: Math.min(1, Math.max(0.03, share)) };
  }
  const values = label.split(';').length;
  if (values > 1) return { text: 'vários valores', share: null };
  const animal = /em (ratos|camundongos)/u.exec(label)?.[1];
  const [short = label] = label.split(' (');
  return { text: animal ? `${short} (${animal})` : short, share: null };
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
  const text = vialLabel(value?.replace(/\([^)]*\)/gu, ' ') ?? null);
  if (!text) return '';
  const amounts = text.match(/\d[\d.,]*\s*(?:mg|mcg|mL|UI)\b/gu) ?? [];
  return amounts.join(text.includes('+') ? ' + ' : ', ').replace(/\s+/gu, ' ');
}

const care: readonly [RegExp, string][] = [
  [/do not freeze|avoid freezing/iu, 'não congelar'],
  [/light and moisture/iu, 'longe da luz e da umidade'],
  [/light/iu, 'longe da luz'],
];

const cold = /2\s*(?:°C)?\s*(?:–|-|to)\s*8\s*°C|refrigerat/iu;

/** Where the item is kept, before and after water goes in when the catalog tells them apart. */
export function storageLabel(value: string | null): string | null {
  if (!value) return null;
  const text = value.split(' / ')[0]!.trim();
  if (!cold.test(text)) return comma(text);
  const powder = /room temperature(?: \((?:below|up to) (\d+)°C\))?/iu.exec(text);
  const range = /powder at 2\s*–\s*25/iu.test(text);
  const notes = care.flatMap(([test, note]) => (test.test(text) ? [note] : [])).slice(0, 1);
  const main = (() => {
    if (powder) return `Pó em temperatura ambiente${powder[1] ? ` até ${powder[1]} °C` : ''}; com água, 2–8 °C`;
    if (range) return 'Pó a 2–25 °C; com água, 2–8 °C';
    return 'Geladeira, 2–8 °C';
  })();
  return [main, ...notes].join('; ');
}

const statuses: Record<string, string> = {
  'not fda-approved': 'Sem aprovação da FDA',
  'not an fda-approved drug': 'Sem aprovação da FDA',
  'fda-approved product exists': 'Existe produto aprovado pela FDA',
  'fda-approved as forzinity (elamipretide, nda 215244), by prescription': 'Existe produto aprovado pela FDA',
  'cosmetic ingredient, not a drug': 'Ingrediente cosmético',
  'diluent. not a medicine.': 'Diluente, não é remédio',
  'blend. composition not listed.': 'Mistura sem composição publicada',
  'approved medicines exist in other presentations. this item is 20 mcg.': 'Aprovado só em outras apresentações',
  'approved insulins state iu per ml. this item is 3 ml with no strength.': 'Aprovado só em outras apresentações',
  'approved levocarnitine exists in its own presentation. this item is 10 mg.': 'Aprovado só em outras apresentações',
  'semaglutide is approved; this blend is not.': 'Sem aprovação da FDA para a mistura',
  'tesamorelin product exists; this stack is not.': 'Sem aprovação da FDA para a mistura',
  'no approved follistatin medicine identified. this item is a 1 mg vial.': 'Sem aprovação da FDA',
};

/** The regulatory status in Portuguese; one the site does not know shows as published. */
export function statusLabel(value: string | null | undefined): string {
  const raw = (value ?? '').trim();
  return statuses[raw.toLowerCase()] ?? raw;
}

const shortStatuses: Record<string, string> = {
  'Existe produto aprovado pela FDA': 'Aprovado pela FDA',
  'Sem aprovação da FDA para a mistura': 'Mistura sem aprovação',
  'Aprovado só em outras apresentações': 'Outra apresentação aprovada',
  'Diluente, não é remédio': 'Diluente',
};

/** The same situation, short enough for a row of the opening. */
export function statusNote(value: string | null | undefined): string {
  const label = statusLabel(value);
  return shortStatuses[label] ?? label;
}
