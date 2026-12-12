import { describe, expect, it } from 'bun:test';
import { parseDose, saveBodyWeight } from './quantity';

describe('quantity', () => {
  it('saves 1.5 from a decimal comma and refuses weight above 700 kg', async () => {
    expect(parseDose('1,5', 'pt')).toEqual({ value: 1.5, code: null });
    expect(parseDose('', 'en')).toEqual({ value: null, code: 'validation_failed' });
    expect(await saveBodyWeight(700, 'en')).toEqual({ saved: true, code: null });
    expect(await saveBodyWeight(701, 'en')).toEqual({ saved: false, code: 'validation_failed' });
  });
});
