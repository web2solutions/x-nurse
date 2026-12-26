import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { guideInsightsSchema } from '@x-nurse/contracts';
import { peptideGuideNumberKeys, peptideGuideStringKeys, peptideGuideTextKeys } from '@x-nurse/domain';
import CompoundSnapshot, { type CompoundRow } from '@x-nurse/seed/src/compound-snapshot.ts';
import { chemicalCandidates, type ChemistryCache } from './chemistry.ts';
import buildCompoundGuides, { halfLifeHours, harmControlTypes, snapshotRows } from './compound-guide.ts';
import { readStacks, type SourceCache } from './source-facts.ts';

const notice = 'Não é prescrição, não é oferta de dose e não substitui avaliação profissional.';

function row(overrides: Partial<CompoundRow> = {}): CompoundRow {
  return {
    externalId: null,
    slug: 'winstrol',
    name: 'Winstrol',
    type: 'steroid',
    synonyms: ['Stanozolol', 'Winny', '2α'],
    productClass: 'DHT-Derived 17α-Alkylated Oral AAS',
    categorySlug: 'st-dht-derived-17-alkylated-oral-aas',
    categoryNameEn: 'DHT-Derived 17α-Alkylated Oral AAS',
    categoryNamePt: 'DHT-Derived 17α-Alkylated Oral AAS',
    halfLife: '~9HR oral; ~24HR injectable (longer tail)',
    primaryRoute: 'Oral',
    doseFrequency: 'twice-daily',
    cycleMinWeeks: 4,
    cycleMaxWeeks: 8,
    pctRequired: true,
    ancillaryRequired: true,
    weeklyDecayFactor: null,
    maxEfficacyWeeks: null,
    muscleGrowthScore: 5,
    fatLossScore: 6,
    strengthScore: 7,
    enduranceScore: 4,
    recoveryScore: 3,
    cognitionScore: 2,
    leanMassGainPerWeekMaleLb: null,
    leanMassGainPerWeekFemaleLb: null,
    fatLossPerWeekMaleLb: null,
    fatLossPerWeekFemaleLb: null,
    sourceNotes: 'UNIQUE-NOTE do not copy this protocol',
    ...overrides,
  };
}

const chemistry = {
  cid: 2526,
  formula: 'C21H32N2O',
  molarMass: 328.5,
  cas: '10418-03-8',
  iupac: 'stanozolol',
  query: 'Stanozolol',
};

describe('half-life hours', () => {
  it('keeps a single number and drops a range or a second route', () => {
    expect(halfLifeHours('~9HR')).toBe(9);
    expect(halfLifeHours('~24HR (acetate ester)')).toBe(24);
    expect(halfLifeHours('~9HR oral; ~24HR injectable (longer tail)')).toBeNull();
    expect(halfLifeHours('12–13HR')).toBeNull();
    expect(halfLifeHours('7–10D')).toBeNull();
    expect(halfLifeHours('Unknown')).toBeNull();
    expect(halfLifeHours(null)).toBeNull();
    expect(halfLifeHours('9')).toBeNull();
    expect(halfLifeHours('0HR')).toBeNull();
    expect(halfLifeHours('9 hr d')).toBeNull();
  });
});

describe('chemical name candidates', () => {
  it('drops position markers, fragments, and blend labels', () => {
    expect(chemicalCandidates('1-Andro', [
      '1-Androsterone', '17-one', '2α', '3β-hydroxy-5α-androst-1-en-17-one',
    ])[0]).toBe('3β-hydroxy-5α-androst-1-en-17-one');
    expect(chemicalCandidates('Winstrol', ['Stanozolol', 'Winny'])).toContain('Stanozolol');
    expect(chemicalCandidates('Anastrozole', ['Arimidex'])).toContain('Anastrozole');
    expect(chemicalCandidates('Aromasin', ['Exemestane'])).not.toContain('Aromasin');
    expect(chemicalCandidates('Aromasin', ['Exemestane'])).toContain('Exemestane');
    expect(chemicalCandidates('Anadrol', ['Oxymetholone'])).not.toContain('Anadrol');
    expect(chemicalCandidates('Sustanon 250', ['testosterone blend'])).not.toContain('testosterone blend');
  });
});

describe('compound guide builder', () => {
  it('fills chemistry from one CID and leaves a missing hit as a gap', () => {
    const { guides, insights, errors } = buildCompoundGuides(
      [row(), row({
        slug: 'sustanon-250',
        name: 'Sustanon 250',
        productClass: 'Injectable Testosterone Blend (4-ester)',
      })],
      { winstrol: chemistry, 'sustanon-250': null },
    );
    expect(errors).toEqual([]);
    const filled = guides[0] as {
      scalars: Record<string, unknown>;
      texts: { summary: { pt: string } };
    };
    expect(filled.scalars.chemicalFormula).toBe('C21H32N2O');
    expect(filled.scalars.pubChemCid).toBe(2526);
    expect(filled.scalars.casNumber).toBe('10418-03-8');
    expect(filled.scalars.references).toBe('PubChem CID 2526');
    expect(filled.texts.summary.pt).toBe('Winstrol. Classe descrita: DHT-Derived 17α-Alkylated Oral AAS.');
    expect(filled.texts.summary.pt).not.toContain(notice);
    expect(JSON.stringify(guides[0])).not.toContain('UNIQUE-NOTE');
    expect(insights.winstrol?.pk).toEqual({
      molarMass: 328.5,
      ref: 'PubChem CID 2526',
    });
    expect(insights.winstrol?.cycle).toEqual({ weeksMin: 4, weeksMax: 8 });
    expect(insights.winstrol?.effects).toBeUndefined();
    expect(insights.winstrol?.trials).toBeUndefined();
    const empty = guides[1] as { scalars: Record<string, unknown>; gaps: string[] };
    expect(empty.scalars.chemicalFormula).toBeNull();
    expect(empty.scalars.pubChemCid).toBeNull();
    expect(empty.gaps).toContain('protocolTiers');
    expect(empty.gaps).toContain('insights.trials');
  });

  it('records half-life hours only when the text has one number', () => {
    const single = row({ slug: 'anavar', halfLife: '~9HR', sourceNotes: null });
    const { insights } = buildCompoundGuides([single], { anavar: null });
    expect(insights.anavar?.pk).toEqual({
      halfLifeHours: 9,
      ref: 'Meia-vida descrita no snapshot do catálogo',
    });
  });

  it('drops a synonym the name guard refuses and still writes the card', () => {
    const { guides, errors } = buildCompoundGuides(
      [row()],
      { winstrol: chemistry },
      { denied: (text) => text.includes('Winny') },
    );
    expect(errors).toEqual([]);
    const { scalars } = guides[0] as { scalars: { synonyms: string } };
    const { synonyms } = scalars;
    expect(synonyms).toContain('Stanozolol');
    expect(synonyms).not.toContain('Winny');
  });

  it('uses the same public sentences as the compound snapshot', () => {
    const sample = row({ halfLife: '~16HR' });
    const { guides } = buildCompoundGuides([sample], { winstrol: null });
    const { texts } = guides[0] as { texts: { description: { pt: string; en: string } } };
    expect(texts.description.pt).toBe(CompoundSnapshot.described(sample, 'pt').description);
    expect(texts.description.en).toBe(CompoundSnapshot.described(sample, 'en').description);
  });

  it('reports a missing cache entry, a blocked name, and a week that is not a count', () => {
    expect(snapshotRows({ not: 'a list' }, 'steroid')).toEqual([]);
    expect(snapshotRows([
      { type: 'steroid', name: 'X' },
      null,
      { type: 'SARM', slug: 'a', name: 'A' },
    ], 'steroid')).toEqual([]);
    const missing = buildCompoundGuides([row()], {});
    expect(missing.errors).toEqual(['winstrol: chemistry cache has no entry']);
    const named = buildCompoundGuides([row()], { winstrol: null }, {
      denied: (text) => text === 'Winstrol',
    });
    expect(named.guides).toEqual([]);
    expect(named.errors[0]).toContain('blocked name');
    expect(named.errors[0]).not.toContain('Winstrol');
    const later = buildCompoundGuides(
      [row({ productClass: 'secret-class' })],
      { winstrol: null },
      { denied: (text) => text.includes('secret-class') },
    );
    expect(later.guides).toEqual([]);
    expect(later.errors[0]).toContain('blocked name');
    expect(later.errors[0]).not.toContain('secret-class');
    const open = row({
      slug: 'anavar',
      halfLife: null,
      cycleMinWeeks: null,
      cycleMaxWeeks: 8,
      sourceNotes: null,
    });
    expect(buildCompoundGuides([open], { anavar: null }).insights.anavar).toBeUndefined();
    const wide = row({
      slug: 'anavar',
      halfLife: null,
      cycleMinWeeks: 1.5,
      cycleMaxWeeks: 600,
      sourceNotes: null,
    });
    expect(buildCompoundGuides([wide], { anavar: null }).insights.anavar).toBeUndefined();
    const broken = buildCompoundGuides([row({
      slug: 'anavar',
      halfLife: '~9HR',
      sourceNotes: null,
    })], {
      anavar: {
        cid: 1,
        formula: 'C',
        molarMass: Number.NaN,
        cas: null,
        iupac: null,
        query: 'x',
      },
    });
    expect(broken.errors[0]).toContain('insights do not match the contract');
    const sources: SourceCache = {
      winstrol: {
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
      },
    };
    const noted = buildCompoundGuides(
      [row({ sourceNotes: null })],
      { winstrol: chemistry },
      undefined,
      sources,
    );
    expect(noted.errors).toEqual([]);
    expect((noted.guides[0] as { scalars: { evidenceNote: string | null } }).scalars.evidenceNote)
      .toBeNull();
    expect(buildCompoundGuides([row()], { winstrol: chemistry }, undefined, {}).errors[0])
      .toContain('source cache has no entry');
  });
});

describe('committed steroid and SARM guides', () => {
  const steroids = snapshotRows(JSON.parse(readFileSync(
    new URL('../../seed/data/compounds.json', import.meta.url),
    'utf8',
  )), 'steroid');
  const sarmFile = JSON.parse(readFileSync(
    new URL('../../../seed/sarms-supplies.json', import.meta.url),
    'utf8',
  ));
  const sarms = snapshotRows(sarmFile, 'SARM');
  const supplies = snapshotRows(sarmFile, ...harmControlTypes);
  const cache = JSON.parse(readFileSync(
    new URL('../data/pubchem-cache.json', import.meta.url),
    'utf8',
  )) as ChemistryCache;
  const sources = JSON.parse(readFileSync(
    new URL('../data/source-cache.json', import.meta.url),
    'utf8',
  )) as SourceCache;
  const stacks = readStacks(JSON.parse(readFileSync(
    new URL('../../../seed/stacks.json', import.meta.url),
    'utf8',
  )));
  const built = buildCompoundGuides(
    [...steroids, ...sarms, ...supplies],
    cache,
    undefined,
    sources,
    stacks,
  );
  const guideFile = JSON.parse(readFileSync(
    new URL('../../../seed/peptide-guide.json', import.meta.url),
    'utf8',
  )) as { guides: { slug: string; attach?: string }[] };
  const insightsFile = JSON.parse(readFileSync(
    new URL('../../../seed/peptide-guide-insights.json', import.meta.url),
    'utf8',
  )) as Record<string, unknown>;

  it('023/FR-008 XNU-302 preserves every published entry without adding a mitigation', () => {
    const effects = built.insights.triptorelin?.sideEffects;
    expect(effects).toHaveLength(8);
    expect(effects).toEqual(Array.from([
      'Hot flushes', 'Skeletal pain', 'Headache', 'Impotence',
      'Edema in legs', 'Leg pain', 'Erectile dysfunction', 'Testicular atrophy',
    ], (name) => ({ name, tier: 'common' })));
    expect(built.guides.find((guide) => guide.slug === 'triptorelin')?.gaps)
      .not.toContain('insights.sideEffects');
    const guarded = buildCompoundGuides(
      supplies.filter((item) => item.slug === 'triptorelin'),
      cache,
      { denied: (text) => text === 'Hot flushes' },
      sources,
    );
    expect(guarded.errors).toEqual(['triptorelin.sideEffects[0].name: blocked name (constitution IX)']);
    expect(guarded.insights).toEqual({});
  });

  it('knows the drugs of harm control by their own names, and leaves only a protein as a gap (023/FR-018)', () => {
    expect(chemicalCandidates('Tadalafil', ['Tadalafila', 'Cialis'])).toEqual(['Tadalafila', 'Tadalafil']);
    ['tadalafil', 'finasteride', 'minoxidil', 'isotretinoin', 'spironolactone', 'metformin',
      'bromocriptine', 'lisinopril', 'amlodipine', 'clascoterone'].forEach((slug) => {
      expect(cache[slug]?.cid, slug).toBeGreaterThan(0);
    });
    expect(cache['follitropin-alfa']).toBeNull();
    // An item of the snapshot may have no half-life at all.
    expect(halfLifeHours(undefined)).toBeNull();
  });

  it('matches the change set and the insights file, with no source notes', () => {
    expect(built.errors).toEqual([]);
    expect(built.guides).toHaveLength(72);
    const owned = new Set(guideFile.guides
      .filter((guide) => guide.attach === undefined)
      .map((guide) => guide.slug));
    const written = built.guides.filter((guide) => !owned.has(String(guide.slug)));
    expect(written).toHaveLength(70);
    expect(owned.has('hcg')).toBe(true);
    expect(owned.has('hmg')).toBe(true);
    const attached = guideFile.guides.filter((guide) => guide.attach !== undefined);
    expect(attached).toEqual(written as typeof attached);
    built.guides.forEach((guide) => {
      const record = guide as {
        scalars: Record<string, unknown>;
        texts: Record<string, unknown>;
        slug: string;
      };
      peptideGuideNumberKeys.forEach((key) => {
        expect(record.scalars, record.slug).toHaveProperty(key);
      });
      peptideGuideStringKeys.forEach((key) => {
        expect(record.scalars, record.slug).toHaveProperty(key);
      });
      peptideGuideTextKeys.forEach((key) => {
        expect(record.texts, record.slug).toHaveProperty(key);
      });
      const source = [...steroids, ...sarms, ...supplies].find((item) => item.slug === record.slug);
      if (source?.sourceNotes) {
        expect(JSON.stringify(guide)).not.toContain(source.sourceNotes);
      }
      if (owned.has(record.slug)) {
        return;
      }
      const block = insightsFile[record.slug];
      expect(block).toEqual(built.insights[record.slug]);
      if (record.slug === 'follitropin-alfa') {
        // A protein with no single record of chemistry and no stored half-life has nothing to show.
        expect(block).toBeUndefined();
        return;
      }
      expect(guideInsightsSchema.safeParse(block).success).toBe(true);
    });
  });
});
