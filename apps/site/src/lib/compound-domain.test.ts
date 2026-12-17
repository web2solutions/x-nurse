import { describe, expect, it } from 'bun:test';
import { compoundFamily, domainColor, dossierOrder } from './compound-domain';

describe('compound domain', () => {
  it('reads the family from the recorded class', () => {
    expect(compoundFamily('steroid', '17α-alkylated oral DHT-derivative')).toBe('oral');
    expect(compoundFamily('steroid', 'Injectable 19-Nor AAS')).toBe('nor');
    expect(compoundFamily('steroid', 'Injectable AAS (Base)')).toBe('injectable');
    expect(compoundFamily('steroid', 'Prohormone (DHT Precursor)')).toBe('prohormone');
    expect(compoundFamily('steroid', 'Oral DHT Derivative (Ancillary)')).toBe('oral');
    expect(compoundFamily('supply', 'Aromatase inhibitor')).toBe('support');
    expect(compoundFamily('SARM', 'SARM')).toBe('sarm');
    expect(compoundFamily('supply', 'Adaptogen')).toBe('supply');
    expect(compoundFamily('steroid', null)).toBe('steroid');
  });

  it('puts the class first and keeps every widget in the family order', () => {
    const oral = dossierOrder('oral');
    expect(oral[0]).toBe('class');
    expect(oral).toContain('rates');
    expect(dossierOrder('support')[1]).toBe('flags');
    expect(dossierOrder('sarm').indexOf('trials')).toBeLessThan(dossierOrder('sarm').indexOf('flags'));
  });

  it('uses the domain accent of the public guides', () => {
    expect(domainColor('steroid')).toBe('#ffb454');
    expect(domainColor('SARM')).toBe('#a78bfa');
    expect(domainColor('supply')).toBe('#2dd4bf');
    expect(domainColor('peptide')).toBe('#38bdf8');
    expect(domainColor('blend')).toBeNull();
  });
});
