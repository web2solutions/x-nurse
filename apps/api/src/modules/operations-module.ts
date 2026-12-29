import {
  DatabaseHealth, HttpPtaxSource, PostgresJobRuns, PostgresLabProposalStore,
  PostgresOperationsStore, PostgresSessionStore,
} from '@x-nurse/adapters';
import {
  HourlyRateRefresh, OperationsDesk, SitePagesDesk, TrainingSessions,
} from '@x-nurse/application';
import { contentGroups, operationsPaths, sitePagesSchema } from '@x-nurse/contracts';
import HealthController from '../health-controller';
import OperationsController from '../operations-controller';
import Router, { type Route } from '../router';
import SitePagesController from '../site-pages-controller';
import type SharedServices from '../shared-services';
import type Module from './module';

/** Health of the API and the jobs that an operator or the scheduler runs. */
export default class OperationsModule implements Module {
  readonly #health: HealthController;

  readonly #operations: OperationsController;

  readonly #sitePages: SitePagesController;

  constructor(shared: SharedServices) {
    const {
      clock, config, database, deviceAlertTick, fetchImpl, operators, ports, readCache,
      saveAudit, siteCaller, siteRefresh, vault,
    } = shared;
    this.#health = new HealthController(new DatabaseHealth(database));
    // The jobs a super admin may run again (003/FR-019): the same work the scheduler runs.
    const operationsStore = new PostgresOperationsStore(database);
    // The hourly USD-BRL refresh (002/FR-012): the Central Bank PTAX source and one automatic
    // rate row per bulletin hour; a failed source keeps the last rate and its time.
    const hourlyRateRefresh = new HourlyRateRefresh({
      source: new HttpPtaxSource(fetchImpl, config.ptaxUrl),
      store: operationsStore,
      clock,
    });
    this.#operations = new OperationsController(new OperationsDesk({
      store: operationsStore,
      report: shared.report,
      jobs: [{
        name: 'training-drafts',
        run: async () => ({
          affected: await new PostgresSessionStore(database, null).deleteStaleDrafts(
            new Date(clock.now().getTime() - TrainingSessions.draftLifetimeMs),
          ),
          failures: 0,
        }),
      }, {
        // The retry sweep of the site refresh queue (002/FR-024); pg_cron calls the same work
        // through POST /v1/jobs/site-refresh.
        name: 'site-refresh',
        run: () => siteRefresh.sweep(),
      }, {
        // The hourly PTAX refresh (002/FR-012); pg_cron calls the same work through
        // POST /v1/jobs/exchange-rate.
        name: 'exchange-rate',
        run: () => hourlyRateRefresh.run(),
      }, {
        // The device-alerts tick (001/FR-047); pg_cron calls the same work through
        // POST /v1/jobs/device-alerts.
        name: 'device-alerts',
        run: async () => {
          const result = await deviceAlertTick.run();
          return { affected: result.affected, failures: result.failures };
        },
      }, {
        // The 5-day expiry of sealed lab result proposals (001/FR-040, AC-040.3); pg_cron
        // calls the same work through POST /v1/jobs/exam-proposal-expiry.
        name: 'exam-proposal-expiry',
        run: async () => ({
          affected: await new PostgresLabProposalStore(database, vault)
            .deleteExpired(clock.now()),
          failures: 0,
        }),
      }],
      ids: ports.ids,
      clock,
      saveAudit,
    }), operators, {
      refresh: siteRefresh,
      jobRuns: new PostgresJobRuns(database),
      jobSecret: config.jobSecret,
      clock,
      ids: ports.ids,
    }, hourlyRateRefresh);
    this.#sitePages = new SitePagesController(new SitePagesDesk({
      generator: {
        state: async () => sitePagesSchema.parse(await siteCaller.state()),
        generate: (target: string) => siteCaller.generate(target),
      },
      clearCache: async () => { await readCache?.clear(contentGroups); },
      clock,
      saveAudit,
    }), operators);
  }

  routes(): Route[] {
    return new Router()
      .add('GET', '/v1/health', () => this.#health.get())
      .add('GET', operationsPaths.adminJobs, (request) => this.#operations.jobs(request))
      .add('POST', operationsPaths.adminJobRerun, (request) => this.#operations.rerun(request))
      .add('GET', operationsPaths.adminSiteRefresh, (request) => (
        this.#operations.siteRefreshStatus(request)
      ))
      .add('GET', operationsPaths.adminSitePages, (request) => this.#sitePages.state(request))
      .add('POST', operationsPaths.adminSitePages, (request) => this.#sitePages.act(request))
      .add('POST', operationsPaths.jobSiteRefresh, (request) => (
        this.#operations.sweepSiteRefresh(request)
      ))
      .add('POST', operationsPaths.jobExchangeRate, (request) => (
        this.#operations.refreshExchangeRate(request)
      ))
      .add('GET', operationsPaths.adminRates, (request) => this.#operations.rates(request))
      .add('POST', operationsPaths.adminRates, (request) => this.#operations.setManualRate(request))
      .routes();
  }
}
