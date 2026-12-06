import { describe, expect, it } from 'vitest';
import { closeLabReading, confirmLabAnalyte } from './lab-screen';

describe('lab', () => {
  it('saves only a confirmed analyte and never a course of action', async () => {
    expect(await closeLabReading()).toEqual({ saved: false, code: 'proposal_unconfirmed' });
    expect(await confirmLabAnalyte('500', 'ng/dL')).toEqual({
      saved: { value: '500', unit: 'ng/dL' },
      recommendation: null,
      code: null,
    });
  });
});
