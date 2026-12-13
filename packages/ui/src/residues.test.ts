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
    expect(sequenceTokens('Ala-His-Lys')).toEqual(['Ala', 'His', 'Lys']);
    expect(sequenceTokens('WAG')).toEqual(['W', 'A', 'G']);
    expect(sequenceTokens('FPTIPLSRLF')).toEqual([...('FPTIPLSRLF')]);
    expect(sequenceTokens('Ac-LKKTETQ')).toEqual(['Ac', 'L', 'K', 'K', 'T', 'E', 'T', 'Q']);
    expect(sequenceTokens('YNWNSFGLRF-NH2')).toEqual([...('YNWNSFGLRF'), 'NH2']);
    expect(sequenceTokens('pGlu-EQLERALNSS')).toEqual(['pGlu', ...('EQLERALNSS')]);
    expect(sequenceTokens('Ac-Met-Glu-NH2')).toEqual(['Ac', 'Met', 'Glu', 'NH2']);
    expect(sequenceTokens('GLY')).toEqual(['GLY']);
    expect(sequenceTokens('GG')).toEqual(['G', 'G']);
    expect(sequenceTokens('D')).toEqual(['D']);
    expect(sequenceTokens('D(KLAKLAK)2')).toEqual(['D(KLAKLAK)2']);
    expect(sequenceTokens('cyclo')).toEqual(['cyclo']);
    expect(sequenceTokens(' ')).toEqual([]);
  });
});
