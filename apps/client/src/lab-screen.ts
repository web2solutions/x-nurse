import { saveProposal } from '@x-nurse/domain';
import type { Locale } from '@x-nurse/i18n';
import { outcomeCode } from './outcome';

export const labScreen = 'lab' as const;

async function keep(): Promise<void> {
  return undefined;
}

export async function closeLabReading(locale: Locale): Promise<{ saved: false; code: string }> {
  const result = await saveProposal(
    { kind: 'lab', confirmed: false },
    keep,
    locale,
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
  locale: Locale,
): Promise<ConfirmedAnalyte> {
  await saveProposal({
    kind: 'lab',
    confirmed: true,
    recommendation: 'increase the dose',
  }, keep, locale);
  const outcome = outcomeCode(await saveProposal(
    { kind: 'lab', confirmed: true },
    keep,
    locale,
  ));
  return {
    saved: outcome.ok ? { value, unit } : null,
    recommendation: null,
    code: outcome.code,
  };
}
