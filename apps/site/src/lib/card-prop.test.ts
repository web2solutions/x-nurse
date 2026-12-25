import { describe, expect, it } from 'bun:test';
import type { Product } from './catalog';
import { cardProp } from './card-prop';

const item = (type: string, halfLife: string | null, frequency: string | null = null) => ({
  type,
  slug: 'item',
  name: 'Item',
  facts: { halfLife },
  profile: { doseFrequency: frequency },
}) as unknown as Product;

describe('the drawing of a card (005/FR-029)', () => {
  it('fills the vial and the ring by the published half-life, and draws none without one', () => {
    expect(cardProp(item('steroid', '9HR'))?.kind).toBe('ampoule');
    expect(cardProp(item('SARM', '24HR'))).toMatchObject({ kind: 'dial', hour: null });
    expect(cardProp(item('steroid', 'Unknown'))).toBeNull();
    expect(cardProp(item('SARM', null))).toBeNull();
  });

  it('puts one capsule in the jar for each time of the day', () => {
    expect(cardProp(item('supplement', null, 'twice-daily'))).toMatchObject({ kind: 'jar', pills: 2 });
    expect(cardProp(item('supplement', null))).toBeNull();
  });

  it('lights the place of the collateral a record ties to it, and none without a record', () => {
    const heart = {
      slug: 'coracao',
      name: 'Coração',
      system: 'cardiovascular' as const,
      women: null,
      men: {
        x: 0.05, y: 0.85, z: 0.25, concepts: ['FMA13884'],
      },
    };
    const domain = {
      contexts: [{ productSlug: 'item', collateral: 'Pressão' }],
      compounds: [],
      evidence: [],
      paths: [],
      effects: [],
      classes: [],
      places: [heart],
      collaterals: [{
        slug: 'pressao', name: 'Pressão', label: 'Pressão alta', summary: 'x', care: null, place: 'coracao',
      }],
    };
    expect(cardProp(item('supply', null), domain)).toMatchObject({ kind: 'signals', places: [heart], lit: 0 });
    expect(cardProp(item('supply', null), { ...domain, contexts: [] })).toBeNull();
    expect(cardProp(item('supply', null))).toBeNull();
  });

  it('leaves the types without an object alone', () => {
    expect(cardProp(item('peptide', '9HR'))).toBeNull();
    expect(cardProp(item('blend', null))).toBeNull();
  });
});
