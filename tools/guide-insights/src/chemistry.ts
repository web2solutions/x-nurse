import ChemistryLookupError from './chemistry-error.ts';

/**
 * Chemistry for a steroid or a SARM, taken from PubChem at generation time and then
 * committed. The seed command never calls the network. A null entry means the name
 * was a blend, matched more than one CID, or matched none — the guide leaves those
 * fields empty.
 */
export type ChemistryHit = {
  cid: number;
  formula: string;
  molarMass: number;
  cas: string | null;
  iupac: string | null;
  query: string;
};

export type ChemistryCache = Record<string, ChemistryHit | null>;

const positionMarker = /^\d+[a-zαβ′']*$/iu;
const codeName = /^[a-z]{2,6}-?\d{2,}[a-z0-9-]*$/iu;
const primaryCode = /^[a-z]{1,6}-?\d{2,}[a-z0-9-]*$/iu;
const casNumber = /^\d{2,7}-\d{2}-\d$/u;
const chemicalSuffix = new RegExp([
  'olone', 'sterone', 'andro', 'stanol', 'stanozol', 'testosterone', 'nandrolone',
  'trenbolone', 'boldenone', 'methenolone', 'drostanolone', 'mesterolone', 'enobosarm',
  'andarine', 'ostarine', 'cardarine', 'ligandrol', 'testolone', 'methasterone',
  'oxymetholone', 'fluoxymesterone', 'azole', 'ifene', 'oxifen', 'phene', 'statin',
  'olol', 'sartan', 'thiazide', 'imibe', 'pexole', 'relin', 'mestane', 'goline',
  'glucarate', 'peptin', 'indolyl', 'zole', 'afil', 'steride', 'oxidil', 'tretinoin', 'lactone',
  'formin', 'criptine', 'pril', 'dipine', 'terone',
].join('|'), 'iu');
const esterName = /acetate|propionate|enanthate|cypionate|undecanoate|undecylenate|decanoate|benzoate|phenylpropionate|suspension/iu;
const pug = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug';
const pauseMs = 250;

/** An ester is a different molecule. It does not replace the parent compound. */
export function isEsterName(text: string): boolean {
  return esterName.test(text);
}

function isChemicalName(text: string): boolean {
  if (text.includes('[') || text.includes(']') || /blend/iu.test(text) || positionMarker.test(text)) {
    return false;
  }
  if (codeName.test(text.replace(/\s+/gu, ''))) {
    return true;
  }
  if (/[αβ]/u.test(text) && text.replace(/[^a-z]/giu, '').length >= 8) {
    return true;
  }
  if (chemicalSuffix.test(text)) {
    return true;
  }
  return isEsterName(text) && text.replace(/[^a-z]/giu, '').length >= 6;
}

export function chemicalCandidates(name: string, synonyms: readonly string[]): string[] {
  const seen = new Set<string>();
  const kept = [name, ...synonyms].flatMap((item, index) => {
    const text = item.trim();
    const key = text.toLowerCase();
    const ownName = index === 0
      && text.length >= 3
      && !positionMarker.test(text)
      && !/blend/iu.test(text)
      && (isChemicalName(text) || primaryCode.test(text.replace(/\s+/gu, '')));
    if (text === '' || seen.has(key) || (!ownName && !isChemicalName(text))) {
      return [];
    }
    seen.add(key);
    return [text];
  });
  return kept.sort((left, right) => (
    right.replace(/[^a-z]/giu, '').length - left.replace(/[^a-z]/giu, '').length
    || right.length - left.length
  ));
}

export function isBlend(name: string, productClass: string | null): boolean {
  return /blend/iu.test(name) || (productClass !== null && /blend/iu.test(productClass));
}

class PubChem {
  static async resolveRow(row: {
    slug: string;
    name: string;
    synonyms: readonly string[];
    productClass: string | null;
  }): Promise<ChemistryHit | null> {
    if (isBlend(row.name, row.productClass)) {
      return null;
    }
    const names = chemicalCandidates(row.name, row.synonyms);
    const parents = names.filter((item) => !isEsterName(item));
    const esters = names.filter((item) => isEsterName(item));
    const parent = await PubChem.agreedCid(row.slug, parents);
    if (parent === 'split') {
      return null;
    }
    if (parent !== null) {
      const conflict = await PubChem.esterConflicts(row.slug, parent, esters);
      if (conflict) {
        return null;
      }
      return PubChem.describe(row.slug, parent, parents[0] ?? row.name);
    }
    const ester = await PubChem.agreedCid(row.slug, esters);
    if (ester === 'split' || ester === null) {
      return null;
    }
    return PubChem.describe(row.slug, ester, esters[0] ?? row.name);
  }

  static async agreedCid(slug: string, names: readonly string[]): Promise<number | null | 'split'> {
    return names.reduce<Promise<number | null | 'split'>>(async (previous, query) => {
      const soFar = await previous;
      if (soFar === 'split') {
        return 'split';
      }
      const found = await PubChem.cids(slug, query);
      if (found.length !== 1) {
        return soFar;
      }
      const cid = found[0];
      if (cid === undefined || (soFar !== null && soFar !== cid)) {
        return 'split';
      }
      return cid;
    }, Promise.resolve(null));
  }

  /**
   * An ester synonym of the same substance has every element of the parent, plus carbon.
   * A synonym whose formula is not that ester is a different substance, so the hit is dropped.
   */
  static async esterConflicts(
    slug: string,
    parentCid: number,
    esters: readonly string[],
  ): Promise<boolean> {
    const parentFormula = await PubChem.formulaOf(slug, parentCid);
    if (parentFormula === null) {
      return true;
    }
    const conflict = await esters.reduce<Promise<boolean>>(async (previous, query) => {
      if (await previous) {
        return true;
      }
      const found = await PubChem.cids(slug, query);
      if (found.length !== 1 || found[0] === parentCid) {
        return false;
      }
      const esterFormula = found[0] === undefined ? null : await PubChem.formulaOf(slug, found[0]);
      if (esterFormula === null || parentFormula === null) {
        return true;
      }
      return !PubChem.esterOf(parentFormula, esterFormula);
    }, Promise.resolve(false));
    return conflict;
  }

  static async formulaOf(slug: string, cid: number): Promise<string | null> {
    const body = await PubChem.getJson(slug, `compound/cid/${cid}/property/MolecularFormula/JSON`);
    const row = PubChem.propertyRow(body);
    if (row === null || !('MolecularFormula' in row) || typeof row.MolecularFormula !== 'string') {
      return null;
    }
    return row.MolecularFormula === '' ? null : row.MolecularFormula;
  }

  static esterOf(parent: string, ester: string): boolean {
    const base = PubChem.elementCounts(parent);
    const next = PubChem.elementCounts(ester);
    if (base === null || next === null) {
      return false;
    }
    const elements = new Set([...Object.keys(base), ...Object.keys(next)]);
    let extraCarbon = 0;
    let fits = true;
    elements.forEach((element) => {
      const parentCount = base[element] ?? 0;
      const esterCount = next[element] ?? 0;
      if (esterCount < parentCount) {
        fits = false;
      }
      if (element === 'C') {
        extraCarbon = esterCount - parentCount;
      }
    });
    return fits && extraCarbon >= 2;
  }

  static elementCounts(formula: string): Record<string, number> | null {
    const parts = formula.match(/[A-Z][a-z]?\d*/gu);
    if (parts === null || parts.join('') !== formula) {
      return null;
    }
    const counts: Record<string, number> = {};
    parts.forEach((part) => {
      const match = /^([A-Z][a-z]?)(\d*)$/u.exec(part);
      const element = match?.[1];
      if (!element) {
        return;
      }
      counts[element] = (counts[element] ?? 0) + (match[2] === '' ? 1 : Number(match[2]));
    });
    return counts;
  }

  static async cids(slug: string, name: string): Promise<number[]> {
    const body = await PubChem.getJson(slug, `compound/name/${encodeURIComponent(name)}/cids/JSON`);
    if (body === null) {
      return [];
    }
    if (typeof body !== 'object' || !('IdentifierList' in body)) {
      return [];
    }
    const list = body.IdentifierList;
    if (typeof list !== 'object' || list === null || !('CID' in list) || !Array.isArray(list.CID)) {
      return [];
    }
    return list.CID.filter((item): item is number => typeof item === 'number' && Number.isInteger(item));
  }

  static async describe(slug: string, cid: number, query: string): Promise<ChemistryHit | null> {
    const body = await PubChem.getJson(
      slug,
      `compound/cid/${cid}/property/MolecularFormula,MolecularWeight,IUPACName/JSON`,
    );
    const hit = PubChem.properties(body, cid, query);
    if (hit === null) {
      return null;
    }
    const synonyms = await PubChem.getJson(slug, `compound/cid/${cid}/synonyms/JSON`);
    return { ...hit, cas: PubChem.registry(synonyms) };
  }

  static properties(body: unknown, cid: number, query: string): ChemistryHit | null {
    const row = PubChem.propertyRow(body);
    if (row === null) {
      return null;
    }
    const formula = 'MolecularFormula' in row && typeof row.MolecularFormula === 'string'
      ? row.MolecularFormula
      : '';
    const molarMass = PubChem.molarMassOf('MolecularWeight' in row ? row.MolecularWeight : undefined);
    if (formula === '' || !Number.isFinite(molarMass) || molarMass <= 0 || molarMass > 1_000_000) {
      return null;
    }
    const iupac = 'IUPACName' in row && typeof row.IUPACName === 'string' ? row.IUPACName : null;
    return {
      cid, formula, molarMass, cas: null, iupac, query,
    };
  }

  static propertyRow(body: unknown): Record<string, unknown> | null {
    if (typeof body !== 'object' || body === null || !('PropertyTable' in body)) {
      return null;
    }
    const table = body.PropertyTable;
    if (
      typeof table !== 'object'
      || table === null
      || !('Properties' in table)
      || !Array.isArray(table.Properties)
    ) {
      return null;
    }
    const row = table.Properties[0];
    if (typeof row !== 'object' || row === null) {
      return null;
    }
    return row as Record<string, unknown>;
  }

  static molarMassOf(weight: unknown): number {
    if (typeof weight === 'number') {
      return weight;
    }
    if (typeof weight === 'string') {
      return Number(weight);
    }
    return Number.NaN;
  }

  static registry(body: unknown): string | null {
    if (typeof body !== 'object' || body === null || !('InformationList' in body)) {
      return null;
    }
    const list = body.InformationList;
    if (typeof list !== 'object' || list === null || !('Information' in list) || !Array.isArray(list.Information)) {
      return null;
    }
    const numbers = list.Information.flatMap((item) => {
      if (typeof item !== 'object' || item === null) {
        return [];
      }
      if ('Synonym' in item && Array.isArray(item.Synonym)) {
        return item.Synonym;
      }
      if ('RN' in item && Array.isArray(item.RN)) {
        return item.RN;
      }
      return [];
    });
    const cas = numbers.find((item): item is string => typeof item === 'string' && casNumber.test(item));
    return cas ?? null;
  }

  static async getJson(slug: string, path: string): Promise<unknown> {
    await PubChem.pause();
    const response = await fetch(`${pug}/${path}`, {
      headers: { accept: 'application/json', 'user-agent': 'x-nurse-guide-insights' },
      signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 404) {
      return null;
    }
    if (response.status === 429 || response.status === 503) {
      await PubChem.pause(1000);
      const retry = await fetch(`${pug}/${path}`, {
        headers: { accept: 'application/json', 'user-agent': 'x-nurse-guide-insights' },
        signal: AbortSignal.timeout(20_000),
      });
      if (retry.status === 404) {
        return null;
      }
      if (!retry.ok) {
        throw new ChemistryLookupError(slug, String(retry.status));
      }
      return retry.json() as Promise<unknown>;
    }
    if (!response.ok) {
      throw new ChemistryLookupError(slug, String(response.status));
    }
    return response.json() as Promise<unknown>;
  }

  static pause(ms: number = pauseMs): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  }
}

export async function fetchChemistry(rows: readonly {
  slug: string;
  name: string;
  synonyms: readonly string[];
  productClass: string | null;
}[], prior: ChemistryCache = {}): Promise<ChemistryCache> {
  const wanted = new Set(rows.map((row) => row.slug));
  const kept = Object.fromEntries(Object.entries(prior).filter(([slug, hit]) => (
    wanted.has(slug) && hit !== null
  )));
  const missing = rows.filter((row) => !Object.prototype.hasOwnProperty.call(kept, row.slug));
  const fetched = await missing.reduce<Promise<ChemistryCache>>(async (previous, row) => {
    const cache = await previous;
    return { ...cache, [row.slug]: await PubChem.resolveRow(row) };
  }, Promise.resolve({}));
  return { ...kept, ...fetched };
}
