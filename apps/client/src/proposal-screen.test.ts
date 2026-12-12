import { describe, expect, it } from 'bun:test';
import { closeProposal, confirmProposal } from './proposal-screen';

describe('proposal', () => {
  it('creates no protocol and no item when the proposal is closed', async () => {
    expect(await closeProposal('text', 'en')).toEqual({
      saved: false,
      protocols: [],
      items: [],
      code: 'proposal_unconfirmed',
    });
    expect(await closeProposal('label', 'en')).toMatchObject({ saved: false, items: [] });
    expect(await confirmProposal('text', 'en')).toEqual({ saved: true, code: null });
  });
});
