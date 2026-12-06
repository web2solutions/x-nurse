import { acceptQuantity, saveProfile } from '@x-nurse/domain';

export const quantityScreen = 'quantity' as const;

export function parseDose(
  raw: string,
): { value: number | null; code: string | null } {
  const result = acceptQuantity(raw);
  if (result.status === 'rejected') {
    return { value: null, code: result.error.code };
  }
  return { value: result.value, code: null };
}

export async function saveBodyWeight(
  weight: number,
): Promise<{ saved: boolean; code: string | null }> {
  const result = await saveProfile(
    { weight, goals: '', healthNotes: '' },
    async () => undefined,
  );
  if (result.status === 'rejected') {
    return { saved: false, code: result.error.code };
  }
  return { saved: true, code: null };
}
