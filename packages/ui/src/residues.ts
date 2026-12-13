/** Amino-acid side-chain classes used to colour a published sequence (009/FR-009). */
export type ResidueClass = 'hydrophobic' | 'polar' | 'positive' | 'negative' | 'special' | 'other';

const residueClasses: Record<string, ResidueClass> = {
  ala: 'hydrophobic',
  val: 'hydrophobic',
  leu: 'hydrophobic',
  ile: 'hydrophobic',
  met: 'hydrophobic',
  phe: 'hydrophobic',
  trp: 'hydrophobic',
  pro: 'special',
  gly: 'special',
  cys: 'special',
  ser: 'polar',
  thr: 'polar',
  asn: 'polar',
  gln: 'polar',
  tyr: 'polar',
  his: 'positive',
  lys: 'positive',
  arg: 'positive',
  asp: 'negative',
  glu: 'negative',
};

const oneLetter: Record<string, string> = {
  a: 'ala',
  v: 'val',
  l: 'leu',
  i: 'ile',
  m: 'met',
  f: 'phe',
  w: 'trp',
  p: 'pro',
  g: 'gly',
  c: 'cys',
  s: 'ser',
  t: 'thr',
  n: 'asn',
  q: 'gln',
  y: 'tyr',
  h: 'his',
  k: 'lys',
  r: 'arg',
  d: 'asp',
  e: 'glu',
};

const residueNames: Record<string, string> = {
  ala: 'Alanina',
  val: 'Valina',
  leu: 'Leucina',
  ile: 'Isoleucina',
  met: 'Metionina',
  phe: 'Fenilalanina',
  trp: 'Triptofano',
  pro: 'Prolina',
  gly: 'Glicina',
  cys: 'Cisteína',
  ser: 'Serina',
  thr: 'Treonina',
  asn: 'Asparagina',
  gln: 'Glutamina',
  tyr: 'Tirosina',
  his: 'Histidina',
  lys: 'Lisina',
  arg: 'Arginina',
  asp: 'Ácido aspártico',
  glu: 'Ácido glutâmico',
};

export const residueLegend: Record<ResidueClass, { label: string; color: string }> = {
  hydrophobic: { label: 'Hidrofóbico', color: '#38bdf8' },
  polar: { label: 'Polar', color: '#34d399' },
  positive: { label: 'Carga positiva', color: '#818cf8' },
  negative: { label: 'Carga negativa', color: '#f87171' },
  special: { label: 'Estrutural', color: '#f59e0b' },
  other: { label: 'Outro ou modificado', color: '#94a3b8' },
};

/** Reads one residue token (`Trp`, `W`, `D-Ala`, `Ac-Ser`) into its class and Portuguese name. */
export function residueInfo(token: string): { code: string; name: string; kind: ResidueClass } {
  const clean = token.replace(/^(?:d-|l-|ac-|nh2|pglu)/iu, '').replace(/[^a-z]/giu, '').toLowerCase();
  const code = clean.length === 1 ? oneLetter[clean] : clean.slice(0, 3);
  const kind = code ? residueClasses[code] : undefined;
  return kind
    ? { code: token, name: (code && residueNames[code]) || token, kind }
    : { code: token, name: token, kind: 'other' };
}

const oneLetterRun = /^[ACDEFGHIKLMNPQRSTVWY]+$/u;

const namedThree = new Set(Object.keys(residueClasses).map((code) => code.toUpperCase()));

/** A one-letter run opens into letters. A named three-letter code stays one residue. */
function openToken(token: string): string[] {
  const run = oneLetterRun.test(token) && token.length > 1 && !namedThree.has(token);
  return run ? [...token] : [token];
}

/** Splits a published sequence (`Trp-Ala-Gly`, `WAG`, `YNWNSFGLRF-NH2`) into residue tokens. */
export function sequenceTokens(sequence: string): string[] {
  const text = sequence.trim();
  if (!text) return [];
  const parts = /[-\s]/u.test(text) ? text.split(/[-\s]+/u).filter(Boolean) : [text];
  return parts.flatMap(openToken);
}
