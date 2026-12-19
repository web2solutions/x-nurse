import type { GrantRead, NutritionGrant } from '@x-nurse/application';
import {
  grantInviteSchema, grantPeriodInputSchema, grantSectionsInputSchema,
} from '@x-nurse/contracts';
import NutritionGate, { done, fail, ok } from './nutrition-gate';
import type NutritionServices from './nutrition-services';
import type { ApiRequest, ApiResponse } from './router';

/**
 * The access a member gives to their own nutrition (021/FR-022 to FR-027). The account comes from
 * the token only, so a group owner cannot open the nutrition of another member.
 */
export default class NutritionGrantController {
  readonly #services: NutritionServices;

  readonly #gate: NutritionGate;

  constructor(deps: {
    services: NutritionServices; accountOf: (token: string) => string | null;
  }) {
    this.#services = deps.services;
    this.#gate = new NutritionGate(deps.accountOf);
  }

  async list(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => ok({
      grants: (await this.#services.grants.current(memberId)).map(NutritionGrantController.grant),
    }));
  }

  async invite(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, grantInviteSchema, async (memberId, input) => {
      const { token, grant } = await this.#services.grants.invite(memberId, input);
      return ok({ token, grant: NutritionGrantController.grant(grant) }, 201);
    });
  }

  async confirm(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.remove(request, (memberId, id) => (
      this.#services.grantStore.confirm(memberId, id)
    ));
  }

  async renew(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, grantPeriodInputSchema, async (memberId, { periodDays }) => {
      const id = NutritionGate.id(request);
      return id !== null && await this.#services.grantStore.renew(memberId, id, periodDays)
        ? done : fail(404, 'not_found');
    });
  }

  async setSections(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, grantSectionsInputSchema, async (memberId, { sections }) => {
      const id = NutritionGate.id(request);
      return id !== null && await this.#services.grants.setSections(memberId, id, sections)
        ? done : fail(404, 'not_found');
    });
  }

  async end(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.remove(request, (memberId, id) => (
      this.#services.grantStore.end(memberId, id)
    ));
  }

  async reads(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => ok({
      reads: (await this.#services.grants.history(memberId)).map(NutritionGrantController.read),
    }));
  }

  static grant(this: void, grant: NutritionGrant) {
    return {
      ...grant,
      createdAt: grant.createdAt.toISOString(),
      inviteExpiresAt: grant.inviteExpiresAt.toISOString(),
      confirmedAt: grant.confirmedAt?.toISOString() ?? null,
      expiresAt: grant.expiresAt?.toISOString() ?? null,
      endedAt: grant.endedAt?.toISOString() ?? null,
    };
  }

  static read(this: void, read: GrantRead) {
    return { ...read, readAt: read.readAt.toISOString() };
  }
}
