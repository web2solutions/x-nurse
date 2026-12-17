/** Structured readings. Source prose is not copied into the values these functions return. */

export type FoodTiming = 'with-food' | 'fasting' | 'either';

export type StorageReading = {
  min: number | null;
  max: number | null;
  light: boolean;
  shelfCount: number | null;
  shelfUnit: 'days' | 'months' | null;
};

export type DoseReading = {
  reconstitutionMl: number | null;
  concentrationMgPerMl: number | null;
  food: FoodTiming | null;
};

export type ContraindicationKind = 'hypersensitivity' | 'pregnancy' | 'lactation' | 'hepatic';

export type SourceTrial = {
  nct: string;
  name: string;
  year: number;
  n: number | null;
  weeks: number | null;
  population: string;
  outcome: string;
  arms: { dose: string; value: number }[];
};

const atcCode = /^[A-Z]\d{2}[A-Z]{2}\d{2}$/u;
const hazardCode = /H\d{3}[A-Za-z]{0,3}/gu;
const elementName = /^[A-Z][a-z]?$/u;

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

function finite(value: number): number | null {
  return Number.isFinite(value) ? value : null;
}

/** One closed reading of a meal phrase. Two readings in the same text cancel. */
export function readFood(text: string): FoodTiming | null {
  const value = text.toLowerCase();
  if (/with or without food|com ou sem alimento/u.test(value)) {
    return 'either';
  }
  const fasting = /empty stomach|fasting|em jejum|without food/u.test(value);
  const withFood = /with food|with meals|com alimento|com comida|breakfast|dinner|with fat/u.test(value);
  const hits = [fasting, withFood].filter((hit) => hit);
  if (hits.length !== 1) {
    return null;
  }
  if (fasting) {
    return 'fasting';
  }
  return 'with-food';
}

/** One shared reading. A disagreement, or no reading, stays empty. */
export function agreedFood(values: readonly (FoodTiming | null)[]): FoodTiming | null {
  const kept = unique(values.filter((item): item is FoodTiming => item !== null));
  return kept.length === 1 ? kept[0] ?? null : null;
}

function sectionNodes(root: unknown, heading: string): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (typeof value !== 'object' || value === null) {
      return;
    }
    const record = value as Record<string, unknown>;
    if (record.TOCHeading === heading) {
      found.push(record);
    }
    Object.values(record).forEach(visit);
  };
  visit(root);
  return found;
}

function valueStrings(node: Record<string, unknown>): string[] {
  const information = Array.isArray(node.Information) ? node.Information : [];
  return information.flatMap((item) => {
    if (typeof item !== 'object' || item === null || !('Value' in item)) {
      return [];
    }
    const value = item.Value;
    if (typeof value !== 'object' || value === null || !('StringWithMarkup' in value)) {
      return [];
    }
    const markup = value.StringWithMarkup;
    if (!Array.isArray(markup)) {
      return [];
    }
    return markup.flatMap((entry) => (
      typeof entry === 'object' && entry !== null && 'String' in entry && typeof entry.String === 'string'
        ? [entry.String]
        : []
    ));
  });
}

/** MeSH pharmacological action labels. The definition under the label is not returned. */
export function readMesh(body: unknown): string[] {
  const names = sectionNodes(body, 'MeSH Pharmacological Classification').flatMap((node) => {
    if (!('Information' in node) || !Array.isArray(node.Information)) {
      return [];
    }
    const { Information: information } = node;
    return information.flatMap((item) => (
      typeof item === 'object' && item !== null && 'Name' in item && typeof item.Name === 'string'
        ? [item.Name.trim()]
        : []
    ));
  });
  return unique(names.filter((name) => name !== '')).sort().slice(0, 12);
}

/** Hazard codes that sit in the GHS section values. */
export function readGhs(body: unknown): string[] {
  const text = sectionNodes(body, 'GHS Classification').flatMap((node) => valueStrings(node)).join(' ');
  return unique(text.match(hazardCode) ?? []).sort();
}

/** One ATC code. A section that states two codes returns none. */
export function readAtc(body: unknown): string | null {
  const codes = unique(sectionNodes(body, 'ATC Code').flatMap((node) => (
    valueStrings(node).filter((item) => atcCode.test(item.trim()))
  )));
  return codes.length === 1 ? codes[0] ?? null : null;
}

function numbered(pattern: RegExp, text: string): number[] {
  return unique([...text.matchAll(pattern)].flatMap((match) => {
    const value = finite(Number(match[1]));
    return value === null ? [] : [value];
  }));
}

/** One temperature interval, one shelf figure, and whether the label says to protect from light. */
export function readStorage(text: string): StorageReading {
  const ranges = [...text.matchAll(
    /(\d+(?:\.\d+)?)\s*(?:°|º)?\s*c\s*(?:to|and|–|-)\s*(\d+(?:\.\d+)?)\s*(?:°|º)?\s*c/giu,
  )];
  let min: number | null = null;
  let max: number | null = null;
  if (ranges.length === 1) {
    const low = finite(Number(ranges[0]?.[1]));
    const high = finite(Number(ranges[0]?.[2]));
    if (low !== null && high !== null) {
      min = Math.min(low, high);
      max = Math.max(low, high);
    }
  } else if (ranges.length === 0) {
    const singles = numbered(/(\d+(?:\.\d+)?)\s*(?:°|º)\s*c/giu, text);
    if (singles.length === 1) {
      min = singles[0] ?? null;
      max = singles[0] ?? null;
    }
  }
  const shelves = [...text.matchAll(/(\d+)\s*(day|month)/giu)];
  const shelf = shelves.length === 1 ? shelves[0] : undefined;
  const shelfCount = shelf ? finite(Number(shelf[1])) : null;
  const unit = shelf?.[2]?.toLowerCase() ?? '';
  let shelfUnit: 'days' | 'months' | null = null;
  if (shelfCount !== null && unit.startsWith('day')) {
    shelfUnit = 'days';
  } else if (shelfCount !== null && unit.startsWith('month')) {
    shelfUnit = 'months';
  }
  return {
    min,
    max,
    light: /protect(?:ed)? from light/iu.test(text),
    shelfCount: shelfUnit === null ? null : shelfCount,
    shelfUnit,
  };
}

/** One reconstitution volume, one concentration, and one meal reading. */
export function readDoseFacts(text: string): DoseReading {
  const volumes = numbered(
    /(?:reconstitut\w*|dilut\w*)[^.0-9]*(\d+(?:\.\d+)?)\s*ml/giu,
    text,
  );
  const concentrations = numbered(/(\d+(?:\.\d+)?)\s*mg\s*\/\s*ml/giu, text);
  return {
    reconstitutionMl: volumes.length === 1 ? volumes[0] ?? null : null,
    concentrationMgPerMl: concentrations.length === 1 ? concentrations[0] ?? null : null,
    food: readFood(text),
  };
}

/** Closed contraindication readings. Anything else in the section is left out. */
export function readContraindications(text: string): ContraindicationKind[] {
  const table: [ContraindicationKind, RegExp][] = [
    ['hypersensitivity', /hypersensitiv|hipersensib/iu],
    ['pregnancy', /pregnan|gr[aá]vid/iu],
    ['lactation', /lactat|breast-?feeding|aleitamento/iu],
    ['hepatic', /severe hepatic|hepatic impairment|insufici[eê]ncia hep[aá]tica grave/iu],
  ];
  return table.flatMap(([kind, pattern]) => (pattern.test(text) ? [kind] : []));
}

function coordinate(value: number): string {
  return value.toFixed(3).padStart(8);
}

function hetatm(serial: number, element: string, x: number, y: number, z: number): string {
  const chars = Array.from({ length: 78 }, () => ' ');
  const put = (start: number, text: string): void => {
    [...text].forEach((glyph, index) => {
      const at = start - 1 + index;
      if (at >= 0 && at < chars.length) {
        chars[at] = glyph;
      }
    });
  };
  const atom = (element.length === 1 ? ` ${element}` : element).padEnd(4).slice(0, 4);
  put(1, 'HETATM');
  put(7, String(serial).padStart(5));
  put(13, atom);
  put(18, 'UNL');
  put(22, 'A');
  put(23, '   1');
  put(31, coordinate(x));
  put(39, coordinate(y));
  put(47, coordinate(z));
  put(77, element.padEnd(2).slice(0, 2));
  return chars.join('');
}

/** One CONECT record per atom, partners five columns wide, four per line (PDB convention). */
function conect(atoms: number, bonds: [number, number][]): string[] {
  const partners = new Map<number, number[]>();
  bonds.forEach(([a, b]) => {
    partners.set(a, [...(partners.get(a) ?? []), b]);
    partners.set(b, [...(partners.get(b) ?? []), a]);
  });
  return [...partners.entries()]
    .sort(([x], [y]) => x - y)
    .filter(([atom]) => atom >= 1 && atom <= atoms)
    .flatMap(([atom, linked]) => Array.from(
      { length: Math.ceil(linked.length / 4) },
      (_, chunk) => {
        const serials = linked
          .slice(chunk * 4, chunk * 4 + 4)
          .map((partner) => String(partner).padStart(5))
          .join('');
        return `CONECT${String(atom).padStart(5)}${serials}`;
      },
    ));
}

/**
 * PubChem no longer serves a PDB record. The 3D conformer arrives as SDF.
 * These coordinates are that conformer, rewritten as HETATM lines, and the SDF bond block
 * is carried over as CONECT records so every reader (canvas, catalog index) sees the bonds.
 */
export function sdfToPdb(sdf: string): string | null {
  const lines = sdf.split(/\r?\n/u);
  const counts = lines.findIndex((line) => line.includes('V2000'));
  if (counts < 1) {
    return null;
  }
  const atoms = Number(lines[counts]?.slice(0, 3));
  const bondCount = Number(lines[counts]?.slice(3, 6));
  if (!Number.isInteger(atoms) || atoms < 1 || atoms > 500) {
    return null;
  }
  const records = lines.slice(counts + 1, counts + 1 + atoms).map((line, index) => {
    const parts = line.trim().split(/\s+/u);
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    const z = Number(parts[2]);
    const element = parts[3] ?? '';
    const coordinates = Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z);
    if (!coordinates || !elementName.test(element)) {
      return null;
    }
    return hetatm(index + 1, element, x, y, z);
  });
  if (records.some((line) => line === null) || records.length !== atoms) {
    return null;
  }
  let bonds: [number, number][] = [];
  if (Number.isInteger(bondCount) && bondCount > 0) {
    const bondLines = lines.slice(counts + 1 + atoms, counts + 1 + atoms + bondCount);
    const parsed = bondLines.map((line): [number, number] | null => {
      const a = Number(line.slice(0, 3));
      const b = Number(line.slice(3, 6));
      const inside = Number.isInteger(a) && Number.isInteger(b)
        && a >= 1 && b >= 1 && a <= atoms && b <= atoms;
      return inside ? [a, b] : null;
    });
    if (parsed.length !== bondCount || parsed.some((bond) => bond === null)) {
      return null;
    }
    bonds = parsed as [number, number][];
  }
  return `${[...records, ...conect(atoms, bonds)].join('\n')}\nEND\n`;
}

function textOf(value: unknown, key: string): string {
  if (typeof value !== 'object' || value === null || !(key in value)) {
    return '';
  }
  const item = (value as Record<string, unknown>)[key];
  return typeof item === 'string' ? item.trim() : '';
}

function yearOf(date: string): number | null {
  const match = /^(\d{4})/u.exec(date);
  const year = match ? Number(match[1]) : Number.NaN;
  return year >= 1950 && year <= 2100 ? year : null;
}

function weeksOf(timeFrame: string): number | null {
  if (!/week/iu.test(timeFrame)) {
    return null;
  }
  const numbers = timeFrame.match(/\d+/gu);
  if (numbers === null || numbers.length !== 1) {
    return null;
  }
  const weeks = Number(numbers[0]);
  return Number.isInteger(weeks) && weeks >= 0 && weeks <= 520 ? weeks : null;
}

function clip(value: string, max: number): string {
  const text = value.trim();
  return text.length <= max ? text : text.slice(0, max).trim();
}

function interventionNames(protocol: Record<string, unknown>): string[] {
  const arms = protocol.armsInterventionsModule;
  if (typeof arms !== 'object' || arms === null || !('interventions' in arms)) {
    return [];
  }
  const { interventions } = arms;
  if (!Array.isArray(interventions)) {
    return [];
  }
  return interventions.flatMap((item) => {
    const name = textOf(item, 'name');
    return name === '' ? [] : [name];
  });
}

function sameName(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/** Studies whose intervention name is exactly the chemical name. At most 12, ordered by NCT. */
export function readStudies(body: unknown, query: string): SourceTrial[] {
  if (typeof body !== 'object' || body === null || !('studies' in body) || !Array.isArray(body.studies)) {
    return [];
  }
  const trials = body.studies.flatMap((study) => {
    if (typeof study !== 'object' || study === null) {
      return [];
    }
    const record = study as Record<string, unknown>;
    const protocol = record.protocolSection;
    if (typeof protocol !== 'object' || protocol === null) {
      return [];
    }
    const modules = protocol as Record<string, unknown>;
    if (!interventionNames(modules).some((name) => sameName(name, query))) {
      return [];
    }
    const identity = modules.identificationModule;
    const status = modules.statusModule;
    const design = modules.designModule;
    const conditions = modules.conditionsModule;
    const outcomes = modules.outcomesModule;
    const nct = textOf(identity, 'nctId');
    const start = typeof status === 'object' && status !== null
      ? textOf((status as Record<string, unknown>).startDateStruct, 'date')
      : '';
    const year = yearOf(start);
    if (nct === '' || year === null) {
      return [];
    }
    const enrollment = typeof design === 'object' && design !== null
      ? (design as Record<string, unknown>).enrollmentInfo
      : null;
    const count = typeof enrollment === 'object' && enrollment !== null
      ? Number((enrollment as Record<string, unknown>).count)
      : Number.NaN;
    const primary = typeof outcomes === 'object' && outcomes !== null
      && Array.isArray((outcomes as Record<string, unknown>).primaryOutcomes)
      ? (outcomes as { primaryOutcomes: unknown[] }).primaryOutcomes[0]
      : null;
    const measure = textOf(primary, 'measure');
    const population = typeof conditions === 'object' && conditions !== null
      && Array.isArray((conditions as Record<string, unknown>).conditions)
      ? (conditions as { conditions: unknown[] }).conditions.filter((item): item is string => (
        typeof item === 'string'
      )).join(', ')
      : '';
    return [{
      nct,
      name: clip(textOf(identity, 'briefTitle') || nct, 120),
      year,
      n: Number.isInteger(count) && count >= 1 && count <= 1_000_000 ? count : null,
      weeks: weeksOf(textOf(primary, 'timeFrame')),
      population: clip(population || 'Condição não descrita', 200),
      outcome: clip(measure || 'Medida primária não descrita', 120),
      arms: [],
    }];
  });
  return trials
    .sort((left, right) => left.nct.localeCompare(right.nct))
    .slice(0, 12);
}

function groupTitle(results: Record<string, unknown>, groupId: string): string {
  const flow = results.participantFlowModule;
  const groups = typeof flow === 'object' && flow !== null
    ? (flow as Record<string, unknown>).groups
    : null;
  if (!Array.isArray(groups)) {
    return '';
  }
  const group = groups.find((item) => textOf(item, 'id') === groupId);
  return clip(textOf(group, 'title'), 60);
}

/**
 * Arm percents only when one primary outcome is measured in percent
 * and every stored value sits between −100 and 100. Any other unit is dropped.
 */
export function readArmPercents(study: unknown): { dose: string; value: number }[] {
  if (typeof study !== 'object' || study === null) {
    return [];
  }
  const record = study as Record<string, unknown>;
  const results = record.resultsSection;
  if (typeof results !== 'object' || results === null) {
    return [];
  }
  const module = (results as Record<string, unknown>).outcomeMeasuresModule;
  const measures = typeof module === 'object' && module !== null
    ? (module as Record<string, unknown>).outcomeMeasures
    : null;
  if (!Array.isArray(measures)) {
    return [];
  }
  const primary = measures.filter((item) => textOf(item, 'type').toUpperCase() === 'PRIMARY');
  const percent = primary.filter((item) => /percent|%/iu.test(textOf(item, 'unitOfMeasure')));
  if (percent.length !== 1) {
    return [];
  }
  const outcome = percent[0];
  if (typeof outcome !== 'object' || outcome === null || !('classes' in outcome)) {
    return [];
  }
  const { classes } = outcome;
  if (!Array.isArray(classes)) {
    return [];
  }
  const measurements = classes.flatMap((item) => {
    if (typeof item !== 'object' || item === null || !('categories' in item) || !Array.isArray(item.categories)) {
      return [];
    }
    return item.categories.flatMap((category: unknown) => {
      if (typeof category !== 'object' || category === null || !('measurements' in category)) {
        return [];
      }
      const { measurements: stored } = category;
      return Array.isArray(stored) ? stored : [];
    });
  });
  const arms = measurements.flatMap((item) => {
    const value = Number(textOf(item, 'value'));
    const dose = groupTitle(results as Record<string, unknown>, textOf(item, 'groupId'));
    if (!Number.isFinite(value) || value < -100 || value > 100 || dose === '') {
      return [];
    }
    return [{ dose, value }];
  });
  return arms.length === measurements.length ? arms : [];
}
