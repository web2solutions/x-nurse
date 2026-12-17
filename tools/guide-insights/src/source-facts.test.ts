import { describe, expect, it } from 'bun:test';
import type { CompoundRow } from '@x-nurse/seed/src/compound-snapshot.ts';
import { guideOverlay, readStacks } from './source-facts.ts';
import type { SourceHit } from './source-facts.ts';

function row(overrides: Partial<CompoundRow> = {}): CompoundRow {
  return {
    externalId: null,
    slug: 'letrozole',
    name: 'Letrozole',
    type: 'supply',
    synonyms: [],
    productClass: 'Aromatase inhibitor',
    categorySlug: 'insumos',
    categoryNameEn: 'Supplies',
    categoryNamePt: 'Insumos',
    halfLife: null,
    primaryRoute: 'Oral',
    doseFrequency: null,
    cycleMinWeeks: null,
    cycleMaxWeeks: null,
    pctRequired: false,
    ancillaryRequired: true,
    weeklyDecayFactor: null,
    maxEfficacyWeeks: 8,
    muscleGrowthScore: null,
    fatLossScore: null,
    strengthScore: null,
    enduranceScore: null,
    recoveryScore: null,
    cognitionScore: null,
    leanMassGainPerWeekMaleLb: 0.5,
    leanMassGainPerWeekFemaleLb: null,
    fatLossPerWeekMaleLb: null,
    fatLossPerWeekFemaleLb: null,
    sourceNotes: null,
    ...overrides,
  };
}

const source: SourceHit = {
  pdb: 'HETATM\nEND\n',
  mesh: ['Aromatase Inhibitors'],
  ghs: ['H360'],
  atc: 'L02BG04',
  target: 'Aromatase',
  maxPhase: 4,
  setid: 'abc',
  storageMinC: 20,
  storageMaxC: 25,
  protectFromLight: true,
  shelfCount: 24,
  shelfUnit: 'months',
  reconstitutionMl: null,
  concentrationMgPerMl: null,
  food: 'with-food',
  contraindications: ['pregnancy'],
  pdbId: '1ABC',
  trials: [{
    nct: 'NCT1',
    name: 'Study',
    year: 2020,
    n: 10,
    weeks: null,
    population: 'Adults',
    outcome: 'Response',
    arms: [],
  }],
  interactions: ['Tamoxifen'],
};

describe('guide overlay', () => {
  it('writes snapshot sentences and does not copy a stack note', () => {
    const stacks = readStacks([{
      slug: 'cut',
      name: 'Cut',
      summary: 'shop copy',
      members: [{
        slug: 'letrozole',
        name: 'Letrozole',
        weekFrom: 1,
        weekTo: 8,
        span: 'week',
        doseMin: 2.5,
        doseMax: 2.5,
        unit: 'mg',
        note: 'UNIQUE-NOTE take with food',
      }, {
        slug: 'rad-140',
        name: 'RAD-140',
        weekFrom: 1,
        weekTo: 8,
        span: 'week',
        doseMin: 10,
        doseMax: 10,
        unit: 'mg',
        note: null,
      }],
    }]);
    const overlay = guideOverlay(row(), null, undefined, stacks, new Set(['letrozole', 'rad-140']));
    const packed = JSON.stringify(overlay);
    expect(packed).not.toContain('UNIQUE-NOTE');
    expect(packed).not.toContain('shop copy');
    expect(packed).not.toContain('A fonte descreve');
    expect(packed).not.toContain('A fonte registra');
    expect(overlay.texts.importantNotes).toBeUndefined();
    expect(overlay.texts.timeline).toBeUndefined();
    expect(overlay.texts.expectationTimeline).toBeUndefined();
    expect(overlay.texts.foodTiming).toBeUndefined();
    expect(overlay.insight.classification).toMatchObject({ food: 'with-food' });
    expect(overlay.texts.reconstitutionSteps).toBeUndefined();
    expect(packed).not.toContain('não inclui diluente');
    expect(packed).not.toContain('seringa de insulina');
    expect(overlay.texts.stacks?.pt).toBe('Cut (cut)');
    expect(overlay.insight.cycles).toEqual([{
      label: 'Cut', weeksMin: 1, weeksMax: 8, dose: '2.5–2.5 mg',
    }]);
    expect(overlay.insight.synergy).toEqual([{
      partnerSlug: 'rad-140', partnerName: 'RAD-140', kind: 'caution',
    }]);
    expect(overlay.syringe).toBeNull();
  });

  it('fills the network sections and the subcutaneous syringe when the numbers agree', () => {
    const stacks = readStacks([{
      slug: 'hcg-stack',
      name: 'HCG',
      members: [{
        slug: 'hcg',
        name: 'HCG',
        span: 'week',
        weekFrom: 1,
        weekTo: 4,
        doseMin: 0.25,
        doseMax: 0.25,
        unit: 'mg',
        note: null,
      }],
    }]);
    const hit: SourceHit = {
      ...source,
      food: null,
      reconstitutionMl: 1,
      concentrationMgPerMl: 0.5,
    };
    const overlay = guideOverlay(
      row({
        slug: 'hcg', primaryRoute: 'SubQ', maxEfficacyWeeks: null, leanMassGainPerWeekMaleLb: null,
      }),
      {
        cid: 9, formula: 'C', molarMass: 1, cas: null, iupac: null, query: 'HCG',
      },
      hit,
      stacks,
      new Set(['hcg']),
    );
    expect(overlay.scalars.moleculeFormat).toBe('PDB');
    expect(overlay.scalars.moleculeStatus).toBe('calculated');
    expect(overlay.scalars.storageTemperature).toBe('20–25 °C');
    expect(overlay.scalars.references).toContain('ATC L02BG04');
    expect(overlay.scalars.regulatoryStatus).toBe('Rótulo humano no DailyMed');
    expect(overlay.texts.mechanism).toBeUndefined();
    expect(overlay.texts.risks).toBeUndefined();
    expect(overlay.texts.contraindications).toBeUndefined();
    expect(overlay.insight.classification).toMatchObject({
      mesh: ['Aromatase Inhibitors'],
      ghs: ['H360'],
      target: 'Aromatase',
      atc: 'L02BG04',
      maxPhase: 4,
      contraindications: ['pregnancy'],
    });
    expect(overlay.texts.drugInteractions?.pt).toContain('Tamoxifen (Wikidata)');
    expect(overlay.texts.storageInstructions?.pt).toContain('DailyMed');
    expect(overlay.texts.storageInstructions?.pt).not.toContain('°');
    expect(overlay.reconstitution).toEqual([{ ml: '1' }]);
    expect(overlay.syringe).toMatchObject({ units: '50', targetMcg: '250', targetUnit: 'mcg' });
    expect(overlay.texts.reconstitutionSteps?.pt).toContain('1 mL');
    expect(overlay.texts.reconstitutionSteps?.pt).toContain('traço da seringa');
    expect(overlay.texts.reconstitutionSteps?.pt).not.toContain('seringa de insulina');
    expect(overlay.scalars.evidenceNote).toBeUndefined();
    const packed = JSON.stringify(overlay);
    expect(packed).not.toContain('The source scores');
    expect(packed).not.toContain('não são grau A–D');
    expect(readStacks({ not: 'a list' })).toEqual([]);
  });

  it('drops a stack member the page cannot draw', () => {
    expect(readStacks([
      null,
      { slug: 'ok', name: 'Ok' },
      {
        slug: 'ok',
        name: 'Ok',
        members: [null, { slug: 'Bad Slug', name: 'X' }, { name: 'X' }],
      },
    ])).toEqual([{ slug: 'ok', name: 'Ok', members: [] }]);
    const subq = row({ slug: 'hcg', primaryRoute: 'SubQ' });
    const labeled = {
      ...source, setid: null, reconstitutionMl: null, concentrationMgPerMl: 1,
    };
    const weak = guideOverlay(
      subq,
      null,
      { ...labeled, concentrationMgPerMl: 0 },
      [],
      new Set(),
    );
    expect(weak.syringe).toBeNull();
    const disagree = readStacks([{
      slug: 'mix',
      name: 'Mix',
      members: [
        {
          slug: 'other', name: 'Other', doseMin: 1, doseMax: 1, unit: 'mg',
        },
        {
          slug: 'hcg', name: 'HCG', doseMin: 1, doseMax: 2, unit: 'mg',
        },
      ],
    }]);
    expect(guideOverlay(subq, null, labeled, disagree, new Set()).syringe).toBeNull();
    const mcg = readStacks([{
      slug: 'one',
      name: 'One',
      members: [{
        slug: 'hcg', name: 'HCG', doseMin: 250, doseMax: 250, unit: 'mcg',
      }],
    }]);
    expect(guideOverlay(subq, null, labeled, mcg, new Set()).syringe).toMatchObject({ units: '25' });
    const foreign = readStacks([{
      slug: 'one',
      name: 'One',
      members: [{
        slug: 'hcg', name: 'HCG', doseMin: 1, doseMax: 1, unit: 'IU',
      }],
    }]);
    expect(guideOverlay(subq, null, labeled, foreign, new Set()).syringe).toBeNull();
    const heavy = readStacks([{
      slug: 'one',
      name: 'One',
      members: [{
        slug: 'hcg', name: 'HCG', doseMin: 2, doseMax: 2, unit: 'mg',
      }],
    }]);
    expect(guideOverlay(subq, null, labeled, heavy, new Set()).syringe).toBeNull();
    const longName = 'N'.repeat(81);
    const named = readStacks([
      {
        slug: 'short',
        name: longName,
        members: [{
          slug: 'hcg', name: 'HCG', span: 'week', weekFrom: 1, weekTo: 2, note: null,
        }],
      },
      {
        slug: 's'.repeat(81),
        name: longName,
        members: [{ slug: 'hcg', name: 'HCG', note: 'take with food and fasting' }],
      },
    ]);
    const drawn = guideOverlay(subq, null, null, named, new Set(['hcg']));
    expect(drawn.insight.cycles).toEqual([{ label: 'short', weeksMin: 1, weeksMax: 2 }]);
    const undated = readStacks([{
      slug: 'other-stack',
      name: 'Other',
      members: [{ slug: 'rad-140', name: 'RAD-140' }],
    }, {
      slug: 'plain',
      name: 'Plain',
      members: [{
        slug: 'hcg', name: 'HCG', span: 'cycle', doseMin: 1, doseMax: 1, unit: 'u'.repeat(70),
      }],
    }]);
    expect(guideOverlay(subq, null, null, undated, new Set()).insight.cycles).toBeUndefined();
  });
});
