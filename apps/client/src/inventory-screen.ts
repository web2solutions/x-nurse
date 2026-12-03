import {
  confirmDuplicate,
  discardItem,
  finishItem,
  linkableItems,
  reconstituteDiluent,
  recordInventoryItem,
  setRemaining,
  type ItemDraft,
  type LinkCandidate,
} from '@x-nurse/domain';
import type { Locale } from '@x-nurse/i18n';
import { outcomeCode } from './outcome';

export const inventoryScreen = 'inventory' as const;

export type GridItem = {
  itemId: string;
  state: string;
  history: string[];
};

export async function discardFromGrid(
  item: GridItem,
): Promise<{ grid: GridItem[]; history: string[]; code: string | null }> {
  const outcome = outcomeCode(await discardItem(item, async () => undefined));
  return {
    grid: outcome.ok ? [] : [item],
    history: outcome.ok ? outcome.ok.history : item.history,
    code: outcome.code,
  };
}

export function editRemaining(locale: Locale): { saved: false; code: string } {
  const outcome = outcomeCode(setRemaining(locale));
  return { saved: false, code: outcome.code ?? 'remaining_is_derived' };
}

export async function reconstituteSealed(
  itemId: string,
  volume: number,
  locale: Locale,
): Promise<{ state: 'in use' | null; code: string | null }> {
  const result = await reconstituteDiluent({ itemId, volume }, async () => undefined, locale);
  if (result.status === 'rejected') {
    return { state: null, code: result.error.code };
  }
  return { state: 'in use', code: null };
}

export function linkableGrid(items: readonly LinkCandidate[]): LinkCandidate[] {
  return linkableItems(items);
}

export function archiveFinished(item: { id: string; history: string[] }): {
  id: string;
  state: 'finished';
  active: false;
  history: string[];
} {
  return finishItem(item);
}

export function saveDuplicate(
  openCycle: boolean,
  draft: ItemDraft,
): { created: ItemDraft | null; code: 'cycle_already_open' | null } {
  return confirmDuplicate(openCycle, draft);
}

export async function recordReadyItem(
  name: string,
  locale: Locale,
): Promise<{ name: string | null; code: string | null }> {
  const outcome = outcomeCode(await recordInventoryItem({ name }, async () => undefined, locale));
  return { name: outcome.ok ? outcome.ok.name : null, code: outcome.code };
}
