import { describe, expect, test } from 'bun:test';
import type { FoodView, Product } from '@x-nurse/contracts';
import { FoodReadiness, ProductReadiness } from './pages/domain-readiness';

function food(working: FoodView['working']): FoodView {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    namePt: 'Arroz',
    nameEn: 'Rice',
    category: 'Grãos',
    retired: false,
    flags: [],
    servingUnit: 'g',
    servingSizeGrams: 100,
    servingMarkedDefault: false,
    snapshotServingUnit: 'g',
    snapshotServingSizeGrams: 100,
    confirmedFields: [],
    snapshot: working,
    working,
    glycemicIndex: null,
  };
}

function product(patch: Partial<Product> & Pick<Product, 'type'>): Product {
  return {
    id: '00000000-0000-4000-8000-000000000802',
    slug: 'bpc-157',
    name: 'BPC-157',
    categoryId: null,
    lifecycle: 'published',
    texts: {},
    facts: {
      evidenceGrade: null,
      safetyGrade: null,
      regulatoryStatus: null,
      halfLife: '4 h',
      vialSize: '5 mg',
      commonDose: null,
      primaryRoute: 'SC',
      storageTemperature: null,
      needsRefrigeration: false,
      sealedShelfDays: null,
      reconstitutedShelfDays: 28,
    },
    scientificName: null,
    profile: {
      synonyms: [],
      productClass: null,
      externalId: null,
      doseFrequency: null,
      cycleMinWeeks: null,
      cycleMaxWeeks: null,
      pctRequired: false,
      ancillaryRequired: false,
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
    guide: {
      reconstitution: [{ vial: 5, ml: 2, concentration: '2500 mcg/ml' }],
      scalars: {},
      texts: {},
      syringe: null,
      protocolTiers: null,
      blendComponents: null,
      gaps: [],
    },
    components: [],
    contentOrigin: 'operator',
    importedAt: null,
    updatedAt: '2026-12-27T00:00:00.000Z',
    publishedAt: '2026-12-27T00:00:00.000Z',
    compounded: false,
    visibility: 'public',
    creatorGroupId: null,
    reviewedBy: null,
    reviewedAt: null,
    ...patch,
  };
}

describe('009/FR-020 domain readiness', () => {
  test('AC-020.2 zero protein is not a gap and absent calories are a gap', () => {
    expect(new FoodReadiness(food({
      calories: 130, protein: 0, carbohydrate: 28, fat: 0,
    })).macroGap()).toBe(false);
    expect(new FoodReadiness(food({
      calories: null, protein: 0, carbohydrate: 28, fat: 0,
    })).macroGap()).toBe(true);
  });

  test('AC-020.3 missing reconstitution is a gap and a monograph is not a half-life gap', () => {
    expect(new ProductReadiness(product({
      type: 'peptide',
      guide: {
        reconstitution: [],
        scalars: {},
        texts: {},
        syringe: null,
        protocolTiers: null,
        blendComponents: null,
        gaps: [],
      },
    })).peptideGap('reconstituicao')).toBe(true);
    const monograph = new ProductReadiness(product({
      type: 'supplement',
      scientificName: 'Withania somnifera',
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
    }));
    expect(monograph.monograph()).toBe(true);
    expect(monograph.halfLifeGap()).toBe(false);
  });
});
