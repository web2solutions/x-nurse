import { saveProposal } from '@x-nurse/domain';
import { outcomeCode } from './outcome';

export const proposalScreen = 'proposal' as const;

export async function closeProposal(
  kind: 'text' | 'label',
): Promise<{ saved: false; protocols: []; items: []; code: string }> {
  const result = await saveProposal({ kind, confirmed: false }, async () => undefined);
  return {
    saved: false,
    protocols: [],
    items: [],
    code: result.status === 'rejected' ? result.error.code : 'proposal_unconfirmed',
  };
}

export async function confirmProposal(
  kind: 'text' | 'label',
): Promise<{ saved: boolean; code: string | null }> {
  const outcome = outcomeCode(
    await saveProposal({ kind, confirmed: true }, async () => undefined),
  );
  return { saved: outcome.ok !== null, code: outcome.code };
}
