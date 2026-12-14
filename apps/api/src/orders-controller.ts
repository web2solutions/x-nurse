import type { OrderAnswer, OrderDesk, OrderRow } from '@x-nurse/application';
import { newOrderSchema } from '@x-nurse/contracts';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

/** The order view of the contract: the row plus the summed dollar amount. */
type OrderView = OrderRow & { amountUsd: number };

/**
 * Orders and spending (012/FR-030..FR-033). Purchasing is the group owner's work, so the gate
 * keeps its owner default (001/FR-034, decision 0011).
 */
export default class OrdersController {
  readonly #desk: OrderDesk;

  readonly #gate: CustomerGate;

  constructor(desk: OrderDesk, gate: CustomerGate) {
    this.#desk = desk;
    this.#gate = gate;
  }

  list(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200,
      body: { orders: (await this.#desk.list(customer)).map(OrdersController.#view) },
    }));
  }

  create(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = newOrderSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return OrdersController.#answer(await this.#desk.create(customer, input.data), 201);
    });
  }

  action(request: ApiRequest, action: 'ship' | 'receive' | 'cancel'): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => OrdersController.#answer(
      await this.#desk.setState(customer, request.params?.id ?? '', action),
    ));
  }

  spending(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200,
      body: await this.#desk.spending(customer),
    }));
  }

  rate(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200,
      body: { rate: await this.#desk.rate(customer) },
    }));
  }

  static #answer<T extends OrderRow>(result: OrderAnswer<T>, created = 200): ApiResponse {
    if (result.status === 'ok') {
      return { status: created, body: OrdersController.#view(result.value) };
    }
    if (result.status === 'not_found') {
      return fail(404, 'not_found');
    }
    return fail(409, result.code);
  }

  static #view(row: OrderRow): OrderView {
    const amount = row.items.reduce((total, item) => total + item.costUsd, 0);
    return { ...row, amountUsd: Math.round(amount * 100) / 100 };
  }
}
