import {
  alertWindowAllows, doseWindowOpened, LocalCalendar, localTimeOf,
} from '@x-nurse/domain';
import type {
  ActiveDevice, DeviceAlertJobStore, DueDose, EnabledPreference, PushSender,
} from './alert-ports';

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

  readonly #sender: PushSender | null;

  readonly #clock: { now(): Date };

  readonly #payload: { title: string; body: string };

  constructor(ports: {
    store: DeviceAlertJobStore;
    sender: PushSender | null;
    clock: { now(): Date };
    payload: { title: string; body: string };
  }) {
    this.#store = ports.store;
    this.#sender = ports.sender;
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
    const devices = this.#sender ? await this.#store.activeDevices(preference.accountId) : [];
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
  ): Promise<{ sent: number; invalid: number; failures: number }> {
    type Outcome = { sent: number; invalid: number; failures: number };
    const outcome = await devices.reduce<Promise<Outcome>>(
      (previous, device) => previous.then(async (acc) => {
        const result = await this.#trySend(device);
        if (result === 'delivered') return { ...acc, sent: acc.sent + 1 };
        if (result === 'invalid') {
          await this.#store.markInvalid(device.id, now);
          return { ...acc, invalid: acc.invalid + 1 };
        }
        // Transient failure: not recorded, the next tick retries the dose.
        return { ...acc, failures: acc.failures + 1 };
      }),
      Promise.resolve({ sent: 0, invalid: 0, failures: 0 }),
    );
    if (outcome.sent > 0) {
      await this.#store.recordSend(dose.id, preference.accountId, preference.groupId, now);
    }
    return outcome;
  }

  async #trySend(device: ActiveDevice): Promise<'delivered' | 'invalid' | 'failed'> {
    if (!this.#sender) return 'failed';
    try {
      return await this.#sender.send(device, this.#payload);
    } catch {
      return 'failed';
    }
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
