import { describe, expect, it } from 'bun:test';
import FieldConsistency from './field-consistency';

describe('field consistency (003/FR-031, decision 0007)', () => {
  it('names agreement, conflict, gap, and distinct half-life facts', () => {
    expect(FieldConsistency.outcome('name', [])).toBe('gap');
    expect(FieldConsistency.outcome('name', [{ value: 'Vial' }, { value: 'Vial' }]))
      .toBe('agreement');
    expect(FieldConsistency.outcome('name', [{ value: 'Vial' }, { value: 'Other' }]))
      .toBe('conflict');
    expect(FieldConsistency.outcome('halfLife', [{ value: '4.5D' }, { value: '9D' }]))
      .toBe('conflict');
    expect(FieldConsistency.outcome('halfLife', [{
      value: '48–60HR (plasma); ~184D (adipose)',
    }])).toBe('distinct');
    expect(FieldConsistency.outcome('halfLife', [{
      value: '~1–3HR (estimated; no human PK)',
    }])).toBe('agreement');
    expect(FieldConsistency.outcome('halfLife', [{
      value: '~9HR oral; ~24HR injectable (longer tail)',
    }])).toBe('agreement');
    expect(FieldConsistency.outcome('halfLife', [{
      value: '~6D plasma; ~400D hepatic storage',
    }])).toBe('agreement');
    expect(FieldConsistency.outcome('halfLife', [{
      value: 'Zinc days; Mg ~42D; PLP ~25D (tissue)',
    }])).toBe('agreement');
    expect(FieldConsistency.factKind('halfLife', '~6D plasma; ~400D hepatic storage'))
      .toBe('plasma-half-life');
    expect(FieldConsistency.factKind('halfLife', '~1–3HR (estimated; no human PK)'))
      .toBe('half-life');
    expect(FieldConsistency.outcome('halfLife', [
      { value: '48HR (plasma)' },
      { value: '184D (adipose)' },
    ])).toBe('distinct');
    expect(FieldConsistency.outcome('halfLife', [
      { value: '48HR (plasma)' },
      { value: '50HR (plasma)' },
    ])).toBe('conflict');
    expect(FieldConsistency.factKind('halfLife', '48–60HR (plasma); ~184D (adipose)'))
      .toBe('combined-half-life');
    expect(FieldConsistency.factKind('halfLife', '48HR (plasma)')).toBe('plasma-half-life');
    expect(FieldConsistency.factKind('name', 'Vial')).toBe('name');
    expect(FieldConsistency.outcome('halfLife', [
      { value: '4.5D', factKind: 'plasma-half-life' },
      { value: '5D', factKind: 'plasma-half-life' },
    ])).toBe('conflict');
    expect(FieldConsistency.outcome('halfLife', [
      { value: '48HR (plasma)', factKind: 'working' },
      { value: '184D (adipose)', factKind: 'working' },
    ])).toBe('distinct');
    expect(FieldConsistency.opaqueSourceKey('imported-snapshot')).toBe(true);
    expect(FieldConsistency.opaqueSourceKey('pubchem-cid')).toBe(true);
    expect(FieldConsistency.opaqueSourceKey('example.com')).toBe(false);
    expect(FieldConsistency.opaqueSourceKey('https://example.com')).toBe(false);
    expect(FieldConsistency.opaqueSourceKey('localhost')).toBe(false);
    expect(FieldConsistency.outcome('name', [
      { value: 'Vial', factKind: 'working' },
      { value: 'Other', factKind: 'name' },
    ])).toBe('conflict');
    expect(FieldConsistency.citationsComplete({
      class: 'pubchem', citationCid: '5994',
    })).toBe(true);
    expect(FieldConsistency.citationsComplete({ class: 'pubchem' })).toBe(false);
    expect(FieldConsistency.citationsComplete({
      class: 'publication',
      citationTitle: 'Half-life study',
      citationJournal: 'Journal',
      citationYear: 2020,
      citationPublicId: 'pmid-1',
    })).toBe(true);
    expect(FieldConsistency.citationsComplete({
      class: 'publication', citationTitle: 'Half-life study',
    })).toBe(false);
    expect(FieldConsistency.importedField('description.pt')).toBe(true);
    expect(FieldConsistency.importedField('unknownFact')).toBe(false);
    expect(FieldConsistency.sourceClass('pubchem')).toBe(true);
    expect(FieldConsistency.sourceClass('vendor')).toBe(false);
    expect(FieldConsistency.optionalField('halfLife')).toBe(true);
    expect(FieldConsistency.optionalField('name')).toBe(false);
    expect(FieldConsistency.citationsAllowed({
      class: 'catalog', citationTitle: 'https://example.test',
    })).toBe(false);
    expect(FieldConsistency.citationsComplete({
      class: 'catalog', citationTitle: 'https://example.test',
    })).toBe(false);
    expect(FieldConsistency.citationsAllowed({
      class: 'pubchem', citationCid: '5994',
    })).toBe(true);
    expect(FieldConsistency.citationsAllowed({
      class: 'pubchem', citationCid: '5994', citationTitle: 'Paper',
    })).toBe(false);
    expect(FieldConsistency.citationsAllowed({
      class: 'publication',
      citationTitle: 'Half-life study',
      citationJournal: 'Journal',
      citationYear: 2020,
      citationPublicId: 'pmid-1',
    })).toBe(true);
    expect(FieldConsistency.workingText('  Resumo.  ')).toBe('Resumo.');
    expect(FieldConsistency.importedTextFits('summary.pt', '  Resumo.  ')).toBe(true);
    expect(FieldConsistency.importedTextFits('summary.pt', ` ${'a'.repeat(20_001)} `)).toBe(false);
    expect(FieldConsistency.importedTextFits('name', 'Nome')).toBe(true);
    expect(FieldConsistency.distinctWorkingValue('halfLife', [{
      value: '48–60HR (plasma); ~184D (adipose)',
    }])).toBe('48–60HR (plasma); ~184D (adipose)');
    expect(FieldConsistency.distinctWorkingValue('halfLife', [
      { value: '48HR (plasma)' },
      { value: '184D (adipose)' },
    ])).toBe('48HR (plasma); 184D (adipose)');
    expect(FieldConsistency.distinctWorkingValue('halfLife', [{ value: '4.5D' }])).toBe(null);
    expect(FieldConsistency.distinctWorkingValue('name', [{ value: 'Vial' }])).toBe(null);
    expect(FieldConsistency.distinctWorkingValue('halfLife', [
      { value: '   ', factKind: 'plasma-half-life' },
      { value: '', factKind: 'tissue-duration' },
    ])).toBe(null);
  });
});
