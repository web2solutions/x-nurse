import type { LegalDocument, LegalDocuments, OperatorSignIn } from '@x-nurse/application';
import {
  legalAcceptInputSchema, legalKindSchema, legalPublishInputSchema,
} from '@x-nurse/contracts';
import type CustomerGate from './customer-gate';
import { answer, asOperator, fail } from './operator-call';
import type { ApiRequest, ApiResponse } from './router';

const view = (document: LegalDocument) => ({
  ...document, publishedAt: document.publishedAt.toISOString(),
});
const list = (documents: LegalDocument[]) => ({ documents: documents.map(view) });

/** Terms and privacy routes (003/FR-024): super admin publishing, public text, acceptance. */
export default class LegalController {
  readonly #legal: LegalDocuments;

  readonly #operators: OperatorSignIn;

  readonly #customers: CustomerGate;

  constructor(legal: LegalDocuments, operators: OperatorSignIn, customers: CustomerGate) {
    this.#legal = legal;
    this.#operators = operators;
    this.#customers = customers;
  }

  /** GET /v1/admin/legal */
  history(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#legal.history(operator),
      (value) => list(value.documents),
    ));
  }

  /** POST /v1/admin/legal/:kind */
  async publish(request: ApiRequest): Promise<ApiResponse> {
    const kind = legalKindSchema.safeParse(request.params?.kind);
    const input = legalPublishInputSchema.safeParse(request.body);
    if (!kind.success) {
      return fail(404, 'not_found');
    }
    if (!input.success) {
      return fail(400, 'validation_failed', [
        ...new Set(input.error.issues.map((issue) => String(issue.path[0] ?? 'body'))),
      ]);
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#legal.publish(operator, kind.data, {
        bodyPt: input.data.bodyPt,
        bodyEn: input.data.bodyEn,
        changeNote: input.data.changeNote ?? null,
      }),
      (value) => ({ ...list(value.documents), siteRefresh: value.siteRefresh }),
      201,
    ));
  }

  /** GET /v1/public/legal — no session. */
  async current(): Promise<ApiResponse> {
    return { status: 200, body: list(await this.#legal.current()) };
  }

  /** GET /v1/app/legal/pending */
  pending(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async (customer) => ({
      status: 200, body: list(await this.#legal.pending(customer.accountId)),
    }), 'member');
  }

  /** POST /v1/app/legal/accept — an outdated version answers 409 version_outdated. */
  accept(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async (customer) => {
      const input = legalAcceptInputSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', ['kind', 'version']);
      }
      return answer(
        await this.#legal.accept(customer.accountId, input.data.kind, input.data.version),
        (value) => list(value.pending),
      );
    }, 'member');
  }
}
