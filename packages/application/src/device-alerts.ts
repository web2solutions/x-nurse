import {
  alertWindowAllows, doseWindowOpened, LocalCalendar, localTimeOf,
} from '@x-nurse/domain';
import type {
  ActiveDevice, DeviceAlertJobStore, DueDose, EnabledPreference, PushMessage, PushSender,
} from './alert-ports';
import DevicePush, { type PushOutcome } from './device-push';

export type DeviceAlertRun = {
  affected: number;
  failures: number;
  skipped: number;
  invalid: number;
  swept: number;
};

type Tally = Omit<DeviceAlertRun, 'swept'>;

const zero: Tally = {
  affected: 0, failures: 0, skipped: 0, invalid: 0,
};

/**
 * The device-alerts tick (001/FR-047, AC-047.1; 002/FR-011): for every account with alerts
 * on, the pending group doses whose window — local due time minus the lead — already opened
 * push a generic reminder to the account's devices. A dose is recorded once per account, so a
 * repeated tick never sends it again; a refused address is marked invalid (decision 0019) and
 * invalid registrations are swept after 30 days. The payload never names substance, dose, or
 * member: the push service carries no health data.
 */
export default class DeviceAlerts {
  readonly #store: DeviceAlertJobStore;

  readonly #push: DevicePush;

  readonly #clock: { now(): Date };

  readonly #payload: PushMessage;

  constructor(ports: {
    store: DeviceAlertJobStore;
    sender: PushSender | null;
    clock: { now(): Date };
    payload: PushMessage;
  }) {
    this.#store = ports.store;
    this.#push = new DevicePush(ports.store, ports.sender);
    this.#clock = ports.clock;
    this.#payload = ports.payload;
  }

  async run(): Promise<DeviceAlertRun> {
    const now = this.#clock.now();
    const preferences = await this.#store.enabledPreferences();
    const tally = await preferences.reduce<Promise<Tally>>(
      (previous, preference) => previous.then((acc) => this.#forAccount(preference, now, acc)),
      Promise.resolve(zero),
    );
    const swept = await this.#store.sweepInvalid(new Date(now.getTime() - 30 * 86_400_000));
    return { ...tally, swept };
  }

  async #forAccount(preference: EnabledPreference, now: Date, acc: Tally): Promise<Tally> {
    const localNow = localTimeOf(now, preference.timeZone);
    if (!alertWindowAllows(preference, localNow)) {
      // AC-047.1: outside the window — the device receives no alert.
      return { ...acc, skipped: acc.skipped + 1 };
    }
    const due = await this.#dueDoses(preference, now);
    const sent = new Set(await this.#store.sentDoseIds(
      preference.accountId,
      due.map((dose) => dose.id),
    ));
    const devices = await this.#push.devicesOf(preference.accountId);
    return due.reduce<Promise<Tally>>((previous, dose) => previous.then(async (tally) => {
      if (sent.has(dose.id)) return tally;
      if (devices.length === 0) {
        // No active device (or push not configured): nothing receives it.
        return { ...tally, skipped: tally.skipped + 1 };
      }
      const delivered = await this.#deliver(preference, dose, devices, now);
      return {
        affected: tally.affected + delivered.sent,
        failures: tally.failures + delivered.failures,
        skipped: tally.skipped,
        invalid: tally.invalid + delivered.invalid,
      };
    }), Promise.resolve(acc));
  }

  async #deliver(
    preference: EnabledPreference,
    dose: DueDose,
    devices: ActiveDevice[],
    now: Date,
  ): Promise<PushOutcome> {
    const outcome = await this.#push.send(devices, this.#payload, now);
    // Nothing delivered: not recorded, so the next tick retries the dose.
    if (outcome.sent > 0) {
      await this.#store.recordSend(dose.id, preference.accountId, preference.groupId, now);
    }
    return outcome;
  }

  async #dueDoses(preference: EnabledPreference, now: Date): Promise<DueDose[]> {
    const calendar = new LocalCalendar(preference.timeZone);
    // A window opening now can belong to a dose of today or — with a long lead — of tomorrow.
    const days = [calendar.dayOf(now), calendar.dayOf(new Date(now.getTime() + 86_400_000))];
    const pending = await this.#store.pendingDoses(preference.groupId, days);
    const opened = (dose: DueDose) => doseWindowOpened(
      dose.dueOn,
      dose.dueTime,
      preference.leadMinutes,
      now,
      preference.timeZone,
    );
    return pending.filter((dose) => opened(dose));
  }
}
