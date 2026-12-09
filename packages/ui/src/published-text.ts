import { fromHtml } from 'hast-util-from-html';
import { toText } from 'hast-util-to-text';
import { micromark } from 'micromark';

/** Inert parsing for previews; this HTML is never inserted into a document. */
export default class PublishedText {
  static plain(raw: string): string {
    let value: unknown = raw;
    try { value = JSON.parse(raw); } catch { /* Unstructured editorial text is valid. */ }
    return PublishedText.#value(value).replace(/\s+/gu, ' ').trim();
  }

  static #value(value: unknown): string {
    if (typeof value === 'string') {
      const html = micromark(value, { allowDangerousHtml: true });
      return toText(fromHtml(html, { fragment: true }));
    }
    if (Array.isArray(value)) return value.map((item) => PublishedText.#value(item)).join(' ');
    if (value && typeof value === 'object') return Object.values(value).map((item) => PublishedText.#value(item)).join(' ');
    return String(value ?? '');
  }

  static short(raw: string): string {
    const clean = PublishedText.plain(raw);
    const sentence = clean.match(/^.{1,240}?[.!?](?:\s|$)/u)?.[0]?.trim();
    if (sentence) return sentence;
    if (clean.length <= 240) return clean;
    const boundary = clean.lastIndexOf(' ', 240);
    return `${clean.slice(0, boundary > 0 ? boundary : 240)}…`;
  }
}
