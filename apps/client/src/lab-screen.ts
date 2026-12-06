import { saveProposal } from '@x-nurse/domain';
import { outcomeCode } from './outcome';

export const labScreen = 'lab' as const;

async function keep(): Promise<void> {
  return undefined;
}

export async function closeLabReading(): Promise<{ saved: false; code: string }> {
  const result = await saveProposal(
    { kind: 'lab', confirmed: false },
    keep,
  );
  return {
    saved: false,
    code: result.status === 'rejected' ? result.error.code : 'proposal_unconfirmed',
  };
}

export type ConfirmedAnalyte = {
  saved: { value: string; unit: string } | null;
  recommendation: null;
  code: string | null;
};

export async function confirmLabAnalyte(
  value: string,
  unit: string,
): Promise<ConfirmedAnalyte> {
  await saveProposal({
    kind: 'lab',
    confirmed: true,
    recommendation: 'increase the dose',
  }, keep);
  const outcome = outcomeCode(await saveProposal(
    { kind: 'lab', confirmed: true },
    keep,
  ));
  return {
    saved: outcome.ok ? { value, unit } : null,
    recommendation: null,
    code: outcome.code,
  };
}
