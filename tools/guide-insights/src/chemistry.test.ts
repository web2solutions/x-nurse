import {
  afterEach, describe, expect, it,
} from 'bun:test';
import ChemistryLookupError from './chemistry-error.ts';
import {
  chemicalCandidates, fetchChemistry, isBlend, isEsterName,
} from './chemistry.ts';

const realSetTimeout = globalThis.setTimeout;
const realFetch = globalThis.fetch;
const pug = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/';

type Step = { status: number; body?: unknown };

afterEach(() => {
  globalThis.setTimeout = realSetTimeout;
  globalThis.fetch = realFetch;
});

function instant(): void {
  globalThis.setTimeout = ((fn: () => void) => realSetTimeout(fn, 0)) as typeof setTimeout;
}

function install(routes: Map<string, Step[]>): void {
  instant();
  globalThis.fetch = (async (input: string | URL | Request) => {
    const key = String(input).slice(pug.length);
    const step = routes.get(key)?.shift();
    if (!step) {
      throw new Error(`no route for ${key}`);
    }
    const payload = step.body === undefined ? '' : JSON.stringify(step.body);
    return new Response(payload, { status: step.status });
  }) as unknown as typeof fetch;
}

function sample(
  name: string,
  synonyms: string[] = [],
  productClass: string | null = null,
  slug = 'sample',
) {
  return {
    slug, name, synonyms, productClass,
  };
}

function cids(ids: unknown) {
  return { IdentifierList: { CID: ids } };
}

function formula(value: string) {
  return { PropertyTable: { Properties: [{ MolecularFormula: value }] } };
}

function props(formulaValue: string, weight: unknown, iupac?: string) {
  return {
    PropertyTable: {
      Properties: [{
        MolecularFormula: formulaValue,
        MolecularWeight: weight,
        ...(iupac === undefined ? {} : { IUPACName: iupac }),
      }],
    },
  };
}

function namePath(name: string): string {
  return `compound/name/${encodeURIComponent(name)}/cids/JSON`;
}

function formulaPath(cid: number): string {
  return `compound/cid/${cid}/property/MolecularFormula/JSON`;
}

function propertyPath(cid: number): string {
  return `compound/cid/${cid}/property/MolecularFormula,MolecularWeight,IUPACName/JSON`;
}

function synonymPath(cid: number): string {
  return `compound/cid/${cid}/synonyms/JSON`;
}

function parentRoutes(cid: number, weight: unknown = 288.42): Map<string, Step[]> {
  return new Map([
    [namePath('Testosterone'), [{ status: 200, body: cids([cid]) }]],
    [formulaPath(cid), [{ status: 200, body: formula('C19H28O2') }]],
    [propertyPath(cid), [{ status: 200, body: props('C19H28O2', weight, 'androst-4-en') }]],
    [synonymPath(cid), [{
      status: 200,
      body: {
        InformationList: {
          Information: [
            { Synonym: ['not-a-cas', '58-22-0'] },
            { RN: ['1202044-20-9'] },
          ],
        },
      },
    }]],
  ]);
}

describe('chemistry name rules', () => {
  it('keeps a code, an ester, and the longer spelling when the letter count ties', () => {
    expect(chemicalCandidates('YK-11', [])).toContain('YK-11');
    expect(chemicalCandidates('X Acetate', [])).toEqual(['X Acetate']);
    expect(chemicalCandidates('testosterone [USP]', [])).toEqual([]);
    expect(chemicalCandidates('Oxandrolone', ['Oxa-ndrolone'])[0]).toBe('Oxa-ndrolone');
    expect(isEsterName('Testosterone Acetate')).toBe(true);
    expect(isEsterName('Testosterone')).toBe(false);
    expect(isBlend('Sustanon', null)).toBe(false);
    expect(isBlend('Sustanon', 'a blend')).toBe(true);
    expect(isBlend('a blend', null)).toBe(true);
  });
});

describe('PubChem lookup', () => {
  it('does not call the network for a blend or a name that is not a substance', async () => {
    let calls = 0;
    instant();
    globalThis.fetch = (() => {
      calls += 1;
      return Promise.resolve(new Response('{}', { status: 200 }));
    }) as unknown as typeof fetch;
    const cache = await fetchChemistry([
      sample('Sustanon 250', ['testosterone blend'], 'Injectable blend', 'sustanon-250'),
      sample('X'),
    ]);
    expect(calls).toBe(0);
    expect(cache).toEqual({ 'sustanon-250': null, sample: null });
  });

  it('keeps one parent CID and the first CAS in the synonym list', async () => {
    install(parentRoutes(6013));
    const cache = await fetchChemistry([sample('Testosterone')]);
    expect(cache.sample).toMatchObject({
      cid: 6013,
      formula: 'C19H28O2',
      molarMass: 288.42,
      cas: '58-22-0',
      iupac: 'androst-4-en',
      query: 'Testosterone',
    });
  });

  it('reads a numeric mass written as text and a CAS that is only in the registry list', async () => {
    const routes = parentRoutes(6013, '288.4');
    routes.set(synonymPath(6013), [{
      status: 200,
      body: { InformationList: { Information: [{ RN: ['58-22-0'] }, { Name: 'x' }, null] } },
    }]);
    install(routes);
    const cache = await fetchChemistry([sample('Testosterone')]);
    expect(cache.sample).toMatchObject({ molarMass: 288.4, cas: '58-22-0', iupac: 'androst-4-en' });
  });

  it('drops the hit when two parent names return different CIDs', async () => {
    install(new Map([
      [namePath('Dihydrotestosterone'), [{ status: 200, body: cids([10635]) }]],
      [namePath('Mesterolone'), [{ status: 200, body: cids([15020]) }]],
    ]));
    const cache = await fetchChemistry([
      sample('Mesterolone', ['Dihydrotestosterone', 'Oxandrolone']),
    ]);
    expect(cache.sample).toBeNull();
  });

  it('keeps the parent when an ester synonym is the same substance', async () => {
    const routes = parentRoutes(6013);
    routes.set(namePath('Testosterone Undecanoate'), [{ status: 200, body: cids([65157]) }]);
    routes.set(formulaPath(65157), [{ status: 200, body: formula('C30H48O3') }]);
    install(routes);
    const cache = await fetchChemistry([
      sample('Testosterone', ['Testosterone Undecanoate']),
    ]);
    expect(cache.sample).toMatchObject({ cid: 6013, query: 'Testosterone' });
  });

  it('drops the hit when the synonym formula is a different substance', async () => {
    install(new Map([
      [namePath('Testosterone'), [{ status: 200, body: cids([6013]) }]],
      [formulaPath(6013), [{ status: 200, body: formula('C19H28O2') }]],
      [namePath('Lidocaine Benzoate'), [{ status: 200, body: cids([32771]) }]],
      [formulaPath(32771), [{ status: 200, body: formula('C16H25ClN2O') }]],
    ]));
    const cache = await fetchChemistry([
      sample('Testosterone', ['Lidocaine Benzoate']),
    ]);
    expect(cache.sample).toBeNull();
  });

  it('uses an ester when the product itself is that ester', async () => {
    install(new Map([
      [namePath('Boldenone Undecylenate'), [{ status: 200, body: cids([11954310]) }]],
      [propertyPath(11954310), [{ status: 200, body: props('C30H44O3', 452.7) }]],
      [synonymPath(11954310), [{ status: 200, body: {} }]],
    ]));
    const cache = await fetchChemistry([
      sample('Equipoise', ['Boldenone Undecylenate']),
    ]);
    expect(cache.sample).toMatchObject({
      cid: 11954310, formula: 'C30H44O3', cas: null, iupac: null,
    });
  });

  it('treats a miss, a bad list, and a formula that is not a molecule as no hit', async () => {
    install(new Map([
      [namePath('Oxandrolone'), [
        { status: 404 },
        { status: 200, body: {} },
        { status: 200, body: cids('nope') },
        { status: 200, body: cids([1.5, '2']) },
        { status: 200, body: cids([5878]) },
        { status: 200, body: cids([5878]) },
      ]],
      [formulaPath(5878), [{ status: 404 }, { status: 200, body: formula('') }]],
    ]));
    const first = await fetchChemistry([sample('Oxandrolone')]);
    const second = await fetchChemistry([sample('Oxandrolone')]);
    const third = await fetchChemistry([sample('Oxandrolone')]);
    const fourth = await fetchChemistry([sample('Oxandrolone')]);
    const fifth = await fetchChemistry([sample('Oxandrolone')]);
    const sixth = await fetchChemistry([sample('Oxandrolone')]);
    expect([first, second, third, fourth, fifth, sixth].map((item) => item.sample)).toEqual([
      null, null, null, null, null, null,
    ]);
  });

  it('retries a busy response once and then records the hit', async () => {
    const routes = parentRoutes(6013);
    routes.set(namePath('Testosterone'), [
      { status: 429 },
      { status: 200, body: cids([6013]) },
    ]);
    install(routes);
    const cache = await fetchChemistry([sample('Testosterone')]);
    expect(cache.sample).toMatchObject({ cid: 6013 });
  });

  it('treats a retry that misses as no hit', async () => {
    install(new Map([
      [namePath('Testosterone'), [{ status: 503 }, { status: 404 }]],
    ]));
    const cache = await fetchChemistry([sample('Testosterone')]);
    expect(cache.sample).toBeNull();
  });

  it('does not cache a transport failure', async () => {
    install(new Map([
      [namePath('Testosterone'), [{ status: 500 }]],
    ]));
    await expect(fetchChemistry([sample('Testosterone')])).rejects.toBeInstanceOf(ChemistryLookupError);
    install(new Map([
      [namePath('Testosterone'), [{ status: 429 }, { status: 500 }]],
    ]));
    await expect(fetchChemistry([sample('Testosterone')])).rejects.toBeInstanceOf(ChemistryLookupError);
    instant();
    globalThis.fetch = (() => Promise.reject(new Error('down'))) as unknown as typeof fetch;
    await expect(fetchChemistry([sample('Testosterone')])).rejects.toThrow('down');
  });

  it('drops a hit whose properties are not a formula and a mass', async () => {
    const base = (): Map<string, Step[]> => new Map([
      [namePath('Testosterone'), [{ status: 200, body: cids([6013]) }]],
      [formulaPath(6013), [{ status: 200, body: formula('C19H28O2') }]],
    ]);
    const cases = [
      props('', 10),
      props('C19H28O2', 0),
      props('C19H28O2', 1_000_001),
      { PropertyTable: { Properties: [null] } },
      { PropertyTable: { Properties: {} } },
      {},
    ];
    await cases.reduce<Promise<void>>(async (previous, body) => {
      await previous;
      const routes = base();
      routes.set(propertyPath(6013), [{ status: 200, body }]);
      install(routes);
      const cache = await fetchChemistry([sample('Testosterone')]);
      expect(cache.sample).toBeNull();
    }, Promise.resolve());
  });

  it('ignores an ester lookup that misses or repeats the parent, and a formula that does not parse', async () => {
    const same = parentRoutes(6013);
    same.set(namePath('Testosterone Acetate'), [{ status: 200, body: cids([6013]) }]);
    install(same);
    const repeated = await fetchChemistry([sample('Testosterone', ['Testosterone Acetate'])]);
    expect(repeated.sample).toMatchObject({ cid: 6013 });

    install(new Map([
      [namePath('Testosterone'), [{ status: 200, body: cids([6013]) }]],
      [formulaPath(6013), [{ status: 200, body: formula('C19H28O2') }]],
      [namePath('Testosterone Acetate'), [{ status: 404 }]],
      [propertyPath(6013), [{ status: 200, body: props('C19H28O2', 288.42) }]],
      [synonymPath(6013), [{ status: 200, body: { InformationList: {} } }]],
    ]));
    const missed = await fetchChemistry([sample('Testosterone', ['Testosterone Acetate'])]);
    expect(missed.sample).toMatchObject({ cid: 6013, cas: null });

    install(new Map([
      [namePath('Testosterone'), [{ status: 200, body: cids([6013]) }]],
      [formulaPath(6013), [{ status: 200, body: formula('C19H28O2') }]],
      [namePath('Testosterone Acetate'), [{ status: 200, body: cids([9]) }]],
      [formulaPath(9), [{ status: 200, body: formula('not a formula') }]],
    ]));
    const unparsed = await fetchChemistry([sample('Testosterone', ['Testosterone Acetate'])]);
    expect(unparsed.sample).toBeNull();
  });

  it('drops two ester names that do not agree, and an ester whose formula is missing', async () => {
    install(new Map([
      [namePath('Boldenone Undecylenate'), [{ status: 200, body: cids([1]) }]],
      [namePath('Boldenone Acetate'), [{ status: 200, body: cids([2]) }]],
    ]));
    const split = await fetchChemistry([
      sample('Equipoise', ['Boldenone Undecylenate', 'Boldenone Acetate']),
    ]);
    expect(split.sample).toBeNull();

    install(new Map([
      [namePath('Testosterone'), [{ status: 200, body: cids([6013]) }]],
      [formulaPath(6013), [{ status: 200, body: formula('C19H28O2') }]],
      [namePath('Testosterone Acetate'), [{ status: 200, body: cids([9]) }]],
      [formulaPath(9), [{ status: 404 }]],
    ]));
    const missing = await fetchChemistry([sample('Testosterone', ['Testosterone Acetate'])]);
    expect(missing.sample).toBeNull();
  });

  it('keeps a chemistry hit that is already in the cache', async () => {
    instant();
    let calls = 0;
    globalThis.fetch = (() => {
      calls += 1;
      return Promise.reject(new Error('no'));
    }) as unknown as typeof fetch;
    const hit = {
      cid: 1, formula: 'C', molarMass: 1, cas: null, iupac: null, query: 'Kept',
    };
    const cache = await fetchChemistry(
      [sample('Kept')],
      { sample: hit },
    );
    expect(cache.sample).toEqual(hit);
    expect(calls).toBe(0);
  });
});
