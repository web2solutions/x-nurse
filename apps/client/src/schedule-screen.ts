import {
  LocalCalendar,
  confirmWithStock,
  logAdHoc,
  logRetroactiveBatch,
  rejectPendingDose,
  undoConfirmation,
  undoRejection,
} from '@x-nurse/domain';
import type { Locale } from '@x-nurse/i18n';

export const scheduleScreen = 'schedule' as const;

export function groupDay(instant: Date, timeZone: string): string {
  return new LocalCalendar(timeZone).dayOf(instant);
}

export async function confirmDose(
  remaining: number,
  quantity: number,
  locale: Locale,
): Promise<{ remaining: number; code: string | null }> {
  let next = remaining;
  const result = await confirmWithStock(
    { doseId: 'dose-1', remaining, quantity },
    async (row) => {
      next = remaining - row.quantity;
    },
    locale,
  );
  if (result.status === 'rejected') {
    return { remaining, code: result.error.code };
  }
  return { remaining: next, code: null };
}

export async function undoDose(
  entry: { doseId: string } | null,
  remaining: number,
  quantity: number,
  locale: Locale,
): Promise<{ remaining: number; state: 'pending' | null }> {
  const result = await undoConfirmation(entry, async () => undefined, locale);
  if (result.status === 'rejected') {
    return { remaining, state: null };
  }
  return { remaining: remaining + quantity, state: 'pending' };
}

export function restoreRejected(): { state: 'pending'; deducted: 0 } {
  return undoRejection();
}

export function recordAdHoc(remaining: number, amount: number): {
  remaining: number;
  pendingRequired: false;
} {
  return logAdHoc(remaining, amount);
}

export function recordBatch(
  remaining: number,
  amounts: readonly number[],
  todayDose: number,
): { remaining: number; today: 'confirmed' | 'pending' } {
  return logRetroactiveBatch(remaining, amounts, todayDose);
}

export async function rejectDose(remaining: number): Promise<{ remaining: number; deducted: 0 }> {
  const result = await rejectPendingDose({ doseId: 'dose-1' }, async () => undefined);
  return {
    remaining,
    deducted: result.status === 'accepted' ? result.value.deducted : 0,
  };
}
