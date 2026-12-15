import {
  alertPreferenceErrors, defaultAlertPreference, type AlertPreference,
} from '@x-nurse/domain';
import type { AlertsStore, DeviceView, NewDevice } from './alert-ports';
import type { CustomerContext } from './inventory-ports';

export type PreferenceResult =
  | { status: 'ok'; preference: AlertPreference }
  | { status: 'refused'; fields: string[] };

/**
 * The account's alert preference (001/FR-047): on or off, a local time window, and the lead
 * before each dose. Nothing is saved until the write validates; an account that never saved
 * reads the default — alerts off.
 */
export default class AlertPreferences {
  readonly #store: AlertsStore;

  readonly #ids: { next(): string };

  constructor(store: AlertsStore, ids: { next(): string }) {
    this.#store = store;
    this.#ids = ids;
  }

  async read(customer: CustomerContext): Promise<AlertPreference> {
    return await this.#store.preference(customer) ?? defaultAlertPreference;
  }

  async write(customer: CustomerContext, input: AlertPreference): Promise<PreferenceResult> {
    const fields = alertPreferenceErrors(input);
    if (fields.length > 0) {
      return { status: 'refused', fields };
    }
    await this.#store.savePreference(customer, input);
    return { status: 'ok', preference: input };
  }

  devices(customer: CustomerContext): Promise<DeviceView[]> {
    return this.#store.devices(customer);
  }

  /** A device (re)subscribes; the store refreshes an endpoint it already knows. */
  register(customer: CustomerContext, device: Omit<NewDevice, 'id'>): Promise<void> {
    return this.#store.registerDevice(customer, { ...device, id: this.#ids.next() });
  }

  remove(customer: CustomerContext, deviceId: string): Promise<void> {
    return this.#store.removeDevice(customer, deviceId);
  }
}
