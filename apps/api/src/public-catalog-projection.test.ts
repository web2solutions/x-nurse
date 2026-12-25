import {
  mkdirSync, mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import { CatalogProfile, type ProductRecord } from '@x-nurse/application';
import PublicCatalogProjection from './public-catalog-projection';
import PublicNameGuard from './public-name-guard';

const product = (overrides: Partial<ProductRecord> = {}): ProductRecord => ({
  id: 'product-1',
  slug: 'example',
  name: 'Example compound',
  type: 'peptide',
  categoryId: 'category-1',
  lifecycle: 'published',
  facts: {
    evidenceGrade: 'B',
    safetyGrade: 'C',
    regulatoryStatus: 'Research reference',
    halfLife: '3 hours',
    vialSize: null,
    commonDose: null,
    primaryRoute: 'subcutaneous',
    storageTemperature: '2-8 C',
    needsRefrigeration: true,
    sealedShelfDays: null,
    reconstitutedShelfDays: null,
  },
  texts: {
    summary: { pt: 'Fato científico. Mais contexto.', en: 'Scientific fact. More context.' },
    description: { pt: '<p>Fato científico.</p><p>Mais contexto.</p>' },
  },
  updatedAt: new Date('2026-12-09T00:00:00.000Z'),
  publishedAt: new Date('2026-12-09T00:00:00.000Z'),
  ...overrides,
  contentOrigin: overrides.contentOrigin ?? 'operator',
  importedAt: overrides.importedAt ?? null,
  profile: overrides.profile ?? CatalogProfile.blank(),
  compounded: overrides.compounded ?? false,
  visibility: overrides.visibility ?? 'public',
  creatorGroupId: overrides.creatorGroupId ?? null,
  reviewedBy: overrides.reviewedBy ?? null,
  reviewedAt: overrides.reviewedAt ?? null,
  components: overrides.components ?? [],
});

const guard = (blocked: string) => new PublicNameGuard([blocked]);

type UnknownRecord = Record<string, unknown>;

type TextRecord = Record<string, UnknownRecord>;

const asRecord = (value: unknown): UnknownRecord => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Expected a projected object');
  }
  return value as UnknownRecord;
};

const textRecord = (value: unknown): TextRecord => Object.fromEntries(
  Object.entries(asRecord(value)).map(([key, item]) => [key, asRecord(item)]),
);

const projectedView = (value: UnknownRecord | null): {
  facts: UnknownRecord;
  texts: TextRecord;
  guide: {
    scalars: UnknownRecord;
    texts: TextRecord;
    reconstitution: unknown;
    protocolTiers: unknown;
    blendComponents: unknown;
  } | undefined;
} => {
  if (!value) throw new Error('Expected a projected product');
  const guide = value.guide === undefined ? undefined : asRecord(value.guide);
  return {
    facts: asRecord(value.facts),
    texts: textRecord(value.texts),
    guide: guide ? {
      scalars: asRecord(guide.scalars),
      texts: textRecord(guide.texts),
      reconstitution: guide.reconstitution,
      protocolTiers: guide.protocolTiers,
      blendComponents: guide.blendComponents,
    } : undefined,
  };
};

describe('005/FR-025, 009/FR-001: public catalog identity projection', () => {
  it('003/AC-006.2 uses the active half-life, including a removal, without changing the source guide', () => {
    const guide = {
      scalars: { halfLife: '4 horas', molarMass: 240 },
      texts: { summary: { pt: 'Resumo publicado.', en: 'Published summary.' } },
      reconstitution: null,
      syringe: null,
      protocolTiers: [{ name: 'Registro', frequency: 'once daily' }],
      blendComponents: null,
      gaps: [],
    };
    const projection = new PublicCatalogProjection(guard('blockedbrand'));
    const sparse = { ...guide, scalars: { molarMass: 240 } };
    const sparseView = projectedView(projection.product(product({ guide: sparse })));
    expect(sparseView.guide?.scalars).toEqual(sparse.scalars);
    ['4 horas', '8 horas', null, '3 horas. blockedbrand source.'].forEach((halfLife) => {
      const view = projectedView(projection.product(product({
        guide,
        facts: { ...product().facts, halfLife },
      })));
      expect(view.guide?.scalars.halfLife).toBe(view.facts.halfLife);
      expect(view.guide?.scalars.molarMass).toBe(240);
      expect(view.guide?.protocolTiers).toEqual(guide.protocolTiers);
      expect(JSON.stringify(view)).not.toContain('blockedbrand');
      expect(guide.scalars.halfLife).toBe('4 horas');
    });
  });

  it('removes blocked identity and CTA fragments while preserving neighboring facts and references', () => {
    const scenario = product({
      facts: {
        ...product().facts,
        regulatoryStatus: 'Published fact; blockedbrand official page',
      },
      texts: {
        summary: {
          pt: 'Fato científico. blockedbrand official CTA. Mais contexto.',
          en: JSON.stringify('Scientific fact. blockedbrand datasheet. More context.'),
        },
        description: { pt: '<p>Fato científico.</p><p>blockedbrand: compre agora.</p>' },
      },
      guide: {
        scalars: {
          references: 'Reference list: 1. Scientific paper. 2. blockedbrand datasheet. 3. Independent monograph',
          evidenceNote: 'See https://public.example/paper. blockedbrand attribution',
        },
        texts: {
          summary: { pt: 'Resumo científico. blockedbrand CTA.', en: 'Scientific summary.' },
          mechanism: { pt: 'Mechanism reported in studies.', en: null },
        },
        reconstitution: null,
        syringe: null,
        protocolTiers: null,
        blendComponents: null,
        gaps: ['internal.path'],
      },
    });
    const projected = new PublicCatalogProjection(guard('blockedbrand')).product(scenario);
    const view = projectedView(projected);

    expect(projected).not.toBeNull();
    expect(view.facts.regulatoryStatus).toBe('Published fact;');
    expect(view.texts.summary).toEqual({
      pt: 'Fato científico. Mais contexto.',
      en: 'Scientific fact. More context.',
    });
    expect(view.texts.description?.pt).toBe('<p>Fato científico.</p>');
    expect(view.guide?.scalars.references).toBe('Reference list:\n1. Scientific paper.\n3. Independent monograph');
    expect(view.guide?.scalars.evidenceNote).toBe('See https://public.example/paper.');
    expect(view.guide?.texts.summary?.pt).toBe('Resumo científico.');
    expect(view.guide?.texts.mechanism?.pt).toBe('Mechanism reported in studies.');
  });

  it('projects the list index through the same guard and drops unusable values', () => {
    const projection = new PublicCatalogProjection(guard('BlockedBrand'));
    const summary = asRecord(projection.summary(product({
      hasGuide: true,
      searchIndex: {
        synonyms: 'Alias one, Alias two',
        casNumber: '62568-57-4',
        peptideClass: 'Nonapeptide BlockedBrand line',
        molarMass: '848,8',
        sequence: 'Trp-Ala-Gly',
        mechanism: 'Modulates delta sleep.',
        hasStructure: true,
        hasChemistry: true,
        hasTrial: true,
        drawsStructure: false,
      },
    })));
    expect(summary.index).toEqual({
      synonyms: 'Alias one, Alias two',
      casNumber: '62568-57-4',
      peptideClass: expect.not.stringContaining('BlockedBrand'),
      molarMass: 848.8,
      sequence: 'Trp-Ala-Gly',
      mechanism: 'Modulates delta sleep.',
      hasStructure: true,
      hasChemistry: true,
      hasTrial: true,
      drawsStructure: false,
    });
    const sparse = asRecord(projection.summary(product({
      hasGuide: true,
      searchIndex: {
        synonyms: '  ', molarMass: 'n/a', casNumber: 7, sequence: { nested: true },
      },
    })));
    expect(sparse.index).toEqual({
      synonyms: null,
      casNumber: '7',
      peptideClass: null,
      molarMass: null,
      sequence: null,
      mechanism: null,
      hasStructure: false,
      hasChemistry: false,
      hasTrial: false,
      drawsStructure: false,
    });
    expect(asRecord(projection.summary(product())).index).toBeUndefined();
  });

  it('publishes synonyms and class and leaves source prose off the response', () => {
    const projected = new PublicCatalogProjection(guard('blockedbrand')).product(product({
      profile: {
        ...CatalogProfile.blank(),
        synonyms: ['Oxandrolone', 'blockedbrand alias'],
        productClass: 'Oral class',
        externalId: 'source-1',
        sourceNotes: 'blockedbrand private prose',
      },
    }));
    const profile = asRecord(projected?.profile);
    expect(profile.synonyms).toEqual(['Oxandrolone']);
    expect(profile.productClass).toBe('Oral class');
    expect(profile.externalId).toBeNull();
    expect(profile.sourceNotes).toBeNull();
  });

  it('cleans curated insights and drops a trial or partner that names a blocked source', () => {
    const projected = new PublicCatalogProjection(guard('BlockedBrand')).product(product({
      guide: {
        scalars: {},
        texts: {},
        reconstitution: null,
        syringe: null,
        protocolTiers: null,
        blendComponents: null,
        gaps: [],
        insights: {
          bestFor: ['Sono BlockedBrand'],
          trials: [
            {
              name: 'Kept', year: 2020, population: 'Adultos', outcome: 'Peso', arms: [], ref: 'PMID 1',
            },
            {
              name: 'Gone', year: 2020, population: 'Adultos', outcome: 'Peso', arms: [], ref: 'BlockedBrand page',
            },
          ],
          synergy: [
            { partnerSlug: 'a', partnerName: 'Alpha', kind: 'additive' },
            { partnerSlug: 'b', partnerName: 'BlockedBrand blend', kind: 'additive' },
          ],
        },
      },
    }));
    const insights = asRecord(asRecord(projected?.guide).insights);
    expect(JSON.stringify(insights)).not.toContain('BlockedBrand');
    expect((insights.trials as unknown[]).length).toBe(1);
    expect((insights.synergy as unknown[]).length).toBe(1);
  });

  it('fails closed for an imported guide when the blocked-name list is unavailable', () => {
    expect(new PublicCatalogProjection(null)
      .product(product({ guide: { imported: true } }))).toBeNull();
    expect(new PublicCatalogProjection(null).summary(product({ hasGuide: true }))).toBeNull();
    expect(new PublicCatalogProjection(null).product(product())).not.toBeNull();
  });

  it('keeps inline facts, six structured materials, safe HTML and SDF geometry', () => {
    const structure = 'blockedbrand molecule\nprogram\ncomment\n  1  0 V2000\ngeometry\n';
    const scenario = product({
      texts: {
        summary: { pt: 'blockedbrand compound is 9 residues and 5 mg.' },
        description: {
          pt: '<p>Study reports 5 mg.</p><p><a href="https://safe.example/paper">Paper</a></p><p><a href="https://blockedbrand.example">blockedbrand</a></p>',
        },
      },
      guide: {
        scalars: {
          moleculeStructure: structure,
          references: JSON.stringify([
            'Scientific paper', 'blockedbrand datasheet', 'Scientific monograph',
            { title: 'Scientific object', year: 2026 },
            { title: 'blockedbrand resource', year: 2026 },
          ]),
        },
        texts: {
          requiredMaterials: {
            pt: JSON.stringify({
              count: 6,
              materials: ['1', '2', '3', '4', '5', 'blockedbrand supplier, 5 mg'],
              optional: null,
            }),
            en: null,
          },
        },
        reconstitution: [{ vial: '5 mg', ml: '2' }],
        syringe: null,
        protocolTiers: [{ name: 'Published tier', dose: '5 mg' }],
        blendComponents: [
          { slug: 'safe', name: 'Safe component' },
          { slug: 'blocked', name: 'blockedbrand component' },
        ],
        gaps: [],
      },
    });
    const projected = new PublicCatalogProjection(guard('blockedbrand')).product(scenario);
    const view = projectedView(projected);

    expect(view.texts.summary?.pt).toBe('compound is 9 residues and 5 mg.');
    expect(view.texts.description?.pt).toContain('Study reports 5 mg.');
    expect(view.texts.description?.pt).toContain('https://safe.example/paper');
    const materials = JSON.parse(
      String(view.guide?.texts.requiredMaterials?.pt),
    ) as { materials: string[] };
    expect(materials.materials).toHaveLength(6);
    expect(materials.materials[5]).toBe('supplier, 5 mg');
    expect(view.guide?.scalars.moleculeStructure).toBe('molecule\n\n\n  1  0 V2000\ngeometry\n');
    expect(JSON.parse(String(view.guide?.scalars.references))).toEqual([
      'Scientific paper', 'Scientific monograph', { title: 'Scientific object', year: 2026 },
    ]);
    expect(view.guide?.reconstitution).toEqual([{ vial: '5 mg', ml: '2' }]);
    expect(view.guide?.protocolTiers).toEqual([{ name: 'Published tier', dose: '5 mg' }]);
    expect(view.guide?.blendComponents).toEqual([{ slug: 'safe', name: 'Safe component' }]);
  });

  it('preserves unblocked CTA-like scientific wording and HTML bibliography neighbors', () => {
    const scenario = product({
      texts: {
        summary: { pt: 'Scientific datasheet. Saiba mais sobre 5 mg.' },
        description: { pt: 'Resumo' },
      },
      guide: {
        scalars: {
          references: '<ol><li>Science A <a href="https://doi.org/10.1/a">DOI A</a></li><li>blockedbrand datasheet</li><li>Science B <a href="https://doi.org/10.1/b">DOI B</a></li></ol>',
        },
        texts: {},
        reconstitution: null,
        syringe: null,
        protocolTiers: null,
        blendComponents: null,
        gaps: [],
      },
    });
    const projected = new PublicCatalogProjection(guard('blockedbrand')).product(scenario);
    const view = projectedView(projected);

    expect(view.texts.summary?.pt).toBe('Scientific datasheet. Saiba mais sobre 5 mg.');
    expect(view.guide?.scalars.references).toContain('Science A');
    expect(view.guide?.scalars.references).toContain('DOI B');
    expect(view.guide?.scalars.references).not.toContain('blockedbrand');
    expect(view.guide?.scalars.references).toContain('<ol>');
    expect(view.guide?.scalars.references).toContain('</ol>');

    const bracketed = product({
      guide: {
        scalars: { references: '[1] Science A [2] blockedbrand datasheet [3] Science B' },
        texts: {},
        reconstitution: null,
        syringe: null,
        protocolTiers: null,
        blendComponents: null,
        gaps: [],
      },
    });
    const bracketedView = projectedView(new PublicCatalogProjection(guard('blockedbrand')).product(bracketed));
    expect(bracketedView.guide?.scalars.references).toBe('[1] Science A\n[3] Science B');
  });

  it('loads patterns from the existing environment contract without exposing their values', () => {
    expect(PublicNameGuard.load({ NAME_GUARD_PATTERNS: 'blockedbrand, another' }, '/none')
      ?.matches('BLOCKEDBRAND page')).toBe(true);
    expect(PublicNameGuard.load({ NAME_GUARD_PATTERNS: '  ' }, '/none')).toBeNull();
    expect(new PublicNameGuard(['blockedbrand']).redact('A solução da blockedbrand é descrita.'))
      .toBe('A solução é descrita.');
    expect(new PublicNameGuard(['blockedbrand']).redact('Retatrutide (blockedbrand) é descrito.'))
      .toBe('Retatrutide é descrito.');
  });

  it('loads the default external file and keeps malformed JSON text readable', () => {
    const home = mkdtempSync(path.join(os.tmpdir(), 'x-nurse-public-guard-'));
    const file = path.join(home, '.config/x-nurse');
    mkdirSync(file, { recursive: true });
    writeFileSync(path.join(file, 'name-guard'), 'blockedbrand\n');
    try {
      expect(PublicNameGuard.load({}, home)?.matches('blockedbrand')).toBe(true);
      const projected = new PublicCatalogProjection(guard('blockedbrand')).product(product({
        texts: { summary: { pt: '{"materials":' } },
      }));
      expect(projectedView(projected).texts.summary?.pt).toBe('{"materials":');
      const invalidQuoted = new PublicCatalogProjection(guard('blockedbrand')).product(product({
        texts: { summary: { pt: '"broken\\q"' } },
      }));
      expect(projectedView(invalidQuoted).texts.summary?.pt).toBe('"broken\\q"');
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it('prioritizes the dedicated public list and fails closed when explicitly empty or missing', () => {
    const home = mkdtempSync(path.join(os.tmpdir(), 'x-nurse-public-precedence-'));
    const config = path.join(home, '.config/x-nurse');
    mkdirSync(config, { recursive: true });
    const generic = path.join(config, 'name-guard');
    const dedicated = path.join(config, 'public-name-guard');
    const custom = path.join(home, 'public-list');
    writeFileSync(generic, 'generic-marker\n');
    writeFileSync(dedicated, 'public-marker\n');
    writeFileSync(custom, 'custom-marker\n');
    try {
      const defaultPublic = PublicNameGuard.load({}, home);
      expect(defaultPublic?.matches('public-marker')).toBe(true);
      expect(defaultPublic?.matches('generic-marker')).toBe(false);

      const callerOverride = PublicNameGuard.load({ NAME_GUARD_PATTERNS: 'generic-marker' }, home);
      expect(callerOverride?.matches('generic-marker')).toBe(true);
      expect(callerOverride?.matches('public-marker')).toBe(false);

      const explicitPublic = PublicNameGuard.load({ PUBLIC_NAME_GUARD_FILE: custom }, home);
      expect(explicitPublic?.matches('custom-marker')).toBe(true);
      expect(explicitPublic?.matches('public-marker')).toBe(false);
      expect(PublicNameGuard.load({ PUBLIC_NAME_GUARD_FILE: path.join(home, 'missing') }, home)).toBeNull();
      expect(PublicNameGuard.load({ PUBLIC_NAME_GUARD_PATTERNS: ' ' }, home)).toBeNull();
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
