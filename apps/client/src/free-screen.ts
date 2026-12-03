import { openCheckout, recordInventoryItem } from '@x-nurse/domain';
import type { Locale } from '@x-nurse/i18n';

export const freeScreen = 'home' as const;

export async function createManyItems(
  count: number,
  locale: Locale,
): Promise<{ created: number; refusedForPlan: false }> {
  const names = Array.from({ length: count }, (_value, index) => `item-${index + 1}`);
  const saved: string[] = [];
  await names.reduce(async (previous, name) => {
    await previous;
    const result = await recordInventoryItem({ name }, async (row) => {
      saved.push(row.name);
    }, locale);
    if (result.status === 'rejected') {
      throw new Error(result.error.code);
    }
  }, Promise.resolve());
  return { created: saved.length, refusedForPlan: false };
}

export function checkout(locale: Locale): { opened: false; code: string } {
  const result = openCheckout(locale);
  const code = result.status === 'rejected' ? result.error.code : 'checkout_refused';
  return { opened: false, code };
}
