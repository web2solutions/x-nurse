import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ProductRecord } from '@x-nurse/application';
import { peptideGuideSchema } from '@x-nurse/contracts';

export type PublicNameGuard = { matches(text: string): boolean };

export type PublicGuardEnv = Record<string, string | undefined>;

/** Loads the constitution IX deny-list without putting its values in the repository or logs. */
export function loadPublicNameGuard(
  env: PublicGuardEnv,
  home = os.homedir(),
): PublicNameGuard | null {
  const inline = env.NAME_GUARD_PATTERNS;
  const file = env.NAME_GUARD_FILE ?? path.join(home, '.config/x-nurse/name-guard');
  let raw: string[] | null = null;
  if (inline && inline.trim()) {
    raw = inline.split(/[\n,]/u);
  } else if (existsSync(file)) {
    raw = readFileSync(file, 'utf8').split('\n');
  }
  const patterns = raw?.map((pattern) => pattern.trim().toLowerCase()).filter(Boolean) ?? [];
  if (patterns.length === 0) return null;
  return { matches: (text) => patterns.some((pattern) => text.toLowerCase().includes(pattern)) };
}

type Scalar = string | number | null;

const decodeText = (value: string): string => {
  const trimmed = value.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      const decoded: unknown = JSON.parse(trimmed);
      if (typeof decoded === 'string') return decoded;
    } catch {
      // Keep malformed imported text unchanged; the guard still sees the original value.
    }
  }
  return value;
};

const plainText = (value: string): string => value
  .replace(/<[^>]*>/gu, ' ')
  .replace(/&(?:amp|lt|gt|quot|#39);/giu, ' ');

const blocked = (guard: PublicNameGuard, value: string): boolean => (
  guard.matches(value) || guard.matches(plainText(value))
);

const fragments = (value: string): string[] => value
  .split(/(?:\r?\n+|<\/p>\s*|<\/li>\s*|<br\s*\/?>\s*|(?<=[.!?])\s+)/giu)
  .map((fragment) => plainText(fragment).trim())
  .filter(Boolean);

/** References can put numbered entries on one line; split before dropping one entry. */
const referenceEntries = (value: string): string[] => value
  .split(/(?=\+\s*\d+[.)]?\s*)/u)
  .flatMap((entry) => entry.split(/(?:\r?\n+|;\s*)/u))
  .map((entry) => entry.trim())
  .filter(Boolean);

class PublicCatalogProjection {
  readonly #guard: PublicNameGuard | null;

  constructor(guard: PublicNameGuard | null) {
    this.#guard = guard;
  }

  summary(product: ProductRecord): Record<string, unknown> | null {
    const base = this.#base(product);
    if (!base) return null;
    return base;
  }

  product(product: ProductRecord): Record<string, unknown> | null {
    const base = this.#base(product);
    if (!base) return null;
    const parsed = peptideGuideSchema.safeParse(product.guide);
    if (!parsed.success) return base;
    return { ...base, guide: this.#guide(parsed.data) };
  }

  #base(product: ProductRecord): Record<string, unknown> | null {
    // A guide marks imported content. Without the external deny-list, do not publish it.
    if ((product.hasGuide === true || product.guide !== undefined) && !this.#guard) return null;
    if (this.#guard && blocked(this.#guard, product.name)) return null;
    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      type: product.type,
      categoryId: product.categoryId,
      lifecycle: product.lifecycle,
      facts: this.#facts(product.facts),
      texts: this.#texts(product.texts),
      updatedAt: product.updatedAt.toISOString(),
      publishedAt: product.publishedAt ? product.publishedAt.toISOString() : null,
    };
  }

  #facts(facts: ProductRecord['facts']): Record<string, unknown> {
    return Object.fromEntries(Object.entries(facts).map(([key, value]) => [
      key,
      typeof value === 'string' && this.#guard ? this.#clean(value) : value,
    ]));
  }

  #texts(texts: ProductRecord['texts']): Record<string, unknown> {
    return Object.fromEntries(Object.entries(texts).map(([kind, languages]) => [
      kind,
      Object.fromEntries(Object.entries(languages ?? {}).map(([language, value]) => [
        language,
        typeof value === 'string' && this.#guard ? this.#clean(value) : value,
      ])),
    ]));
  }

  #guide(guide: Record<string, unknown>): Record<string, unknown> {
    const scalars = this.#record(guide.scalars as Record<string, Scalar>, true);
    const texts = Object.fromEntries(
      Object.entries(guide.texts as Record<string, Record<string, string | null>>)
        .map(([kind, languages]) => [kind, this.#record(languages, false)]),
    );
    const reconstitution = Array.isArray(guide.reconstitution)
      ? guide.reconstitution.map((row) => (
        this.#record(row as Record<string, Scalar>, false)
      )) : null;
    const syringe = guide.syringe && typeof guide.syringe === 'object'
      ? this.#record(guide.syringe as Record<string, Scalar>, false) : null;
    const protocolTiers = Array.isArray(guide.protocolTiers)
      ? guide.protocolTiers.map((row) => (
        this.#record(row as Record<string, Scalar>, false)
      )) : null;
    const blendComponents = Array.isArray(guide.blendComponents)
      ? guide.blendComponents.filter((row) => (
        !this.#guard || !blocked(this.#guard, JSON.stringify(row))
      )) : null;
    return {
      scalars,
      texts,
      reconstitution,
      syringe,
      protocolTiers,
      blendComponents,
      gaps: [],
    };
  }

  #record(record: Record<string, Scalar>, references = false): Record<string, Scalar> {
    return Object.fromEntries(Object.entries(record).map(([key, value]) => {
      if (typeof value !== 'string' || !this.#guard) return [key, value];
      const cleaned = references && key === 'references'
        ? this.#references(value)
        : this.#clean(value);
      return [key, cleaned];
    }));
  }

  #references(value: string): string | null {
    if (!this.#guard) return value;
    const decoded = decodeText(value);
    if (!blocked(this.#guard, decoded)) return decoded;
    const kept = referenceEntries(decoded).filter((entry) => !blocked(this.#guard!, entry));
    return kept.length > 0 ? kept.join('\n') : null;
  }

  #clean(value: string): string | null {
    if (!this.#guard) return value;
    const decoded = decodeText(value);
    if (!blocked(this.#guard, decoded)) return decoded;
    const kept = fragments(decoded).filter((fragment) => !blocked(this.#guard!, fragment));
    return kept.length > 0 ? kept.join(' ') : null;
  }
}

export default PublicCatalogProjection;
