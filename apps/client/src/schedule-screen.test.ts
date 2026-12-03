import { describe, expect, it } from 'vitest';
import {
  confirmDose, groupDay, rejectDose, undoDose,
} from './schedule-screen';

describe('schedule', () => {
  it('deducts on confirm, restores on undo, and deducts nothing on reject', async () => {
    expect(groupDay(new Date('2026-11-29T02:30:00.000Z'), 'America/Sao_Paulo')).toBe('2026-11-28');
    expect(await confirmDose(10, 0.5, 'en')).toEqual({ remaining: 9.5, code: null });
    expect(await confirmDose(10, 11, 'en')).toEqual({
      remaining: 10,
      code: 'insufficient_stock',
    });
    expect(await undoDose({ doseId: 'dose-1' }, 9.5, 0.5, 'en')).toEqual({
      remaining: 10,
      state: 'pending',
    });
    expect(await undoDose(null, 10, 0.5, 'en')).toEqual({ remaining: 10, state: null });
    expect(await rejectDose(10)).toEqual({ remaining: 10, deducted: 0 });
  });
});
