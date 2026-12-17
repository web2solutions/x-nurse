const programsToken = '\n  ],\n  "programs"';
const attachMarker = '\n      "attach": ';

function slugOf(record: unknown): string {
  if (
    typeof record !== 'object'
    || record === null
    || !('slug' in record)
    || typeof record.slug !== 'string'
  ) {
    throw new Error('compound guide is missing a slug');
  }
  return record.slug;
}

/** Slugs whose guide is a peptide record. A supply snapshot must not replace that record. */
export function peptideOwnedSlugs(raw: string): Set<string> {
  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed !== 'object'
    || parsed === null
    || !('guides' in parsed)
    || !Array.isArray(parsed.guides)
  ) {
    return new Set();
  }
  const owned = new Set<string>();
  parsed.guides.forEach((guide) => {
    if (
      typeof guide === 'object'
      && guide !== null
      && 'slug' in guide
      && typeof guide.slug === 'string'
      && !('attach' in guide)
    ) {
      owned.add(guide.slug);
    }
  });
  return owned;
}

/** Appends or replaces compound guides at the end of the change set. Peptides stay as they are. */
export default function mergeGuideCatalog(raw: string, records: readonly unknown[]): string {
  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed !== 'object'
    || parsed === null
    || !('guides' in parsed)
    || !Array.isArray(parsed.guides)
  ) {
    throw new Error('guide catalog is not a change set');
  }
  const slugs = records.map((record) => slugOf(record));
  const wanted = new Set(slugs);
  if (wanted.size !== slugs.length) {
    throw new Error('compound guide slugs are not unique');
  }
  const overlap = parsed.guides.some((guide) => (
    typeof guide === 'object' && guide !== null && 'slug' in guide
    && typeof guide.slug === 'string' && wanted.has(guide.slug)
    && !('attach' in guide)
  ));
  if (overlap) {
    throw new Error('a compound slug already belongs to a peptide guide');
  }
  const body = records.map((record) => JSON.stringify(record, null, 2)
    .split('\n')
    .map((line) => `    ${line}`)
    .join('\n')).join(',\n');
  const markerAt = raw.indexOf(attachMarker);
  if (markerAt === -1) {
    const end = raw.lastIndexOf(programsToken);
    if (end === -1) {
      throw new Error('guide catalog has no programs array');
    }
    return `${raw.slice(0, end)},\n${body}${raw.slice(end)}`;
  }
  const objectStart = raw.lastIndexOf('\n    {', markerAt);
  const arrayEnd = raw.lastIndexOf(programsToken);
  if (objectStart === -1 || arrayEnd === -1 || objectStart > arrayEnd) {
    throw new Error('attached guides are not at the end of the catalog');
  }
  const existing = raw.slice(objectStart + 1, arrayEnd);
  if (existing === body) {
    return raw;
  }
  return `${raw.slice(0, objectStart)}\n${body}${raw.slice(arrayEnd)}`;
}
