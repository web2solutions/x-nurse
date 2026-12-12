import { describe, expect, it } from 'bun:test';
import { interpretInProcess } from './interpreter';

describe('interpreter', () => {
  it('does not call an outside model and does not save the proposal', () => {
    let calls = 0;
    const proposal = interpretInProcess('5 mg in the morning', {
      complete: () => {
        calls += 1;
        return 'sent';
      },
    });
    expect(calls).toBe(0);
    expect(proposal.saved).toBe(false);
    expect(proposal.dose).toBe('5');
    expect(proposal.unit).toBe('mg');
    expect(() => interpretInProcess('5 mg', { complete: undefined as unknown as () => string }))
      .toThrow('health content is not sent to an outside model');
  });
});
