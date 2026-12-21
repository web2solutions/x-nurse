/**
 * Turns a catalog phrase into a phrase the cycle account already reads (022/FR-002).
 * The arithmetic stays in CycleEstimate. An unknown phrase is returned unchanged.
 * A frequency range stays unchanged; frequencyChoices lists the rates.
 */
export default class CyclePhrase {
  static dose(text: string | null | undefined): string {
    let value = CyclePhrase.#plain(text);
    if (value === '') {
      return '';
    }
    value = value.replace(/(\d),(\d{3})/gu, '$1$2').replace(/(\d),(\d{3})/gu, '$1$2');
    value = value.replace(/\s*\/\s*(day|dia|daily)\s*$/iu, '');
    value = value.replace(
      /\s+per\s+(day|dia|injection|administration|injecao|injeção)\s*$/iu,
      '',
    );
    return value.trim();
  }

  static frequency(text: string | null | undefined): string {
    const choices = CyclePhrase.frequencyChoices(text);
    if (choices.length === 1 && choices[0]) {
      return choices[0];
    }
    return (text ?? '').trim();
  }

  static frequencyChoices(text: string | null | undefined): string[] {
    const original = (text ?? '').trim();
    if (original === '') {
      return [];
    }
    const key = CyclePhrase.#norm(original);
    const direct = CyclePhrase.#rate(key);
    if (direct) {
      return [direct];
    }
    const ranged = CyclePhrase.#range(key);
    if (ranged) {
      return ranged;
    }
    return CyclePhrase.#clauses(key);
  }

  static duration(text: string | null | undefined): string {
    let value = CyclePhrase.#plain(text);
    if (value === '') {
      return '';
    }
    value = value.replace(/^\([^)]*\)\s*/u, '').trim();
    const onWeeks = /^(\d+)(?:\s*-\s*(\d+))?\s*w(?:eeks?)?\s+on\b/iu.exec(value);
    if (onWeeks?.[1]) {
      return onWeeks[2] ? `${onWeeks[1]}-${onWeeks[2]} weeks` : `${onWeeks[1]} weeks`;
    }
    const onDays = /^(\d+)(?:\s*-\s*(\d+))?\s*(?:days?|dias?)\s+on\b/iu.exec(value);
    if (onDays?.[1]) {
      return onDays[2] ? `${onDays[1]}-${onDays[2]} days` : `${onDays[1]} days`;
    }
    const thenWeeks = /^(\d+)(?:\s*-\s*(\d+))?\s*weeks?\s*,\s*(?:then|cycled)\b/iu.exec(value);
    if (thenWeeks?.[1]) {
      return thenWeeks[2] ? `${thenWeeks[1]}-${thenWeeks[2]} weeks` : `${thenWeeks[1]} weeks`;
    }
    const weeks = /^(\d+)(?:\s*-\s*(\d+))?\s*(?:w|weeks?|semanas?)$/iu.exec(value);
    if (weeks?.[1]) {
      return weeks[2] ? `${weeks[1]}-${weeks[2]} weeks` : `${weeks[1]} weeks`;
    }
    const days = /^(\d+)(?:\s*-\s*(\d+))?\s*(?:days?|dias?)$/iu.exec(value);
    if (days?.[1]) {
      return days[2] ? `${days[1]}-${days[2]} days` : `${days[1]} days`;
    }
    return (text ?? '').trim();
  }

  static weekSpan(from: number | null, to: number | null, span: string | null): string {
    if (from === null || to === null || to < from) {
      return '';
    }
    const count = to - from + 1;
    if (span === 'day') {
      return count === 1 ? '1 day' : `${count} days`;
    }
    return count === 1 ? '1 week' : `${count} weeks`;
  }

  static #plain(text: string | null | undefined): string {
    return (text ?? '').trim().replace(/[–—]/gu, '-');
  }

  static #norm(text: string): string {
    return CyclePhrase.#plain(text)
      .toLowerCase()
      .replace(/×/gu, 'x')
      .replace(/\([^)]*\)/gu, (group) => (CyclePhrase.#knownNote(group.slice(1, -1)) ? ' ' : group))
      .replace(/([a-z])-([a-z])/gu, '$1 $2')
      .replace(/^typically\s+/u, '')
      .replace(/^administered\s+/u, '')
      .replace(/,\s*(?:preferably|typically)\b(.*)$/u, (suffix, rest: string) => (
        CyclePhrase.#timingNote(rest) ? '' : suffix
      ))
      .replace(/\s+/gu, ' ')
      .trim();
  }

  /**
   * A preferably/typically suffix is removed only when it is a timing note.
   * Any other clause stays on the phrase (022/FR-002, XNU-243).
   */
  static #timingNote(rest: string): boolean {
    return /^\s*(?:in the morning(?: or before exercise)?|before bedtime|at bedtime|before exercise|(?:\d+\s*-\s*\d+\s+)?minutes before bedtime)\s*$/iu
      .test(rest);
  }

  static #rate(key: string): string | null {
    const stripped = CyclePhrase.#strip(key);
    return CyclePhrase.#frequencies[stripped] ?? CyclePhrase.#frequencies[key] ?? null;
  }

  static #strip(key: string): string {
    let value = key;
    const tail = new RegExp(
      String.raw`\s+(?:sc|subq|subcutaneous|oral|im|intranasal|am|pm|fasting|morning|`
      + String.raw`night|bedtime|jejum|manha|manhã)$`,
      'u',
    );
    while (tail.test(value)) {
      value = value.replace(tail, '').trim();
    }
    value = value.replace(/\s+por\s+\d+(?:\s*-\s*\d+)?\s+dias?$/u, '').trim();
    return value;
  }

  static #range(key: string): string[] | null {
    const stripped = CyclePhrase.#strip(key);
    const named = CyclePhrase.#namedRange[stripped];
    if (named) {
      return named;
    }
    const match = /^(\d)\s*-\s*(\d)\s*(?:x|times?)?\s*(?:\/\s*|\s+per\s+|\s+)?(day|dia|daily|week|semana|weekly)$/u
      .exec(stripped);
    if (!match?.[1] || !match[2] || !match[3]) {
      return null;
    }
    const low = Number(match[1]);
    const high = Number(match[2]);
    if (!(low >= 1) || high <= low) {
      return null;
    }
    const unit = match[3];
    const weekly = unit === 'week' || unit === 'semana' || unit === 'weekly';
    const rates: string[] = [];
    for (let count = low; count <= high; count += 1) {
      const rate = weekly ? CyclePhrase.#weekRate(count) : CyclePhrase.#dayRate(count);
      if (!rate) {
        return null;
      }
      rates.push(rate);
    }
    return rates;
  }

  static #knownNote(text: string): boolean {
    if (/[^a-zà-ú\s]/iu.test(text)) {
      return false;
    }
    const tokens = text.toLowerCase().split(/\s+/u).filter(Boolean);
    if (tokens.length === 0) {
      return false;
    }
    const known = new Set([
      'sc', 'or', 'oral', 'im', 'subq', 'subcutaneous', 'intranasal',
      'am', 'pm', 'fasting', 'morning', 'night', 'bedtime', 'jejum', 'manha', 'manhã',
    ]);
    return tokens.every((token) => known.has(token));
  }

  static #clauses(key: string): string[] {
    if (/\bor\b/u.test(key) && /research protocol|as directed|pulsatile/u.test(key)) {
      return [];
    }
    if (/\bon\b/u.test(key) && /\boff\b/u.test(key)) {
      return [];
    }
    const parts = key.split(/\s*(?:[·,;]| or )\s*/u).map((part) => part.trim()).filter(Boolean);
    if (parts.length < 2) {
      return [];
    }
    if (parts.some((part) => (
      CyclePhrase.#rate(part) === null
      && CyclePhrase.#range(part) === null
      && !CyclePhrase.#knownNote(part)
    ))) {
      return [];
    }
    const rates = parts.flatMap((part) => {
      const direct = CyclePhrase.#rate(part);
      if (direct) {
        return [direct];
      }
      return CyclePhrase.#range(part) ?? [];
    });
    const unique = [...new Set(rates)];
    if (unique.length === 0) {
      return [];
    }
    if (/\bor\b/u.test(key) && unique.length === 1) {
      return [];
    }
    return unique;
  }

  static #dayRate(count: number): string | null {
    if (count === 1) {
      return 'diária';
    }
    if (count === 2) {
      return 'duas vezes ao dia';
    }
    if (count === 3) {
      return 'três vezes ao dia';
    }
    return null;
  }

  static #weekRate(count: number): string | null {
    if (count === 1) {
      return 'semanal';
    }
    if (count >= 2 && count <= 7) {
      return `${count} vezes por semana`;
    }
    return null;
  }

  static readonly #namedRange: Record<string, string[]> = {
    'once or twice daily': ['diária', 'duas vezes ao dia'],
    'once or twice weekly': ['semanal', '2 vezes por semana'],
    'once to twice weekly': ['semanal', '2 vezes por semana'],
    'once daily or every other day': ['diária', 'dia sim dia não'],
    '1x/day or alternate days': ['diária', 'dia sim dia não'],
    'once daily or split into two doses per day': ['diária', 'duas vezes ao dia'],
    'once daily or split into two doses': ['diária', 'duas vezes ao dia'],
    'once daily or split': ['diária', 'duas vezes ao dia'],
  };

  static readonly #frequencies: Record<string, string> = {
    daily: 'diária',
    'once daily': 'diária',
    'once a day': 'diária',
    'once daily am': 'diária',
    'once daily sc': 'diária',
    diário: 'diária',
    diario: 'diária',
    'am daily': 'diária',
    'pm daily': 'diária',
    'daily oral': 'diária',
    'daily am': 'diária',
    'daily pm': 'diária',
    nightly: 'diária',
    '1x/day': 'diária',
    '1x/dia': 'diária',
    '1x daily': 'diária',
    '1x am': 'diária',
    'once every 24 hours': 'diária',
    'split into two daily doses': 'duas vezes ao dia',
    '2x daily': 'duas vezes ao dia',
    '2x/day': 'duas vezes ao dia',
    '2x/dia': 'duas vezes ao dia',
    'twice daily': 'duas vezes ao dia',
    'twice a day': 'duas vezes ao dia',
    'twice daily split dose': 'duas vezes ao dia',
    'am & pm': 'duas vezes ao dia',
    '3x daily': 'três vezes ao dia',
    '3x/day': 'três vezes ao dia',
    'three times a day': 'três vezes ao dia',
    'three times daily': 'três vezes ao dia',
    'once weekly': 'semanal',
    weekly: 'semanal',
    'once a week': 'semanal',
    'weekly subq': 'semanal',
    '1x/week': 'semanal',
    'twice weekly': '2 vezes por semana',
    'twice a week': '2 vezes por semana',
    '2x/week': '2 vezes por semana',
    '2x weekly': '2 vezes por semana',
    '2x per week': '2 vezes por semana',
    '2x/semana': '2 vezes por semana',
    '2 times per week': '2 vezes por semana',
    '3x/week': '3 vezes por semana',
    '3x/semana': '3 vezes por semana',
    '3 times per week': '3 vezes por semana',
    'three times a week': '3 vezes por semana',
    'three times weekly': '3 vezes por semana',
    'mon/wed/fri': '3 vezes por semana',
    'every other day': 'dia sim dia não',
    'alternate days': 'dia sim dia não',
    'once every 48 hours': 'dia sim dia não',
  };
}
