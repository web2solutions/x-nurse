import { describe, expect, it } from 'bun:test';
import { reservedGuideSlugs } from '@x-nurse/contracts';
import type { Product } from './catalog';
import {
  domainGuides, drawnChains, guideChains, openDomains, residueShares,
  structureFits,
} from './domain-guides';

const peptide = (slug: string, sequence: string | null, change: object = {}) => ({
  id: slug,
  slug,
  name: slug.toUpperCase(),
  type: 'peptide',
  facts: { evidenceGrade: null, halfLife: null },
  index: {
    sequence, hasStructure: false, mechanism: null, molarMass: null,
  },
  ...change,
}) as unknown as Product;

describe('domain guides (005/FR-028)', () => {
  it('shows only published domains and opens the list until a guide is ready', () => {
    const open = openDomains([
      {
        kind: 'food', href: '/alimentos', label: 'Alimentos', count: 2, unit: 'alimentos',
      },
      {
        kind: 'peptide', href: '/peptideos', label: 'Peptídeos', count: 1, unit: 'ficha',
      },
    ]);
    expect(open.map(({ kind }) => kind)).toEqual(['peptide', 'food']);
    expect(open[0]).toMatchObject({ href: '/guia/peptideos', list: '/peptideos', count: 1 });
    expect(openDomains([])).toEqual([]);
    Object.values(domainGuides).filter(({ ready }) => !ready).forEach((guide) => {
      const [domain] = openDomains([{
        kind: guide.kind, href: '/lista', label: 'x', count: 1, unit: 'x',
      }]);
      expect(domain?.href).toBe('/lista');
    });
  });

  it('gives each domain its own address and color', () => {
    const all = Object.values(domainGuides);
    expect(new Set(all.map(({ slug }) => slug)).size).toBe(9);
    expect(new Set(all.map(({ color }) => color)).size).toBe(9);
  });

  it('keeps every domain address out of reach of a guide article (AC-028.5)', () => {
    const reserved: readonly string[] = reservedGuideSlugs;
    Object.values(domainGuides).forEach(({ slug }) => expect(reserved).toContain(slug));
  });

  it('draws the readable chains from the shortest to the longest', () => {
    const chains = drawnChains([
      peptide('long', 'Gly-His-Lys-Ala'), peptide('b', 'Gly-His'), peptide('a', 'Gly-His'),
      peptide('blend', 'A: Gly-His; B: Lys-Ala'), peptide('none', null),
      peptide('other', 'Gly-His', { type: 'steroid' }),
    ]);
    expect(chains.map(({ slug }) => slug)).toEqual(['a', 'b', 'long']);
    expect(chains[0]).toMatchObject({ href: '/peptideos/a', tokens: ['Gly', 'His'] });
  });

  it('opens with the most complete sheets, and with short chains when there are no others', () => {
    const full = peptide('full', 'GHKGHK', { facts: { evidenceGrade: 'A', halfLife: '2 h' } });
    expect(guideChains([peptide('bare', 'GHKGHK'), full, peptide('tiny', 'GH')]).map(({ slug }) => slug))
      .toEqual(['full', 'bare']);
    expect(guideChains([full, peptide('bare', 'GHKGHK')], 1)).toHaveLength(1);
    expect(guideChains([peptide('tiny', 'GH')]).map(({ slug }) => slug)).toEqual(['tiny']);
  });

  it('measures each color over the chains it draws, without the unknown residues', () => {
    const shares = residueShares(drawnChains([peptide('a', 'Gly-Pro-Lys-Ala'), peptide('b', 'Gly-Xyz')]));
    expect(shares.reduce((sum, { share }) => sum + share, 0)).toBeCloseTo(1);
    expect(shares.find(({ names }) => names.includes('Glicina'))).toMatchObject({
      names: ['Glicina', 'Prolina'], share: 3 / 5,
    });
    expect(residueShares([])).toEqual([]);
  });

  it('refuses a structure lighter than its sequence', () => {
    const item = (sequence: string | null, molarMass: number | null, hasStructure = true) => (
      structureFits(peptide('x', null, {
        index: {
          sequence, molarMass, hasStructure, mechanism: null,
        },
      })));
    expect(item('GHKGHKGH', 108.14)).toBe(false);
    expect(item('GHK', 340.4)).toBe(true);
    expect(item('GHK', null)).toBe(true);
    expect(item(null, 108.14)).toBe(true);
    expect(item('GHK', 340.4, false)).toBe(false);
  });
});
