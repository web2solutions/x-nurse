import { describe, expect, it } from 'bun:test';

import TrainingWeight from './training-weight';
import { FakeWeightStore, fixedClock } from './training-fakes';

const member = '00000000-0000-4000-8000-0000000000a1';

function useCase() {
  const weights = new FakeWeightStore();
  const logger = new TrainingWeight(weights, fixedClock, () => '2026-12-07');
  return { weights, logger };
}

describe('TrainingWeight (007/T-011, FR-007)', () => {
  it('writes the spec 001 weight record of that member and local day (AC-007.1)', async () => {
    const { logger, weights } = useCase();
    const logged = await logger.log(member, 82);
    expect(logged).toEqual({ status: 'ok', value: { localDay: '2026-12-07', weightKg: 82 } });
    await expect(weights.read(member, '2026-12-07')).resolves.toBe(82);
    expect(weights.rowCount()).toBe(1);
  });

  it('updates the same row when the member logs again on that local day (AC-007.2)', async () => {
    const { logger, weights } = useCase();
    await logger.log(member, 82);
    const again = await logger.log(member, 81);
    expect(again).toEqual({ status: 'ok', value: { localDay: '2026-12-07', weightKg: 81 } });
    expect(weights.rowCount()).toBe(1);
    await expect(weights.read(member, '2026-12-07')).resolves.toBe(81);
  });

  it('refuses a weight above 700 kg, as in spec 001 (FR-007)', async () => {
    const { logger, weights } = useCase();
    await expect(logger.log(member, 700.5)).resolves.toEqual({ status: 'invalid', fields: ['weightKg'] });
    await expect(logger.log(member, 700)).resolves.toMatchObject({ status: 'ok' });
    await expect(logger.log(member, 0)).resolves.toEqual({ status: 'invalid', fields: ['weightKg'] });
    await expect(logger.log(member, -3)).resolves.toEqual({ status: 'invalid', fields: ['weightKg'] });
    expect(weights.rowCount()).toBe(1);
  });
});
