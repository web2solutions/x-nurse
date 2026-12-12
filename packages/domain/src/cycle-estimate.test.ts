import { describe, expect, it } from 'bun:test';

import CycleEstimate from './cycle-estimate';

const fixture = {
  doseText: '500 mcg',
  frequencyText: 'daily',
  durationText: '28 days',
  vialText: '10 mg',
  priceUsd: 50,
};

describe('CycleEstimate (001/FR-050, XNU-114)', () => {
  it('turns 500 mcg daily for 28 days in a 10 mg vial at 50 USD into 14 mg, 2 vials, 100 USD', () => {
    expect(CycleEstimate.estimate(fixture)).toEqual({
      status: 'estimated',
      value: {
        label: 'estimate',
        notice: 'not-an-offer-or-member-dose',
        low: {
          amountMg: '14', vials: 2, costUsd: '100.00', priceUsed: 'primary',
        },
        high: {
          amountMg: '14', vials: 2, costUsd: '100.00', priceUsed: 'primary',
        },
      },
    });
  });

  it('omits a missing duration, dose, frequency, vial, or price and does not invent one', () => {
    expect(CycleEstimate.estimate({ ...fixture, durationText: null })).toMatchObject({
      status: 'omitted', reason: 'missing-duration',
    });
    expect(CycleEstimate.estimate({ ...fixture, doseText: '10%' })).toMatchObject({
      status: 'omitted', reason: 'percent-dose',
    });
    expect(CycleEstimate.estimate({ ...fixture, frequencyText: 'when needed' })).toMatchObject({
      status: 'omitted', reason: 'unparsed-frequency',
    });
    expect(CycleEstimate.estimate({ ...fixture, vialText: null })).toMatchObject({
      status: 'omitted', reason: 'missing-vial',
    });
    expect(CycleEstimate.estimate({ ...fixture, priceUsd: null })).toMatchObject({
      status: 'omitted', reason: 'missing-price',
    });
  });

  it('keeps a week at 7 days, a month at 30, and a range as a range', () => {
    const weeks = CycleEstimate.estimate({ ...fixture, durationText: '4 weeks' });
    expect(weeks).toMatchObject({ status: 'estimated', value: { low: { amountMg: '14', vials: 2 } } });
    const months = CycleEstimate.estimate({ ...fixture, durationText: '1 month', doseText: '1000 mcg' });
    expect(months).toMatchObject({ status: 'estimated', value: { low: { amountMg: '30', vials: 3 } } });
    const range = CycleEstimate.estimate({ ...fixture, doseText: '250-500 mcg' });
    expect(range).toMatchObject({
      status: 'estimated',
      value: { low: { amountMg: '7', vials: 1 }, high: { amountMg: '14', vials: 2 } },
    });
  });

  it('uses reconstitution only inside 8 percent and the lower second price from 10 vials', () => {
    const inside = CycleEstimate.estimate({
      ...fixture, doseText: '10500 mcg', durationText: '1 day', reconstitutedText: '10.8 mg',
    });
    expect(inside).toMatchObject({ status: 'estimated', value: { low: { vials: 1 } } });
    const outside = CycleEstimate.estimate({
      ...fixture, doseText: '10500 mcg', durationText: '1 day', reconstitutedText: '10.9 mg',
    });
    expect(outside).toMatchObject({ status: 'estimated', value: { low: { vials: 2, priceUsed: 'primary' } } });
    const bulk = CycleEstimate.estimate({
      ...fixture, durationText: '200 days', priceUsd: 50, secondPriceUsd: 40,
    });
    expect(bulk).toMatchObject({
      status: 'estimated',
      value: { low: { vials: 10, costUsd: '400.00', priceUsed: 'second' } },
    });
    const under = CycleEstimate.estimate({
      ...fixture, durationText: '180 days', priceUsd: 50, secondPriceUsd: 40,
    });
    expect(under).toMatchObject({
      status: 'estimated',
      value: { low: { vials: 9, costUsd: '450.00', priceUsed: 'primary' } },
    });
  });

  it('converts IU only for somatropin, HGH 191, and oxytocin, and refuses more than 800 vials', () => {
    expect(CycleEstimate.estimate({
      ...fixture, doseText: '3 IU', compoundName: 'Somatropin', durationText: '1 day', vialText: '1 mg',
    })).toMatchObject({ status: 'estimated', value: { low: { amountMg: '1', vials: 1 } } });
    expect(CycleEstimate.estimate({
      ...fixture, doseText: '3 IU', compoundName: 'other compound',
    })).toMatchObject({ status: 'omitted', reason: 'unconverted-iu' });
    expect(CycleEstimate.estimate({
      ...fixture, durationText: '16020 days',
    })).toEqual({ status: 'refused', reason: 'too-many-vials' });
  });

  it('names the other omissions and converts grams, micrograms, and the remaining frequencies', () => {
    expect(CycleEstimate.estimate({ ...fixture, doseText: '' })).toMatchObject({
      status: 'omitted', reason: 'missing-dose',
    });
    expect(CycleEstimate.estimate({ ...fixture, doseText: 'a pinch' })).toMatchObject({
      status: 'omitted', reason: 'unparsed-dose',
    });
    expect(CycleEstimate.estimate({ ...fixture, frequencyText: null })).toMatchObject({
      status: 'omitted', reason: 'unparsed-frequency',
    });
    expect(CycleEstimate.estimate({ ...fixture, durationText: '0 days' })).toMatchObject({
      status: 'omitted', reason: 'missing-duration',
    });
    expect(CycleEstimate.estimate({ ...fixture, priceUsd: 50.001 })).toMatchObject({
      status: 'omitted', reason: 'missing-price',
    });
    expect(CycleEstimate.estimate({ ...fixture, vialText: '0 mg' })).toMatchObject({
      status: 'omitted', reason: 'missing-vial',
    });
    expect(CycleEstimate.estimate({ ...fixture, vialText: '0.0001 mg' })).toMatchObject({
      status: 'omitted', reason: 'missing-vial',
    });
    expect(CycleEstimate.estimate({
      ...fixture, doseText: '0.5 mg', durationText: '1 day',
    })).toMatchObject({ status: 'estimated', value: { low: { amountMg: '0.5', vials: 1 } } });
    expect(CycleEstimate.estimate({
      ...fixture, doseText: '0.001 g', durationText: '1 day', vialText: '10000 mcg',
    })).toMatchObject({ status: 'estimated', value: { low: { amountMg: '1', vials: 1 } } });
    expect(CycleEstimate.estimate({
      ...fixture, doseText: '600 IU', compoundName: 'Oxytocin', durationText: '1 day', vialText: '0.01 g',
    })).toMatchObject({ status: 'estimated', value: { low: { amountMg: '1', vials: 1 } } });
    expect(CycleEstimate.estimate({
      ...fixture, doseText: '3 IU', compoundName: 'HGH 191', durationText: '1 day', vialText: '1 mg',
    })).toMatchObject({ status: 'estimated', value: { low: { amountMg: '1' } } });
    expect(CycleEstimate.estimate({
      ...fixture, frequencyText: '3 times per week', durationText: '7 days',
    })).toMatchObject({ status: 'estimated', value: { low: { amountMg: '1.5' } } });
    expect(CycleEstimate.estimate({
      ...fixture, frequencyText: 'diária', durationText: '1-2 semanas',
    })).toMatchObject({ status: 'estimated', value: { low: { amountMg: '3.5' }, high: { amountMg: '7' } } });
    expect(CycleEstimate.estimate({ ...fixture, durationText: 'soon' })).toMatchObject({
      status: 'omitted', reason: 'missing-duration',
    });
    expect(CycleEstimate.estimate({ ...fixture, durationText: '2-1 days' })).toMatchObject({
      status: 'estimated', value: { low: { amountMg: '0.5' }, high: { amountMg: '1' } },
    });
    expect(CycleEstimate.estimate({ ...fixture, doseText: '0 mg' })).toMatchObject({
      status: 'omitted', reason: 'unparsed-dose',
    });
    expect(CycleEstimate.estimate({ ...fixture, vialText: '10 IU' })).toMatchObject({
      status: 'omitted', reason: 'missing-vial',
    });
    expect(CycleEstimate.estimate({ ...fixture, secondPriceUsd: 80 })).toMatchObject({
      status: 'estimated', value: { low: { priceUsed: 'primary' } },
    });
  });

  it('counts every other day as one half and twice a week as two sevenths', () => {
    const other = CycleEstimate.estimate({ ...fixture, frequencyText: 'every other day' });
    expect(other).toMatchObject({ status: 'estimated', value: { low: { amountMg: '7', vials: 1 } } });
    const twice = CycleEstimate.estimate({
      ...fixture, frequencyText: 'twice a week', durationText: '7 days', doseText: '7000 mcg',
    });
    expect(twice).toMatchObject({ status: 'estimated', value: { low: { amountMg: '14', vials: 2 } } });
  });
});
