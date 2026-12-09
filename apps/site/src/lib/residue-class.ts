/** Residue classes for the home sequence beads (H2); unknown codes are "outro". */
export type ResidueClass = 'apolar' | 'polar' | 'acido' | 'basico' | 'aromatico' | 'outro';

const classes: Record<string, ResidueClass> = {
  Gly: 'apolar',
  Ala: 'apolar',
  Val: 'apolar',
  Leu: 'apolar',
  Ile: 'apolar',
  Pro: 'apolar',
  Met: 'apolar',
  Ser: 'polar',
  Thr: 'polar',
  Cys: 'polar',
  Asn: 'polar',
  Gln: 'polar',
  Asp: 'acido',
  Glu: 'acido',
  Lys: 'basico',
  Arg: 'basico',
  His: 'basico',
  Phe: 'aromatico',
  Tyr: 'aromatico',
  Trp: 'aromatico',
};

const oneLetter: Record<string, string> = {
  G: 'Gly',
  A: 'Ala',
  V: 'Val',
  L: 'Leu',
  I: 'Ile',
  P: 'Pro',
  M: 'Met',
  S: 'Ser',
  T: 'Thr',
  C: 'Cys',
  N: 'Asn',
  Q: 'Gln',
  D: 'Asp',
  E: 'Glu',
  K: 'Lys',
  R: 'Arg',
  H: 'His',
  F: 'Phe',
  Y: 'Tyr',
  W: 'Trp',
};

export const residueClassLabels: Record<ResidueClass, string> = {
  apolar: 'Apolar', polar: 'Polar', acido: 'Ácido', basico: 'Básico', aromatico: 'Aromático', outro: 'Outro',
};

export type Bead = { code: string; kind: ResidueClass };

/** Beads from a sequence in three-letter ("Trp-Ala-Gly") or one-letter ("GHK") notation. */
export function beadsOf(sequence: string | null | undefined, max = 40): Bead[] {
  const clean = (sequence ?? '').replace(/^H-|-(NH2|OH)$/gu, '').trim();
  if (!clean) return [];
  const parts = clean.split(/[-\s]+/u).filter(Boolean);
  const codes = parts.length === 1 && /^[A-Z]+$/u.test(parts[0] ?? '')
    ? Array.from(parts[0] ?? '').map((letter) => oneLetter[letter] ?? letter)
    : parts;
  return codes.slice(0, max).map((code) => {
    const key = code.charAt(0).toUpperCase() + code.slice(1, 3).toLowerCase();
    return { code: classes[key] ? key : code, kind: classes[key] ?? 'outro' };
  });
}
