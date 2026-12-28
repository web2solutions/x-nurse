import { describe, expect, it } from 'bun:test';
import CycleBoard from './cycle-board';

describe('CycleBoard (022)', () => {
  it('previews a catalog phrase without storing it', () => {
    const result = CycleBoard.preview({
      doseText: '500 mcg/day',
      frequencyText: 'Daily',
      durationText: '4 weeks',
      vialText: '10 mg',
      priceUsd: 50,
    });
    expect(result.status).toBe('estimated');
    if (result.status === 'estimated') {
      expect(result.value.low.costUsd).toBe('100.00');
    }
  });

  it('shapes a compound, a protocol, and a stack from stored rows', () => {
    const body = CycleBoard.body({
      compounds: [{
        id: 'p1',
        slug: 'bpc-157',
        name: 'BPC-157',
        common_dose: '500 mcg',
        vial_size: '10 mg',
        guide: {
          scalars: { frequencyEn: 'Daily', offeredVialMg: '2, 5, 10, 20' },
          protocolTiers: [{
            name: 'Moderate', dose: '500 mcg', frequency: 'Daily', duration: '4 weeks',
          }],
        },
        reference_unit_price_usd: 50,
        second_reference_unit_price_usd: null,
        dose_frequency: null,
        cycle_min_weeks: null,
        cycle_max_weeks: null,
      }],
      protocols: [{
        id: 'r1',
        name: 'BPC',
        product_id: 'p1',
        dose_mg: 0.5,
        frequency: 'daily',
        started_on: '2026-12-01',
        planned_end: '2026-12-28',
        total_mg: 10,
      }],
      stacks: [{
        slug: 'wolverine-healing-protocol',
        name: 'Wolverine Healing Protocol',
        compound_slug: 'bpc-157',
        compound_name: 'BPC-157',
        dose_min: 250,
        dose_max: 500,
        unit: 'mcg',
        frequency: 'Daily (SC or oral)',
        week_from: 1,
        week_to: 6,
        span: 'week',
      }],
    });
    expect(body.compounds[0]?.frequencyText).toBe('diária');
    expect(body.compounds[0]?.vialChoices).toEqual(['2 mg', '5 mg', '10 mg', '20 mg']);
    expect(body.compounds[0]?.levels[0]?.durationText).toBe('4 weeks');
    expect(body.protocols[0]?.durationText).toBe('28 days');
    const dated = CycleBoard.body({
      compounds: [],
      stacks: [],
      protocols: [{
        id: 'r1',
        name: 'BPC',
        product_id: 'p1',
        dose_mg: 0.5,
        frequency: 'daily',
        started_on: new Date('2026-12-01T00:00:00Z'),
        planned_end: new Date('2026-12-28T00:00:00Z'),
        total_mg: 10,
      }],
    });
    expect(dated.protocols[0]?.durationText).toBe('28 days');
    expect(body.protocols[0]?.stockMg).toBe(10);
    expect(body.stacks[0]?.members[0]?.doseText).toBe('250-500 mcg');
    expect(body.stacks[0]?.members[0]?.frequencyText).toBe('diária');
  });

  it('reads cycle weeks, a stored frequency, a second price, and a resolved stack slug', () => {
    const body = CycleBoard.body({
      compounds: [{
        id: 'p2',
        slug: 'tb500-thymosin-b4-acetate',
        name: 'TB-500',
        common_dose: null,
        vial_size: null,
        guide: JSON.stringify({
          scalars: { commonDose: '2 mg', vialSize: '5 mg', frequencyPt: 'Diário' },
          protocolTiers: [{ dose: '2 mg' }, 'skip'],
        }),
        reference_unit_price_usd: null,
        second_reference_unit_price_usd: 40,
        dose_frequency: 'twice-weekly',
        cycle_min_weeks: 4,
        cycle_max_weeks: 4,
      }],
      protocols: [{
        id: 'r2',
        name: 'TB',
        product_id: null,
        dose_mg: null,
        frequency: 'unknown',
        started_on: '2026-12-28',
        planned_end: '2026-12-01',
        total_mg: null,
      }, {
        id: 'r3',
        name: 'Open',
        product_id: 'p2',
        dose_mg: 2,
        frequency: 'weekly',
        started_on: null,
        planned_end: null,
        total_mg: 5,
      }],
      stacks: [{
        slug: 'wolverine-healing-protocol',
        name: 'Wolverine Healing Protocol',
        compound_slug: 'tb-500',
        product_slug: 'tb500-thymosin-b4-acetate',
        compound_name: 'TB-500',
        dose_min: 2,
        dose_max: 2,
        unit: 'mg',
        frequency: null,
        week_from: null,
        week_to: null,
        span: null,
      }],
    });
    expect(body.compounds[0]?.doseText).toBe('2 mg');
    expect(body.compounds[0]?.durationText).toBe('4 weeks');
    expect(body.compounds[0]?.frequencyText).toBe('2 vezes por semana');
    expect(body.compounds[0]?.secondPriceUsd).toBe(40);
    expect(body.compounds[0]?.levels).toEqual([]);
    expect(body.protocols[0]?.durationText).toBe('');
    expect(body.protocols[0]?.frequencyText).toBe('');
    expect(body.protocols[1]?.durationText).toBe('');
    expect(body.stacks[0]?.members[0]?.slug).toBe('tb500-thymosin-b4-acetate');
    expect(body.stacks[0]?.members[0]?.doseText).toBe('2 mg');
  });

  it('reads once a day, Daily AM, and leaves as-needed unread', () => {
    const body = CycleBoard.body({
      compounds: [{
        id: 'p3',
        slug: 'estimate-once',
        name: 'Estimate Once',
        common_dose: '1,500 mcg',
        vial_size: '10 mg',
        guide: { scalars: { frequencyEn: 'once a day' }, protocolTiers: [] },
        reference_unit_price_usd: null,
        second_reference_unit_price_usd: null,
        dose_frequency: 'once-daily',
        cycle_min_weeks: null,
        cycle_max_weeks: null,
      }, {
        id: 'p4',
        slug: 'estimate-needed',
        name: 'Estimate Needed',
        common_dose: '5 mg',
        vial_size: '10 mg',
        guide: { scalars: { frequencyEn: 'Daily' }, protocolTiers: [] },
        reference_unit_price_usd: null,
        second_reference_unit_price_usd: null,
        dose_frequency: 'as-needed',
        cycle_min_weeks: null,
        cycle_max_weeks: null,
      }],
      protocols: [],
      stacks: [{
        slug: 'daily-am-stack',
        name: 'Daily AM stack',
        compound_slug: 'estimate-once',
        compound_name: 'Estimate Once',
        dose_min: 500,
        dose_max: 500,
        unit: 'mcg',
        frequency: 'Daily AM',
        week_from: 1,
        week_to: 4,
        span: 'week',
      }],
    });
    expect(body.compounds[0]?.doseText).toBe('1500 mcg');
    expect(body.compounds[0]?.frequencyText).toBe('diária');
    expect(body.compounds[1]?.frequencyText).toBe('as-needed');
    expect(body.stacks[0]?.members[0]?.frequencyText).toBe('diária');
  });
});
