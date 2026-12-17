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
});
