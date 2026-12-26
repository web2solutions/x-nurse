import { PostgresAffiliateProgramStore, PostgresAffiliateStore } from '@x-nurse/adapters';
import { AffiliateDesk, AffiliateProgram } from '@x-nurse/application';
import { affiliatePaths } from '@x-nurse/contracts';
import AffiliateController from '../affiliate-controller';
import AffiliateProgramController from '../affiliate-program-controller';
import Router, { type Route } from '../router';
import type SharedServices from '../shared-services';
import type Module from './module';

/** The affiliate desk of the operators and the program of the customer. */
export default class AffiliateModule implements Module {
  readonly #affiliates: AffiliateController;

  readonly #affiliateProgram: AffiliateProgramController;

  constructor(shared: SharedServices) {
    const {
      clock, config, database, gate, limits, operators, ports, saveAudit,
    } = shared;
    const affiliateLink = (code: string) => `${config.siteOrigin}/convite/${encodeURIComponent(code)}`;
    this.#affiliates = new AffiliateController(new AffiliateDesk({
      store: new PostgresAffiliateStore(database),
      clock,
      saveAudit,
    }), operators, affiliateLink);
    this.#affiliateProgram = new AffiliateProgramController(new AffiliateProgram({
      store: new PostgresAffiliateProgramStore(database), ids: ports.ids, clock,
    }), gate, limits, affiliateLink);
  }

  routes(): Route[] {
    return new Router()
      .add('GET', affiliatePaths.adminAffiliates, (request) => this.#affiliates.list(request))
      .add('GET', affiliatePaths.adminAffiliate, (request) => this.#affiliates.detail(request))
      .add('POST', affiliatePaths.adminCommission, (request) => (
        this.#affiliates.commission(request)
      ))
      .add('POST', affiliatePaths.adminPayout, (request) => this.#affiliates.payout(request))
      .add('PUT', affiliatePaths.adminCommissionSetting, (request) => (
        this.#affiliates.setCommission(request)
      ))
      .add('GET', affiliatePaths.appAffiliate, (request) => this.#affiliateProgram.view(request))
      .add('POST', affiliatePaths.appAffiliate, (request) => (
        this.#affiliateProgram.activate(request)
      ))
      .add('POST', affiliatePaths.appPayouts, (request) => (
        this.#affiliateProgram.requestPayout(request)
      ))
      .add('POST', affiliatePaths.publicClick, (request) => this.#affiliateProgram.click(request))
      .routes();
  }
}
