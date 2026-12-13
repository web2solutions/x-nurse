import type { SharingDesk } from '@x-nurse/application';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const notFound = (): ApiResponse => fail(404, 'not_found');

/**
 * Protocol links and the calendar token (012/FR-040..FR-042). Sharing is the owner's work; the
 * public routes take no session and release only what 001/FR-030 and FR-045 allow.
 */
export default class SharingController {
  readonly #desk: SharingDesk;

  readonly #gate: CustomerGate;

  constructor(desk: SharingDesk, gate: CustomerGate) {
    this.#desk = desk;
    this.#gate = gate;
  }

  view(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200,
      body: await this.#desk.view(customer),
    }));
  }

  shareProtocol(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const link = await this.#desk.shareProtocol(customer, request.params?.id ?? '');
      return link ? { status: 200, body: { link } } : notFound();
    });
  }

  revokeLink(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const revoked = await this.#desk.revokeLink(customer, request.params?.id ?? '');
      return revoked ? { status: 204, body: undefined } : notFound();
    });
  }

  shareCalendar(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200,
      body: { calendar: await this.#desk.ensureCalendar(customer) },
    }));
  }

  revokeCalendar(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const revoked = await this.#desk.revokeCalendar(customer);
      return revoked ? { status: 204, body: undefined } : notFound();
    });
  }

  /** The visitor's read-only protocol (012/AC-040.1); no session, no logging of the token. */
  async publicProtocol(request: ApiRequest): Promise<ApiResponse> {
    const view = await this.#desk.publicProtocol(request.params?.token ?? '');
    return view ? { status: 200, body: view } : notFound();
  }

  /** The visitor's next seven days (012/AC-041.1). */
  async publicCalendar(request: ApiRequest): Promise<ApiResponse> {
    const days = await this.#desk.publicCalendar(request.params?.token ?? '');
    return days ? { status: 200, body: { days } } : notFound();
  }
}
