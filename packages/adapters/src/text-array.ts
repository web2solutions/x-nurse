/** One element of an array literal: quoted, with its escapes, or bare. */
const element = /"((?:[^"\\]|\\.)*)"|([^,]+)/gu;

/**
 * Reads a text[] back: the pg driver gives an array, PGlite gives the literal. A quoted element
 * keeps its commas, as in the chemical name "1-androstene-3β-ol,17-one".
 */
export default class TextArray {
  static read(value: unknown): string[] {
    if (Array.isArray(value)) return value.map(String);
    const inner = String(value ?? '').replace(/^\{|\}$/gu, '');
    return [...inner.matchAll(element)].map(([, quoted, bare]) => (
      quoted === undefined ? bare!.trim() : quoted.replace(/\\(.)/gu, '$1')
    ));
  }
}
