import type {
  ActiveDevice, DeviceAlertJobStore, PushMessage, PushSender,
} from './alert-ports';

export type PushOutcome = {
  readonly sent: number; readonly invalid: number; readonly failures: number;
};

/**
 * Sends one message to the devices of an account (002/FR-011). A refused address is marked
 * invalid (decision 0019); any other failure is counted, so the caller may try again.
 */
export default class DevicePush {
  readonly #store: Pick<DeviceAlertJobStore, 'activeDevices' | 'markInvalid'>;

  readonly #sender: PushSender | null;

  constructor(
    store: Pick<DeviceAlertJobStore, 'activeDevices' | 'markInvalid'>,
    sender: PushSender | null,
  ) {
    this.#store = store;
    this.#sender = sender;
  }

  /** Nobody receives anything while push is not configured. */
  async devicesOf(accountId: string): Promise<ActiveDevice[]> {
    return this.#sender === null ? [] : this.#store.activeDevices(accountId);
  }

  async send(
    devices: readonly ActiveDevice[],
    message: PushMessage,
    now: Date,
  ): Promise<PushOutcome> {
    return devices.reduce<Promise<PushOutcome>>(async (previous, device) => {
      const outcome = await previous;
      const result = await this.#trySend(device, message);
      if (result === 'delivered') return { ...outcome, sent: outcome.sent + 1 };
      if (result === 'invalid') {
        await this.#store.markInvalid(device.id, now);
        return { ...outcome, invalid: outcome.invalid + 1 };
      }
      return { ...outcome, failures: outcome.failures + 1 };
    }, Promise.resolve({ sent: 0, invalid: 0, failures: 0 }));
  }

  async #trySend(
    device: ActiveDevice,
    message: PushMessage,
  ): Promise<'delivered' | 'invalid' | 'failed'> {
    if (this.#sender === null) return 'failed';
    try {
      return await this.#sender.send(device, message);
    } catch {
      // Expected: the run counts it as failed. The watch of the sender keeps the error.
      return 'failed';
    }
  }
}
