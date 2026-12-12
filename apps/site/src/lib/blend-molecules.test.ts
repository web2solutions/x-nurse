import { describe, expect, it } from 'bun:test';
import { moleculeTabs } from './blend-molecules';

const components = [
  { slug: 'cjc-1295', name: 'CJC-1295' },
  { slug: 'ipamorelin', name: 'Ipamorelin' },
  { slug: 'missing', name: 'Sem ficha' },
];

describe('moleculeTabs', () => {
  it('builds one tab per component from the published sheet', () => {
    const tabs = moleculeTabs(components, [
      {
        slug: 'cjc-1295',
        name: 'CJC-1295',
        scalars: {
          moleculeStructure: 'ATOM',
          aminoAcidSequence: 'Tyr-Ala',
          moleculeSource: 'calculated geometry',
        },
      },
      {
        slug: 'ipamorelin',
        name: 'Ipamorelin',
        scalars: { aminoAcidSequence: 'Aib-His' },
      },
      null,
    ]);
    expect(tabs).toEqual([
      {
        slug: 'cjc-1295',
        name: 'CJC-1295',
        structure: 'ATOM',
        sequence: 'Tyr-Ala',
        origin: 'calculated geometry',
        calculated: true,
      },
      {
        slug: 'ipamorelin',
        name: 'Ipamorelin',
        structure: '',
        sequence: 'Aib-His',
        origin: '',
        calculated: false,
      },
      {
        slug: 'missing',
        name: 'Sem ficha',
        structure: '',
        sequence: '',
        origin: '',
        calculated: false,
      },
    ]);
  });

  it('does not open tabs for a single compound', () => {
    expect(moleculeTabs([components[0]!], [])).toEqual([]);
  });
});
