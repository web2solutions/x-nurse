import { describe, expect, it } from 'bun:test';
import GuideCategoryVocabulary from './guide-category-vocabulary';
import GuideImporter, { type GuideSeedRecord, type GuideSeedStore, type GuideWrite } from './guide-importer';

const category = {
  slug: 'delta-sleep-inducing-compound',
  nameEn: 'Delta sleep-inducing compound',
  namePt: 'Indutor do sono delta',
  color: '#1e40af',
};

const record: GuideSeedRecord = {
  slug: 'dsip',
  name: 'DSIP',
  published: true,
  category,
  scalars: {
    molarMass: 848.8,
    vialSize: '5 mg',
    halfLife: '15 minutes',
    shelfLife: '24 months',
    reconstShelfLife: '30 days',
    storageTemperature: 'Refrigerate 2–8°C',
    safetyGrade: 'B',
    evidenceGrade: null,
  },
  texts: { summary: { en: 'English summary', pt: 'Resumo' }, description: { en: null, pt: null } },
  reconstitution: [{ vial: '5 mg', ml: '2', concentration: '2.5 mg/mL' }],
  syringe: null,
  protocolTiers: null,
  blendComponents: [],
  gaps: ['scalars.evidenceGrade', 'images'],
};

function importer(store: GuideSeedStore, patterns = ['blocked-name']) {
  return new GuideImporter(
    store,
    { denied: (text) => patterns.some((pattern) => text.toLowerCase().includes(pattern)) },
    { now: () => new Date('2026-12-08T12:00:00Z') },
    { next: () => '00000000-0000-4000-8000-000000000135' },
    new GuideCategoryVocabulary(),
  );
}

describe('guide importer (XNU-135, 006/FR-008, FR-009)', () => {
  it('writes a quoted guide and keeps one whose category the guide does not state', async () => {
    const written: GuideWrite[] = [];
    const store: GuideSeedStore = {
      apply: async (row) => {
        written.push(row);
        return 'applied';
      },
    };
    const result = await importer(store).execute({
      guides: [record, {
        ...record,
        slug: 'no-category',
        category: {
          slug: '', nameEn: '', namePt: '', color: null,
        },
        gaps: ['images'],
      }],
    });
    expect(result).toMatchObject({
      status: 'applied', applied: 2, kept: 0, refused: 0,
    });
    expect(written[0]?.facts.vialSize).toBe('5 mg');
    expect(written[0]?.referenceUnitPriceUsd).toBeNull();
    expect(written[0]?.facts.sealedShelfDays).toBeNull();
    expect(written[0]?.document.scalars.molarMass).toBe(848.8);
    expect(written[1]?.category.slug).toBe('');
    expect(written[1]?.document.gaps).toContain('category');
  });

  it('writes nothing when a guarded name is anywhere in the file', async () => {
    let calls = 0;
    const store: GuideSeedStore = {
      apply: async () => {
        calls += 1;
        return 'applied';
      },
    };
    const result = await importer(store).execute({
      guides: [{ ...record, name: 'blocked-name peptide' }],
    });
    expect(result.status).toBe('denied');
    expect(result.field).toBe('guides[0].name');
    expect(calls).toBe(0);
  });

  it('resolves the duplicated short category slugs to the canonical x-synth row', async () => {
    const written: GuideWrite[] = [];
    const store: GuideSeedStore = {
      apply: async (row) => {
        written.push(row);
        return 'applied';
      },
    };
    const aliases = ['sexual-health', 'cognitive', 'immunity'];
    const result = await importer(store).execute({
      guides: aliases.map((slug) => ({
        ...record,
        slug: `guide-${slug}`,
        category: { ...category, slug },
      })),
    });
    expect(result.applied).toBe(3);
    expect(written.map((row) => row.category.slug)).toEqual([
      'sexual-drive-health-support-compound',
      'cognitive-support-compound',
      'immune-support-compound',
    ]);
    expect(written[0]?.category.namePt).toBe('Libido e saúde sexual');
    expect(written[0]?.category.color).toBe('#e11d48');
  });

  it('keeps an unknown or an empty category slug as it arrived', async () => {
    const written: GuideWrite[] = [];
    const store: GuideSeedStore = {
      apply: async (row) => {
        written.push(row);
        return 'applied';
      },
    };
    const result = await importer(store).execute({
      guides: [
        {
          ...record,
          slug: 'guide-unknown',
          category: { ...category, slug: 'longevity' },
        },
        {
          ...record,
          slug: 'guide-empty',
          category: {
            slug: '', nameEn: '', namePt: '', color: null,
          },
          gaps: ['images'],
        },
      ],
    });
    expect(result.applied).toBe(2);
    expect(written[0]?.category.slug).toBe('longevity');
    expect(written[1]?.category.slug).toBe('');
    expect(written[1]?.document.gaps).toContain('category');
  });

  it('counts a row the store keeps', async () => {
    const store: GuideSeedStore = { apply: async () => 'kept' };
    const result = await importer(store).execute({ guides: [record] });
    expect(result).toMatchObject({ applied: 0, kept: 1, refused: 0 });
  });

  it('refuses a name or a category that does not fit a catalog column', async () => {
    let calls = 0;
    const store: GuideSeedStore = {
      apply: async () => {
        calls += 1;
        return 'applied';
      },
    };
    const result = await importer(store).execute({
      guides: [
        { ...record, name: 'x'.repeat(161) },
        { ...record, slug: 'Bad Slug' },
        { ...record, category: { ...category, nameEn: ' ' } },
      ],
    });
    expect(result.refused).toBe(3);
    expect(calls).toBe(0);
  });

  it('keeps a stored reference price and leaves a missing price missing (022/FR-001)', async () => {
    const written: GuideWrite[] = [];
    const store: GuideSeedStore = {
      apply: async (row) => {
        written.push(row);
        return 'applied';
      },
    };
    await importer(store).execute({
      guides: [
        { ...record, referenceUnitPriceUsd: 50, secondReferenceUnitPriceUsd: 40 },
        { ...record, slug: 'no-price' },
      ],
    });
    expect(written[0]?.referenceUnitPriceUsd).toBe(50);
    expect(written[0]?.secondReferenceUnitPriceUsd).toBe(40);
    expect(written[1]?.referenceUnitPriceUsd).toBeNull();
    expect(written[1]?.secondReferenceUnitPriceUsd).toBeNull();
    await importer(store).execute({
      guides: [{ ...record, slug: 'bad-price', referenceUnitPriceUsd: -1 }],
    });
    expect(written[2]?.referenceUnitPriceUsd).toBeNull();
  });

  it('passes a steroid guide through to be attached, and does not invent a peptide', async () => {
    const written: GuideWrite[] = [];
    const store: GuideSeedStore = {
      apply: async (row) => {
        written.push(row);
        return row.attach ? 'refused' : 'applied';
      },
    };
    const result = await importer(store).execute({
      guides: [{
        ...record, slug: 'winstrol', name: 'Winstrol', attach: 'steroid',
      }],
    });
    expect(result).toMatchObject({ applied: 0, refused: 1 });
    expect(written[0]?.attach).toBe('steroid');
    expect(written[0]?.document.texts.summary?.pt).toBe('Resumo');
  });

  it('refuses a mass below the floor and still writes the other records (013/AC-001.1, AC-002.2)', async () => {
    const written: GuideWrite[] = [];
    const store: GuideSeedStore = {
      apply: async (row) => {
        written.push(row);
        return 'applied';
      },
    };
    const sequence = 'A'.repeat(67);
    const result = await importer(store).execute({
      guides: [
        {
          ...record,
          slug: 'short-mass',
          scalars: { ...record.scalars, aminoAcidSequence: sequence, molarMass: 2140.43 },
        },
        {
          ...record,
          slug: 'floor-mass',
          scalars: { ...record.scalars, aminoAcidSequence: sequence, molarMass: 67 * 57 },
        },
        record,
      ],
    });
    expect(result).toMatchObject({ applied: 2, refused: 1 });
    expect(result.refusals).toEqual([{
      slug: 'short-mass',
      reason: 'mass 2140.43 is below the floor 3819',
    }]);
    expect(written.map((row) => row.slug)).toEqual(['floor-mass', 'dsip']);
  });

  it('accepts a modified chain at its floor and refuses the mass below it (XNU-262)', async () => {
    const written: GuideWrite[] = [];
    const store: GuideSeedStore = {
      apply: async (row) => {
        written.push(row);
        return 'applied';
      },
    };
    const sequence = 'H-D-Arg-Dmt-Lys-Phe-NH2';
    const result = await importer(store).execute({
      guides: [
        {
          ...record,
          slug: 'modified-floor',
          scalars: { ...record.scalars, aminoAcidSequence: sequence, molarMass: 228 },
        },
        {
          ...record,
          slug: 'modified-short',
          scalars: { ...record.scalars, aminoAcidSequence: sequence, molarMass: 227 },
        },
      ],
    });
    expect(result).toMatchObject({ applied: 1, refused: 1 });
    expect(result.refusals).toEqual([{
      slug: 'modified-short',
      reason: 'mass 227 is below the floor 228',
    }]);
    expect(written.map((row) => row.slug)).toEqual(['modified-floor']);
  });
});
