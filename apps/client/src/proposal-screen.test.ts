import { describe, expect, it } from 'vitest';
import { closeProposal, confirmProposal } from './proposal-screen';

describe('proposal', () => {
  it('creates no protocol and no item when the proposal is closed', async () => {
    expect(await closeProposal('text')).toEqual({
      saved: false,
      protocols: [],
      items: [],
      code: 'proposal_unconfirmed',
    });
    expect(await closeProposal('label')).toMatchObject({ saved: false, items: [] });
    expect(await confirmProposal('text')).toEqual({ saved: true, code: null });
  });
});
