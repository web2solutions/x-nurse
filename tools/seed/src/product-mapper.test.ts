import { describe, expect, it } from 'bun:test';
import ProductMapper, {
  type ImportedCycleEstimateRow,
  type ProductImportCandidate,
} from './product-mapper.ts';

/*
 * 006/T-009: tests for ProductMapper (FR-003 to FR-007, FR-016; AC-003.1,
 * AC-004.1, AC-004.2, AC-005.1, AC-006.1) and 006/T-010: Zod validation of
 * the JSON tables (FR-004 to FR-007, FR-016). Every test below fails without
 * the mapper. Plant values are invented for the tests only.
 */
const AT = new Date('2026-12-09T12:00:00.000Z');

const mapper = new ProductMapper({ now: () => AT });

function baseRecord(): Record<string, unknown> {
  return {
    slug: 'bpc-157',
    name: 'BPC-157',
    published: true,
    categorySlug: 'recovery-peptides',
    texts: {
      summary: { en: 'A stable gastric pentadecapeptide.', pt: 'Um pentadecapeptídeo gástrico estável.' },
    },
  };
}

function firstEstimate(candidate: ProductImportCandidate): ImportedCycleEstimateRow {
  const row = candidate.cycleEstimates[0];
  if (!row) {
    throw new Error('expected at least one estimate row');
  }
  return row;
}

function mapOk(record: unknown, table: 'product-catalog' | 'supplement-table' = 'product-catalog') {
  const result = mapper.map(record, table);
  if (!result.ok) {
    throw new Error(`expected ok, got ${JSON.stringify(result)}`);
  }
  return result;
}

describe('ProductMapper (006/T-009, FR-004 to FR-007, FR-016)', () => {
  it('maps the spec §8 fields of a full record', () => {
    const record = {
      ...baseRecord(),
      formerSlugs: ['bpc157'],
      synonyms: ['Body Protection Compound 157'],
      chemicalFormula: 'C62H98N16O22',
      molarMass: '1419.5 g/mol',
      casNumber: '137525-51-0',
      aminoAcidSequence: 'Gly-Glu-Pro-Pro-Pro-Gly-Lys-Pro-Ala-Asp-Asp-Ala-Gly-Leu-Val',
      publicChemistryIdentifiers: { pubChemCid: '9941959', inchiKey: 'HPMTOBXCHUMSBG-UHFFFAOYSA-N' },
      moleculeStructure: 'CC(C)C...',
      moleculeStructureFormat: 'smiles',
      productClass: 'cytoprotective peptide',
      guideCategorySlug: 'tissue-repair',
      regulatoryStatus: 'research compound',
      evidenceGrade: 'B',
      safetyGrade: 'B',
      difficulty: 'intermediate',
      primaryRoute: 'SubQ',
      halfLife: '48 hours',
      shelfLifeSealed: '24 months',
      shelfLifeReconstituted: '28 days',
      mixedShelfLifeMinDays: 20,
      mixedShelfLifeMaxDays: 30,
      mixedShelfLifeBasis: 'sheet',
      mixedShelfLifeExplanation: 'Varies with storage temperature.',
      vialSize: '5 mg',
      commonDose: '250 mcg',
      doseCeiling: '1000 mcg',
      frequency: 'once daily',
      routes: ['SubQ', 'IM'],
      concentration: '5 mg/mL',
      storageTemperature: '2-8 C',
      syringeExample: '1 mL insulin syringe',
      reviewedOn: '2026-11-01',
      texts: {
        summary: { en: 'A stable gastric pentadecapeptide.', pt: 'Um pentadecapeptídeo gástrico estável.' },
        description: { en: 'Full description.', pt: 'Descrição completa.' },
        mechanism: { en: 'Angiogenesis support.', pt: 'Suporte à angiogênese.' },
      },
    };
    const { candidate, warnings } = mapOk(record);

    expect(candidate.slug).toBe('bpc-157');
    expect(candidate.name).toBe('BPC-157');
    expect(candidate.categorySlug).toBe('recovery-peptides');
    expect(candidate.formerSlugs).toEqual(['bpc157']);
    expect(candidate.synonyms).toEqual(['Body Protection Compound 157']);
    expect(candidate.chemicalFormula).toBe('C62H98N16O22');
    expect(candidate.molarMass).toBe('1419.5 g/mol');
    expect(candidate.casNumber).toBe('137525-51-0');
    expect(candidate.aminoAcidSequence).toBe('Gly-Glu-Pro-Pro-Pro-Gly-Lys-Pro-Ala-Asp-Asp-Ala-Gly-Leu-Val');
    expect(candidate.publicChemistryIdentifiers).toEqual({ pubChemCid: '9941959', inchiKey: 'HPMTOBXCHUMSBG-UHFFFAOYSA-N' });
    expect(candidate.moleculeStructure).toBe('CC(C)C...');
    expect(candidate.moleculeStructureFormat).toBe('smiles');
    expect(candidate.productClass).toBe('cytoprotective peptide');
    expect(candidate.guideCategorySlug).toBe('tissue-repair');
    expect(candidate.regulatoryStatus).toBe('research compound');
    expect(candidate.evidenceGrade).toBe('B');
    expect(candidate.safetyGrade).toBe('B');
    expect(candidate.difficulty).toBe('intermediate');
    expect(candidate.primaryRoute).toBe('SubQ');
    expect(candidate.halfLifeText).toBe('48 hours');
    expect(candidate.halfLifeHours).toBe(48);
    expect(candidate.shelfLifeSealedDays).toBeNull();
    expect(candidate.shelfLifeReconstitutedDays).toBe(28);
    expect(candidate.mixedShelfLifeMinDays).toBe(20);
    expect(candidate.mixedShelfLifeMaxDays).toBe(30);
    expect(candidate.mixedShelfLifeBasis).toBe('sheet');
    expect(candidate.vialSize).toBe('5 mg');
    expect(candidate.commonDose).toBe('250 mcg');
    expect(candidate.doseCeiling).toBe('1000 mcg');
    expect(candidate.frequency).toBe('once daily');
    expect(candidate.routes).toEqual(['SubQ', 'IM']);
    expect(candidate.reviewedOn).toBe('2026-11-01');
    expect(candidate.texts.mechanism).toEqual({ en: 'Angiogenesis support.', pt: 'Suporte à angiogênese.' });
    expect(candidate.lifecycle).toBe('published');
    /* "24 months" is one number but not a day unit: the days stay empty and
     * the report lists the field (AC-004.2, FR-004). */
    expect(warnings).toEqual([
      { field: 'shelfLifeSealedDays', reason: 'the sealed shelf life text holds no single number with a day unit' },
    ]);
    expect(JSON.stringify(warnings)).not.toContain('24 months');
  });

  it('sets the type from the source table, not from the record (AC-006.1)', () => {
    const record = baseRecord();
    expect(mapOk(record, 'product-catalog').candidate.type).toBe('peptide');
    expect(mapOk(record, 'supplement-table').candidate.type).toBe('supplement');
  });

  it('stamps provenance on every candidate (FR-007)', () => {
    const later = new ProductMapper({ now: () => new Date('2026-12-10T00:00:00.000Z') });
    const first = mapOk(baseRecord()).candidate;
    const second = later.map(baseRecord(), 'product-catalog');
    if (!second.ok) {
      throw new Error('expected ok');
    }
    expect(first.contentOrigin).toBe('x-synth');
    expect(first.importedAt).toEqual(new Date('2026-12-09T12:00:00.000Z'));
    expect(second.candidate.importedAt).toEqual(new Date('2026-12-10T00:00:00.000Z'));
  });

  it('keeps the reconstitution table and protocol tiers with the same rows (AC-004.1)', () => {
    const record = {
      ...baseRecord(),
      reconstitutionTable: [
        { vialMass: '5 mg', diluentVolume: '2 mL', concentration: '2.5 mg/mL' },
        { vialMass: '10 mg', diluentVolume: '5 mL', concentration: '2 mg/mL' },
      ],
      protocolTiers: [
        {
          name: 'Standard', dose: '250 mcg', frequency: 'once daily', duration: '6 weeks', route: 'SubQ', source: 'label', sourceType: 'manufacturer',
        },
      ],
      literatureReferences: [
        {
          authors: 'Doe J, Roe K', title: 'Healing study', outlet: 'Journal of Peptides', year: 2021, publicId: 'doi:10.0000/example',
        },
      ],
    };
    const { candidate } = mapOk(record);
    expect(candidate.reconstitutionTable).toEqual([
      { vialMass: '5 mg', diluentVolume: '2 mL', concentration: '2.5 mg/mL' },
      { vialMass: '10 mg', diluentVolume: '5 mL', concentration: '2 mg/mL' },
    ]);
    expect(candidate.protocolTiers).toEqual([
      {
        name: 'Standard', dose: '250 mcg', frequency: 'once daily', duration: '6 weeks', route: 'SubQ', source: 'label', sourceType: 'manufacturer',
      },
    ]);
    expect(candidate.literatureReferences).toEqual([
      {
        authors: 'Doe J, Roe K', title: 'Healing study', outlet: 'Journal of Peptides', year: 2021, publicId: 'doi:10.0000/example',
      },
    ]);
  });

  it('fills shelf life days from a clear number with a day unit and lists ranges (AC-004.2)', () => {
    const { candidate, warnings } = mapOk({
      ...baseRecord(),
      shelfLifeReconstituted: '28 days',
      halfLife: '4-6 hours',
    });
    expect(candidate.shelfLifeReconstitutedDays).toBe(28);
    expect(candidate.halfLifeHours).toBeNull();
    expect(warnings).toEqual([
      { field: 'halfLifeHours', reason: 'the half-life text holds no single number with an hour unit' },
    ]);
    expect(JSON.stringify(warnings)).not.toContain('4-6 hours');
  });

  it('lists an unparsed reconstituted shelf life without copying the source text', () => {
    const { candidate, warnings } = mapOk({
      ...baseRecord(),
      shelfLifeReconstituted: '~5 weeks refrigerated',
    });
    expect(candidate.shelfLifeReconstitutedDays).toBeNull();
    expect(warnings).toEqual([
      { field: 'shelfLifeReconstitutedDays', reason: 'the reconstituted shelf life text holds no single number with a day unit' },
    ]);
    expect(JSON.stringify(warnings)).not.toContain('~5 weeks refrigerated');
  });

  it('imports an unpublished product as a draft (AC-003.1)', () => {
    const { candidate, warnings } = mapOk({ ...baseRecord(), published: false });
    expect(candidate.lifecycle).toBe('draft');
    expect(warnings).toEqual([]);
  });

  it('imports a one-language product as a draft and lists the missing texts', () => {
    const record = {
      ...baseRecord(),
      texts: {
        summary: { en: 'English only summary.' },
        description: { en: 'English only description.' },
      },
    };
    const { candidate, warnings } = mapOk(record);
    expect(candidate.lifecycle).toBe('draft');
    expect(warnings).toEqual([
      { field: 'description.pt', reason: 'text missing in a language; the product is imported as a draft' },
      { field: 'summary.pt', reason: 'text missing in a language; the product is imported as a draft' },
    ]);
  });

  it('imports a product without any text as a draft with both summary names', () => {
    const record = baseRecord();
    delete record.texts;
    const { candidate, warnings } = mapOk(record, 'supplement-table');
    expect(candidate.lifecycle).toBe('draft');
    expect(warnings.map((warning) => warning.field)).toEqual(['summary.en', 'summary.pt']);
  });

  it('treats a text written as whitespace as missing', () => {
    const record = { ...baseRecord(), texts: { summary: { en: '   ', pt: 'Resumo.' } } };
    const { candidate, warnings } = mapOk(record);
    expect(candidate.lifecycle).toBe('draft');
    expect(warnings.map((warning) => warning.field)).toEqual(['summary.en']);
  });

  it('never carries a planted variant, raw cycle-cost text, memo, or source map (AC-005.1)', () => {
    const record = {
      ...baseRecord(),
      variants: [{
        code: 'VAR-SECRET-1', stock: 40, markup: 2.5, priceUsd: 1.0,
      }],
      costBands: [{ minVials: 10, unitPriceUsd: 3.0 }],
      rawCycleCost: 'RAW CYCLE COST TEXT 77',
      memo: 'INTERNAL MEMO TEXT 88',
      sourceMap: { table: 'Product Catalog', address: 'secret-address-99' },
      textHistory: ['HIDDEN HISTORY 11'],
      supplier: 'SUPPLIER NAME 22',
      organization: 'ORG NAME 33',
    };
    const { candidate } = mapOk(record);
    const serialized = JSON.stringify(candidate);
    ['VAR-SECRET-1', 'RAW CYCLE COST TEXT 77', 'INTERNAL MEMO TEXT 88', 'secret-address-99', 'HIDDEN HISTORY 11', 'SUPPLIER NAME 22', 'ORG NAME 33', 'costBands']
      .forEach((planted) => expect(serialized).not.toContain(planted));
    expect(candidate.synonyms).toEqual([]);
  });

  it('keeps a computable protocol level as a labeled estimate without any variant code (AC-005.1)', () => {
    const record = {
      ...baseRecord(),
      vialSize: '5 mg',
      referenceUnitPriceUsd: 12.5,
      secondReferenceUnitPriceUsd: 9.0,
      /* A planted variant price far below both reference prices must not leak. */
      variants: [{ code: 'VAR-CHEAP', priceUsd: 0.5 }],
      protocolTiers: [
        {
          name: 'Standard', dose: '250 mcg', frequency: 'twice daily', duration: '8 weeks', route: 'SubQ', source: null, sourceType: null,
        },
      ],
    };
    const { candidate } = mapOk(record);
    expect(candidate.cycleEstimates).toHaveLength(1);
    const row = firstEstimate(candidate);
    expect(row.level).toBe('Standard');
    expect(row.label).toBe('estimate');
    expect(row.notice).toBe('not-an-offer-or-member-dose');
    expect(row.dose).toBe('250 mcg');
    expect(row.frequency).toBe('twice daily');
    expect(row.daySpanDays).toEqual({ low: 56, high: 56 });
    expect(row.vialSize).toBe('5 mg');
    /* 250 mcg x 2/day x 56 days = 28 mg; 6 vials of 5 mg at 12.50. */
    expect(row.low).toEqual({
      amountMg: '28', vials: 6, unitPriceUsd: '12.50', totalUsd: '75.00', priceUsed: 'primary',
    });
    expect(row.high).toEqual(row.low);
    expect(JSON.stringify(candidate.cycleEstimates)).not.toContain('VAR-CHEAP');
  });

  it('uses the second reference price and says so from ten vials on (FR-005)', () => {
    const record = {
      ...baseRecord(),
      vialSize: '5 mg',
      referenceUnitPriceUsd: 12.5,
      secondReferenceUnitPriceUsd: 9.0,
      protocolTiers: [
        {
          name: 'High', dose: '500 mcg', frequency: 'twice daily', duration: '8 weeks', route: 'SubQ', source: null, sourceType: null,
        },
      ],
    };
    const { candidate } = mapOk(record);
    const row = firstEstimate(candidate);
    /* 500 mcg x 2/day x 56 days = 56 mg; 12 vials of 5 mg at the 9.00 bulk price. */
    expect(row.low.priceUsed).toBe('second');
    expect(row.low.unitPriceUsd).toBe('9.00');
    expect(row.low.totalUsd).toBe('108.00');
  });

  it('computes low and high ends from a dose and duration range', () => {
    const record = {
      ...baseRecord(),
      vialSize: '5 mg',
      referenceUnitPriceUsd: 12.5,
      protocolTiers: [
        {
          name: 'Range', dose: '250-500 mcg', frequency: 'once daily', duration: '8-12 weeks', route: 'SubQ', source: null, sourceType: null,
        },
      ],
    };
    const { candidate } = mapOk(record);
    const row = firstEstimate(candidate);
    expect(row.daySpanDays).toEqual({ low: 56, high: 84 });
    expect(row.low.amountMg).toBe('14');
    expect(row.low.vials).toBe(3);
    expect(row.low.totalUsd).toBe('37.50');
    expect(row.high.amountMg).toBe('42');
    expect(row.high.vials).toBe(9);
    expect(row.high.totalUsd).toBe('112.50');
  });

  it('omits a protocol level that cannot be computed', () => {
    const record = {
      ...baseRecord(),
      vialSize: '5 mg',
      referenceUnitPriceUsd: 12.5,
      protocolTiers: [
        {
          name: 'Opaque', dose: 'as directed', frequency: 'twice daily', duration: '8 weeks', route: 'SubQ', source: null, sourceType: null,
        },
        {
          name: 'Priced out', dose: '250 mcg', frequency: 'twice daily', duration: '8 weeks', route: 'SubQ', source: null, sourceType: null,
        },
      ],
    };
    const { candidate } = mapOk(record);
    /* Only the computable level survives; FR-005 stores levels that compute. */
    expect(candidate.cycleEstimates.map((row) => row.level)).toEqual(['Priced out']);
  });

  it('computes no estimate without a reference price', () => {
    const record = {
      ...baseRecord(),
      vialSize: '5 mg',
      protocolTiers: [
        {
          name: 'Standard', dose: '250 mcg', frequency: 'twice daily', duration: '8 weeks', route: 'SubQ', source: null, sourceType: null,
        },
      ],
    };
    const { candidate } = mapOk(record);
    expect(candidate.cycleEstimates).toEqual([]);
  });

  it('computes a day span in months and omits levels with no clear duration', () => {
    const tier = (name: string, duration: unknown) => ({
      name, dose: '250 mcg', frequency: 'once daily', duration, route: 'SubQ', source: null, sourceType: null,
    });
    const record = {
      ...baseRecord(),
      vialSize: '5 mg',
      referenceUnitPriceUsd: 12.5,
      protocolTiers: [
        tier('Monthly', '3 months'),
        tier('Missing', null),
        tier('Opaque', 'ongoing'),
      ],
    };
    const { candidate } = mapOk(record);
    expect(candidate.cycleEstimates.map((row) => row.level)).toEqual(['Monthly']);
    expect(candidate.cycleEstimates[0]?.daySpanDays).toEqual({ low: 90, high: 90 });
  });
});

describe('ProductMapper Zod validation (006/T-010, FR-004 to FR-007, FR-016)', () => {
  it('rejects a record without a name and names the field', () => {
    const record = baseRecord();
    delete record.name;
    expect(mapper.map(record, 'product-catalog')).toEqual({
      ok: false,
      field: 'name',
      reason: 'Invalid input: expected string, received undefined',
    });
  });

  it('rejects a record without its category and names the field', () => {
    const record = baseRecord();
    delete record.categorySlug;
    const result = mapper.map(record, 'product-catalog');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.field).toBe('categorySlug');
    }
  });

  it('rejects an invalid reconstitution row with its table position (T-010)', () => {
    const record = {
      ...baseRecord(),
      reconstitutionTable: [
        { vialMass: '5 mg', diluentVolume: '2 mL', concentration: '2.5 mg/mL' },
        { vialMass: '10 mg', diluentVolume: '5 mL' },
      ],
    };
    const result = mapper.map(record, 'product-catalog');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.field).toBe('reconstitutionTable.1.concentration');
    }
  });

  it('rejects a protocol tier with the wrong field shape (T-010)', () => {
    const record = {
      ...baseRecord(),
      protocolTiers: [{ name: 'Standard', dose: 250 }],
    };
    const result = mapper.map(record, 'product-catalog');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.field).toBe('protocolTiers.0.dose');
    }
  });

  it('rejects a reference with a non-integer year (T-010)', () => {
    const record = {
      ...baseRecord(),
      literatureReferences: [{ title: 'A study', year: '2020' }],
    };
    const result = mapper.map(record, 'product-catalog');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.field).toBe('literatureReferences.0.year');
    }
  });

  it('rejects an out-of-list grade', () => {
    const record = { ...baseRecord(), evidenceGrade: 'E' };
    const result = mapper.map(record, 'product-catalog');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.field).toBe('evidenceGrade');
    }
  });

  it('rejects a record that is not an object', () => {
    const result = mapper.map(['bpc-157'], 'product-catalog');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.field).toBe('record');
    }
  });
});
