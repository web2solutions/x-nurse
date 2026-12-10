import { fromHtml } from 'hast-util-from-html';
import { toText } from 'hast-util-to-text';
import { micromark } from 'micromark';

type TextNode = {
  type: string;
  properties?: Record<string, unknown>;
  children?: TextNode[];
};

/** Inert parsing for previews; this HTML is never inserted into a document. */
export default class PublishedText {
  static plain(raw: string): string {
    let value: unknown = raw;
    try { value = JSON.parse(raw); } catch { /* Unstructured editorial text is valid. */ }
    return PublishedText.#value(value).replace(/\s+/gu, ' ').trim();
  }

  static identity(raw: string): string {
    const text = PublishedText.plain(raw);
    if (!text) return '';
    let value: unknown = raw;
    try { value = JSON.parse(raw); } catch { /* Plain editorial content needs no decoding. */ }
    return JSON.stringify([text, PublishedText.#links(value)]);
  }

  static #links(value: unknown): string[] {
    if (typeof value === 'string') {
      return PublishedText.#hrefs(fromHtml(micromark(value, { allowDangerousHtml: true }), {
        fragment: true,
      }));
    }
    if (Array.isArray(value)) return value.flatMap((item) => PublishedText.#links(item));
    if (value && typeof value === 'object') {
      return Object.values(value).flatMap((item) => PublishedText.#links(item));
    }
    return [];
  }

  static #hrefs(node: TextNode): string[] {
    const href = node.properties?.href;
    return [
      ...(typeof href === 'string' ? [href] : []),
      ...(node.children ?? []).flatMap((child) => PublishedText.#hrefs(child)),
    ];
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

  /** Reading time at 200 words a minute; at least one minute for any text. */
  static minutes(raw: string): number {
    const words = PublishedText.plain(raw).split(' ').filter(Boolean).length;
    return words ? Math.max(1, Math.round(words / 200)) : 0;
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
