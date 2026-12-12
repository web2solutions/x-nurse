import { describe, expect, it } from 'bun:test';
import {
  keepRate, orderStates, receiveOrder, showCost, spending,
} from './order-screen';

describe('orders', () => {
  it('creates arriving inventory and shows dollars and reais', () => {
    expect(orderStates).toEqual(['open', 'in transit', 'received', 'cancelled']);
    const received = receiveOrder({ id: 'order-1', state: 'in transit', usd: 10 });
    expect(received.order.state).toBe('received');
    expect(received.inventory).toEqual({ orderId: 'order-1', state: 'arriving' });
    expect(receiveOrder({ id: 'order-2', state: 'cancelled', usd: 4 }).inventory).toBeNull();
    const history = [{ hour: '2026-11-29T12', value: 5.1, source: 'ptax' as const }];
    expect(showCost(10, history)).toEqual({ usd: 10, brl: 51 });
    expect(keepRate(history, '2026-11-29T13')).toEqual(history);
    expect(spending([
      { at: '2026-11-02', usd: 10 },
      { at: '2026-12-01', usd: 6 },
    ], '2026-11', '2026')).toEqual({ month: 10, year: 16 });
  });
});
