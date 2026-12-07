import type {
  CustomerContext, InventoryKeeper, InventoryRecord, InventoryResult,
} from '@x-nurse/application';
import {
  editItemSchema, newItemSchema, reconstituteSchema, useSchema,
} from '@x-nurse/contracts';
import type { z } from 'zod';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

type Parsed<T> = { success: true; data: T } | { success: false; error: z.ZodError };

/**
 * Customer inventory routes (XNU-81). `CustomerGate` resolves the signed-in customer's group.
 */
export default class InventoryController {
  readonly #inventory: InventoryKeeper;

  readonly #gate: CustomerGate;

  constructor(inventory: InventoryKeeper, gate: CustomerGate) {
    this.#inventory = inventory;
    this.#gate = gate;
  }

  list(request: ApiRequest, archived: boolean): Promise<ApiResponse> {
    return this.#customer(request, async (customer) => ({
      status: 200,
      body: {
        items: (await this.#inventory.list(customer, archived)).map(InventoryController.#json),
      },
    }));
  }

  add(request: ApiRequest): Promise<ApiResponse> {
    return this.#parsed(request, newItemSchema.safeParse(request.body), (customer, input) => (
      this.#inventory.add(customer, input)
    ), 201);
  }

  reconstitute(request: ApiRequest): Promise<ApiResponse> {
    return this.#parsed(request, reconstituteSchema.safeParse(request.body), (customer, input) => (
      this.#inventory.reconstitute(customer, InventoryController.#id(request), input)
    ));
  }

  open(request: ApiRequest): Promise<ApiResponse> {
    return this.#customer(request, async (customer) => InventoryController.#answer(
      await this.#inventory.open(customer, InventoryController.#id(request)),
    ));
  }

  use(request: ApiRequest): Promise<ApiResponse> {
    return this.#parsed(request, useSchema.safeParse(request.body), (customer, input) => (
      this.#inventory.use(customer, InventoryController.#id(request), input.amountMg)
    ));
  }

  finish(request: ApiRequest): Promise<ApiResponse> {
    return this.#customer(request, async (customer) => InventoryController.#answer(
      await this.#inventory.finish(customer, InventoryController.#id(request)),
    ));
  }

  edit(request: ApiRequest): Promise<ApiResponse> {
    return this.#parsed(request, editItemSchema.safeParse(request.body), (customer, input) => (
      this.#inventory.edit(customer, InventoryController.#id(request), input)
    ));
  }

  discard(request: ApiRequest): Promise<ApiResponse> {
    return this.#customer(request, async (customer) => InventoryController.#answer(
      await this.#inventory.discard(customer, InventoryController.#id(request)),
    ));
  }

  #parsed<T>(
    request: ApiRequest,
    parsed: Parsed<T>,
    work: (customer: CustomerContext, input: T) => Promise<InventoryResult<InventoryRecord>>,
    created = 200,
  ): Promise<ApiResponse> {
    return this.#customer(request, async (customer) => {
      if (!parsed.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(parsed.error.issues));
      }
      return InventoryController.#answer(await work(customer, parsed.data), created);
    });
  }

  #customer(
    request: ApiRequest,
    work: (customer: CustomerContext) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    return this.#gate.run(request, work);
  }

  static #id(request: ApiRequest): string {
    return request.params?.id ?? '';
  }

  static #answer(result: InventoryResult<InventoryRecord>, created = 200): ApiResponse {
    if (result.status === 'ok') {
      return { status: created, body: InventoryController.#json(result.value) };
    }
    if (result.status === 'not_found') {
      return fail(404, 'not_found');
    }
    return fail(result.code === 'product_missing' ? 422 : 409, result.code);
  }

  static #json(item: InventoryRecord): Record<string, unknown> {
    return {
      ...item,
      createdAt: item.createdAt.toISOString(),
      finishedAt: item.finishedAt?.toISOString() ?? null,
    };
  }
}
