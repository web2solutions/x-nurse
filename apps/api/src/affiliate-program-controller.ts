import type {
  AffiliateProgram, AttemptLimits, ProgramResult, ProgramView,
} from '@x-nurse/application';
import { activateAffiliateSchema, payoutRequestSchema } from '@x-nurse/contracts';
import type CustomerGate from './customer-gate';
import { answer, fail } from './operator-call';
import {
  addressOf, rateLimited, type ApiRequest, type ApiResponse,
} from './router';

const iso = (value: Date | null) => (value === null ? null : value.toISOString());

/**
 * The affiliate's own routes (001/FR-037, 002/FR-020, AC-037.1): the account owner activates a
 * code, reads clicks, commissions and payouts, and requests a payout; anyone's browser records a
 * click on a link, limited per address and answered the same whether or not the code exists.
 */
export default class AffiliateProgramController {
  readonly #program: AffiliateProgram;

  readonly #gate: CustomerGate;

  readonly #limits: AttemptLimits;

  readonly #link: (code: string) => string;

  constructor(
    program: AffiliateProgram,
    gate: CustomerGate,
    limits: AttemptLimits,
    link: (code: string) => string,
  ) {
    this.#program = program;
    this.#gate = gate;
    this.#limits = limits;
    this.#link = link;
  }

  #body(result: ProgramResult<{ affiliate: ProgramView | null }>): ApiResponse {
    return answer(result, (value) => ({
      affiliate: value.affiliate === null ? null : {
        ...value.affiliate,
        link: this.#link(value.affiliate.code),
        createdAt: value.affiliate.createdAt.toISOString(),
        commissions: value.affiliate.commissions.map((row) => ({
          ...row, createdAt: row.createdAt.toISOString(),
        })),
        payouts: value.affiliate.payouts.map((row) => ({
          ...row, requestedAt: row.requestedAt.toISOString(), paidAt: iso(row.paidAt),
        })),
      },
    }));
  }

  /** GET /v1/app/affiliate */
  view(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => this.#body(
      await this.#program.view(customer.accountId),
    ));
  }

  /** POST /v1/app/affiliate */
  activate(request: ApiRequest): Promise<ApiResponse> {
    const parsed = activateAffiliateSchema.safeParse(request.body);
    if (!parsed.success) {
      return Promise.resolve(fail(400, 'validation_failed', ['code']));
    }
    return this.#gate.run(request, async (customer) => this.#body(
      await this.#program.activate(customer.accountId, parsed.data.code),
    ));
  }

  /** POST /v1/app/affiliate/payouts */
  requestPayout(request: ApiRequest): Promise<ApiResponse> {
    const parsed = payoutRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return Promise.resolve(fail(400, 'validation_failed', ['amountCents']));
    }
    return this.#gate.run(request, async (customer) => this.#body(
      await this.#program.requestPayout(customer.accountId, parsed.data.amountCents),
    ));
  }

  /** POST /v1/public/affiliates/:code/clicks */
  async click(request: ApiRequest): Promise<ApiResponse> {
    if (!await this.#limits.allow('affiliate_click', addressOf(request))) {
      return rateLimited;
    }
    await this.#program.recordClick(request.params?.code ?? '');
    return { status: 204, body: null };
  }
}
