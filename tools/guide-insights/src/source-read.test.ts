import { describe, expect, it } from 'bun:test';
import {
  agreedFood,
  readArmPercents,
  readAtc,
  readContraindications,
  readDoseFacts,
  readFood,
  readGhs,
  readMesh,
  readStorage,
  readStudies,
  sdfToPdb,
} from './source-read.ts';

describe('closed readings', () => {
  it('keeps one meal phrase and drops a disagreement', () => {
    expect(readFood('Take with food')).toBe('with-food');
    expect(readFood('empty stomach')).toBe('fasting');
    expect(readFood('with or without food')).toBe('either');
    expect(readFood('with food on an empty stomach')).toBeNull();
    expect(agreedFood(['with-food', null, 'with-food'])).toBe('with-food');
    expect(agreedFood(['with-food', 'fasting'])).toBeNull();
    expect(agreedFood([null])).toBeNull();
  });

  it('reads one temperature, one shelf figure, and a light warning', () => {
    expect(readStorage('Store at 20°C to 25°C. Protect from light. 24 months.')).toEqual({
      min: 20,
      max: 25,
      light: true,
      shelfCount: 24,
      shelfUnit: 'months',
    });
    expect(readStorage('Keep at 8°C.')).toMatchObject({ min: 8, max: 8 });
    expect(readStorage('20°C to 25°C or 2°C to 8°C')).toMatchObject({ min: null, max: null });
    expect(readStorage('30 days or 2 months')).toMatchObject({ shelfCount: null, shelfUnit: null });
  });

  it('reads one volume and the closed contraindications', () => {
    expect(readDoseFacts('Reconstitute with 1 mL. Concentration 2 mg/mL.')).toEqual({
      reconstitutionMl: 1,
      concentrationMgPerMl: 2,
      food: null,
    });
    expect(readDoseFacts('Reconstitute with 1 mL or dilute with 2 mL.')).toMatchObject({
      reconstitutionMl: null,
    });
    expect(readContraindications(
      'Hypersensitivity. Pregnancy. Breast-feeding. Severe hepatic impairment.',
    )).toEqual(['hypersensitivity', 'pregnancy', 'lactation', 'hepatic']);
  });

  it('reads MeSH labels, GHS codes, and one ATC code from section values', () => {
    const mesh = {
      Record: {
        Section: [{
          TOCHeading: 'MeSH Pharmacological Classification',
          Information: [
            { Name: 'Androgens', Value: { StringWithMarkup: [{ String: 'A long definition.' }] } },
            { Name: 'Androgens' },
          ],
        }],
      },
    };
    expect(readMesh(mesh)).toEqual(['Androgens']);
    const ghs = {
      Record: {
        Section: [{
          TOCHeading: 'GHS Classification',
          Information: [{ Value: { StringWithMarkup: [{ String: 'H360 and H302' }] } }],
        }],
      },
    };
    expect(readGhs(ghs)).toEqual(['H302', 'H360']);
    const atc = {
      Record: {
        Section: [{
          TOCHeading: 'ATC Code',
          Information: [
            { Value: { StringWithMarkup: [{ String: 'G03BA03' }, { String: 'G03BA03' }] } },
            { Reference: ['N02BA01'] },
          ],
        }],
      },
    };
    expect(readAtc(atc)).toBe('G03BA03');
    expect(readAtc({
      Record: {
        Section: [{
          TOCHeading: 'ATC Code',
          Information: [{ Value: { StringWithMarkup: [{ String: 'G03BA03' }, { String: 'A01AD05' }] } }],
        }],
      },
    })).toBeNull();
  });

  it('carries the SDF bond block over as CONECT records', () => {
    const sdf = [
      'title',
      '  -OEChem',
      '',
      '  3  2  0  0  0  0  0  0  0  0999 V2000',
      '    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
      '    1.0900    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0',
      '    0.0000    1.0900    0.0000 N   0  0  0  0  0  0  0  0  0  0  0  0',
      '  1  2  1  0  0  0  0',
      '  1  3  1  0  0  0  0',
      'M  END',
    ].join('\n');
    const pdb = sdfToPdb(sdf);
    expect(pdb).toContain('CONECT    1    2    3');
    expect(pdb).toContain('CONECT    2    1');
    expect(pdb).toContain('CONECT    3    1');
    // A bond pointing outside the atom block rejects the record, never a partial write.
    expect(sdfToPdb(sdf.replace('  1  3  1', '  1  9  1'))).toBeNull();
  });

  it('rewrites a V2000 conformer as HETATM records', () => {
    const sdf = [
      'title',
      '  -OEChem',
      '',
      '  1  0  0  0  0  0  0  0  0  0999 V2000',
      '    1.2333    0.5540    0.7792 O   0  0  0  0  0  0  0  0  0  0  0  0',
      'M  END',
    ].join('\n');
    const pdb = sdfToPdb(sdf);
    expect(pdb?.startsWith('HETATM')).toBe(true);
    expect(pdb).toContain('END');
    expect(Number(pdb?.slice(30, 38))).toBeCloseTo(1.233);
    expect(sdfToPdb('not a molecule')).toBeNull();
    expect(sdfToPdb('  1  0  0  0  0  0  0  0  0  0999 V2000\nnope')).toBeNull();
    expect(sdfToPdb('title\n  xx  0 V2000\n')).toBeNull();
    expect(readStorage('Keep for 30 days.')).toMatchObject({ shelfCount: 30, shelfUnit: 'days' });
    expect(readMesh(null)).toEqual([]);
    expect(readMesh({
      Record: {
        Section: [{
          TOCHeading: 'MeSH Pharmacological Classification',
          Information: [{ Name: 1 }, 'text'],
        }],
      },
    })).toEqual([]);
    expect(readGhs({
      Record: {
        Section: [{
          TOCHeading: 'GHS Classification',
          Information: [
            { Value: null },
            { Value: { StringWithMarkup: 'no' } },
            { Value: { StringWithMarkup: [{ String: 4 }] } },
          ],
        }, 'plain'],
      },
    })).toEqual([]);
    expect(readAtc({ Record: { Section: 'none' } })).toBeNull();
  });
});

describe('trial registry', () => {
  const study = {
    protocolSection: {
      identificationModule: { nctId: 'NCT00000001', briefTitle: 'A study of anastrozole' },
      statusModule: { startDateStruct: { date: '2021-01-28' } },
      conditionsModule: { conditions: ['Breast cancer'] },
      designModule: { enrollmentInfo: { count: 40 } },
      armsInterventionsModule: {
        interventions: [{ name: 'Anastrozole' }, { name: 'Anastrozole placebo' }],
      },
      outcomesModule: {
        primaryOutcomes: [{ measure: 'Response', timeFrame: '12 weeks' }],
      },
    },
    resultsSection: {
      outcomeMeasuresModule: {
        outcomeMeasures: [{
          type: 'PRIMARY',
          unitOfMeasure: 'percent',
          classes: [{
            categories: [{
              measurements: [
                { groupId: 'OG1', value: '-8.5' },
                { groupId: 'OG2', value: '500' },
              ],
            }],
          }],
        }],
      },
      participantFlowModule: {
        groups: [
          { id: 'OG1', title: '1 mg' },
          { id: 'OG2', title: 'other' },
        ],
      },
    },
  };

  it('keeps an exact intervention and drops an arm that is not a percent', () => {
    const trials = readStudies({ studies: [study, { protocolSection: {} }] }, 'Anastrozole');
    expect(trials).toHaveLength(1);
    expect(trials[0]).toMatchObject({
      nct: 'NCT00000001', year: 2021, n: 40, weeks: 12, population: 'Breast cancer',
    });
    expect(readArmPercents(study)).toEqual([]);
    const clean = structuredClone(study);
    const measurements = clean.resultsSection.outcomeMeasuresModule.outcomeMeasures[0]
      ?.classes[0]?.categories[0]?.measurements ?? [];
    measurements.pop();
    expect(readArmPercents(clean)).toEqual([{ dose: '1 mg', value: -8.5 }]);
    expect(readStudies({ studies: [] }, 'Anastrozole')).toEqual([]);
    expect(readStudies(null, 'Anastrozole')).toEqual([]);
    expect(readStudies({ studies: [null, { protocolSection: null }] }, 'Anastrozole')).toEqual([]);
    const odd = readStudies({
      studies: [{
        protocolSection: {
          armsInterventionsModule: { interventions: 'no' },
          identificationModule: { nctId: 'NCT9' },
          statusModule: { startDateStruct: { date: '1800' } },
        },
      }, {
        protocolSection: {
          identificationModule: { nctId: '' },
          statusModule: { startDateStruct: { date: '2020' } },
          armsInterventionsModule: { interventions: [{ name: 'Anastrozole' }] },
        },
      }, {
        protocolSection: {
          identificationModule: { nctId: 'NCT8' },
          statusModule: { startDateStruct: { date: '2020' } },
          armsInterventionsModule: { interventions: [{ name: 'Anastrozole' }] },
        },
      }, {
        protocolSection: {
          identificationModule: { nctId: 'NCT6' },
          statusModule: { startDateStruct: { date: '2020' } },
          armsInterventionsModule: { interventions: [{ name: 'Anastrozole' }] },
          outcomesModule: { primaryOutcomes: [{ measure: '', timeFrame: '1 to 2 weeks' }] },
        },
      }],
    }, 'Anastrozole');
    expect(odd).toHaveLength(2);
    expect(odd[0]?.weeks).toBeNull();
    expect(odd[0]?.population).toBe('Condição não descrita');
    expect(readStudies({
      studies: [{
        protocolSection: {
          identificationModule: { nctId: 'NCT7' },
          armsInterventionsModule: { interventions: [{ name: 'Anastrozole' }] },
          outcomesModule: { primaryOutcomes: [{ timeFrame: '4 days' }] },
        },
      }],
    }, 'Anastrozole')).toEqual([]);
    expect(readMesh({
      Record: { Section: [{ TOCHeading: 'MeSH Pharmacological Classification' }] },
    })).toEqual([]);
    expect(sdfToPdb([
      'title',
      '  1  0  0  0  0  0  0  0  0  0999 V2000',
      '    nope    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
    ].join('\n'))).toBeNull();
    expect(readArmPercents(null)).toEqual([]);
    expect(readArmPercents({ resultsSection: null })).toEqual([]);
    expect(readArmPercents({
      resultsSection: { outcomeMeasuresModule: { outcomeMeasures: 'no' } },
    })).toEqual([]);
    expect(readArmPercents({
      resultsSection: {
        outcomeMeasuresModule: {
          outcomeMeasures: [{ type: 'SECONDARY', unitOfMeasure: 'percent', classes: [] }],
        },
      },
    })).toEqual([]);
    expect(readArmPercents({
      resultsSection: {
        outcomeMeasuresModule: {
          outcomeMeasures: [{ type: 'PRIMARY', unitOfMeasure: 'percent' }],
        },
      },
    })).toEqual([]);
    expect(readArmPercents({
      resultsSection: {
        outcomeMeasuresModule: {
          outcomeMeasures: [{ type: 'PRIMARY', unitOfMeasure: 'percent', classes: 'no' }],
        },
      },
    })).toEqual([]);
    const percent = {
      type: 'PRIMARY',
      unitOfMeasure: 'percent',
      classes: [
        null,
        { categories: [null, { measurements: [{ groupId: 'G', value: '8' }] }] },
      ],
    };
    expect(readArmPercents({
      resultsSection: { outcomeMeasuresModule: null },
    })).toEqual([]);
    expect(readArmPercents({
      resultsSection: {
        outcomeMeasuresModule: { outcomeMeasures: [percent] },
        participantFlowModule: null,
      },
    })).toEqual([]);
    expect(readArmPercents({
      resultsSection: {
        outcomeMeasuresModule: { outcomeMeasures: [percent] },
        participantFlowModule: { groups: 'no' },
      },
    })).toEqual([]);
  });
});
