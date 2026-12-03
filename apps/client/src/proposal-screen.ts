import { saveProposal } from '@x-nurse/domain';
import type { Locale } from '@x-nurse/i18n';

export const proposalScreen = 'proposal' as const;

export async function closeProposal(
  kind: 'text' | 'label',
  locale: Locale,
): Promise<{ saved: false; protocols: []; items: []; code: string }> {
  const result = await saveProposal({ kind, confirmed: false }, async () => undefined, locale);
  return {
    saved: false,
    protocols: [],
    items: [],
    code: result.status === 'rejected' ? result.error.code : 'proposal_unconfirmed',
  };
}

export async function confirmProposal(
  kind: 'text' | 'label',
  locale: Locale,
): Promise<{ saved: boolean; code: string | null }> {
  const result = await saveProposal({ kind, confirmed: true }, async () => undefined, locale);
  if (result.status === 'rejected') {
    return { saved: false, code: result.error.code };
  }
  return { saved: true, code: null };
}
