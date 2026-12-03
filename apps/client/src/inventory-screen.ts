import {
  discardItem,
  reconstituteDiluent,
  recordInventoryItem,
  setRemaining,
} from '@x-nurse/domain';
import type { Locale } from '@x-nurse/i18n';

export const inventoryScreen = 'inventory' as const;

export type GridItem = {
  itemId: string;
  state: string;
  history: string[];
};

export async function discardFromGrid(
  item: GridItem,
): Promise<{ grid: GridItem[]; history: string[]; code: string | null }> {
  const result = await discardItem(item, async () => undefined);
  if (result.status === 'rejected') {
    return { grid: [item], history: item.history, code: result.error.code };
  }
  return { grid: [], history: result.value.history, code: null };
}

export function editRemaining(locale: Locale): { saved: false; code: string } {
  const result = setRemaining(locale);
  return { saved: false, code: result.status === 'rejected' ? result.error.code : 'remaining_is_derived' };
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

export async function recordReadyItem(
  name: string,
  locale: Locale,
): Promise<{ name: string | null; code: string | null }> {
  const result = await recordInventoryItem({ name }, async () => undefined, locale);
  if (result.status === 'rejected') {
    return { name: null, code: result.error.code };
  }
  return { name: result.value.name, code: null };
}
