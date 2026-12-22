import { describe, expect, it } from 'bun:test';
import PeptideMassFloor from './peptide-mass-floor';

describe('peptide mass floor (013/FR-001)', () => {
  it('counts a one-letter chain and a capped three-letter chain', () => {
    expect(PeptideMassFloor.residueCount(
      'TLCGAELVDALQFVCGDRGFYFNKPTGYGSSSRRAPQTGIVDECCFRSCDLRRLEMYCAPLKPAKSA',
    )).toBe(67);
    expect(PeptideMassFloor.residueCount('Ac-Met-Glu-His-Phe-Pro-Gly-Pro-AdGly-NH2')).toBe(8);
    expect(PeptideMassFloor.floor('Ac-Met-Glu-His-Phe-Pro-Gly-Pro-AdGly-NH2')).toBe(456);
  });

  it('counts a D-residue as one residue and leaves a blend uncounted', () => {
    expect(PeptideMassFloor.residueCount('Tyr-D-Ala-Phe-Gly-Tyr-Pro-Ser-NH2')).toBe(7);
    expect(PeptideMassFloor.residueCount(
      'BPC-157: Gly-Glu-Pro; TB-500: Ac-LKKTETQ',
    )).toBeNull();
  });

  it('counts a terminal H before a modified first residue (XNU-262)', () => {
    expect(PeptideMassFloor.residueCount('H-D-Arg-Dmt-Lys-Phe-NH2')).toBe(4);
    expect(PeptideMassFloor.floor('H-D-Arg-Dmt-Lys-Phe-NH2')).toBe(228);
    expect(PeptideMassFloor.residueCount('H-Trp-Ala-Gly-NH2')).toBe(3);
    expect(PeptideMassFloor.residueCount('GHK')).toBe(3);
    expect(PeptideMassFloor.residueCount('H-K-D')).toBe(3);
    expect(PeptideMassFloor.residueCount('HKD')).toBe(3);
    expect(PeptideMassFloor.residueCount('H-KD')).toBe(3);
    expect(PeptideMassFloor.floor('H-K-D')).toBe(171);
    expect(PeptideMassFloor.floor('H-KD')).toBe(171);
    expect(PeptideMassFloor.refusal('H-D-Arg-Dmt-Lys-Phe-NH2', 228)).toBeNull();
    expect(PeptideMassFloor.refusal('H-D-Arg-Dmt-Lys-Phe-NH2', 227)).toBe(
      'mass 227 is below the floor 228',
    );
  });

  it('leaves an unreadable sequence uncounted (XNU-262)', () => {
    expect(PeptideMassFloor.residueCount('sequence unavailable')).toBeNull();
    expect(PeptideMassFloor.residueCount('ACDXEF')).toBeNull();
    expect(PeptideMassFloor.floor('sequence unavailable')).toBeNull();
  });

  it('refuses a mass below the floor and accepts the floor itself (AC-001.2)', () => {
    const sequence = 'A'.repeat(67);
    expect(PeptideMassFloor.refusal(sequence, 2140.43)).toBe(
      'mass 2140.43 is below the floor 3819',
    );
    expect(PeptideMassFloor.refusal(sequence, 67 * 57)).toBeNull();
    expect(PeptideMassFloor.refusal(sequence, null)).toBeNull();
    expect(PeptideMassFloor.refusal(null, 100)).toBeNull();
  });
});
