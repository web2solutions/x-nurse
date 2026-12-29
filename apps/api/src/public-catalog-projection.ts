import type { ProductRecord } from '@x-nurse/application';
import { peptideGuideSchema } from '@x-nurse/contracts';
import PublicNameGuard from './public-name-guard';

type Scalar = string | number | null;

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

class PublicCatalogProjection {
  readonly #guard: PublicNameGuard | null;

  constructor(guard: PublicNameGuard | null) {
    this.#guard = guard;
  }

  summary(product: ProductRecord): Record<string, unknown> | null {
    const base = this.#base(product);
    if (!base || !product.searchIndex) return base;
    return { ...base, index: this.#index(product.searchIndex) };
  }

  /** List index: every string passes the same public-copy guard as the product read. */
  #index(index: Record<string, unknown>): Record<string, unknown> {
    const textOf = (value: unknown): string | null => {
      if (typeof value !== 'string' && typeof value !== 'number') return null;
      const clean = this.#text(String(value)).trim();
      return clean || null;
    };
    const mass = Number(String(index.molarMass ?? '').replace(',', '.'));
    return {
      synonyms: textOf(index.synonyms),
      casNumber: textOf(index.casNumber),
      peptideClass: textOf(index.peptideClass),
      molarMass: index.molarMass != null && Number.isFinite(mass) && mass > 0 ? mass : null,
      sequence: textOf(index.sequence),
      mechanism: textOf(index.mechanism),
      hasStructure: index.hasStructure === true,
      hasChemistry: index.hasChemistry === true,
      hasTrial: index.hasTrial === true,
      drawsStructure: index.drawsStructure === true,
    };
  }

  product(product: ProductRecord): Record<string, unknown> | null {
    const base = this.#base(product);
    if (!base) return null;
    const parsed = peptideGuideSchema.safeParse(product.guide);
    if (!parsed.success) return base;
    // AC-006.2. The active fact is authoritative even after an explicit removal.
    // Override only the public copy before applying the same text guard as other scalars.
    const { scalars } = parsed.data;
    const guide = Object.hasOwn(scalars, 'halfLife')
      ? { ...parsed.data, scalars: { ...scalars, halfLife: product.facts.halfLife } }
      : parsed.data;
    return { ...base, guide: this.#guide(guide) };
  }

  #base(product: ProductRecord): Record<string, unknown> | null {
    if ((product.hasGuide === true || product.guide !== undefined) && !this.#guard) return null;
    if (this.#guard?.matches(product.name)) return null;
    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      type: product.type,
      categoryId: product.categoryId,
      lifecycle: product.lifecycle,
      facts: this.#facts(product.facts),
      texts: this.#texts(product.texts),
      profile: this.#profile(product.profile),
      updatedAt: product.updatedAt.toISOString(),
      publishedAt: product.publishedAt ? product.publishedAt.toISOString() : null,
      scientificName: product.scientificName ?? null,
    };
  }

  /** Public structured fields. Source prose and the source identifier stay off this response. */
  #profile(profile: ProductRecord['profile']): Record<string, unknown> {
    const productClass = profile.productClass ? this.#text(profile.productClass).trim() : '';
    return {
      ...profile,
      synonyms: profile.synonyms.flatMap((synonym) => {
        if (this.#guard?.matches(synonym)) return [];
        const clean = this.#text(synonym).trim();
        return clean && !this.#guard?.matches(clean) ? [clean] : [];
      }),
      productClass: productClass && !this.#guard?.matches(productClass) ? productClass : null,
      externalId: null,
      sourceNotes: null,
    };
  }

  #facts(facts: ProductRecord['facts']): Record<string, unknown> {
    return Object.fromEntries(Object.entries(facts).map(([key, value]) => [
      key,
      typeof value === 'string' ? this.#text(value) : value,
    ]));
  }

  #texts(texts: ProductRecord['texts']): Record<string, unknown> {
    return Object.fromEntries(Object.entries(texts).map(([kind, languages]) => [
      kind,
      Object.fromEntries(Object.entries(languages ?? {}).map(([language, value]) => [
        language,
        typeof value === 'string' ? this.#text(value) : value,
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
      ? guide.protocolTiers.map((row) => this.#record(row as Record<string, Scalar>, false)) : null;
    const blendComponents = Array.isArray(guide.blendComponents)
      ? guide.blendComponents.filter((row) => !this.#guard?.matches(JSON.stringify(row))) : null;
    return {
      scalars,
      texts,
      reconstitution,
      syringe,
      protocolTiers,
      blendComponents,
      gaps: [],
      ...(guide.insights && typeof guide.insights === 'object'
        ? { insights: this.#insights(guide.insights as Record<string, unknown>) } : {}),
    };
  }

  /** Curated facts: every string is cleaned; a trial or partner naming a blocked source drops. */
  #insights(insights: Record<string, unknown>): Record<string, unknown> {
    const deep = (value: unknown): unknown => {
      if (typeof value === 'string') return this.#text(value);
      if (Array.isArray(value)) return value.map(deep);
      if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, deep(item)]));
      }
      return value;
    };
    const keep = (key: string) => (row: unknown) => !this.#guard?.matches(
      JSON.stringify((row as Record<string, unknown>)?.[key] ?? ''),
    );
    const clean = deep(insights) as Record<string, unknown>;
    const trials = Array.isArray(insights.trials) ? insights.trials.filter(keep('ref')) : [];
    const synergy = Array.isArray(insights.synergy)
      ? insights.synergy.filter(keep('partnerName')) : [];
    return { ...clean, trials: deep(trials), synergy: deep(synergy) };
  }

  #record(record: Record<string, Scalar>, references = false): Record<string, Scalar> {
    return Object.fromEntries(Object.entries(record).map(([key, value]) => {
      if (typeof value !== 'string') return [key, value];
      if (references && key === 'references') return [key, this.#references(value)];
      if (key === 'moleculeStructure') return [key, this.#structure(value)];
      return [key, this.#text(value)];
    }));
  }

  #text(value: string): string {
    if (!this.#guard) return value;
    const trimmed = value.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        return JSON.stringify(this.#walk(parsed as JsonValue));
      } catch {
        // Expected: keep malformed structured text as plain text and sanitize visible content.
      }
    }
    const decoded = PublicCatalogProjection.#decode(value);
    return decoded !== value ? this.#plain(decoded) : this.#plain(value);
  }

  #references(value: string): string | null {
    if (!this.#guard) return value;
    if (!this.#guard.matches(value)) return value;
    const trimmed = value.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          const kept = parsed.filter((entry) => !this.#guard!.matches(JSON.stringify(entry)));
          return JSON.stringify(kept.map((entry) => (
            typeof entry === 'string' ? this.#plain(entry) : entry
          )));
        }
      } catch {
        // Expected: fall through to the plain reference parser for malformed imported text.
      }
    }
    const decoded = PublicCatalogProjection.#decode(value);
    const parts = PublicCatalogProjection.#referenceParts(decoded);
    const kept = parts.entries
      .filter((entry) => !this.#guard!.matches(entry))
      .map((entry) => this.#plain(entry).trim())
      .filter(Boolean);
    const prefix = parts.prefix ? this.#plain(parts.prefix).trim() : '';
    const suffix = parts.suffix ? this.#plain(parts.suffix).trim() : '';
    const result = [prefix, ...kept, suffix].filter(Boolean).join('\n');
    return result || null;
  }

  #structure(value: string): string {
    if (!this.#guard) return value;
    const lines = value.split('\n');
    const counts = lines.findIndex((line) => /V(?:2000|3000)/u.test(line));
    if (counts < 0) return this.#plain(value);
    return [
      ...lines.slice(0, counts).map((line) => this.#plain(line)),
      ...lines.slice(counts),
    ].join('\n');
  }

  static #decode(value: string): string {
    const trimmed = value.trim();
    if (!(trimmed.startsWith('"') && trimmed.endsWith('"'))) return value;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return typeof parsed === 'string' ? parsed : value;
    } catch {
      // Expected: the text only looks quoted.
      return value;
    }
  }

  #walk(value: JsonValue): JsonValue {
    if (typeof value === 'string') return this.#plain(value);
    if (Array.isArray(value)) return value.map((item) => this.#walk(item));
    if (value !== null && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, this.#walk(item)]),
      );
    }
    return value;
  }

  #plain(value: string): string {
    if (!this.#guard) return value;
    if (!this.#guard.matches(value)) return value;
    const guard = this.#guard;
    let current = value;
    current = current.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/giu, (whole, _attributes: string, inner: string) => {
      if (!guard.matches(whole)) return whole;
      return guard.matches(inner) ? '' : inner;
    });
    current = current.replace(/https?:\/\/[^\s<>'"]+/giu, (url) => (
      guard.matches(url) ? '' : url
    ));
    current = guard.redact(current);
    current = current.replace(/(?:official\s+(?:page|site|website|cta)|datasheet|attribution|\bcta\b|buy\s+now|shop\s+now|order\s+now|compre\s+agora|saiba\s+mais|visit\s+(?:the\s+)?(?:site|page))/giu, '');
    return current
      .replace(/[ \t]{2,}/gu, ' ')
      .replace(/([.!?])[ \t]*[.!?]+/gu, '$1')
      .replace(/[ \t]+([,;:!?])/gu, '$1')
      .replace(/<(?:p|li)>\s*[:.;,!?\-\s]*<\/(?:p|li)>/giu, '')
      .trim();
  }

  static #referenceParts(value: string): { prefix: string; entries: string[]; suffix: string } {
    const html = [...value.matchAll(/<li\b[^>]*>[\s\S]*?<\/li>/giu)];
    if (html.length > 1) {
      const first = html[0]?.index ?? 0;
      const last = html[html.length - 1];
      const lastEnd = (last?.index ?? 0) + (last?.[0].length ?? 0);
      return {
        prefix: value.slice(0, first),
        entries: html.map((match) => match[0]),
        suffix: value.slice(lastEnd),
      };
    }
    const markers = [...value.matchAll(/(?:\[\d+\]|\+?\d+[.)])(?=\s|[A-Za-z])/gu)]
      .filter((match) => Number(match[0].replace(/\D/gu, '')) <= 99)
      .map((match) => ({ index: match.index ?? 0 }));
    if (markers.length === 0) return { prefix: '', entries: [value], suffix: '' };
    return {
      prefix: value.slice(0, markers[0]?.index ?? 0),
      entries: markers.map((marker, index) => value.slice(marker.index, markers[index + 1]?.index)),
      suffix: '',
    };
  }
}

export default PublicCatalogProjection;
