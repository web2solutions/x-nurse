import {
  createIdempotencyStore, HttpLabelReader, PostgresGroupExportStore, PostgresGroupStore,
  PostgresInjectionSiteStore, PostgresInventoryStore, PostgresJobRuns, PostgresMemberStore,
  PostgresOrderStore, PostgresScheduleStore, PostgresSharingStore,
} from '@x-nurse/adapters';
import {
  AlertPreferences, DoseSchedule, GroupExport, GroupFeed, GroupSettingsEditor, InjectionSites,
  InventoryKeeper, ItemProposal, MemberDirectory, OrderDesk, ProtocolDesk, ProtocolProposal,
  RoutineWindows, SharingDesk,
} from '@x-nurse/application';
import {
  alertsPaths, groupPaths, injectionSitePaths, inventoryPaths, memberPaths, orderPaths,
  schedulePaths, sharingPaths,
} from '@x-nurse/contracts';
import AlertsController from '../alerts-controller';
import GroupController from '../group-controller';
import GroupExportController from '../group-export-controller';
import InjectionSitesController from '../injection-sites-controller';
import InventoryController from '../inventory-controller';
import MemberController from '../member-controller';
import OrdersController from '../orders-controller';
import Router, { type Route } from '../router';
import ScheduleController from '../schedule-controller';
import SharingController from '../sharing-controller';
import type SharedServices from '../shared-services';
import type Module from './module';

/** The group of a customer: members, stock, orders, doses, sharing, and alerts. */
export default class HouseholdModule implements Module {
  readonly #inventory: InventoryController;

  readonly #injectionSitesRoutes: InjectionSitesController;

  readonly #orders: OrdersController;

  readonly #sharing: SharingController;

  readonly #schedule: ScheduleController;

  readonly #alerts: AlertsController;

  readonly #members: MemberController;

  readonly #group: GroupController;

  readonly #groupExport: GroupExportController;

  constructor(shared: SharedServices) {
    const {
      alertsStore, catalogStore, clock, config, database, deviceAlertTick, fetchImpl, fileStore,
      gate, ports, sessions, vault,
    } = shared;
    const inventoryStore = new PostgresInventoryStore(database);
    const scheduleStore = new PostgresScheduleStore(database, vault);
    this.#inventory = new InventoryController(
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
          : shared.watched(
            new HttpLabelReader(fetchImpl, config.labelReader.endpoint, config.labelReader.key),
          ),
      ),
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
      new PostgresInjectionSiteStore(database),
      doseSchedule,
      ports.ids,
    );
    this.#injectionSitesRoutes = new InjectionSitesController(injectionSites, gate);
    this.#orders = new OrdersController(
      new OrderDesk(
        new PostgresOrderStore(database),
        catalogStore.publicView(),
        ports.ids,
        clock,
      ),
      gate,
    );
    const sharingStore = new PostgresSharingStore(database);
    this.#sharing = new SharingController(
      new SharingDesk(sharingStore, sharingStore, scheduleStore, ports.ids, ports.tokens, clock),
      gate,
    );
    this.#schedule = new ScheduleController(
      doseSchedule,
      injectionSites,
      new ProtocolDesk(scheduleStore, inventoryStore, clock),
      new ProtocolProposal(),
      new RoutineWindows(scheduleStore),
      gate,
      // 002/T-109, decision 0019 item 8: the idempotent dose confirmation, 24 h after the first
      // request.
      {
        store: createIdempotencyStore(database),
        clock,
        ttlMs: 24 * 60 * 60 * 1000,
      },
    );
    this.#alerts = new AlertsController(
      new GroupFeed(alertsStore),
      new AlertPreferences(alertsStore, ports.ids),
      gate,
      {
        alerts: deviceAlertTick,
        jobRuns: new PostgresJobRuns(database),
        jobSecret: config.jobSecret,
        clock,
        ids: ports.ids,
      },
      config.pushVapid?.publicKey ?? null,
    );
    const memberStore = new PostgresMemberStore(database);
    this.#members = new MemberController(
      new MemberDirectory(memberStore, memberStore, ports.tokens, clock, ports.ids),
      doseSchedule,
      gate,
    );
    this.#group = new GroupController(
      new GroupSettingsEditor(new PostgresGroupStore(database)),
      gate,
    );
    this.#groupExport = new GroupExportController(
      new GroupExport(
        new PostgresGroupExportStore(database, fileStore, vault),
        clock,
        ports.ids,
        ports.tokens,
      ),
      sessions,
      gate,
    );
  }

  routes(): Route[] {
    return new Router()
      .add('GET', inventoryPaths.items, (request) => this.#inventory.list(request, false))
      .add('GET', inventoryPaths.archive, (request) => this.#inventory.list(request, true))
      .add('POST', inventoryPaths.items, (request) => this.#inventory.add(request))
      .add('POST', inventoryPaths.proposals, (request) => this.#inventory.propose(request))
      .add('POST', inventoryPaths.reconstitute, (request) => this.#inventory.reconstitute(request))
      .add('POST', inventoryPaths.open, (request) => this.#inventory.open(request))
      .add('POST', inventoryPaths.use, (request) => this.#inventory.use(request))
      .add('POST', inventoryPaths.finish, (request) => this.#inventory.finish(request))
      .add('PATCH', inventoryPaths.item, (request) => this.#inventory.edit(request))
      .add('POST', inventoryPaths.discard, (request) => this.#inventory.discard(request))
      .add('GET', schedulePaths.protocols, (request) => this.#schedule.protocols(request))
      .add('POST', schedulePaths.protocols, (request) => this.#schedule.create(request))
      .add('POST', schedulePaths.proposals, (request) => this.#schedule.propose(request))
      .add('PATCH', schedulePaths.protocol, (request) => this.#schedule.edit(request))
      .add('POST', schedulePaths.pause, (request) => this.#schedule.setState(request, 'pause'))
      .add('POST', schedulePaths.resume, (request) => this.#schedule.setState(request, 'resume'))
      .add('POST', schedulePaths.complete, (request) => (
        this.#schedule.setState(request, 'complete')
      ))
      .add('DELETE', schedulePaths.protocol, (request) => this.#schedule.remove(request))
      .add('POST', schedulePaths.reuse, (request) => this.#schedule.reuse(request))
      .add('POST', schedulePaths.copy, (request) => this.#schedule.copy(request))
      .add('PATCH', schedulePaths.detail, (request) => this.#schedule.detail(request))
      .add('GET', schedulePaths.adherence, (request) => this.#schedule.adherence(request))
      .add('GET', schedulePaths.adjustments, (request) => this.#schedule.adjustments(request))
      .add('GET', orderPaths.orders, (request) => this.#orders.list(request))
      .add('POST', orderPaths.orders, (request) => this.#orders.create(request))
      .add('POST', orderPaths.ship, (request) => this.#orders.action(request, 'ship'))
      .add('POST', orderPaths.receive, (request) => this.#orders.action(request, 'receive'))
      .add('POST', orderPaths.cancel, (request) => this.#orders.action(request, 'cancel'))
      .add('GET', orderPaths.spending, (request) => this.#orders.spending(request))
      .add('GET', orderPaths.rate, (request) => this.#orders.rate(request))
      .add('GET', sharingPaths.view, (request) => this.#sharing.view(request))
      .add('POST', sharingPaths.shareProtocol, (request) => this.#sharing.shareProtocol(request))
      .add('POST', sharingPaths.revokeLink, (request) => this.#sharing.revokeLink(request))
      .add('POST', sharingPaths.calendar, (request) => this.#sharing.shareCalendar(request))
      .add('POST', sharingPaths.revokeCalendar, (request) => this.#sharing.revokeCalendar(request))
      .add('GET', sharingPaths.publicProtocol, (request) => this.#sharing.publicProtocol(request))
      .add('GET', sharingPaths.publicCalendar, (request) => this.#sharing.publicCalendar(request))
      .add('GET', schedulePaths.today, (request) => this.#schedule.today(request))
      .add('GET', schedulePaths.week, (request) => this.#schedule.week(request))
      .add('GET', injectionSitePaths.sites, (request) => this.#injectionSitesRoutes.list(request))
      .add('POST', injectionSitePaths.sites, (request) => this.#injectionSitesRoutes.add(request))
      .add('POST', schedulePaths.batch, (request) => this.#schedule.batch(request))
      .add('POST', schedulePaths.combinedInjection, (request) => (
        this.#schedule.decideCombined(request)
      ))
      .add('PATCH', schedulePaths.dose, (request) => this.#schedule.editDose(request))
      .add('POST', schedulePaths.confirm, (request) => this.#schedule.decide(request, 'confirm'))
      .add('POST', schedulePaths.reject, (request) => this.#schedule.decide(request, 'reject'))
      .add('POST', schedulePaths.undo, (request) => this.#schedule.decide(request, 'undo'))
      .add('GET', schedulePaths.windows, (request) => this.#schedule.windows(request))
      .add('PUT', schedulePaths.windows, (request) => this.#schedule.saveWindows(request))
      .add('PUT', schedulePaths.groupWindows, (request) => this.#schedule.saveGroupWindows(request))
      .add('POST', schedulePaths.windowConfirm, (request) => (
        this.#schedule.decideWindow(request, 'confirm')
      ))
      .add('POST', schedulePaths.windowReject, (request) => (
        this.#schedule.decideWindow(request, 'reject')
      ))
      .add('GET', groupPaths.settings, (request) => this.#group.read(request))
      .add('PUT', groupPaths.settings, (request) => this.#group.change(request))
      .add('POST', groupPaths.export, (request) => this.#groupExport.request(request))
      .add('GET', groupPaths.exportDownload, (request) => this.#groupExport.download(request))
      .add('GET', memberPaths.members, (request) => this.#members.list(request))
      .add('POST', memberPaths.members, (request) => this.#members.add(request))
      .add('PUT', memberPaths.member, (request) => this.#members.change(request))
      .add('POST', memberPaths.invitation, (request) => this.#members.invite(request))
      .add('POST', memberPaths.accept, (request) => this.#members.accept(request))
      .add('PUT', memberPaths.protocolMember, (request) => this.#members.assign(request))
      .add('GET', alertsPaths.feed, (request) => this.#alerts.feed(request))
      .add('GET', alertsPaths.preference, (request) => this.#alerts.preference(request))
      .add('PUT', alertsPaths.preference, (request) => this.#alerts.savePreference(request))
      .add('GET', alertsPaths.pushKey, () => Promise.resolve(this.#alerts.pushKey()))
      .add('GET', alertsPaths.devices, (request) => this.#alerts.devices(request))
      .add('POST', alertsPaths.devices, (request) => this.#alerts.registerDevice(request))
      .add('DELETE', alertsPaths.device, (request) => this.#alerts.removeDevice(request))
      .add('POST', alertsPaths.jobDeviceAlerts, (request) => this.#alerts.runDeviceAlerts(request))
      .routes();
  }
}
