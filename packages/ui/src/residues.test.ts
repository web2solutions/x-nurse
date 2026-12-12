import { describe, expect, it } from 'bun:test';
import { residueInfo, residueLegend, sequenceTokens } from './residues';

describe('residues (009/FR-009)', () => {
  it('classifies three-letter, one-letter and modified residues', () => {
    expect(residueInfo('Trp')).toEqual({ code: 'Trp', name: 'Triptofano', kind: 'hydrophobic' });
    expect(residueInfo('K')).toMatchObject({ name: 'Lisina', kind: 'positive' });
    expect(residueInfo('D-Ala')).toMatchObject({ kind: 'hydrophobic' });
    expect(residueInfo('Glu')).toMatchObject({ kind: 'negative' });
    expect(residueInfo('Ser')).toMatchObject({ kind: 'polar' });
    expect(residueInfo('Gly')).toMatchObject({ kind: 'special' });
    expect(residueInfo('(+ Cu²⁺)')).toMatchObject({ kind: 'other' });
    expect(residueInfo('NH2')).toMatchObject({ kind: 'other' });
    expect(residueLegend.other.label).toBe('Outro ou modificado');
  });

  it('splits hyphenated, spaced and one-letter sequences', () => {
    expect(sequenceTokens('Trp-Ala-Gly')).toEqual(['Trp', 'Ala', 'Gly']);
    expect(sequenceTokens('WAG')).toEqual(['W', 'A', 'G']);
    expect(sequenceTokens('Ac-LKKTETQ')).toEqual(['Ac', 'LKKTETQ']);
    expect(sequenceTokens('cyclo')).toEqual(['cyclo']);
    expect(sequenceTokens(' ')).toEqual([]);
  });
});
