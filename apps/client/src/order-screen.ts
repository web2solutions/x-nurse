import {
  periodSpending,
  recordHourlyRate,
  type RateRow,
  type SpendLine,
} from '@x-nurse/domain';

export const orderScreen = 'orders' as const;

export const orderStates = ['open', 'in transit', 'received', 'cancelled'] as const;

export type ClientOrder = {
  id: string;
  state: (typeof orderStates)[number];
  usd: number;
};

export function receiveOrder(order: ClientOrder): {
  order: ClientOrder;
  inventory: { orderId: string; state: 'arriving' } | null;
} {
  if (order.state === 'cancelled') {
    return { order, inventory: null };
  }
  return {
    order: { ...order, state: 'received' },
    inventory: { orderId: order.id, state: 'arriving' },
  };
}

export function showCost(usd: number, history: readonly RateRow[]): { usd: number; brl: number } {
  const latest = history[history.length - 1];
  const rate = latest?.value ?? 0;
  return { usd, brl: Math.round(usd * rate * 100) / 100 };
}

export function keepRate(history: readonly RateRow[], hour: string): readonly RateRow[] {
  return recordHourlyRate(history, { hour, failed: true });
}

export function spending(
  lines: readonly SpendLine[],
  month: string,
  year: string,
): { month: number; year: number } {
  return periodSpending(lines, month, year);
}
