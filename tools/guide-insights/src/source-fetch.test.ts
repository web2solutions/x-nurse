import {
  afterEach, describe, expect, it,
} from 'bun:test';
import fetchSources from './source-fetch.ts';
import SourceLookupError from './source-error.ts';

const realFetch = globalThis.fetch;
const realSetTimeout = globalThis.setTimeout;

afterEach(() => {
  globalThis.fetch = realFetch;
  globalThis.setTimeout = realSetTimeout;
});

function instant(): void {
  globalThis.setTimeout = ((fn: () => void) => realSetTimeout(fn, 0)) as typeof setTimeout;
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 });
}

const row = { slug: 'letrozole', name: 'Letrozole' };
const chemistry = {
  letrozole: {
    cid: 9, formula: 'C', molarMass: 1, cas: null, iupac: null, query: 'Letrozole',
  },
};

describe('source fetch', () => {
  it('does not call the network for a chemistry gap', async () => {
    let calls = 0;
    globalThis.fetch = (() => {
      calls += 1;
      return Promise.reject(new Error('no'));
    }) as unknown as typeof fetch;
    const cache = await fetchSources([row], { letrozole: null });
    expect(cache.letrozole).toBeNull();
    expect(calls).toBe(0);
  });

  it('fills a hit from each source and retries a busy response', async () => {
    instant();
    const sdf = [
      'title',
      '',
      '  1  0  0  0  0  0  0  0  0  0999 V2000',
      '    1.0000    2.0000    3.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
    ].join('\n');
    let busy = true;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/SDF') && busy) {
        busy = false;
        return new Response('', { status: 503 });
      }
      if (url.includes('/SDF')) return new Response(sdf, { status: 200 });
      if (url.includes('MeSH')) {
        return json({
          Record: { Section: [{ TOCHeading: 'MeSH Pharmacological Classification', Information: [{ Name: 'Androgens' }] }] },
        });
      }
      if (url.includes('GHS')) {
        return json({
          Record: { Section: [{ TOCHeading: 'GHS Classification', Information: [{ Value: { StringWithMarkup: [{ String: 'H360' }] } }] }] },
        });
      }
      if (url.includes('ATC')) {
        return json({
          Record: { Section: [{ TOCHeading: 'ATC Code', Information: [{ Value: { StringWithMarkup: [{ String: 'L02BG04' }] } }] }] },
        });
      }
      if (url.includes('InChIKey')) {
        return json({ PropertyTable: { Properties: [{ InChIKey: 'KEY' }] } });
      }
      if (url.includes('molecule.json')) {
        return json({ molecules: [{ molecule_chembl_id: 'CHEMBL1', max_phase: 4 }] });
      }
      if (url.includes('mechanism.json')) {
        return json({ mechanisms: [{ target_chembl_id: 'CHEMBL9' }] });
      }
      if (url.includes('/target/')) {
        return json({ target_type: 'SINGLE PROTEIN', pref_name: 'Aromatase' });
      }
      if (url.includes('rcsbsearch')) {
        return json({ total_count: 1, result_set: [{ identifier: '1ABC' }] });
      }
      if (url.includes('dailymed')) {
        return json({ metadata: { total_elements: 1 }, data: [{ setid: 'abc' }] });
      }
      if (url.includes('api.fda.gov')) {
        return json({
          results: [{
            storage_and_handling: ['Store at 20°C to 25°C. Protect from light. 24 months.'],
            dosage_and_administration: ['Reconstitute with 1 mL. 2 mg/mL. Take with food.'],
            contraindications: ['Pregnancy.'],
          }],
        });
      }
      if (url.includes('clinicaltrials.gov/api/v2/studies?')) {
        return json({
          studies: [{
            protocolSection: {
              identificationModule: { nctId: 'NCT1', briefTitle: 'Study' },
              statusModule: { startDateStruct: { date: '2020-01-01' } },
              conditionsModule: { conditions: ['Adults'] },
              designModule: { enrollmentInfo: { count: 10 } },
              armsInterventionsModule: { interventions: [{ name: 'Letrozole' }] },
              outcomesModule: { primaryOutcomes: [{ measure: 'Response', timeFrame: '4 weeks' }] },
            },
            hasResults: true,
          }],
        });
      }
      if (url.includes('clinicaltrials.gov/api/v2/studies/NCT1')) {
        return json({
          studies: [{
            resultsSection: {
              outcomeMeasuresModule: {
                outcomeMeasures: [{
                  type: 'PRIMARY',
                  unitOfMeasure: 'percent',
                  classes: [{ categories: [{ measurements: [{ groupId: 'G', value: '8' }] }] }],
                }],
              },
              participantFlowModule: { groups: [{ id: 'G', title: '2.5 mg' }] },
            },
          }],
        });
      }
      if (url.includes('rxcui.json')) return json({ idGroup: { rxnormId: ['1'] } });
      if (url.includes('wikidata')) {
        return json({
          results: { bindings: [{ drug: { value: 'Q1' }, otherLabel: { value: 'Tamoxifen' } }] },
        });
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    const cache = await fetchSources([row], chemistry);
    expect(cache.letrozole).toMatchObject({
      mesh: ['Androgens'],
      ghs: ['H360'],
      atc: 'L02BG04',
      target: 'Aromatase',
      maxPhase: 4,
      setid: 'abc',
      storageMinC: 20,
      reconstitutionMl: 1,
      food: 'with-food',
      contraindications: ['pregnancy'],
      pdbId: '1ABC',
      interactions: ['Tamoxifen'],
    });
    expect(cache.letrozole?.pdb).toContain('HETATM');
    expect(cache.letrozole?.trials[0]).toMatchObject({ nct: 'NCT1', arms: [{ dose: '2.5 mg', value: 8 }] });
  });

  it('does not cache a failed lookup', async () => {
    instant();
    globalThis.fetch = (async () => new Response('', { status: 500 })) as unknown as typeof fetch;
    await expect(fetchSources([row], chemistry)).rejects.toBeInstanceOf(SourceLookupError);
  });

  it('keeps a prior record and drops a source that does not agree', async () => {
    instant();
    const prior = {
      pdb: null,
      mesh: [],
      ghs: [],
      atc: null,
      target: null,
      maxPhase: null,
      setid: null,
      storageMinC: null,
      storageMaxC: null,
      protectFromLight: false,
      shelfCount: null,
      shelfUnit: null,
      reconstitutionMl: null,
      concentrationMgPerMl: null,
      food: null,
      contraindications: [],
      pdbId: null,
      trials: [],
      interactions: [],
    };
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/cid/2/')) {
        return json({ PropertyTable: { Properties: [{ InChIKey: 4 }, { InChIKey: 'KEY' }] } });
      }
      if (url.includes('/cid/3/')) return json({ PropertyTable: null });
      if (url.includes('/cid/4/')) return json({ PropertyTable: { Properties: [{ InChIKey: 'KEY' }] } });
      if (url.includes('molecule.json') && url.includes('KEY')) {
        return json({ molecules: [{ max_phase: 'no' }, { molecule_chembl_id: 'CHEMBL1' }] });
      }
      if (url.includes('/cid/5/')) return json({ PropertyTable: { Properties: [{ InChIKey: 'ONE' }] } });
      if (url.includes('molecule.json') && url.includes('ONE')) {
        return json({ molecules: [{ molecule_chembl_id: 'CHEMBL1', max_phase: 9 }] });
      }
      if (url.includes('mechanism.json')) return json({ mechanisms: [{}, { target_chembl_id: 'A' }] });
      if (url.includes('/target/')) return json({ target_type: 'PROTEIN COMPLEX', pref_name: '   ' });
      if (url.includes('rcsbsearch')) return json({ total_count: 2, result_set: [{ identifier: 'nope' }] });
      if (url.includes('dailymed') && url.includes('Two')) {
        return json({ metadata: { total_elements: 1 }, data: [{ setid: 'abc' }, { setid: 'def' }] });
      }
      if (url.includes('api.fda.gov')) return json({ results: [{ storage_and_handling: [4] }, {}] });
      if (url.includes('clinicaltrials')) return new Response('{', { status: 200 });
      if (url.includes('rxcui')) return json({ idGroup: { rxnormId: ['1', '2'] } });
      if (url.includes('wikidata')) return json({ results: { bindings: 'no' } });
      if (url.includes('/SDF')) return new Response('', { status: 400 });
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    const rows = [2, 3, 4, 5].map((cid) => ({ slug: `c${cid}`, name: cid === 2 ? 'Two' : 'Letrozole' }));
    const hits = Object.fromEntries(rows.map((item, index) => [item.slug, {
      cid: index + 2, formula: 'C', molarMass: 1, cas: null, iupac: null, query: item.name,
    }]));
    const saved: string[] = [];
    const cache = await fetchSources(
      [{ slug: 'kept', name: 'Kept' }, ...rows],
      { kept: null, ...hits },
      { kept: prior },
      (partial) => { saved.push(Object.keys(partial).join(',')); },
    );
    expect(cache.kept).toBe(prior);
    expect(cache.c2?.pdb).toBeNull();
    expect(cache.c2?.target).toBeNull();
    expect(cache.c2?.pdbId).toBeNull();
    expect(cache.c2?.setid).toBe('abc');
    expect(cache.c2?.trials).toEqual([]);
    expect(cache.c2?.interactions).toEqual([]);
    expect(saved[0]).toBe('kept');
  });

  it('retries a dropped call and refuses a status that stays busy', async () => {
    instant();
    let thrown = false;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/SDF') && !thrown) {
        thrown = true;
        throw new Error('reset');
      }
      if (url.includes('/SDF')) return new Response('', { status: 429 });
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    await expect(fetchSources([row], chemistry)).rejects.toBeInstanceOf(SourceLookupError);
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/SDF')) return new Response('', { status: 503 });
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    await expect(fetchSources([row], chemistry)).rejects.toBeInstanceOf(SourceLookupError);
    let busy = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/SDF')) {
        busy += 1;
        return new Response(busy < 3 ? '' : 'not-json', { status: busy < 3 ? 502 : 200 });
      }
      if (url.includes('InChIKey')) return new Response(' ', { status: 200 });
      if (url.includes('rcsbsearch')) return new Response('nope', { status: 200 });
      if (url.includes('wikidata')) {
        return json({
          results: {
            bindings: [
              { drug: { value: 'Q1' }, otherLabel: { value: 'Letrozole' } },
              { drug: { value: 'Q1' }, otherLabel: { value: 'A. B' } },
              { drug: { value: 'Q2' } },
            ],
          },
        });
      }
      if (url.includes('rxcui')) return json({ idGroup: { rxnormId: ['1'] } });
      if (url.includes('dailymed')) {
        return json({ metadata: { total_elements: 1 }, data: [{ setid: '' }] });
      }
      if (url.includes('clinicaltrials.gov/api/v2/studies?')) {
        return json({
          studies: [
            { hasResults: false },
            { hasResults: true, protocolSection: null },
            { hasResults: true, protocolSection: { identificationModule: { nctId: '' } } },
            {
              hasResults: true,
              protocolSection: {
                identificationModule: { nctId: 'NCT2', briefTitle: 'Study' },
                statusModule: { startDateStruct: { date: '2020' } },
                armsInterventionsModule: { interventions: [{ name: 'Letrozole' }] },
                outcomesModule: { primaryOutcomes: [{ measure: 'Response', timeFrame: '4 weeks' }] },
              },
            },
          ],
        });
      }
      if (url.includes('/studies/NCT2')) return json({ result: true });
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    const quiet = await fetchSources([row], chemistry);
    expect(quiet.letrozole?.pdb).toBeNull();
    expect(quiet.letrozole?.interactions).toEqual([]);
    expect(quiet.letrozole?.trials).toHaveLength(1);
  });

  it('leaves a field empty when the record does not agree', async () => {
    instant();
    const trial = {
      hasResults: false,
      protocolSection: {
        identificationModule: { nctId: 'NCT3', briefTitle: 'Study' },
        statusModule: { startDateStruct: { date: '2020' } },
        armsInterventionsModule: { interventions: [{ name: 'Letrozole' }] },
        outcomesModule: { primaryOutcomes: [{ measure: 'Response', timeFrame: '4 weeks' }] },
      },
    };
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/cid/8/')) return json({ molecules: 'no' });
      if (url.includes('/SDF')) return new Response('', { status: 400 });
      if (url.includes('InChIKey')) return json({ PropertyTable: { Properties: [{ InChIKey: 'KEY' }] } });
      if (url.includes('molecule.json')) return json({ molecules: [{ max_phase: null }] });
      if (url.includes('mechanism.json')) return json({});
      if (url.includes('/target/')) return new Response('null', { status: 200 });
      if (url.includes('rcsbsearch')) return json({ total_count: 1, result_set: [{ identifier: 'nope' }] });
      if (url.includes('dailymed')) return json({ metadata: { total_elements: 1 }, data: [{ setid: 'abc' }] });
      if (url.includes('api.fda.gov')) return json({ results: [{ storage_and_handling: 'text' }] });
      if (url.includes('clinicaltrials')) return json({ studies: [trial] });
      if (url.includes('rxcui')) return json({ idGroup: { rxnormId: [1, '9'] } });
      if (url.includes('wikidata')) return json({ results: null });
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    const empty = await fetchSources([row], chemistry);
    expect(empty.letrozole?.pdb).toBeNull();
    expect(empty.letrozole?.target).toBeNull();
    expect(empty.letrozole?.pdbId).toBeNull();
    expect(empty.letrozole?.trials).toHaveLength(1);
    expect(empty.letrozole?.interactions).toEqual([]);

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/SDF')) return new Response('title\n', { status: 200 });
      if (url.includes('InChIKey')) return json({ PropertyTable: { Properties: [{ InChIKey: 'KEY' }] } });
      if (url.includes('molecule.json')) {
        return json({ molecules: [{ molecule_chembl_id: 'CHEMBL1', max_phase: true }] });
      }
      if (url.includes('mechanism.json')) return json({ mechanisms: [] });
      if (url.includes('rcsbsearch')) return new Response(' ', { status: 200 });
      if (url.includes('rxcui')) return json({ idGroup: { rxnormId: ['1'] } });
      if (url.includes('wikidata')) {
        return json({
          results: {
            bindings: [
              null,
              { drug: { value: 4 } },
              { drug: { value: 'Q1' }, otherLabel: { value: 'Tamoxifen' } },
            ],
          },
        });
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    const named = await fetchSources([row], chemistry);
    expect(named.letrozole?.interactions).toEqual(['Tamoxifen']);

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('molecule.json')) {
        return json({ molecules: [{ molecule_chembl_id: 'CHEMBL1', max_phase: 1 }] });
      }
      if (url.includes('mechanism.json')) return json({ mechanisms: [{ target_chembl_id: 'T' }] });
      if (url.includes('/target/')) return new Response('null', { status: 200 });
      if (url.includes('InChIKey')) return json({ PropertyTable: { Properties: [{ InChIKey: 'KEY' }] } });
      if (url.includes('rcsbsearch')) return new Response('nope', { status: 200 });
      if (url.includes('wikidata')) return new Response('null', { status: 200 });
      if (url.includes('rxcui')) return json({ idGroup: { rxnormId: ['1'] } });
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    const blank = await fetchSources([row], chemistry);
    expect(blank.letrozole?.target).toBeNull();
    expect(blank.letrozole?.interactions).toEqual([]);

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('molecule.json')) return json({ molecules: 'no' });
      if (url.includes('InChIKey')) return json({ PropertyTable: { Properties: [{ InChIKey: 'KEY' }] } });
      if (url.includes('rcsbsearch')) {
        return json({ total_count: 1, result_set: [null] });
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    const odd = await fetchSources([row], chemistry);
    expect(odd.letrozole?.pdbId).toBeNull();

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('molecule.json')) return json({});
      if (url.includes('InChIKey')) {
        return json({ PropertyTable: { Properties: [{ InChIKey: 'KEY' }] } });
      }
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    expect((await fetchSources([row], chemistry)).letrozole?.maxPhase).toBeNull();

    let step = 0;
    globalThis.fetch = (async () => {
      step += 1;
      const status = step < 3 ? 429 : 404;
      return new Response('', { status });
    }) as unknown as typeof fetch;
    expect((await fetchSources([row], chemistry)).letrozole?.pdb).toBeNull();

    let retry = 0;
    globalThis.fetch = (async () => {
      retry += 1;
      return new Response('', { status: retry === 1 ? 429 : 500 });
    }) as unknown as typeof fetch;
    await expect(fetchSources([row], chemistry)).rejects.toBeInstanceOf(SourceLookupError);

    let attempt = 0;
    globalThis.fetch = (async () => {
      attempt += 1;
      return new Response('', { status: attempt === 1 ? 429 : 404 });
    }) as unknown as typeof fetch;
    const missed = await fetchSources([row], chemistry);
    expect(missed.letrozole?.pdb).toBeNull();

    globalThis.fetch = (async () => new Response('', { status: 502 })) as unknown as typeof fetch;
    await expect(fetchSources([row], chemistry)).rejects.toBeInstanceOf(SourceLookupError);
  });
});
