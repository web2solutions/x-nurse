import {
  LocalDayMath, NutritionReminders,
  type DueReminder, type MealSlot, type NutritionReminderChoices,
} from '@x-nurse/domain';
import type { PushMessage } from './alert-ports';
import type { DeviceAlertRun } from './device-alerts';
import type DevicePush from './device-push';

export type EnabledReminders = {
  readonly accountId: string; readonly timeZone: string; readonly choices: NutritionReminderChoices;
};

/** The job side of the reminders; it never reads a food (014/FR-062). */
export interface ReminderJobStore {
  enabled(): Promise<readonly EnabledReminders[]>;
  /** The meals that already have an entry on the day. */
  loggedMeals(accountId: string, localDay: string): Promise<readonly MealSlot[]>;
  sentKeys(accountId: string, localDay: string): Promise<readonly string[]>;
  recordSent(accountId: string, localDay: string, key: string): Promise<void>;
  sweepSent(before: string): Promise<void>;
}

/** What an account that never chose reminders has (014/AC-061.1). */
export const initialReminders = NutritionReminders.initial;

const keptDays = 7;

/**
 * Sends the meal and water reminders whose time came (014/FR-061): each one once, none for a
 * meal that was already logged, and always with the same two messages, which name no food.
 */
export default class NutritionReminderRun {
  readonly #store: ReminderJobStore;

  readonly #push: DevicePush;

  readonly #clock: { now(): Date };

  readonly #messages: { readonly meal: PushMessage; readonly water: PushMessage };

  constructor(deps: {
    store: ReminderJobStore;
    push: DevicePush;
    clock: { now(): Date };
    messages: { readonly meal: PushMessage; readonly water: PushMessage };
  }) {
    this.#store = deps.store;
    this.#push = deps.push;
    this.#clock = deps.clock;
    this.#messages = deps.messages;
  }

  async run(): Promise<DeviceAlertRun> {
    const now = this.#clock.now();
    await this.#store.sweepSent(LocalDayMath.shift(now.toISOString().slice(0, 10), -keptDays));
    const due = (await this.#store.enabled()).flatMap(({ accountId, timeZone, choices }) => (
      new NutritionReminders(choices).due(now, timeZone)
        .map((reminder) => ({ accountId, reminder }))
    ));
    return due.reduce<Promise<DeviceAlertRun>>(async (previous, { accountId, reminder }) => {
      const total = await previous;
      const one = await this.#one(accountId, reminder, now);
      return {
        affected: total.affected + one.sent,
        failures: total.failures + one.failures,
        skipped: total.skipped + (one.sent + one.failures + one.invalid === 0 ? 1 : 0),
        invalid: total.invalid + one.invalid,
        swept: 0,
      };
    }, Promise.resolve({
      affected: 0, failures: 0, skipped: 0, invalid: 0, swept: 0,
    }));
  }

  async #one(accountId: string, { key, localDay, mealSlot }: DueReminder, now: Date) {
    const nothing = { sent: 0, invalid: 0, failures: 0 };
    if ((await this.#store.sentKeys(accountId, localDay)).includes(key)) {
      return nothing;
    }
    if (mealSlot !== null
      && (await this.#store.loggedMeals(accountId, localDay)).includes(mealSlot)) {
      return nothing;
    }
    const outcome = await this.#push.send(
      await this.#push.devicesOf(accountId),
      mealSlot === null ? this.#messages.water : this.#messages.meal,
      now,
    );
    if (outcome.sent > 0) {
      await this.#store.recordSent(accountId, localDay, key);
    }
    return outcome;
  }
}
