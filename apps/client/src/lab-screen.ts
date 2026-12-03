import { saveProposal } from '@x-nurse/domain';
import type { Locale } from '@x-nurse/i18n';

export const labScreen = 'lab' as const;

export async function closeLabReading(locale: Locale): Promise<{ saved: false; code: string }> {
  const result = await saveProposal(
    { kind: 'lab', confirmed: false },
    async () => undefined,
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
  const refused = await saveProposal({
    kind: 'lab',
    confirmed: true,
    recommendation: 'increase the dose',
  }, async () => undefined, locale);
  if (refused.status !== 'rejected') {
    return { saved: null, recommendation: null, code: null };
  }
  const result = await saveProposal(
    { kind: 'lab', confirmed: true },
    async () => undefined,
    locale,
  );
  if (result.status === 'rejected') {
    return { saved: null, recommendation: null, code: result.error.code };
  }
  return { saved: { value, unit }, recommendation: null, code: null };
}
