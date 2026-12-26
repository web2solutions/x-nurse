import { randomBytes } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  AesSecretBox, ApiLogin, ArgonHasher, authorizeAccess, bundledBreachedPasswords,
  createGmailTransport, createIdempotencyStore, createSequelize, DatabaseHealth,
  DiscardMailer, GmailMailer,
  HealthFieldVault,
  HmacAccessIssuer,
  MailpitMailer, nodeHmacSha1, PostgresAttemptStore, PostgresAuditStore, PostgresAuthStore,
  PostgresBackofficeReadStore, PostgresCatalogStore, PostgresGroupStore, PostgresInventoryStore,
  PostgresMemberProfileStore, PostgresMemberStore, PostgresOperatorStore,
  PostgresProfessionalStore, PostgresGrantedReadingStore, PostgresPrescriptionStore,
  PostgresPrescriptionAcceptance,
  accountTimeZone, PostgresRevealStore,
  PostgresDeletionStore, PostgresCoachStore, PostgresFeedbackStore, PostgresContentCategoryStore,
  PostgresMemberDirectory,
  PostgresEditorialStore, PostgresComparisonPairStore, PostgresLegalDocumentStore,
  PostgresRecommendationStore,
  PostgresAffiliateStore, PostgresOperationsStore, PostgresSessionStore,
  PostgresAffiliateProgramStore,
  PostgresScheduleStore, PostgresStackStore, PostgresHarmControlStore,
  PostgresCollateralStore,
  PostgresProductFactStore,
  PostgresGroupExportStore, PostgresProductProvenanceStore,
  RandomTokens, SystemClock, UuidSource, HttpGoogleIdTokenVerifier,
  PostgresSiteRefreshQueue, HttpSiteCaller, PostgresJobRuns, HttpPtaxSource, HttpLabelReader,
  ClaudeMealReader, FirstMealReader, WorkersAiMealReader,
  FileGrantIssuer, PostgresFileStore, PostgresLabStore, PostgresLabProposalStore,
  NodeStreamInflater, PostgresOrderStore, PostgresProgressStore,
  PostgresSharingStore, PostgresAlertsStore, PostgresReminderStore, PostgresAttendanceStore,
  WebPushSender, PostgresInjectionSiteStore,
} from '@x-nurse/adapters';
import {
  AcceptPrescription,
  ProfessionalAccounts, localDayIn, type MealReaderPort,
  AccountSearch, AccountSupport, AttemptLimits, AuditQuery, CatalogEditor, CloseAccount,
  CloseMember, CustomerRecovery, DeletionRequests, FeedbackDesk, ContentCategories, EditorialDesk,
  ComparisonPairs, LegalDocuments, AffiliateDesk, OperationsDesk, TrainingSessions,
  GuideRecommendations,
  AffiliateProgram, SiteRefresh, HourlyRateRefresh,
  CustomerSessions, CustomerSignUp, DashboardSummary, DoseSchedule, GroupExport, GroupMembers,
  GroupSettingsEditor, AlertPreferences, DeviceAlerts, DeviceAlertTick, DevicePush, GroupFeed,
  GroupProducts, NutritionReminderRun, ProductProvenance,
  HealthReveals, InjectionSites, InventoryKeeper, MemberDirectory, OperatorAdmin, OperatorSignIn,
  ProfileBook,
  LabBook, LabProposals, LabReader, OrderDesk, ProgressBook, ProtocolDesk, ProtocolProposal,
  RoutineWindows, SharingDesk, ItemProposal,
  type AuthPorts,
} from '@x-nurse/application';
import {
  professionalPaths, prescriptionPaths,
  adminAuthPaths, appAuthPaths, auditPaths, backofficePaths, catalogPaths,
  coachPaths, groupPaths, injectionSitePaths, inventoryPaths, memberPaths, nutritionPaths,
  operatorPaths, profilePaths, trainerPaths,
  schedulePaths, stackPaths, harmControlPaths, trainingPaths, deletionPaths, feedbackPaths,
  contentPaths, pairPaths,
  legalPaths, affiliatePaths, operationsPaths, reservedGuideSlugs,
  labPaths, orderPaths, progressPaths, sharingPaths, alertsPaths, attendancePaths,
} from '@x-nurse/contracts';
import type { Sequelize } from 'sequelize';
import ApiConfig, { type Env } from './api-config';
import ApiServer from './api-server';
import ClientAddress from './client-address';
import SecurityEvents from './security-events';
import AdminAuthController from './admin-auth-controller';
import AlertsController from './alerts-controller';
import AuditController from './audit-controller';
import AuthController from './auth-controller';
import BackofficeReadsController from './backoffice-reads-controller';
import CatalogController from './catalog-controller';
import StackController from './stack-controller';
import HarmControlController from './harm-control-controller';
import GroupController from './group-controller';
import GroupExportController from './group-export-controller';
import InjectionSitesController from './injection-sites-controller';
import MemberController from './member-controller';
import OperatorAdminController from './operator-admin-controller';
import ProfileController from './profile-controller';
import DeletionController from './deletion-controller';
import FeedbackController from './feedback-controller';
import AttendanceController from './attendance-controller';
import ContentController from './content-controller';
import EditorialController from './editorial-controller';
import PairsController from './pairs-controller';
import LegalController from './legal-controller';
import AffiliateController from './affiliate-controller';
import OperationsController from './operations-controller';
import AffiliateProgramController from './affiliate-program-controller';
import RevealController from './reveal-controller';
import HealthController from './health-controller';
import CustomerGate from './customer-gate';
import GroupProductsController from './group-products-controller';
import InventoryController from './inventory-controller';
import NutritionController from './nutrition-controller';
import NutritionDayController from './nutrition-day-controller';
import NutritionAssessmentController from './nutrition-assessment-controller';
import NutritionRoutineController from './nutrition-routine-controller';
import NutritionPlanController from './nutrition-plan-controller';
import NutritionEvolutionController from './nutrition-evolution-controller';
import NutritionGrantController from './nutrition-grant-controller';
import ProfessionalController from './professional-controller';
import NutritionDietController from './nutrition-diet-controller';
import PrescriptionController from './prescription-controller';
import NutritionServices from './nutrition-services';
import ScheduleController from './schedule-controller';
import ProgressController from './progress-controller';
import LabsController from './labs-controller';
import LabProposalsController from './lab-proposals-controller';
import OrdersController from './orders-controller';
import SharingController from './sharing-controller';
import FilesController from './files-controller';
import CoachController from './coach-controller';
import RecommendationController from './recommendation-controller';
import Router from './router';
import TrainerController from './trainer-controller';
import TrainingController from './training-controller';
import PublicCatalogProjection from './public-catalog-projection';
import PublicNameGuard from './public-name-guard';

export type OpenDatabase = (url: string) => Sequelize;

export type HttpFetch = (url: string, init: RequestInit) => Promise<Response>;

/** Composition root: the only place that wires adapters to controllers. */
export default class Container {
  readonly config: ApiConfig;

  readonly sequelize: Sequelize;

  readonly router: Router;

  readonly #securityEvents: SecurityEvents;

  constructor(env: Env, open: OpenDatabase = createSequelize, fetchImpl: HttpFetch = fetch) {
    this.config = new ApiConfig(env);
    this.sequelize = open(this.config.databaseUrl);
    const { config } = this;
    const health = new HealthController(new DatabaseHealth(this.sequelize));
    const clock = new SystemClock();
    const mailer = Container.#mailer(config, fetchImpl);
    const owner = config.mail.mode === 'gmail' ? config.mail.user : 'security@x-nurse.local';
    this.#securityEvents = new SecurityEvents(
      config.accessTokenSecret,
      (alert, reference) => mailer.sendSecurityAlert(owner, alert, reference),
    );
    const ports: AuthPorts = {
      store: new PostgresAuthStore(this.sequelize),
      clock,
      ids: new UuidSource(),
      hasher: new ArgonHasher(),
      tokens: new RandomTokens(),
      access: new HmacAccessIssuer(config.accessTokenSecret, 'app'),
      mailer,
      links: {
        confirmation: (token) => `${config.appOrigin}/confirmar#${token}`,
        recovery: (token) => `${config.appOrigin}/recuperar-senha#${token}`,
        emailChange: (token) => `${config.appOrigin}/confirmar-email#${token}`,
      },
      // Operational records (002/FR-032) go to the process log as JSON; no secrets inside.
      logs: { write: (record) => process.stderr.write(`${JSON.stringify(record)}\n`) },
      breached: bundledBreachedPasswords(),
      ...(config.google
        ? {
          google: new HttpGoogleIdTokenVerifier(
            config.google.clientId,
            config.google.tokenInfoUrl,
            fetchImpl as typeof fetch,
          ),
        }
        : {}),
    };
    const limits = new AttemptLimits(
      new PostgresAttemptStore(this.sequelize),
      clock,
      config.attemptLimitScale,
    );
    const signUp = new CustomerSignUp(ports);
    const sessions = new CustomerSessions(ports, signUp);
    const recovery = new CustomerRecovery(ports);
    const readAccess = (token: string) => {
      const result = authorizeAccess(token, 'app', config.accessTokenSecret, clock.now());
      return result.status === 'authorized' ? result.accountId : null;
    };
    const auth = new AuthController(signUp, sessions, recovery, readAccess, limits);
    const operatorStore = new PostgresOperatorStore(this.sequelize);
    const operators = new OperatorSignIn({
      store: operatorStore,
      box: new AesSecretBox(config.operatorSecretKey),
      clock,
      hasher: ports.hasher,
      tokens: ports.tokens,
      hmacSha1: nodeHmacSha1,
      secondFactor: config.mail.mode !== 'preview',
      mailer,
    });
    const admin = new AdminAuthController(operators, limits);
    const auditStore = new PostgresAuditStore(this.sequelize);
    const { backofficeOrigin } = config;
    const operatorAdmin = new OperatorAdminController(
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
        saveAudit: (row) => auditStore.audit(row),
      }),
      operators,
      limits,
    );
    const catalogStore = new PostgresCatalogStore(this.sequelize);
    const nameGuard = PublicNameGuard.load(env, env.HOME);
    // The signed site refresh between a public-content write and its confirmation (002/FR-024):
    // one call to the site, and a retry queue the sweep drains as app_job.
    const siteRefresh = new SiteRefresh(
      new PostgresSiteRefreshQueue(this.sequelize, 'app_operator', ports.ids),
      new HttpSiteCaller(
        fetchImpl,
        `${config.siteOrigin}/internal/refresh`,
        config.siteRefreshSecrets,
      ),
      clock,
    );
    const recommendations = new GuideRecommendations(
      new PostgresRecommendationStore(this.sequelize),
      ports.ids,
    );
    const recommendationRoutes = new RecommendationController(recommendations, operators);
    const editor = new CatalogEditor(catalogStore, clock, ports.ids, siteRefresh, recommendations);
    const catalog = new CatalogController(
      editor,
      operators,
      catalogStore.publicView(),
      new PublicCatalogProjection(nameGuard),
      new ProductProvenance(
        new PostgresProductProvenanceStore(this.sequelize, clock),
        catalogStore,
        clock,
      ),
    );
    const stacks = new StackController(
      new PostgresStackStore(this.sequelize),
      nameGuard,
      operators,
      editor,
    );
    const harmControl = new HarmControlController(
      new PostgresHarmControlStore(this.sequelize),
      operators,
      editor,
      new PostgresCollateralStore(this.sequelize),
      new PostgresProductFactStore(this.sequelize),
    );
    const gate = new CustomerGate(sessions, readAccess);
    const inventoryStore = new PostgresInventoryStore(this.sequelize);
    // One health-field key ring seals every health field at rest (002/T-114, decision 0012).
    const vault = new HealthFieldVault(config.healthFieldKeys);
    const professionalStore = new PostgresProfessionalStore(this.sequelize);
    const professionalSignIn = new OperatorSignIn({
      store: professionalStore,
      box: new AesSecretBox(config.operatorSecretKey),
      clock,
      hasher: ports.hasher,
      tokens: ports.tokens,
      hmacSha1: nodeHmacSha1,
      secondFactor: 'always',
      label: 'x-nurse profissional',
      mailer,
    });
    const attendance = new AttendanceController(
      new PostgresAttendanceStore(this.sequelize, vault),
      gate,
      operators,
      professionalSignIn,
    );
    const scheduleStore = new PostgresScheduleStore(this.sequelize, vault);
    const deletion = new DeletionController(new DeletionRequests({
      store: new PostgresDeletionStore(this.sequelize),
      closer: new CloseAccount(new PostgresCoachStore(this.sequelize)),
      memberCloser: new CloseMember(new PostgresMemberDirectory(this.sequelize)),
      mailer,
      link: (token) => `${config.appOrigin}/confirmar-exclusao#${token}`,
      tokens: ports.tokens,
      ids: ports.ids,
      clock,
      logs: ports.logs,
      saveAudit: (row) => auditStore.audit(row),
    }), operators, limits);
    const feedback = new FeedbackController(new FeedbackDesk({
      store: new PostgresFeedbackStore(this.sequelize),
      ids: ports.ids,
      clock,
      saveAudit: (row) => auditStore.audit(row),
    }), operators, gate);
    const content = new ContentController(new ContentCategories({
      store: new PostgresContentCategoryStore(this.sequelize),
      ids: ports.ids,
      clock,
      saveAudit: (row) => auditStore.audit(row),
    }), operators);
    const editorial = new EditorialController(new EditorialDesk({
      store: new PostgresEditorialStore(this.sequelize),
      ids: ports.ids,
      clock,
      saveAudit: (row) => auditStore.audit(row),
      site: siteRefresh,
      reservedArticleSlugs: reservedGuideSlugs,
      recommendations,
    }), operators);
    const affiliateLink = (code: string) => `${config.siteOrigin}/convite/${encodeURIComponent(code)}`;
    const affiliates = new AffiliateController(new AffiliateDesk({
      store: new PostgresAffiliateStore(this.sequelize),
      clock,
      saveAudit: (row) => auditStore.audit(row),
    }), operators, affiliateLink);
    const affiliateProgram = new AffiliateProgramController(new AffiliateProgram({
      store: new PostgresAffiliateProgramStore(this.sequelize), ids: ports.ids, clock,
    }), gate, limits, affiliateLink);
    // The jobs a super admin may run again (003/FR-019): the same work the scheduler runs.
    const operationsStore = new PostgresOperationsStore(this.sequelize);
    // The hourly USD-BRL refresh (002/FR-012): the Central Bank PTAX source and one automatic
    // rate row per bulletin hour; a failed source keeps the last rate and its time.
    const hourlyRateRefresh = new HourlyRateRefresh({
      source: new HttpPtaxSource(fetchImpl, config.ptaxUrl),
      store: operationsStore,
      clock,
    });
    // Device alerts (001/FR-025, FR-047; 002/FR-011): the feed derives on read, the preference
    // gates the tick, and without VAPID keys the sender is null — the feature stays off.
    const alertsStore = new PostgresAlertsStore(this.sequelize);
    const pushSender = config.pushVapid === null ? null : new WebPushSender(config.pushVapid);
    const deviceAlertTick = new DeviceAlertTick([
      new DeviceAlerts({
        store: alertsStore,
        sender: pushSender,
        clock,
        payload: { title: 'Lembrete de dose', body: 'Uma dose do grupo está na janela.' },
      }),
      new NutritionReminderRun({
        store: new PostgresReminderStore(this.sequelize),
        push: new DevicePush(alertsStore, pushSender),
        clock,
        messages: {
          meal: { title: 'Hora da refeição', body: 'Abra o diário e registre.', topic: 'meal' },
          water: { title: 'Hora da água', body: 'Abra o dia e some o que beber.', topic: 'water' },
        },
      }),
    ]);
    const operations = new OperationsController(new OperationsDesk({
      store: operationsStore,
      jobs: [{
        name: 'training-drafts',
        run: async () => ({
          affected: await new PostgresSessionStore(this.sequelize, null).deleteStaleDrafts(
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
          affected: await new PostgresLabProposalStore(this.sequelize, vault)
            .deleteExpired(clock.now()),
          failures: 0,
        }),
      }],
      ids: ports.ids,
      clock,
      saveAudit: (row) => auditStore.audit(row),
    }), operators, {
      refresh: siteRefresh,
      jobRuns: new PostgresJobRuns(this.sequelize),
      jobSecret: config.jobSecret,
      clock,
      ids: ports.ids,
    }, hourlyRateRefresh);
    const legal = new LegalController(new LegalDocuments({
      store: new PostgresLegalDocumentStore(this.sequelize),
      clock,
      saveAudit: (row) => auditStore.audit(row),
      site: siteRefresh,
    }), operators, gate);
    const pairs = new PairsController(new ComparisonPairs({
      store: new PostgresComparisonPairStore(this.sequelize),
      ids: ports.ids,
      clock,
      saveAudit: (row) => auditStore.audit(row),
    }), operators);
    const reveal = new RevealController(new HealthReveals({
      store: new PostgresRevealStore(this.sequelize),
      vault,
      ids: ports.ids,
      clock,
      saveAudit: (row) => auditStore.audit(row),
    }), operators);
    const inventory = new InventoryController(
      new InventoryKeeper(
        inventoryStore,
        catalogStore.publicView(),
        clock,
        ports.ids,
        scheduleStore,
      ),
      new ItemProposal(
        config.labelReader === null
          ? null
          : new HttpLabelReader(fetchImpl, config.labelReader.endpoint, config.labelReader.key),
      ),
      gate,
    );
    // The household catalog (001/FR-006, decision 0019 item 17): group reads and compounded
    // product creation run as the customer role, scoped to the group by row-level security.
    const groupProducts = new GroupProductsController(
      new GroupProducts(catalogStore.groupView(), clock, ports.ids),
      gate,
    );
    const doseSchedule = new DoseSchedule(
      scheduleStore,
      inventoryStore,
      clock,
      ports.ids,
      scheduleStore,
    );
    // The member's injection sites and the per-substance rotation suggestion (001/FR-022,
    // FR-044; decision 0019 item 18, XNU-175).
    const injectionSites = new InjectionSites(
      new PostgresInjectionSiteStore(this.sequelize),
      doseSchedule,
      ports.ids,
    );
    const injectionSitesRoutes = new InjectionSitesController(injectionSites, gate);
    // The five coming-soon modules of 012: files sealed in Postgres (decision 0025) with
    // one-hour signed download grants, then progress, labs, orders, and sharing on top.
    const fileStore = new PostgresFileStore(this.sequelize, vault);
    const fileGrants = new FileGrantIssuer(config.accessTokenSecret, clock);
    const files = new FilesController(fileStore, fileGrants);
    const progress = new ProgressController(
      new ProgressBook(
        new PostgresProgressStore(this.sequelize, vault),
        fileStore,
        fileGrants,
        ports.ids,
        clock,
      ),
      gate,
    );
    const labBook = new LabBook(
      new PostgresLabStore(this.sequelize, vault),
      fileStore,
      fileGrants,
      ports.ids,
      clock,
    );
    const labs = new LabsController(labBook, gate);
    // Sealed lab result proposals (001/FR-040, decision 0019 item 19): one store serves the
    // customer routes as app_customer and the expiry sweep as app_job; the reading is local
    // (002/FR-014), never sent to an outside model.
    const labProposalStore = new PostgresLabProposalStore(this.sequelize, vault);
    const labProposals = new LabProposals({
      store: labProposalStore,
      expiry: labProposalStore,
      files: fileStore,
      grants: fileGrants,
      book: labBook,
      reader: new LabReader(new NodeStreamInflater()),
      ids: ports.ids,
      clock,
    });
    const labProposalRoutes = new LabProposalsController(labProposals, gate, {
      jobSecret: config.jobSecret,
      jobRuns: new PostgresJobRuns(this.sequelize),
      ids: ports.ids,
      clock,
    });
    const orders = new OrdersController(
      new OrderDesk(
        new PostgresOrderStore(this.sequelize),
        catalogStore.publicView(),
        ports.ids,
        clock,
      ),
      gate,
    );
    const sharingStore = new PostgresSharingStore(this.sequelize);
    const sharing = new SharingController(
      new SharingDesk(sharingStore, sharingStore, scheduleStore, ports.ids, ports.tokens, clock),
      gate,
    );
    const schedule = new ScheduleController(
      doseSchedule,
      injectionSites,
      new ProtocolDesk(scheduleStore, inventoryStore, clock),
      new ProtocolProposal(),
      new RoutineWindows(scheduleStore),
      gate,
      // 002/T-109, decision 0019 item 8: the idempotent dose confirmation, 24 h after the first
      // request.
      {
        store: createIdempotencyStore(this.sequelize),
        clock,
        ttlMs: 24 * 60 * 60 * 1000,
      },
    );
    const coach = new CoachController({
      sequelize: this.sequelize, gate, sessions, operators,
    });
    const alerts = new AlertsController(
      new GroupFeed(alertsStore),
      new AlertPreferences(alertsStore, ports.ids),
      gate,
      {
        alerts: deviceAlertTick,
        jobRuns: new PostgresJobRuns(this.sequelize),
        jobSecret: config.jobSecret,
        clock,
        ids: ports.ids,
      },
      config.pushVapid?.publicKey ?? null,
    );
    const memberStore = new PostgresMemberStore(this.sequelize);
    const members = new MemberController(
      new MemberDirectory(memberStore, memberStore, ports.tokens, clock, ports.ids),
      doseSchedule,
      gate,
    );
    const group = new GroupController(
      new GroupSettingsEditor(new PostgresGroupStore(this.sequelize)),
      gate,
    );
    const groupExport = new GroupExportController(
      new GroupExport(
        new PostgresGroupExportStore(this.sequelize, fileStore, vault),
        clock,
        ports.ids,
        ports.tokens,
      ),
      sessions,
      gate,
    );
    const profile = new ProfileController(
      new ProfileBook(
        new PostgresMemberProfileStore(this.sequelize, vault),
        clock,
      ),
      gate,
    );
    const audit = new AuditController(
      new AuditQuery(auditStore, clock),
      operators,
    );
    const readsStore = new PostgresBackofficeReadStore(this.sequelize);
    const reads = new BackofficeReadsController(
      new AccountSearch(readsStore, (row) => readsStore.audit(row), clock),
      new DashboardSummary(readsStore, (row) => readsStore.audit(row), clock),
      operators,
      new AccountSupport(ports, (row) => readsStore.audit(row)),
      new GroupMembers(readsStore, (row) => readsStore.audit(row), clock),
    );
    const training = new TrainingController({
      sequelize: this.sequelize,
      clock,
      ids: ports.ids,
      accountOf: (token) => {
        const result = authorizeAccess(token, 'app', config.accessTokenSecret, clock.now());
        return result.status === 'authorized' ? result.accountId : null;
      },
      operators,
      attempts: limits,
      operatorStore,
      hasher: ports.hasher,
      audit: (row) => catalogStore.audit(row),
      jobSecret: config.jobSecret,
      newFollowCode: () => randomBytes(6).toString('base64url'),
    });
    const trainer = new TrainerController({
      sequelize: this.sequelize,
      clock,
      ids: ports.ids,
      accountOf: (token) => {
        const result = authorizeAccess(token, 'app', config.accessTokenSecret, clock.now());
        return result.status === 'authorized' ? result.accountId : null;
      },
    });
    const nutritionServices = new NutritionServices({
      sequelize: this.sequelize,
      clock,
      vault,
      mealReader: Container.#mealReader(config, fetchImpl),
    });
    const professional = new ProfessionalController({
      accounts: new ProfessionalAccounts({
        directory: professionalStore,
        mailer,
        passwordLink: (token) => `${config.appOrigin}/profissional/senha#${token}`,
        tokens: ports.tokens,
        ids: ports.ids,
        clock,
        hasher: ports.hasher,
        breached: ports.breached,
        logs: ports.logs,
        saveAudit: (row) => auditStore.audit(row),
      }),
      signIn: professionalSignIn,
      operators,
      reading: new PostgresGrantedReadingStore(this.sequelize, vault),
      limits,
      tokens: ports.tokens,
      clock,
      timeZoneOf: (accountId) => accountTimeZone(this.sequelize, accountId),
      dayIn: (timeZone, at) => localDayIn(timeZone)(at),
    });
    const nutritionCaller = (token: string): string | null => {
      const result = authorizeAccess(token, 'app', config.accessTokenSecret, clock.now());
      return result.status === 'authorized' ? result.accountId : null;
    };
    // The redacted nutrition lines (008/FR-015) go to the process log as JSON.
    const nutritionLogs = {
      write: (record: Record<string, string>) => {
        process.stderr.write(`${JSON.stringify(record)}\n`);
      },
    };
    const nutrition = new NutritionController({
      sequelize: this.sequelize,
      clock,
      services: nutritionServices,
      saveAudit: (row) => auditStore.audit(row),
      accountOf: nutritionCaller,
      operators,
      logs: nutritionLogs,
    });
    const grants = new NutritionGrantController({
      services: nutritionServices, accountOf: nutritionCaller,
    });
    const nutritionDay = new NutritionDayController({
      services: nutritionServices, accountOf: nutritionCaller, logs: nutritionLogs,
    });
    const assessment = new NutritionAssessmentController({
      services: nutritionServices, accountOf: nutritionCaller,
    });
    const routine = new NutritionRoutineController({
      services: nutritionServices, accountOf: nutritionCaller,
    });
    const plan = new NutritionPlanController({
      services: nutritionServices, accountOf: nutritionCaller,
    });
    const evolution = new NutritionEvolutionController({
      services: nutritionServices, accountOf: nutritionCaller,
    });
    const diets = new NutritionDietController({
      services: nutritionServices, accountOf: nutritionCaller,
    });
    const prescriptions = new PrescriptionController({
      store: new PostgresPrescriptionStore(this.sequelize, vault),
      acceptance: new AcceptPrescription(
        new PostgresPrescriptionAcceptance(this.sequelize, vault),
      ),
      accountOf: nutritionCaller,
      professionalOf: async (token) => {
        const session = await professionalSignIn.session(token);
        return session?.id ?? null;
      },
    });
    this.router = new Router()
      .add('GET', '/v1/health', () => health.get())
      .add('POST', appAuthPaths.signUp, (request) => auth.signUp(request))
      .add('POST', appAuthPaths.confirm, (request) => auth.confirm(request))
      .add('POST', appAuthPaths.signIn, (request) => auth.signIn(request))
      .add('POST', appAuthPaths.google, (request) => auth.signInWithGoogle(request))
      .add('POST', appAuthPaths.renew, (request) => auth.renew(request))
      .add('GET', appAuthPaths.session, (request) => auth.session(request))
      .add('POST', appAuthPaths.signOut, (request) => auth.signOut(request))
      .add('POST', appAuthPaths.forgotPassword, (request) => auth.forgotPassword(request))
      .add('POST', appAuthPaths.resetPassword, (request) => auth.resetPassword(request))
      .add('POST', appAuthPaths.changePassword, (request) => auth.changePassword(request))
      .add('POST', appAuthPaths.changeEmail, (request) => auth.changeEmail(request))
      .add('POST', appAuthPaths.confirmEmailChange, (request) => auth.confirmEmailChange(request))
      .add('GET', appAuthPaths.sessions, (request) => auth.listSessions(request))
      .add('POST', appAuthPaths.endAllSessions, (request) => auth.endAllSessions(request))
      .add('POST', appAuthPaths.endSession, (request) => auth.endSession(request))
      .add('GET', appAuthPaths.me, (request) => auth.me(request))
      .add('POST', adminAuthPaths.signIn, (request) => admin.signIn(request))
      .add('POST', adminAuthPaths.enroll, (request) => admin.enroll(request))
      .add('POST', adminAuthPaths.removeFactor, (request) => admin.removeFactor(request))
      .add('POST', adminAuthPaths.signOut, (request) => admin.signOut(request))
      .add('GET', adminAuthPaths.me, (request) => admin.me(request))
      .add('POST', operatorPaths.acceptInvite, (request) => operatorAdmin.acceptInvite(request))
      .add('GET', operatorPaths.adminOperators, (request) => operatorAdmin.list(request))
      .add('POST', operatorPaths.adminOperators, (request) => operatorAdmin.invite(request))
      .add('POST', operatorPaths.adminOperatorInvite, (request) => operatorAdmin.resendInvite(request))
      .add('PUT', operatorPaths.adminOperatorRoles, (request) => operatorAdmin.setRoles(request))
      .add('PUT', operatorPaths.adminOperatorActive, (request) => operatorAdmin.setActive(request))
      .add('GET', catalogPaths.adminCategories, (request) => catalog.categories(request))
      .add('POST', catalogPaths.adminCategories, (request) => catalog.createCategory(request))
      .add('GET', catalogPaths.adminProducts, (request) => catalog.products(request))
      .add('POST', catalogPaths.adminProducts, (request) => catalog.create(request))
      .add('GET', catalogPaths.adminProduct, (request) => catalog.product(request))
      .add('PUT', catalogPaths.adminProduct, (request) => catalog.update(request))
      .add('POST', catalogPaths.adminPublish, (request) => catalog.publish(request))
      .add('POST', catalogPaths.adminArchive, (request) => catalog.archive(request))
      .add('GET', catalogPaths.adminHistory, (request) => catalog.history(request))
      .add('POST', catalogPaths.adminRestore, (request) => catalog.restore(request))
      .add('GET', catalogPaths.adminGroupProducts, (request) => catalog.groupProductsForReview(request))
      .add('POST', catalogPaths.adminReviewGroupProduct, (request) => catalog.reviewGroupProduct(request))
      .add('GET', catalogPaths.adminImportRuns, (request) => catalog.importRuns(request))
      .add('GET', catalogPaths.adminProvenanceIssues, (request) => catalog.provenanceIssues(request))
      .add('GET', catalogPaths.adminProductProvenance, (request) => catalog.provenance(request))
      .add('POST', catalogPaths.adminProductProvenanceConfirm, (request) => catalog.confirmProvenance(request))
      .add('GET', catalogPaths.appProducts, (request) => groupProducts.list(request))
      .add('POST', catalogPaths.appProducts, (request) => groupProducts.create(request))
      .add('GET', catalogPaths.publicProducts, (request) => catalog.publicProducts(request))
      .add('GET', catalogPaths.publicProduct, (request) => catalog.publicProduct(request))
      .add('GET', catalogPaths.publicCategories, () => catalog.publicCategories())
      .add('GET', stackPaths.publicStacks, () => stacks.list())
      .add('GET', stackPaths.publicStack, (request) => stacks.one(request.params?.slug ?? ''))
      .add('PUT', stackPaths.adminControl, (request) => stacks.mark(request))
      .add('GET', harmControlPaths.publicContexts, () => harmControl.published())
      .add('GET', harmControlPaths.publicCollaterals, () => harmControl.collaterals())
      .add('GET', harmControlPaths.productFacts, (request) => (
        harmControl.facts(request.params?.slug ?? '')))
      .add('GET', harmControlPaths.adminContexts, (request) => harmControl.list(request))
      .add('POST', harmControlPaths.adminContexts, (request) => harmControl.add(request))
      .add('GET', inventoryPaths.items, (request) => inventory.list(request, false))
      .add('GET', inventoryPaths.archive, (request) => inventory.list(request, true))
      .add('POST', inventoryPaths.items, (request) => inventory.add(request))
      .add('POST', inventoryPaths.proposals, (request) => inventory.propose(request))
      .add('POST', inventoryPaths.reconstitute, (request) => inventory.reconstitute(request))
      .add('POST', inventoryPaths.open, (request) => inventory.open(request))
      .add('POST', inventoryPaths.use, (request) => inventory.use(request))
      .add('POST', inventoryPaths.finish, (request) => inventory.finish(request))
      .add('PATCH', inventoryPaths.item, (request) => inventory.edit(request))
      .add('POST', inventoryPaths.discard, (request) => inventory.discard(request))
      .add('GET', schedulePaths.protocols, (request) => schedule.protocols(request))
      .add('POST', schedulePaths.protocols, (request) => schedule.create(request))
      .add('POST', schedulePaths.proposals, (request) => schedule.propose(request))
      .add('PATCH', schedulePaths.protocol, (request) => schedule.edit(request))
      .add('POST', schedulePaths.pause, (request) => schedule.setState(request, 'pause'))
      .add('POST', schedulePaths.resume, (request) => schedule.setState(request, 'resume'))
      .add('POST', schedulePaths.complete, (request) => schedule.setState(request, 'complete'))
      .add('DELETE', schedulePaths.protocol, (request) => schedule.remove(request))
      .add('POST', schedulePaths.reuse, (request) => schedule.reuse(request))
      .add('POST', schedulePaths.copy, (request) => schedule.copy(request))
      .add('PATCH', schedulePaths.detail, (request) => schedule.detail(request))
      .add('GET', schedulePaths.adherence, (request) => schedule.adherence(request))
      .add('GET', schedulePaths.adjustments, (request) => schedule.adjustments(request))
      .add('GET', progressPaths.records, (request) => progress.list(request))
      .add('PUT', progressPaths.day, (request) => progress.save(request))
      .add('DELETE', progressPaths.day, (request) => progress.remove(request))
      .add('POST', progressPaths.photos, (request) => progress.addPhoto(request))
      .add('DELETE', progressPaths.photo, (request) => progress.removePhoto(request))
      .add('GET', progressPaths.file, (request) => files.download(request))
      .add('GET', labPaths.exams, (request) => labs.list(request))
      .add('POST', labPaths.exams, (request) => labs.add(request))
      .add('GET', labPaths.exam, (request) => labs.one(request))
      .add('PUT', labPaths.exam, (request) => labs.edit(request))
      .add('DELETE', labPaths.exam, (request) => labs.remove(request))
      .add('GET', labPaths.examProposals, (request) => labProposalRoutes.list(request))
      .add('POST', labPaths.examProposals, (request) => labProposalRoutes.create(request))
      .add('POST', labPaths.examProposalConfirm, (request) => labProposalRoutes.confirm(request))
      .add('DELETE', labPaths.examProposal, (request) => labProposalRoutes.discard(request))
      .add('POST', labPaths.jobExamProposalExpiry, (request) => labProposalRoutes.sweepExpired(request))
      .add('GET', orderPaths.orders, (request) => orders.list(request))
      .add('POST', orderPaths.orders, (request) => orders.create(request))
      .add('POST', orderPaths.ship, (request) => orders.action(request, 'ship'))
      .add('POST', orderPaths.receive, (request) => orders.action(request, 'receive'))
      .add('POST', orderPaths.cancel, (request) => orders.action(request, 'cancel'))
      .add('GET', orderPaths.spending, (request) => orders.spending(request))
      .add('GET', orderPaths.rate, (request) => orders.rate(request))
      .add('GET', sharingPaths.view, (request) => sharing.view(request))
      .add('POST', sharingPaths.shareProtocol, (request) => sharing.shareProtocol(request))
      .add('POST', sharingPaths.revokeLink, (request) => sharing.revokeLink(request))
      .add('POST', sharingPaths.calendar, (request) => sharing.shareCalendar(request))
      .add('POST', sharingPaths.revokeCalendar, (request) => sharing.revokeCalendar(request))
      .add('GET', sharingPaths.publicProtocol, (request) => sharing.publicProtocol(request))
      .add('GET', sharingPaths.publicCalendar, (request) => sharing.publicCalendar(request))
      .add('GET', coachPaths.rank, (request) => coach.rank(request))
      .add('GET', coachPaths.cycleEstimate, (request) => coach.cycleBoard(request))
      .add('POST', coachPaths.cycleEstimatePreview, (request) => coach.cyclePreview(request))
      .add('GET', coachPaths.cycleEstimates, (request) => coach.savedEstimates(request))
      .add('POST', coachPaths.cycleEstimate, (request) => coach.cycleEstimate(request))
      .add('GET', coachPaths.memberCitations, (request) => coach.memberCitations(request))
      .add('GET', coachPaths.citations, (request) => coach.adminListCitations(request))
      .add('POST', coachPaths.citations, (request) => coach.adminCitations(request))
      .add('GET', coachPaths.exerciseVideo, (request) => coach.exerciseVideo(request))
      .add('GET', coachPaths.publicExerciseVideo, (request) => coach.publicExerciseVideo(request))
      .add('GET', coachPaths.publicCitations, (request) => coach.publicCitations(request))
      .add('GET', coachPaths.productRecommendations, (request) => recommendationRoutes.listProduct(request))
      .add('POST', coachPaths.productRecommendations, (request) => recommendationRoutes.saveProduct(request))
      .add('DELETE', coachPaths.productRecommendation, (request) => recommendationRoutes.removeProduct(request))
      .add('GET', coachPaths.articleRecommendations, (request) => recommendationRoutes.listArticle(request))
      .add('POST', coachPaths.articleRecommendations, (request) => recommendationRoutes.saveArticle(request))
      .add('DELETE', coachPaths.articleRecommendation, (request) => recommendationRoutes.removeArticle(request))
      .add('GET', coachPaths.publicProductRecommendations, (request) => recommendationRoutes.publicProduct(request))
      .add('GET', coachPaths.publicArticleRecommendations, (request) => recommendationRoutes.publicArticle(request))
      .add('POST', coachPaths.adminExerciseVideo, (request) => coach.adminExerciseVideo(request))
      .add('GET', coachPaths.posts, (request) => coach.posts(request))
      .add('POST', coachPaths.posts, (request) => coach.writePost(request))
      .add('PATCH', coachPaths.post, (request) => coach.revisePost(request))
      .add('DELETE', coachPaths.post, (request) => coach.removePost(request))
      .add('DELETE', coachPaths.account, (request) => coach.closeAccount(request))
      .add('DELETE', coachPaths.supportAccount, (request) => coach.supportCloseAccount(request))
      .add('GET', schedulePaths.today, (request) => schedule.today(request))
      .add('GET', schedulePaths.week, (request) => schedule.week(request))
      .add('GET', injectionSitePaths.sites, (request) => injectionSitesRoutes.list(request))
      .add('POST', injectionSitePaths.sites, (request) => injectionSitesRoutes.add(request))
      .add('POST', schedulePaths.batch, (request) => schedule.batch(request))
      .add('POST', schedulePaths.combinedInjection, (request) => schedule.decideCombined(request))
      .add('PATCH', schedulePaths.dose, (request) => schedule.editDose(request))
      .add('POST', schedulePaths.confirm, (request) => schedule.decide(request, 'confirm'))
      .add('POST', schedulePaths.reject, (request) => schedule.decide(request, 'reject'))
      .add('POST', schedulePaths.undo, (request) => schedule.decide(request, 'undo'))
      .add('GET', schedulePaths.windows, (request) => schedule.windows(request))
      .add('PUT', schedulePaths.windows, (request) => schedule.saveWindows(request))
      .add('PUT', schedulePaths.groupWindows, (request) => schedule.saveGroupWindows(request))
      .add('POST', schedulePaths.windowConfirm, (request) => schedule.decideWindow(request, 'confirm'))
      .add('POST', schedulePaths.windowReject, (request) => schedule.decideWindow(request, 'reject'))
      .add('GET', groupPaths.settings, (request) => group.read(request))
      .add('PUT', groupPaths.settings, (request) => group.change(request))
      .add('POST', groupPaths.export, (request) => groupExport.request(request))
      .add('GET', groupPaths.exportDownload, (request) => groupExport.download(request))
      .add('GET', profilePaths.profile, (request) => profile.read(request))
      .add('PUT', profilePaths.profile, (request) => profile.save(request))
      .add('GET', memberPaths.members, (request) => members.list(request))
      .add('POST', memberPaths.members, (request) => members.add(request))
      .add('PUT', memberPaths.member, (request) => members.change(request))
      .add('POST', memberPaths.invitation, (request) => members.invite(request))
      .add('POST', memberPaths.accept, (request) => members.accept(request))
      .add('PUT', memberPaths.protocolMember, (request) => members.assign(request))
      .add('GET', auditPaths.adminAudit, (request) => audit.entries(request))
      .add('GET', auditPaths.adminAuditExport, (request) => audit.export(request))
      .add('GET', backofficePaths.adminAccounts, (request) => reads.accounts(request))
      .add('GET', backofficePaths.adminAccountMembers, (request) => reads.accountMembers(request))
      .add('POST', backofficePaths.adminResendConfirmation, (request) => reads.resendConfirmation(request))
      .add('POST', backofficePaths.adminSendRecovery, (request) => reads.sendRecovery(request))
      .add('GET', backofficePaths.adminAccountReveals, (request) => reveal.list(request))
      .add('POST', backofficePaths.adminAccountReveals, (request) => reveal.reveal(request))
      .add('GET', backofficePaths.adminReveal, (request) => reveal.read(request))
      .add('PUT', backofficePaths.adminRevealMinutes, (request) => reveal.setMinutes(request))
      .add('GET', deletionPaths.adminDeletions, (request) => deletion.list(request))
      .add('POST', deletionPaths.adminDeletions, (request) => deletion.request(request))
      .add('POST', deletionPaths.adminDeletionCancel, (request) => deletion.cancel(request))
      .add('POST', deletionPaths.adminDeletionComplete, (request) => deletion.complete(request))
      .add('POST', deletionPaths.appDeletionConfirm, (request) => deletion.confirm(request))
      .add('POST', deletionPaths.appDeletionPreview, (request) => deletion.preview(request))
      .add('POST', attendancePaths.create, (request) => attendance.create(request))
      .add('GET', attendancePaths.list, (request) => attendance.list(request))
      .add('GET', attendancePaths.one, (request) => attendance.read(request))
      .add('POST', attendancePaths.consent, (request) => attendance.consent(request))
      .add('POST', attendancePaths.signals, (request) => attendance.addSignal(request))
      .add('GET', attendancePaths.signals, (request) => attendance.signals(request))
      .add('POST', attendancePaths.recording, (request) => attendance.recording(request))
      .add('DELETE', attendancePaths.recording, (request) => attendance.deleteRecording(request))
      .add('POST', attendancePaths.release, (request) => attendance.release(request))
      .add('POST', attendancePaths.grantProfessional, (request) => attendance.grant(request))
      .add('POST', attendancePaths.professionalCreate, (request) => (
        attendance.createForProfessional(request)
      ))
      .add('GET', attendancePaths.professionalOne, (request) => (
        attendance.readForProfessional(request)
      ))
      .add('POST', attendancePaths.professionalConsent, (request) => (
        attendance.consentForProfessional(request)
      ))
      .add('POST', attendancePaths.professionalSignals, (request) => (
        attendance.addSignalForProfessional(request)
      ))
      .add('GET', attendancePaths.professionalSignals, (request) => (
        attendance.signalsForProfessional(request)
      ))
      .add('POST', attendancePaths.professionalRecording, (request) => (
        attendance.recordingForProfessional(request)
      ))
      .add('DELETE', attendancePaths.professionalRecording, (request) => (
        attendance.refuseProfessionalDelete(request)
      ))
      .add('GET', attendancePaths.professionalRecord, (request) => (
        attendance.recordForProfessional(request)
      ))
      .add('POST', attendancePaths.operatorCreate, (request) => (
        attendance.createForOperator(request)
      ))
      .add('GET', attendancePaths.operatorOne, (request) => attendance.readForOperator(request))
      .add('POST', attendancePaths.operatorConsent, (request) => (
        attendance.consentForOperator(request)
      ))
      .add('POST', attendancePaths.operatorSignals, (request) => (
        attendance.addSignalForOperator(request)
      ))
      .add('GET', attendancePaths.operatorSignals, (request) => (
        attendance.signalsForOperator(request)
      ))
      .add('POST', attendancePaths.operatorRecording, (request) => (
        attendance.recordingForOperator(request)
      ))
      .add('DELETE', attendancePaths.operatorRecording, (request) => (
        attendance.refuseOperatorDelete(request)
      ))
      .add('POST', feedbackPaths.appFeedback, (request) => feedback.send(request))
      .add('GET', feedbackPaths.adminFeedback, (request) => feedback.list(request))
      .add('POST', feedbackPaths.adminFeedbackState, (request) => feedback.setState(request))
      .add('POST', feedbackPaths.adminFeedbackNotes, (request) => feedback.addNote(request))
      .add('GET', contentPaths.adminCategories, (request) => content.categories(request))
      .add('POST', contentPaths.adminCategories, (request) => content.createCategory(request))
      .add('PUT', contentPaths.adminCategory, (request) => content.updateCategory(request))
      .add('DELETE', contentPaths.adminCategory, (request) => content.deleteCategory(request))
      .add('GET', contentPaths.adminEntries, (request) => editorial.list(request))
      .add('POST', contentPaths.adminEntries, (request) => editorial.create(request))
      .add('PUT', contentPaths.adminEntry, (request) => editorial.save(request))
      .add('POST', contentPaths.adminEntryPublish, (request) => editorial.publish(request))
      .add('POST', contentPaths.adminEntryWithdraw, (request) => editorial.withdraw(request))
      .add('GET', contentPaths.adminEntryHistory, (request) => editorial.history(request))
      .add('POST', contentPaths.adminEntryRestore, (request) => editorial.restore(request))
      .add('GET', contentPaths.publicEntries, (request) => editorial.visible(request))
      .add('GET', pairPaths.adminPairs, (request) => pairs.list(request))
      .add('POST', pairPaths.adminPairs, (request) => pairs.add(request))
      .add('DELETE', pairPaths.adminPair, (request) => pairs.remove(request))
      .add('GET', pairPaths.publicPairs, (request) => pairs.visible(request))
      .add('GET', legalPaths.adminDocuments, (request) => legal.history(request))
      .add('POST', legalPaths.adminPublish, (request) => legal.publish(request))
      .add('GET', legalPaths.publicDocuments, () => legal.current())
      .add('GET', legalPaths.appPending, (request) => legal.pending(request))
      .add('POST', legalPaths.appAccept, (request) => legal.accept(request))
      .add('GET', affiliatePaths.adminAffiliates, (request) => affiliates.list(request))
      .add('GET', affiliatePaths.adminAffiliate, (request) => affiliates.detail(request))
      .add('POST', affiliatePaths.adminCommission, (request) => affiliates.commission(request))
      .add('POST', affiliatePaths.adminPayout, (request) => affiliates.payout(request))
      .add('PUT', affiliatePaths.adminCommissionSetting, (request) => affiliates.setCommission(request))
      .add('GET', affiliatePaths.appAffiliate, (request) => affiliateProgram.view(request))
      .add('POST', affiliatePaths.appAffiliate, (request) => affiliateProgram.activate(request))
      .add('POST', affiliatePaths.appPayouts, (request) => affiliateProgram.requestPayout(request))
      .add('POST', affiliatePaths.publicClick, (request) => affiliateProgram.click(request))
      .add('GET', operationsPaths.adminJobs, (request) => operations.jobs(request))
      .add('POST', operationsPaths.adminJobRerun, (request) => operations.rerun(request))
      .add('GET', operationsPaths.adminSiteRefresh, (request) => operations.siteRefreshStatus(request))
      .add('POST', operationsPaths.jobSiteRefresh, (request) => operations.sweepSiteRefresh(request))
      .add('POST', operationsPaths.jobExchangeRate, (request) => operations.refreshExchangeRate(request))
      .add('GET', alertsPaths.feed, (request) => alerts.feed(request))
      .add('GET', alertsPaths.preference, (request) => alerts.preference(request))
      .add('PUT', alertsPaths.preference, (request) => alerts.savePreference(request))
      .add('GET', alertsPaths.pushKey, () => Promise.resolve(alerts.pushKey()))
      .add('GET', alertsPaths.devices, (request) => alerts.devices(request))
      .add('POST', alertsPaths.devices, (request) => alerts.registerDevice(request))
      .add('DELETE', alertsPaths.device, (request) => alerts.removeDevice(request))
      .add('POST', alertsPaths.jobDeviceAlerts, (request) => alerts.runDeviceAlerts(request))
      .add('GET', operationsPaths.adminRates, (request) => operations.rates(request))
      .add('POST', operationsPaths.adminRates, (request) => operations.setManualRate(request))
      .add('GET', backofficePaths.adminDashboard, (request) => reads.dashboard(request))
      .add('GET', trainerPaths.catalog, (request) => trainer.catalog(request))
      .add('POST', trainerPaths.planPreview, (request) => trainer.preview(request))
      .add('GET', trainerPaths.planAlternatives, (request) => trainer.alternatives(request))
      .add('GET', trainerPaths.plan, (request) => trainer.plan(request))
      .add('POST', trainerPaths.plan, (request) => trainer.savePlan(request))
      .add('PATCH', trainerPaths.planLine, (request) => trainer.changeLine(request))
      .add('GET', trainerPaths.today, (request) => trainer.today(request))
      .add('GET', trainerPaths.evolution, (request) => trainer.evolution(request))
      .add('GET', trainerPaths.performance, (request) => trainer.performance(request))
      .add('GET', trainerPaths.plans, (request) => trainer.plans(request))
      .add('GET', trainerPaths.planStats, (request) => trainer.planStats(request))
      .add('POST', trainerPaths.planActivate, (request) => trainer.activatePlan(request))
      .add('POST', trainerPaths.planArchive, (request) => trainer.archivePlan(request))
      .add('PUT', trainerPaths.planWeekdays, (request) => trainer.planWeekdays(request))
      .add('GET', trainingPaths.memberPrograms, (request) => training.programs(request))
      .add('POST', trainingPaths.memberStartProgram, (request) => training.startProgram(request))
      .add('GET', trainingPaths.memberRoutines, (request) => training.routines(request))
      .add('POST', trainingPaths.memberRoutines, (request) => training.createRoutine(request))
      .add('GET', trainingPaths.memberRoutine, (request) => training.routine(request))
      .add('PUT', trainingPaths.memberRoutine, (request) => training.updateRoutine(request))
      .add('POST', trainingPaths.memberSessions, (request) => training.openSession(request))
      .add('GET', trainingPaths.memberSession, (request) => training.session(request))
      .add('POST', trainingPaths.memberSessionSets, (request) => training.logSet(request))
      .add('POST', trainingPaths.memberSessionComplete, (request) => training.completeSession(request))
      .add('GET', trainingPaths.memberSessionSuggestions, (request) => training.suggestions(request))
      .add('POST', trainingPaths.memberSuggestionAccept, (request) => training.acceptSuggestion(request))
      .add('POST', trainingPaths.memberSuggestionDismiss, (request) => training.dismissSuggestion(request))
      .add('GET', trainingPaths.memberHistory, (request) => training.history(request))
      .add('GET', trainingPaths.memberVolume, (request) => training.volume(request))
      .add('GET', trainingPaths.memberRecords, (request) => training.records(request))
      .add('GET', trainingPaths.memberPreviousSet, (request) => training.previousSet(request))
      .add('GET', trainingPaths.memberPreferences, (request) => training.preferences(request))
      .add('PUT', trainingPaths.memberPreferences, (request) => training.updatePreferences(request))
      .add('GET', trainingPaths.memberPlates, (request) => training.plates(request))
      .add('POST', trainingPaths.memberWeight, (request) => training.logWeight(request))
      .add('POST', trainingPaths.memberFollowCode, (request) => training.issueFollowCode(request))
      .add('GET', trainingPaths.memberFollows, (request) => training.follows(request))
      .add('POST', trainingPaths.memberFollowRequests, (request) => training.requestFollow(request))
      .add('POST', trainingPaths.memberFollowAnswer, (request) => training.answerFollow(request))
      .add('POST', trainingPaths.memberFollowRevoke, (request) => training.revokeFollower(request))
      .add('POST', trainingPaths.memberFollowWithdraw, (request) => training.withdrawFollow(request))
      .add('POST', trainingPaths.memberFollowLiftBlock, (request) => training.liftFollowBlock(request))
      .add('POST', trainingPaths.memberPosts, (request) => training.publishPost(request))
      .add('GET', trainingPaths.memberPost, (request) => training.post(request))
      .add('POST', trainingPaths.memberPostWithdraw, (request) => training.withdrawPost(request))
      .add('POST', trainingPaths.memberPostComments, (request) => training.comment(request))
      .add('DELETE', trainingPaths.memberComment, (request) => training.deleteComment(request))
      .add('PUT', trainingPaths.memberPostReaction, (request) => training.react(request))
      .add('GET', trainingPaths.memberFeed, (request) => training.feed(request))
      .add('GET', trainingPaths.memberShare, (request) => training.share(request))
      .add('PUT', trainingPaths.memberShare, (request) => training.updateShare(request))
      .add('GET', trainingPaths.memberSharedSessions, (request) => training.sharedSessions(request))
      .add('GET', trainingPaths.memberExport, (request) => training.exportData(request))
      .add('DELETE', trainingPaths.memberData, (request) => training.deleteData(request))
      .add('GET', trainingPaths.adminPrograms, (request) => training.adminPrograms(request))
      .add('GET', trainingPaths.adminExercises, (request) => training.adminExercises(request))
      .add('PUT', trainingPaths.adminProgram, (request) => training.adminEditProgram(request))
      .add('POST', trainingPaths.adminProgramRetire, (request) => training.adminRetireProgram(request))
      .add('POST', trainingPaths.adminProgramConfirm, (request) => training.adminConfirmProgram(request))
      .add('PUT', trainingPaths.adminExercise, (request) => training.adminEditExercise(request))
      .add('POST', trainingPaths.adminExerciseRetire, (request) => training.adminRetireExercise(request))
      .add('GET', trainingPaths.adminLaunch, (request) => training.adminLaunch(request))
      .add('PUT', trainingPaths.adminLaunch, (request) => training.adminChangeLaunch(request))
      .add('GET', trainingPaths.publicPrograms, () => training.publicPrograms())
      .add('GET', trainingPaths.publicProgram, (request) => training.publicProgram(request))
      .add('GET', trainingPaths.publicExercises, () => training.publicExercises())
      .add('GET', trainingPaths.publicExercise, (request) => training.publicExercise(request))
      .add('GET', trainingPaths.publicSitemap, () => training.publicSitemap())
      .add('POST', trainingPaths.jobDrafts, (request) => training.sweepDrafts(request))
      .add('GET', nutritionPaths.memberFoods, (request) => nutrition.foods(request))
      .add('GET', nutritionPaths.memberDay, (request) => nutritionDay.day(request))
      .add('GET', nutritionPaths.memberPlan, (request) => plan.week(request))
      .add('GET', nutritionPaths.memberNextMeal, (request) => plan.next(request))
      .add('POST', nutritionPaths.memberPlanFills, (request) => plan.fill(request))
      .add('DELETE', nutritionPaths.memberPlanFill, (request) => plan.undoFill(request))
      .add('PUT', nutritionPaths.memberPlanMeals, (request) => plan.setMeal(request))
      .add('POST', nutritionPaths.memberPlanCopies, (request) => plan.copy(request))
      .add('PUT', nutritionPaths.memberPlanCopies, (request) => plan.restore(request))
      .add('POST', nutritionPaths.memberPlanAdjustments, (request) => plan.adjust(request))
      .add('PUT', nutritionPaths.memberPlanPortions, (request) => plan.setPortions(request))
      .add('POST', nutritionPaths.memberPlanOutcomes, (request) => plan.close(request))
      .add('DELETE', nutritionPaths.memberPlanOutcome, (request) => plan.reopen(request))
      .add('PUT', nutritionPaths.memberShopping, (request) => plan.tick(request))
      .add('GET', nutritionPaths.memberEvolution, (request) => evolution.view(request))
      .add('POST', nutritionPaths.memberMarks, (request) => evolution.addNote(request))
      .add('DELETE', nutritionPaths.memberMark, (request) => evolution.removeNote(request))
      .add('POST', nutritionPaths.memberMeals, (request) => nutritionDay.logMeal(request))
      .add('POST', nutritionPaths.memberDiaryCopies, (request) => nutritionDay.copy(request))
      .add('GET', nutritionPaths.memberMealPhoto, (request) => nutritionDay.photoAccess(request))
      .add('PUT', nutritionPaths.memberMealPhoto, (request) => nutritionDay.acceptPhoto(request))
      .add('POST', nutritionPaths.memberMealPhotoProposals, (request) => (
        nutritionDay.proposeMeal(request)
      ))
      .add('GET', professionalPaths.memberGrants, (request) => grants.list(request))
      .add('POST', professionalPaths.memberGrants, (request) => grants.invite(request))
      .add('DELETE', professionalPaths.memberGrant, (request) => grants.end(request))
      .add('PUT', professionalPaths.memberGrantConfirmation, (request) => grants.confirm(request))
      .add('PUT', professionalPaths.memberGrantPeriod, (request) => grants.renew(request))
      .add('PUT', professionalPaths.memberGrantSections, (request) => grants.setSections(request))
      .add('GET', professionalPaths.memberReads, (request) => grants.reads(request))
      .add('POST', professionalPaths.signUp, (request) => professional.signUp(request))
      .add('POST', professionalPaths.adminInvitations, (request) => professional.invite(request))
      .add('POST', professionalPaths.adminInvitationResend, (request) => (
        professional.resendInvitation(request)
      ))
      .add('POST', professionalPaths.adminInvitationRevoke, (request) => (
        professional.revokeInvitation(request)
      ))
      .add('POST', professionalPaths.passwordLink, (request) => professional.passwordLink(request))
      .add('POST', professionalPaths.password, (request) => professional.setPassword(request))
      .add('POST', professionalPaths.signIn, (request) => professional.signIn(request))
      .add('POST', professionalPaths.enroll, (request) => professional.enroll(request))
      .add('POST', professionalPaths.signOut, (request) => professional.signOut(request))
      .add('GET', professionalPaths.me, (request) => professional.me(request))
      .add('PUT', professionalPaths.registration, (request) => professional.correct(request))
      .add('POST', professionalPaths.removal, (request) => professional.remove(request))
      .add('POST', professionalPaths.invitations, (request) => professional.accept(request))
      .add('GET', professionalPaths.people, (request) => professional.people(request))
      .add('POST', prescriptionPaths.professionalSuggest, (request) => (
        prescriptions.professionalSuggest(request)
      ))
      .add('GET', professionalPaths.section, (request) => professional.section(request))
      .add('GET', professionalPaths.adminProfessionals, (request) => professional.list(request))
      .add('PUT', professionalPaths.adminDecision, (request) => professional.decide(request))
      .add('DELETE', professionalPaths.adminSecondFactor, (request) => (
        professional.resetSecondFactor(request)
      ))
      .add('GET', nutritionPaths.memberShelf, (request) => nutritionDay.shelf(request))
      .add('POST', nutritionPaths.memberOwnFoods, (request) => nutritionDay.createOwnFood(request))
      .add('PUT', nutritionPaths.memberOwnFood, (request) => nutritionDay.updateOwnFood(request))
      .add('DELETE', nutritionPaths.memberOwnFood, (request) => nutritionDay.deleteOwnFood(request))
      .add('PUT', nutritionPaths.memberFavorites, (request) => nutritionDay.setFavorite(request))
      .add('POST', nutritionPaths.memberSavedMeals, (request) => nutritionDay.saveMeal(request))
      .add('PUT', nutritionPaths.memberSavedMeal, (request) => nutritionDay.updateSavedMeal(request))
      .add('PUT', nutritionPaths.memberAvoided, (request) => nutritionDay.setAvoided(request))
      .add('POST', nutritionPaths.memberMeasures, (request) => nutritionDay.addMeasure(request))
      .add('DELETE', nutritionPaths.memberMeasure, (request) => nutritionDay.deleteMeasure(request))
      .add('DELETE', nutritionPaths.memberSavedMeal, (request) => nutritionDay.deleteSavedMeal(request))
      .add('POST', nutritionPaths.memberWater, (request) => nutritionDay.addWater(request))
      .add('DELETE', nutritionPaths.memberWaterEntry, (request) => nutritionDay.removeWater(request))
      .add('PUT', nutritionPaths.memberGoals, (request) => nutritionDay.setGoals(request))
      .add('GET', nutritionPaths.memberDiary, (request) => nutrition.diary(request))
      .add('POST', nutritionPaths.memberDiary, (request) => nutrition.logDiary(request))
      .add('PATCH', nutritionPaths.memberDiaryEntry, (request) => nutrition.editDiaryEntry(request))
      .add('DELETE', nutritionPaths.memberDiaryEntry, (request) => nutrition.deleteDiaryEntry(request))
      .add('GET', nutritionPaths.memberSharedDiary, (request) => nutrition.sharedDiary(request))
      .add('GET', nutritionPaths.memberTarget, (request) => nutrition.target(request))
      .add('POST', nutritionPaths.memberTargetPreview, (request) => nutrition.previewTarget(request))
      .add('GET', prescriptionPaths.member, (request) => prescriptions.board(request))
      .add('GET', prescriptionPaths.export, (request) => prescriptions.exportData(request))
      .add('POST', prescriptionPaths.accept, (request) => prescriptions.accept(request))
      .add('POST', prescriptionPaths.dismiss, (request) => prescriptions.dismiss(request))
      .add('PUT', prescriptionPaths.coach, (request) => prescriptions.declare(request))
      .add('POST', prescriptionPaths.coachClients, (request) => prescriptions.invite(request))
      .add('POST', prescriptionPaths.coachConsent, (request) => prescriptions.consent(request))
      .add('POST', prescriptionPaths.coachWithdraw, (request) => prescriptions.withdraw(request))
      .add('POST', prescriptionPaths.coachSuggest, (request) => prescriptions.coachSuggest(request))
      .add('GET', prescriptionPaths.coachSupervise, (request) => prescriptions.supervise(request))
      .add('GET', nutritionPaths.memberDiets, (request) => diets.list(request))
      .add('PUT', nutritionPaths.memberDietChoice, (request) => diets.saveChoice(request))
      .add('PUT', nutritionPaths.memberDietSuggestion, (request) => diets.dismiss(request))
      .add('GET', nutritionPaths.memberDiet, (request) => diets.page(request))
      .add('GET', nutritionPaths.memberDietRecipes, (request) => diets.recipes(request))
      .add('GET', nutritionPaths.memberDietRecipe, (request) => diets.recipe(request))
      .add('POST', nutritionPaths.memberDietRecipeCopy, (request) => diets.copy(request))
      .add('GET', nutritionPaths.memberDietTags, (request) => diets.tags(request))
      .add('PUT', nutritionPaths.memberSavedMealDiets, (request) => diets.saveTags(request))
      .add('GET', nutritionPaths.memberAssessment, (request) => assessment.read(request))
      .add('PUT', nutritionPaths.memberAssessment, (request) => assessment.save(request))
      .add('PUT', nutritionPaths.memberCheckIns, (request) => routine.saveCheckIn(request))
      .add('GET', nutritionPaths.memberReminders, (request) => routine.reminders(request))
      .add('PUT', nutritionPaths.memberReminders, (request) => routine.saveReminders(request))
      .add('GET', nutritionPaths.memberSettings, (request) => nutrition.settings(request))
      .add('PUT', nutritionPaths.memberSettings, (request) => nutrition.updateSettings(request))
      .add('GET', nutritionPaths.memberProfile, (request) => nutrition.profile(request))
      .add('PUT', nutritionPaths.memberProfile, (request) => nutrition.updateProfile(request))
      .add('GET', nutritionPaths.memberMeasurements, (request) => nutrition.measurements(request))
      .add('PUT', nutritionPaths.memberMeasurements, (request) => nutrition.saveMeasurement(request))
      .add('GET', nutritionPaths.memberBodyFat, (request) => nutrition.bodyFat(request))
      .add('GET', nutritionPaths.memberExport, (request) => nutrition.exportData(request))
      .add('DELETE', nutritionPaths.memberData, (request) => nutrition.deleteData(request))
      .add('GET', nutritionPaths.adminFoods, (request) => nutrition.adminFoods(request))
      .add('POST', nutritionPaths.adminFoods, (request) => nutrition.adminCreateFood(request))
      .add('PUT', nutritionPaths.adminFood, (request) => nutrition.adminEditFood(request))
      .add('POST', nutritionPaths.adminFoodCalories, (request) => nutrition.adminAcceptCalories(request))
      .add('PUT', nutritionPaths.adminFoodCatalog, (request) => nutrition.adminSetCatalogProduct(request))
      .add('POST', nutritionPaths.adminFoodRetire, (request) => nutrition.adminRetireFood(request))
      .add('GET', nutritionPaths.adminFoodProvenance, (request) => nutrition.adminFoodProvenance(request))
      .add('POST', nutritionPaths.adminFoodConfirm, (request) => nutrition.adminConfirmFood(request))
      .add('POST', nutritionPaths.adminFoodEstimates, (request) => nutrition.adminSubmitEstimate(request))
      .add('POST', nutritionPaths.adminFoodEstimateAccept, (request) => nutrition.adminAcceptEstimate(request))
      .add('GET', nutritionPaths.publicFoods, (request) => nutrition.publicFoods(request))
      .add('GET', nutritionPaths.publicFood, (request) => nutrition.publicFood(request))
      .add('GET', nutritionPaths.publicNutritionSitemap, () => nutrition.publicSitemap());
  }

  /** Claude first, then the free reader (decision 0033). Null keeps the meal photo off. */
  static #mealReader(config: ApiConfig, fetchImpl: HttpFetch): MealReaderPort | null {
    const { mealReader: claude, freeMealReader: free } = config;
    const readers = [
      ...(claude === null
        ? [] : [new ClaudeMealReader(fetchImpl, claude.endpoint, claude.key)]),
      ...(free === null ? [] : [new WorkersAiMealReader(fetchImpl, free.endpoint, free.key)]),
    ];
    return readers.length === 0 ? null : new FirstMealReader(readers);
  }

  /** Gmail, Mailpit, or the preview discard. Never more than one. */
  static #mailer(
    config: ApiConfig,
    fetchImpl: HttpFetch,
  ): GmailMailer | MailpitMailer | DiscardMailer {
    if (config.mail.mode === 'gmail') {
      return new GmailMailer(
        config.mail.from,
        createGmailTransport(config.mail.user, config.mail.appPassword),
      );
    }
    if (config.mail.mode === 'preview') {
      return new DiscardMailer(config.mail.from);
    }
    return new MailpitMailer(config.mail.url, config.mail.from, fetchImpl);
  }

  /** Fails start-up when the database role could bypass row-level security. */
  async verify(): Promise<void> {
    await ApiLogin.assertLeastPrivilege(this.sequelize);
  }

  server(): ApiServer {
    const file = this.config.apiLogFile;
    // The file log must survive a first request that arrives before the test harness created
    // the directory (the readiness probe can hit the API while the migrations still run).
    const log = file === undefined
      ? undefined
      : (line: string) => {
        mkdirSync(dirname(file), { recursive: true });
        appendFileSync(file, `${line}\n`);
      };
    return new ApiServer(this.router, this.config.allowedOrigins, log, {
      address: new ClientAddress(this.config.clientAddressHeader),
      security: this.#securityEvents,
      ...(log ? { report: log } : {}),
    });
  }

  async close(): Promise<void> {
    await this.sequelize.close();
  }
}
