import { PostgresBackofficeReadStore, PostgresRevealStore } from '@x-nurse/adapters';
import {
  AccountSearch, AccountSupport, AuditQuery, DashboardSummary, DomainBi, GroupMembers,
  HealthReveals, OperatorAdmin,
} from '@x-nurse/application';
import {
  adminAuthPaths, auditPaths, backofficePaths, operatorPaths,
} from '@x-nurse/contracts';
import AdminAuthController from '../admin-auth-controller';
import AuditController from '../audit-controller';
import BackofficeReadsController from '../backoffice-reads-controller';
import OperatorAdminController from '../operator-admin-controller';
import RevealController from '../reveal-controller';
import Router, { type Route } from '../router';
import type SharedServices from '../shared-services';
import type Module from './module';

/** Sign-in and administration of the operators, their searches, and the audit trail. */
export default class OperatorModule implements Module {
  readonly #admin: AdminAuthController;

  readonly #operatorAdmin: OperatorAdminController;

  readonly #audit: AuditController;

  readonly #reads: BackofficeReadsController;

  readonly #reveal: RevealController;

  constructor(shared: SharedServices) {
    const {
      auditStore, clock, config, database, limits, mailer, operatorStore, operators, ports,
      saveAudit, vault,
    } = shared;
    this.#admin = new AdminAuthController(operators, limits);
    const { backofficeOrigin } = config;
    this.#operatorAdmin = new OperatorAdminController(
      new OperatorAdmin({
        directory: operatorStore,
        signInStore: operatorStore,
        mailer,
        inviteLink: backofficeOrigin === null
          ? null
          : (token) => `${backofficeOrigin}/convite#${token}`,
        tokens: ports.tokens,
        ids: ports.ids,
        clock,
        hasher: ports.hasher,
        breached: ports.breached,
        logs: ports.logs,
        saveAudit,
      }),
      operators,
      limits,
    );
    this.#audit = new AuditController(
      new AuditQuery(auditStore, clock),
      operators,
    );
    const readsStore = new PostgresBackofficeReadStore(database);
    this.#reads = new BackofficeReadsController(
      new AccountSearch(readsStore, (row) => readsStore.audit(row), clock),
      new DashboardSummary(readsStore, (row) => readsStore.audit(row), clock),
      operators,
      new AccountSupport(ports, (row) => readsStore.audit(row)),
      new GroupMembers(readsStore, (row) => readsStore.audit(row), clock),
      new DomainBi(readsStore, (row) => readsStore.audit(row), clock),
    );
    this.#reveal = new RevealController(new HealthReveals({
      store: new PostgresRevealStore(database),
      vault,
      ids: ports.ids,
      clock,
      saveAudit,
    }), operators);
  }

  routes(): Route[] {
    return new Router()
      .add('POST', adminAuthPaths.signIn, (request) => this.#admin.signIn(request))
      .add('POST', adminAuthPaths.enroll, (request) => this.#admin.enroll(request))
      .add('POST', adminAuthPaths.removeFactor, (request) => this.#admin.removeFactor(request))
      .add('POST', adminAuthPaths.signOut, (request) => this.#admin.signOut(request))
      .add('POST', adminAuthPaths.renew, (request) => this.#admin.renew(request))
      .add('GET', adminAuthPaths.me, (request) => this.#admin.me(request))
      .add('POST', operatorPaths.acceptInvite, (request) => (
        this.#operatorAdmin.acceptInvite(request)
      ))
      .add('GET', operatorPaths.adminOperators, (request) => this.#operatorAdmin.list(request))
      .add('POST', operatorPaths.adminOperators, (request) => this.#operatorAdmin.invite(request))
      .add('POST', operatorPaths.adminOperatorInvite, (request) => (
        this.#operatorAdmin.resendInvite(request)
      ))
      .add('PUT', operatorPaths.adminOperatorRoles, (request) => (
        this.#operatorAdmin.setRoles(request)
      ))
      .add('PUT', operatorPaths.adminOperatorActive, (request) => (
        this.#operatorAdmin.setActive(request)
      ))
      .add('GET', auditPaths.adminAudit, (request) => this.#audit.entries(request))
      .add('GET', auditPaths.adminAuditExport, (request) => this.#audit.export(request))
      .add('GET', backofficePaths.adminAccounts, (request) => this.#reads.accounts(request))
      .add('GET', backofficePaths.adminAccountMembers, (request) => (
        this.#reads.accountMembers(request)
      ))
      .add('POST', backofficePaths.adminResendConfirmation, (request) => (
        this.#reads.resendConfirmation(request)
      ))
      .add('POST', backofficePaths.adminSendRecovery, (request) => (
        this.#reads.sendRecovery(request)
      ))
      .add('GET', backofficePaths.adminAccountReveals, (request) => this.#reveal.list(request))
      .add('POST', backofficePaths.adminAccountReveals, (request) => this.#reveal.reveal(request))
      .add('GET', backofficePaths.adminReveal, (request) => this.#reveal.read(request))
      .add('PUT', backofficePaths.adminRevealMinutes, (request) => this.#reveal.setMinutes(request))
      .add('GET', backofficePaths.adminDashboard, (request) => this.#reads.dashboard(request))
      .add('GET', backofficePaths.adminBiNutrition, (request) => this.#reads.nutritionBi(request))
      .add('GET', backofficePaths.adminBiPharmacology, (request) => this.#reads.pharmacologyBi(request))
      .add('GET', backofficePaths.adminBiSports, (request) => this.#reads.sportsBi(request))
      .add('GET', backofficePaths.adminBiHarm, (request) => this.#reads.harmBi(request))
      .routes();
  }
}
