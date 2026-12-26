import type { Locale } from './locales';
import { liveCopy } from './live-copy';
import { uiCopy } from './ui-copy';

/**
 * Fixed copy lookup (032/FR-003, FR-007). The source string is the text the screen already
 * shows. A missing translation falls back to the other language, then to the source, so a
 * control is never blank.
 */
export default class CopyBook {
  static say(locale: Locale, source: string): string {
    return CopyBook.#pick(locale, source);
  }

  static site(locale: Locale, source: string): string {
    return CopyBook.#pick(locale, source);
  }

  static #pick(
    locale: Locale,
    source: string,
  ): string {
    const trimmed = source.trim();
    const pair = liveCopy[source] ?? liveCopy[trimmed]
      ?? uiCopy[source] ?? uiCopy[trimmed];
    if (!pair) {
      return source;
    }
    const chosen = pair[locale].trim();
    if (chosen !== '') {
      return chosen;
    }
    const other = (locale === 'en' ? pair.pt : pair.en).trim();
    return other !== '' ? other : source.trim();
  }
}
