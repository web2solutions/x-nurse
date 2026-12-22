import { describe, expect, it } from 'bun:test';
import {
  readableChain, residueInfo, residueLegend, sequenceTokens,
} from './residues';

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

  it('keeps a D, gamma or modified residue whole and drops the free amino end', () => {
    expect(sequenceTokens('H-Tyr-D-Ala-Asp')).toEqual(['Tyr', 'D-Ala', 'Asp']);
    expect(sequenceTokens('H-D-Arg-Dmt-Lys-Phe-NH2')).toEqual([
      'D-Arg', 'Dmt', 'Lys', 'Phe', 'NH2',
    ]);
    expect(readableChain('H-D-Arg-Dmt-Lys-Phe-NH2')).toEqual(['D-Arg', 'Dmt', 'Lys', 'Phe']);
    expect(sequenceTokens('Aib-His-D-2-Nal-D-Phe-Lys-NH2')).toEqual(['Aib', 'His', 'D-2-Nal', 'D-Phe', 'Lys', 'NH2']);
    expect(sequenceTokens('His-D-2-Me-Trp-Ala')).toEqual(['His', 'D-2-Me-Trp', 'Ala']);
    expect(sequenceTokens('γ-Glu-Cys-Gly')).toEqual(['γ-Glu', 'Cys', 'Gly']);
    expect(sequenceTokens('H-K-D')).toEqual(['H', 'K', 'D']);
    expect(residueInfo('D-2-Me-Trp')).toMatchObject({ name: 'Triptofano' });
    expect(residueInfo('D-2-Nal')).toMatchObject({ kind: 'other' });
    expect(residueInfo('cyclo[Asp')).toMatchObject({ name: 'Ácido aspártico' });
  });

  it('reads one chain and refuses a text that leaves a doubt (005/FR-028)', () => {
    expect(readableChain('Gly-His-Lys (+ Cu²⁺)')).toEqual(['Gly', 'His', 'Lys']);
    expect(readableChain('Lys-Glu (KE)')).toEqual(['Lys', 'Glu']);
    expect(readableChain('Ac-Nle-cyclo[Asp-His-D-Phe-Arg-Trp-Lys]-NH2')).toHaveLength(7);
    expect(readableChain('YNWNSFGLRF-NH2')).toHaveLength(10);
    expect(readableChain('BPC-157: Gly-Glu; TB-500: Ac-LKKTETQ')).toBeNull();
    expect(readableChain('HAEGT (with Aib at position 8)')).toBeNull();
    expect(readableChain('YX1EGTF')).toBeNull();
    expect(readableChain('CKGGRAKDC-GG-D(KLAKLAK)2')).toBeNull();
    expect(readableChain('D-retro-inverso LTLRK')).toBeNull();
    expect(readableChain('cyclo')).toBeNull();
    expect(readableChain(' ')).toBeNull();
    expect(readableChain(null)).toBeNull();
  });
});
