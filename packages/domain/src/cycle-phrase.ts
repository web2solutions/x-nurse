/**
 * Turns a catalog phrase into a phrase the cycle account already reads (022/FR-002).
 * The arithmetic stays in CycleEstimate. An unknown phrase is returned unchanged.
 */
export default class CyclePhrase {
  static dose(text: string | null | undefined): string {
    const value = (text ?? '').trim();
    if (value === '') {
      return '';
    }
    return value.replace(/\s*\/\s*(day|dia|daily)\s*$/iu, '').trim();
  }

  static frequency(text: string | null | undefined): string {
    const value = (text ?? '')
      .trim()
      .toLowerCase()
      .replace(/\([^)]*\)/gu, ' ')
      .replace(/\s+/gu, ' ')
      .trim();
    if (value === '') {
      return '';
    }
    const mapped = CyclePhrase.#frequencies[value];
    return mapped ?? (text ?? '').trim();
  }

  static duration(text: string | null | undefined): string {
    const value = (text ?? '').trim();
    if (value === '') {
      return '';
    }
    const onWeeks = /^(\d+)\s*w(?:eeks?)?\s+on\b/iu.exec(value);
    if (onWeeks?.[1]) {
      return `${onWeeks[1]} weeks`;
    }
    const weeks = /^(\d+)(?:\s*-\s*(\d+))?\s*(?:w|weeks?|semanas?)$/iu.exec(value);
    if (weeks?.[1]) {
      return weeks[2] ? `${weeks[1]}-${weeks[2]} weeks` : `${weeks[1]} weeks`;
    }
    const days = /^(\d+)(?:\s*-\s*(\d+))?\s*(?:days?|dias?)$/iu.exec(value);
    if (days?.[1]) {
      return days[2] ? `${days[1]}-${days[2]} days` : `${days[1]} days`;
    }
    return value;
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

  static readonly #frequencies: Record<string, string> = {
    daily: 'diária',
    'once daily': 'diária',
    diário: 'diária',
    diario: 'diária',
    'am daily': 'diária',
    'once daily (am)': 'diária',
    'daily oral': 'diária',
    '1x/day': 'diária',
    '1x daily': 'diária',
    '1x am': 'diária',
    '2x daily': 'duas vezes ao dia',
    '2x/day': 'duas vezes ao dia',
    'twice daily': 'duas vezes ao dia',
    'twice a day': 'duas vezes ao dia',
    'am & pm': 'duas vezes ao dia',
    '3x daily': 'três vezes ao dia',
    'three times a day': 'três vezes ao dia',
    'once weekly': 'semanal',
    weekly: 'semanal',
    '1x/week': 'semanal',
    'twice weekly': '2 vezes por semana',
    '2x/week': '2 vezes por semana',
    '2x weekly': '2 vezes por semana',
    '2x per week': '2 vezes por semana',
    '3x/week': '3 vezes por semana',
  };
}
