import { describe, expect, it } from 'bun:test';
import type { AssumeDose } from '@x-nurse/domain';
import { createClientGroup, undoWindow } from './group';

const pending: AssumeDose = {
  id: 'dose-1',
  state: 'pending',
  origin: null,
  windowEnded: true,
  quantity: 0.5,
};

describe('group clock', () => {
  it('starts from the device time zone and keeps the local day across UTC midnight', () => {
    const group = createClientGroup('America/Sao_Paulo');
    expect(group.timeZone()).toBe('America/Sao_Paulo');
    expect(group.mode()).toBe('manual');
    const crossed = new Date('2026-11-29T02:30:00.000Z');
    expect(group.localDay(crossed)).toBe('2026-11-28');

    const manual = group.closeWindow([pending], 10);
    expect(manual.stock).toBe(10);
    expect(manual.doses[0]?.state).toBe('pending');

    group.setMode('assume');
    const assumed = group.closeWindow([pending], 10);
    expect(assumed.doses[0]).toMatchObject({ state: 'taken', origin: 'automatic' });
    expect(assumed.stock).toBe(9.5);
    const dose = assumed.doses[0];
    if (!dose) {
      throw new Error('expected a dose');
    }
    expect(undoWindow(dose, assumed.stock)).toEqual({
      dose: { ...pending, state: 'pending' },
      stock: 10,
    });

    group.setTimeZone('UTC');
    expect(group.timeZone()).toBe('UTC');
    expect(group.localDay(crossed)).toBe('2026-11-29');
  });
});
