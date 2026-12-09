import sanitizeHtml from 'sanitize-html';

/*
 * Cleans imported rich text against a fixed allowlist (spec 006, FR-008, AC-008.1).
 * Scripts, styles, inline event handlers, and external embeds never survive;
 * only the formatting elements of catalog texts stay. The allowlist is the
 * safe default of plan 006 §2: the owner narrows or widens it by changing
 * this constant, never by relaxing it per record.
 */
export default class RichTextSanitizer {
  /* Instance state, not a static: a test or a later task may narrow the list per case. */
  readonly #options: sanitizeHtml.IOptions = {
    allowedTags: [
      'p', 'br', 'strong', 'em', 'b', 'i', 'u',
      'ul', 'ol', 'li', 'h2', 'h3', 'h4', 'blockquote', 'a',
    ],
    allowedAttributes: { a: ['href'] },
    allowedSchemes: ['http', 'https', 'mailto'],
  };

  sanitize(html: string): string {
    return sanitizeHtml(html, this.#options);
  }
}
