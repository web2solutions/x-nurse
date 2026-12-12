import type {
  AffiliateDesk, AffiliateDetail, AffiliateSummary, OperatorSignIn,
} from '@x-nurse/application';
import {
  commissionDecisionSchema, commissionSettingSchema, payoutDecisionSchema,
} from '@x-nurse/contracts';
import {
  answer, asOperator, fail, uuidPattern,
} from './operator-call';
import type { ApiRequest, ApiResponse } from './router';

const iso = (value: Date | null) => (value === null ? null : value.toISOString());
const day = (value: string) => new Date(`${value}T12:00:00Z`);

/** Affiliate finance routes (003/FR-016, FR-017, AC-017.1). */
export default class AffiliateController {
  readonly #desk: AffiliateDesk;

  readonly #operators: OperatorSignIn;

  readonly #link: (code: string) => string;

  constructor(desk: AffiliateDesk, operators: OperatorSignIn, link: (code: string) => string) {
    this.#desk = desk;
    this.#operators = operators;
    this.#link = link;
  }

  #summary(affiliate: AffiliateSummary) {
    return {
      ...affiliate, link: this.#link(affiliate.code), createdAt: affiliate.createdAt.toISOString(),
    };
  }

  #detail(affiliate: AffiliateDetail) {
    return {
      ...this.#summary(affiliate),
      commissions: affiliate.commissions.map((entry) => ({
        ...entry,
        createdAt: entry.createdAt.toISOString(),
        decidedAt: iso(entry.decidedAt),
        paidAt: iso(entry.paidAt),
      })),
      payouts: affiliate.payouts.map((entry) => ({
        ...entry,
        requestedAt: entry.requestedAt.toISOString(),
        decidedAt: iso(entry.decidedAt),
        paidAt: iso(entry.paidAt),
      })),
    };
  }

  /** GET /v1/admin/affiliates */
  list(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#desk.list(operator),
      (value) => ({
        affiliates: value.affiliates.map((entry) => this.#summary(entry)),
        commissionCents: value.commissionCents,
      }),
    ));
  }

  /** PUT /v1/admin/affiliate-commission */
  setCommission(request: ApiRequest): Promise<ApiResponse> {
    const parsed = commissionSettingSchema.safeParse(request.body);
    if (!parsed.success) {
      return Promise.resolve(fail(400, 'validation_failed', ['commissionCents']));
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#desk.setCommission(operator, parsed.data.commissionCents),
      (value) => ({
        affiliates: value.affiliates.map((entry) => this.#summary(entry)),
        commissionCents: value.commissionCents,
      }),
    ));
  }

  /** GET /v1/admin/affiliates/:id */
  async detail(request: ApiRequest): Promise<ApiResponse> {
    const id = request.params?.id ?? '';
    if (!uuidPattern.test(id)) {
      return fail(404, 'not_found');
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#desk.detail(operator, id),
      (value) => this.#detail(value.affiliate),
    ));
  }

  /** POST /v1/admin/affiliates/:id/commissions/:item */
  async commission(request: ApiRequest): Promise<ApiResponse> {
    const ids = AffiliateController.#ids(request);
    const input = commissionDecisionSchema.safeParse(request.body);
    if (!ids) {
      return fail(404, 'not_found');
    }
    if (!input.success) {
      return fail(400, 'validation_failed', ['action']);
    }
    const decision = input.data.action === 'pay'
      ? { action: 'pay' as const, paidAt: day(input.data.paidAt) }
      : input.data;
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#desk.decideCommission(operator, ids.id, ids.item, decision),
      (value) => this.#detail(value.affiliate),
    ));
  }

  /** POST /v1/admin/affiliates/:id/payouts/:item */
  async payout(request: ApiRequest): Promise<ApiResponse> {
    const ids = AffiliateController.#ids(request);
    const input = payoutDecisionSchema.safeParse(request.body);
    if (!ids) {
      return fail(404, 'not_found');
    }
    if (!input.success) {
      return fail(400, 'validation_failed', ['action']);
    }
    const decision = input.data.action === 'pay'
      ? {
        action: 'pay' as const,
        paidAt: day(input.data.paidAt),
        externalReference: input.data.externalReference,
      }
      : input.data;
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#desk.decidePayout(operator, ids.id, ids.item, decision),
      (value) => this.#detail(value.affiliate),
    ));
  }

  static #ids(request: ApiRequest): { id: string; item: string } | null {
    const id = request.params?.id ?? '';
    const item = request.params?.item ?? '';
    return uuidPattern.test(id) && uuidPattern.test(item) ? { id, item } : null;
  }
}
