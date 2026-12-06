import { describe, expect, it } from 'vitest';
import { parseDose, saveBodyWeight } from './quantity';

describe('quantity', () => {
  it('saves 1.5 from a decimal comma and refuses weight above 700 kg', async () => {
    expect(parseDose('1,5')).toEqual({ value: 1.5, code: null });
    expect(parseDose('')).toEqual({ value: null, code: 'validation_failed' });
    expect(await saveBodyWeight(700)).toEqual({ saved: true, code: null });
    expect(await saveBodyWeight(701)).toEqual({ saved: false, code: 'validation_failed' });
  });
});
