import { describe, expect, it } from 'vitest';
import { beadsOf } from './residue-class';

describe('H2: sequence beads', () => {
  it('reads three- and one-letter notation, terminal marks and unknown codes', () => {
    expect(beadsOf('H-Trp-ala-Asp-Lys-NH2')).toEqual([
      { code: 'Trp', kind: 'aromatico' }, { code: 'Ala', kind: 'apolar' },
      { code: 'Asp', kind: 'acido' }, { code: 'Lys', kind: 'basico' },
    ]);
    expect(beadsOf('GHK').map((b) => b.kind)).toEqual(['apolar', 'basico', 'basico']);
    expect(beadsOf('Aib-Ser')).toEqual([{ code: 'Aib', kind: 'outro' }, { code: 'Ser', kind: 'polar' }]);
    expect(beadsOf('GX')[1]).toEqual({ code: 'X', kind: 'outro' });
    expect(beadsOf('G-A-V', 2)).toHaveLength(2);
    expect(beadsOf(null)).toEqual([]);
  });
});
