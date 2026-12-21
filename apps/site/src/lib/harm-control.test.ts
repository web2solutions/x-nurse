import { describe, expect, it } from 'bun:test';
import type { Product } from '@x-nurse/contracts';
import {
  harmCollaterals, harmItems, inHarmControl, publishedCollaterals,
} from './harm-control';

const product = (slug: string, pct: boolean, ancillary: boolean): Product => ({
  id: slug,
  slug,
  name: slug,
  type: 'steroid',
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
  it('lists a marked product and ignores an unmarked stack member', () => {
    const marked = product('testosterona', true, true);
    const plain = product('proviron', false, false);
    expect(inHarmControl(marked)).toBe(true);
    expect(inHarmControl(plain)).toBe(false);
    expect(inHarmControl(plain, new Set(['proviron']))).toBe(true);
    expect(harmItems([marked, plain]).map((item) => item.slug)).toEqual(['testosterona']);
  });

  it('shows a published collateral without inventing a mitigation', () => {
    const row = product('retatrutida', false, false);
    row.guide = {
      insights: {
        sideEffects: [{
          name: 'Náusea', tier: 'common', incidencePct: null, placeboPct: null, mitigation: null,
        }],
      },
    } as Product['guide'];
    expect(publishedCollaterals([row])).toEqual([{
      slug: 'retatrutida',
      name: 'retatrutida',
      effect: 'Náusea',
      mitigation: null,
    }]);
  });

  it('keeps published collaterals when a stored context is added', () => {
    const published = [{
      slug: 'retatrutida',
      name: 'Retatrutida',
      effect: 'Náusea',
      mitigation: null,
    }];
    expect(harmCollaterals(published, [{
      productSlug: 'serenoa',
      collateral: 'Queda',
      mitigation: null,
    }], new Map([['serenoa', 'Serenoa']]))).toEqual([
      {
        slug: 'retatrutida',
        name: 'Retatrutida',
        effect: 'Náusea',
        mitigation: null,
      },
      {
        slug: 'serenoa',
        name: 'Serenoa',
        effect: 'Queda',
        mitigation: null,
      },
    ]);
  });
});
