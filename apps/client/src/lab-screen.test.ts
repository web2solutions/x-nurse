import { describe, expect, it } from 'bun:test';
import { closeLabReading, confirmLabAnalyte } from './lab-screen';

describe('lab', () => {
  it('saves only a confirmed analyte and never a course of action', async () => {
    expect(await closeLabReading('en')).toEqual({ saved: false, code: 'proposal_unconfirmed' });
    expect(await confirmLabAnalyte('500', 'ng/dL', 'en')).toEqual({
      saved: { value: '500', unit: 'ng/dL' },
      recommendation: null,
      code: null,
    });
  });
});
