import { describe, expect, it } from 'bun:test';

import Measurement from './measurement';

describe('Measurement (008/FR-009, T-015)', () => {
  it('AC-009.1: saving thigh on the same day keeps one row with waist, chest, and thigh', () => {
    const first = Measurement.empty('member-1', '2026-12-06').save({ waistCm: 90, chestMm: 10 });
    expect(first.ok).toBe(true);
    const row = first.ok ? first.measurement : null;
    const second = row?.save({ thighMm: 15 });
    expect(second?.ok).toBe(true);
    const merged = second?.ok ? second.measurement : null;
    expect(merged?.localDay).toBe('2026-12-06');
    expect(merged?.memberId).toBe('member-1');
    expect(merged?.value('waistCm')).toBe(90);
    expect(merged?.value('chestMm')).toBe(10);
    expect(merged?.value('thighMm')).toBe(15);
  });

  it('AC-009.2: a skinfold of 0 or 101 mm is refused', () => {
    const row = Measurement.empty('member-1', '2026-12-06');
    expect(row.save({ chestMm: 0 })).toEqual({ ok: false, refused: ['chestMm'] });
    expect(row.save({ chestMm: 101 })).toEqual({ ok: false, refused: ['chestMm'] });
    expect(row.save({ chestMm: 100 }).ok).toBe(true);
    expect(row.save({ chestMm: 0.5 }).ok).toBe(true);
  });

  it('a circumference of 0 or 301 cm is refused', () => {
    const row = Measurement.empty('member-1', '2026-12-06');
    expect(row.save({ waistCm: 0 })).toEqual({ ok: false, refused: ['waistCm'] });
    expect(row.save({ neckCm: 301 })).toEqual({ ok: false, refused: ['neckCm'] });
    expect(row.save({ hipCm: 300 }).ok).toBe(true);
  });

  it('a refused save changes nothing and empty fields stay empty', () => {
    const row = Measurement.empty('member-1', '2026-12-06').save({ waistCm: 90 });
    const before = row.ok ? row.measurement : null;
    const refused = before?.save({ waistCm: 95, chestMm: 0 });
    expect(refused?.ok).toBe(false);
    expect(before?.value('waistCm')).toBe(90);
    expect(before?.value('chestMm')).toBeNull();
    expect(before?.value('hipCm')).toBeNull();
  });

  it('clearing a field stores an empty value again', () => {
    const row = Measurement.empty('member-1', '2026-12-06').save({ waistCm: 90 });
    const cleared = row.ok ? row.measurement.save({ waistCm: null }) : null;
    expect(cleared?.ok).toBe(true);
    expect(cleared?.ok ? cleared.measurement.value('waistCm') : 'x').toBeNull();
  });

  it('restores a stored row and values() returns a copy the caller cannot mutate', () => {
    const restored = Measurement.restore('member-1', '2026-12-06', { waistCm: 90, chestMm: null });
    expect(restored.memberId).toBe('member-1');
    expect(restored.value('waistCm')).toBe(90);
    expect(restored.value('chestMm')).toBeNull();
    const values = restored.values() as Record<string, number | null>;
    values.waistCm = 1;
    expect(restored.value('waistCm')).toBe(90);
  });
});
