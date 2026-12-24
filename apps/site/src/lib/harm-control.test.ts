import { describe, expect, it } from 'bun:test';
import type { Product } from '@x-nurse/contracts';
import {
  harmCollaterals, harmItems, inHarmControl, publishedCollaterals,
} from './harm-control';

const product = (
  slug: string,
  type: Product['type'],
  pct: boolean,
  ancillary: boolean,
): Product => ({
  id: slug,
  slug,
  name: slug,
  type,
  categoryId: null,
  lifecycle: 'published',
  contentOrigin: 'operator',
  importedAt: null,
  facts: {
    evidenceGrade: null,
    safetyGrade: null,
    regulatoryStatus: null,
    halfLife: null,
    vialSize: null,
    commonDose: null,
    primaryRoute: null,
    storageTemperature: null,
    needsRefrigeration: false,
    sealedShelfDays: null,
    reconstitutedShelfDays: null,
  },
  texts: {},
  profile: {
    synonyms: [],
    productClass: null,
    externalId: null,
    doseFrequency: null,
    cycleMinWeeks: null,
    cycleMaxWeeks: null,
    pctRequired: pct,
    ancillaryRequired: ancillary,
    weeklyDecayFactor: null,
    maxEfficacyWeeks: null,
    muscleGrowthScore: null,
    fatLossScore: null,
    strengthScore: null,
    enduranceScore: null,
    recoveryScore: null,
    cognitionScore: null,
    leanMassGainPerWeekMaleLb: null,
    leanMassGainPerWeekFemaleLb: null,
    fatLossPerWeekMaleLb: null,
    fatLossPerWeekFemaleLb: null,
    sourceNotes: null,
  },
  updatedAt: '2026-12-19T00:00:00.000Z',
  publishedAt: '2026-12-19T00:00:00.000Z',
  compounded: false,
  visibility: 'public',
  creatorGroupId: null,
  reviewedBy: null,
  reviewedAt: null,
  components: [],
  scientificName: null,
});

describe('harm control', () => {
  it('023/FR-007 lists every published supply and no steroid or SARM', () => {
    const supply = product('agulha', 'supply', false, false);
    const markedSteroid = product('testosterona', 'steroid', true, true);
    const sarm = product('ostarine', 'SARM', true, false);
    expect(inHarmControl(supply)).toBe(true);
    expect(inHarmControl(markedSteroid)).toBe(false);
    expect(inHarmControl(sarm, new Set(['ostarine']))).toBe(false);
    expect(harmItems([supply, markedSteroid, sarm]).map((item) => item.slug)).toEqual(['agulha']);
  });

  it('shows a published supply collateral without inventing a mitigation', () => {
    const row = product('agulha', 'supply', false, false);
    row.guide = {
      insights: {
        sideEffects: [{
          name: 'Irritação', tier: 'common', incidencePct: null, placeboPct: null, mitigation: null,
        }],
      },
    } as Product['guide'];
    expect(publishedCollaterals([row])).toEqual([{
      slug: 'agulha',
      name: 'agulha',
      effect: 'Irritação',
      mitigation: null,
    }]);
  });

  it('023/FR-008 keeps a peptide collateral off the harm-control list', () => {
    const peptide = product('retatrutida', 'peptide', false, false);
    peptide.guide = {
      insights: {
        sideEffects: [{
          name: 'Náusea', tier: 'common', incidencePct: null, placeboPct: null, mitigation: null,
        }],
      },
    } as Product['guide'];
    expect(publishedCollaterals([peptide])).toEqual([]);
  });

  it('keeps published collaterals when a stored context is added', () => {
    const published = [{
      slug: 'agulha',
      name: 'Agulha',
      effect: 'Irritação',
      mitigation: null,
    }];
    expect(harmCollaterals(published, [{
      productSlug: 'seringa',
      collateral: 'Dor',
      mitigation: null,
    }], new Map([['seringa', 'Seringa']]))).toEqual([
      {
        slug: 'agulha',
        name: 'Agulha',
        effect: 'Irritação',
        mitigation: null,
      },
      {
        slug: 'seringa',
        name: 'Seringa',
        effect: 'Dor',
        mitigation: null,
      },
    ]);
  });
});
