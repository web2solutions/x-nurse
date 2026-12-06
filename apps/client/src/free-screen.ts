import { openCheckout, recordInventoryItem } from '@x-nurse/domain';

export const freeScreen = 'home' as const;

export async function createManyItems(
  count: number,
): Promise<{ created: number; refusedForPlan: false }> {
  const names = Array.from({ length: count }, (_value, index) => `item-${index + 1}`);
  const saved: string[] = [];
  await names.reduce(async (previous, name) => {
    await previous;
    await recordInventoryItem({ name }, async (row) => {
      saved.push(row.name);
    });
  }, Promise.resolve());
  return { created: saved.length, refusedForPlan: false };
}

export function checkout(): { opened: false; code: string } {
  const result = openCheckout();
  const code = result.status === 'rejected' ? result.error.code : 'checkout_refused';
  return { opened: false, code };
}
